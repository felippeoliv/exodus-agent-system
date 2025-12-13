// =============================================================================
// RECEIVE-MESSAGE - Recebe webhooks das plataformas WhatsApp
// =============================================================================
// Fluxo:
// 1. Detecta plataforma (UAZApi, Z-API, Evolution)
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
import {
  detectPlatform,
  normalizeWebhook,
  validateNormalizedMessage,
} from "../_shared/webhooks/index.ts";
import { getOrCreateContact } from "../_shared/helpers/contact-helper.ts";
import {
  detectAgent,
  getOrCreateSession,
} from "../_shared/helpers/session-helper.ts";
import { getIntegrationByHash } from "../_shared/helpers/integration-helper.ts";
import { activateTypingIndicator } from "../_shared/platforms/index.ts";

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
    const headers: Record<string, string> = {};
    req.headers.forEach((value, key) => {
      headers[key] = value;
    });

    logger.info("Webhook received");

    // Detecta plataforma
    const platform = detectPlatform(body, headers);
    if (!platform) {
      logger.warn("Unknown platform");
      return createErrorResponse(
        ErrorCode.VALIDATION_ERROR,
        400,
        "Unknown platform - could not detect UAZApi, Z-API, or Evolution",
      );
    }

    // Normaliza mensagem
    const normalized = await normalizeWebhook(body, platform, headers);
    if (!normalized) {
      logger.info("Message skipped");
      return createSuccessResponse({ message: "Message skipped" });
    }

    // Valida
    if (!validateNormalizedMessage(normalized)) {
      logger.warn("Invalid message");
      return createErrorResponse(
        ErrorCode.VALIDATION_ERROR,
        400,
        "Invalid message - missing required fields or invalid format",
      );
    }

    // Ignora grupos
    if (normalized.isGroup) {
      logger.info("Group message ignored");
      return createSuccessResponse({ message: "Group message ignored" });
    }

    // Busca integracao completa
    const integration = await getIntegrationByHash(
      normalized.credentialsHash,
    );

    const logCtx: Record<string, string> = {
      businessId: integration.business_id,
      platform: platform,
      contactPhone: normalized.phone,
    };

    logger.info("Integration loaded", logCtx);

    // Busca ou cria contato
    const contact = await getOrCreateContact(
      integration.business_id,
      normalized.phone,
      normalized.name,
      normalized.email,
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
        normalized.message.text,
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
      message: normalized.message,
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
      integration_hash: normalized.credentialsHash,
      timestamp: normalized.timestamp,
      messageId: normalized.messageId,
      chatId: normalized.chatId,
      quotedMessageId: normalized.quotedMessageId,
      rawPayload: normalized.rawPayload,
      allIntegrations: [],
      conversationHistory: [],
    };

    logger.info("Invoking process-message", {
      ...logCtx,
      sessionId: session.id,
      agentId: agent.id,
    });

    // Ativa typing indicator (UAZApi only, com debounce)
    if (
      integration.service === "uazapi" &&
      integration.credentials?.url &&
      typeof integration.credentials.url === "string"
    ) {
      activateTypingIndicator(
        contact.id,
        contact.phone,
        integration.credentials as { url: string; token?: string },
      ).catch(() => {}); // Fire-and-forget
    }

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
        message_type: normalized.message.type,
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
