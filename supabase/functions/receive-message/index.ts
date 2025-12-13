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
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import { getOrCreateDeal } from "../_shared/crm-helper.ts";
import {
  createErrorResponse,
  createSuccessResponse,
  ErrorCode,
  handleCORS,
} from "../_shared/utils/index.ts";
import type { Agent, MessageContext, Session } from "../_shared/types/index.ts";
import { getOrCreateContact } from "../_shared/helpers/contact-helper.ts";
import {
  detectAgent,
  getOrCreateSession,
} from "../_shared/helpers/session-helper.ts";
import { getIntegrationByHash } from "../_shared/helpers/integration-helper.ts";
import { activateTypingIndicator } from "../_shared/platforms/index.ts";

// Providers - nova arquitetura de adapters
import {
  normalizeIncoming,
  setPresence,
  toMessage,
} from "../_shared/providers/index.ts";
import type {
  ProviderCredentials,
  ProviderName,
} from "../_shared/providers/index.ts";

// =============================================================================
// MAIN HANDLER
// =============================================================================

Deno.serve(async (req) => {
  // CORS - usar helper
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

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

    // Valida telefone
    if (!incoming.from.phone || incoming.from.phone.length < 10) {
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
      contactPhone: incoming.from.phone,
    };

    logger.info("Integration loaded", logCtx);

    // Busca ou cria contato
    const contact = await getOrCreateContact(
      integration.business_id,
      incoming.from.phone,
      incoming.from.name || incoming.from.phone, // Fallback para phone se nome ausente
      incoming.from.email,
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
      contact.phone,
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
 * Ativa typing indicator de forma unificada para todos os providers.
 * Para UAZApi usa a função existente com Redis debounce.
 * Para outros providers usa setPresence direto (fire-and-forget).
 */
function activateTyping(
  provider: ProviderName,
  credentials: Record<string, unknown>,
  contactId: string,
  phone: string,
): void {
  // Valida que credentials tem URL
  if (!credentials?.url || typeof credentials.url !== "string") {
    return;
  }

  // Monta credentials no formato do provider
  const providerCredentials = buildProviderCredentials(provider, credentials);
  if (!providerCredentials) return;

  // UAZApi tem implementação específica com Redis debounce
  if (provider === "uazapi") {
    activateTypingIndicator(
      contactId,
      phone,
      { url: credentials.url as string, token: credentials.token as string },
    ).catch(() => {}); // Fire-and-forget
    return;
  }

  // Outros providers: usa setPresence direto (fire-and-forget)
  setPresence(provider, providerCredentials, phone, "composing").catch(
    () => {},
  );
}

/**
 * Constroi credentials tipadas para o provider.
 */
function buildProviderCredentials(
  provider: ProviderName,
  credentials: Record<string, unknown>,
): ProviderCredentials | null {
  const url = credentials.url as string;

  switch (provider) {
    case "uazapi":
      if (!credentials.token) return null;
      return {
        provider: "uazapi",
        url,
        token: credentials.token as string,
      };

    case "z-api":
      if (!credentials.token || !credentials.clientToken) return null;
      return {
        provider: "z-api",
        url,
        token: credentials.token as string,
        clientToken: credentials.clientToken as string,
      };

    case "evolution":
      if (!credentials.apikey || !credentials.instanceName) return null;
      return {
        provider: "evolution",
        url,
        apikey: credentials.apikey as string,
        instanceName: credentials.instanceName as string,
      };

    case "whatsapp-cloud":
      if (!credentials.accessToken || !credentials.phoneNumberId) return null;
      return {
        provider: "whatsapp-cloud",
        url,
        accessToken: credentials.accessToken as string,
        phoneNumberId: credentials.phoneNumberId as string,
        businessAccountId: (credentials.businessAccountId || "") as string,
      };

    default:
      return null;
  }
}
