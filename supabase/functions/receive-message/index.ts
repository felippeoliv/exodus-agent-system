// =============================================================================
// RECEIVE-MESSAGE - Recebe webhooks das plataformas WhatsApp
// =============================================================================
// Fluxo:
// 1. Detecta provider (UAZApi, Z-API, Evolution) via normalizeIncoming
// 2. Normaliza payload para formato padrao
// 3. Cria/busca contato
// 4. Detecta agente (via keywords ou "any")
// 5. Cria/busca sessao
// 6. Cria/busca deal (se necessario)
// 7. Invoca process-message de forma assincrona
// 8. Retorna 200 imediatamente
// =============================================================================

import "@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import { getOrCreateDeal } from "../_shared/services/crm.service.ts";
import {
  createErrorResponse,
  createSuccessResponse,
  ErrorCode,
  handleCORS,
  withRateLimit,
} from "../_shared/utils/index.ts";
import type { Agent, MessageContext, Session } from "../_shared/types/index.ts";
import { getOrCreateContactByChannel } from "../_shared/services/contact.service.ts";
import {
  detectAgent,
  getOrCreateSession,
} from "../_shared/services/session.service.ts";
import { getIntegrationByHash } from "../_shared/services/integration.service.ts";
import { activateTypingIndicator } from "../_shared/providers/utils/typing.ts";

// Providers - nova arquitetura de adapters
import {
  getProvider,
  normalizeIncoming,
  setPresence,
  toMessage,
} from "../_shared/providers/index.ts";
import type { ProviderName } from "../_shared/providers/index.ts";

// =============================================================================
// MAIN HANDLER
// =============================================================================

Deno.serve(async (req) => {
  // CORS - usar helper
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  // Rate limiting — 60 req/min per IP, 500 req/min per business
  const rateLimited = await withRateLimit(req, {
    perIp: 60,
    perBusiness: 500,
    windowSeconds: 60,
  });
  if (rateLimited) return rateLimited;

  const start = performance.now();

  try {
    const body = await req.json();
    const headers = req.headers;

    logger.info("Webhook received");

    // Detecta e normaliza automaticamente via provider
    const incoming = await normalizeIncoming(body, headers);

    if (!incoming) {
      logger.info("Message skipped (not detected or filtered)");
      return createSuccessResponse({ message: "Message skipped" });
    }

    // Ignora grupos
    if (incoming.chat.isGroup) {
      logger.info("Group message ignored");
      return createSuccessResponse({ message: "Group message ignored" });
    }

    // Valida identificador do canal
    if (!incoming.from.channelId) {
      logger.warn("Missing channel identifier");
      return createErrorResponse(
        ErrorCode.VALIDATION_ERROR,
        400,
        "Missing channel identifier",
      );
    }

    // Valida telefone apenas para canal WhatsApp
    if (
      incoming.from.channel === "whatsapp" &&
      (!incoming.from.phone || incoming.from.phone.length < 10)
    ) {
      logger.warn("Invalid phone number");
      return createErrorResponse(
        ErrorCode.VALIDATION_ERROR,
        400,
        "Invalid phone number",
      );
    }

    // Busca integracao completa via credentials hash
    const integration = await getIntegrationByHash(incoming.credentialsHash);

    const logCtx: Record<string, string> = {
      businessId: integration.business_id,
      platform: incoming.provider,
      channel: incoming.from.channel,
      contactIdentifier: incoming.from.channelId,
    };

    logger.info("Integration loaded", logCtx);

    // Busca ou cria contato (channel-aware)
    const contact = await getOrCreateContactByChannel(
      integration.business_id,
      incoming.from.channel,
      incoming.from.channelId,
      incoming.from.name || incoming.from.channelId,
      incoming.from.email,
      integration.id,
    );
    logCtx.contactId = contact.id;

    logger.success("Contact ready", {
      ...logCtx,
      data: { contactId: contact.id },
    });

    // Verifica sessao ativa existente
    const { data: existingSession } = await supabase
      .from("sessions")
      .select("*, agents!inner(*)")
      .eq("contact_id", contact.id)
      .eq("integration_id", integration.id)
      .eq("status", "active")
      .single();

    let agent: Agent;
    let session: Session;

    // Converte MessageContent para Message (formato legado)
    const message = toMessage(incoming.message);

    if (existingSession) {
      agent = existingSession.agents;
      session = existingSession;

      logger.info("Using existing session", {
        ...logCtx,
        sessionId: session.id,
        agentId: agent.id,
      });
    } else {
      // Detecta novo agente
      const detectedAgent = await detectAgent(
        integration.id,
        message.text,
      );

      if (!detectedAgent) {
        logger.info("No agent triggered");
        const elapsed = Math.round(performance.now() - start);
        return createSuccessResponse(
          { message: "No agent triggered" },
          elapsed,
        );
      }

      agent = detectedAgent;

      logger.success("Agent detected", {
        ...logCtx,
        data: { agentId: agent.id, agentName: agent.name },
      });

      // Cria nova sessao
      session = await getOrCreateSession(
        contact.id,
        agent.id,
        integration.id,
        integration.business_id,
      );

      logger.success("Session created", { ...logCtx, sessionId: session.id });
    }

    // Pause-on-reply: pausa journeys ativas que têm esse comportamento configurado
    // Feito ANTES do process-message para garantir que o cron não dispare mais actions
    // enquanto a mensagem do contato está sendo processada.
    pauseJourneysOnReply(contact.id, agent.id, logCtx);

    // Deal (apenas se agent tiver pipeline default ativo)
    const deal = await getOrCreateDeal(
      contact.id,
      agent.id,
      integration.business_id,
    );

    // Prepara contexto para process-message
    const context: MessageContext = {
      message,
      contact: {
        ...contact,
        sessionID: session.id,
      },
      agent,
      session,
      deal,
      platform: {
        service: integration.service,
        credentials: integration.credentials,
      },
      integration_hash: incoming.credentialsHash,
      timestamp: incoming.timestamp,
      messageId: incoming.id,
      chatId: incoming.chat.id,
      quotedMessageId: incoming.quotedMessageId,
      rawPayload: incoming.raw,
      allIntegrations: [],
      conversationHistory: [],
    };

    logger.info("Invoking process-message", {
      ...logCtx,
      sessionId: session.id,
      agentId: agent.id,
    });

    // Ativa typing indicator (com debounce via Redis)
    // Usa setPresence para providers que suportam, ou fallback para UAZApi específico
    activateTyping(
      incoming.provider,
      integration.credentials,
      contact.id,
      incoming.from.channelId,
    );

    // Invoca process-message (async, nao bloqueia)
    supabase.functions
      .invoke("process-message", { body: context })
      .catch((err) =>
        logger.error("process-message invocation failed", {
          ...logCtx,
          error: err,
        })
      );

    const elapsed = Math.round(performance.now() - start);

    logger.success("Webhook processed", {
      ...logCtx,
      sessionId: session.id,
      durationMs: elapsed,
    });

    return createSuccessResponse(
      {
        contact_id: contact.id,
        agent_id: agent.id,
        session_id: session.id,
        message_type: message.type,
        platform: integration.service,
      },
      elapsed,
    );
  } catch (error) {
    // Error handling
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Fatal error in receive-message", { error: errorMessage });

    return createErrorResponse(
      ErrorCode.PROCESSING_ERROR,
      500,
      errorMessage,
    );
  }
});

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Pausa journeys ativas do contato que tenham pause_on_reply habilitado.
 * Fire-and-forget: não bloqueia o fluxo principal.
 *
 * Funciona porque claim_scheduled_actions só processa journeys com status='active'.
 * Ao mudar para 'paused', as actions pendentes param automaticamente.
 */
function pauseJourneysOnReply(
  contactId: string,
  agentId: string,
  logCtx: Record<string, string>,
): void {
  (async () => {
    try {
      // Busca journeys ativas do contato com dados do template
      const { data: activeJourneys, error } = await supabase
        .from("contact_journeys")
        .select("id, journey_id, agent_journeys!inner(behavior_config)")
        .eq("contact_id", contactId)
        .eq("status", "active");

      if (error || !activeJourneys || activeJourneys.length === 0) return;

      const now = new Date().toISOString();

      for (const cj of activeJourneys) {
        const behaviorConfig = (cj.agent_journeys as {
          behavior_config?: { pause_on_reply?: boolean };
        })
          ?.behavior_config;
        if (!behaviorConfig?.pause_on_reply) continue;

        // Pausa a journey
        const { error: updateError } = await supabase
          .from("contact_journeys")
          .update({
            status: "paused",
            paused_at: now,
            updated_at: now,
            metadata: {
              pause_reason: "contact_replied",
              paused_by: "pause_on_reply",
              reply_agent_id: agentId,
            },
          })
          .eq("id", cj.id)
          .eq("status", "active"); // Optimistic lock: only if still active

        if (!updateError) {
          logger.info("Journey paused on contact reply", {
            ...logCtx,
            data: {
              contactJourneyId: cj.id,
              journeyId: cj.journey_id,
            },
          });
        }
      }
    } catch (err) {
      // Best-effort: don't break message flow if pause fails
      logger.warn("Failed to pause journeys on reply", {
        ...logCtx,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  })();
}

/**
 * Ativa typing indicator de forma unificada para todos os providers.
 * Para UAZApi usa a função existente com Redis debounce.
 * Para outros providers usa setPresence direto (fire-and-forget).
 */
function activateTyping(
  providerName: ProviderName,
  credentials: Record<string, unknown>,
  contactId: string,
  phone: string,
): void {
  try {
    const provider = getProvider(providerName);
    const providerCredentials = provider.parseCredentials(credentials);

    // UAZApi tem implementação específica com Redis debounce
    if (providerName === "uazapi") {
      const creds = providerCredentials as { url: string; token: string };
      activateTypingIndicator(
        contactId,
        phone,
        { url: creds.url, token: creds.token },
      ).catch(() => {});
      return;
    }

    // Outros providers: usa setPresence direto (fire-and-forget)
    setPresence(
      providerName,
      providerCredentials,
      phone,
      "composing",
    ).catch(() => {});
  } catch {
    // Silently ignore - typing is best-effort
  }
}
