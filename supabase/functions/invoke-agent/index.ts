// =============================================================================
// INVOKE-AGENT - Endpoint simplificado para acionar agent proativamente
// =============================================================================
// Abstrai a complexidade do langchain-orchestrator para invocações externas
//
// Uso:
//   POST /invoke-agent
//   { contact_id, agent_id, objective, context?, constraints? }
//
// O sistema automaticamente:
// - Busca dados do contact, agent e integration
// - Monta o payload completo
// - Invoca o orchestrator com system_invoke

import "@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import { getOrCreateDeal } from "../_shared/services/crm.service.ts";
import {
  AppError,
  createErrorResponse,
  createSuccessResponse,
  ErrorCode,
  handleCORS,
  validate,
  withRateLimit,
  z,
} from "../_shared/utils/index.ts";

// =============================================================================
// SCHEMA - Validação com Zod
// =============================================================================

const invokeAgentSchema = z.object({
  contact_id: z.string().uuid("Invalid contact_id format"),
  agent_id: z.string().uuid("Invalid agent_id format"),
  integration_id: z.string().uuid("Invalid integration_id format"),
  objective: z.string().min(1, "Objective cannot be empty"),
  context: z.record(z.unknown()).optional(),
  constraints: z.array(z.string()).optional(),
  source: z.string().default("api"),
});

type InvokeAgentRequest = z.output<typeof invokeAgentSchema>;

// =============================================================================
// TYPING INDICATOR - Mostra "digitando" para o usuário
// =============================================================================

async function setTypingIndicator(
  service: string,
  credentials: { url?: string; token?: string },
  phone: string,
  presence: "composing" | "paused",
): Promise<void> {
  try {
    if (service !== "uazapi") return;

    const { url, token } = credentials;
    if (!url || !token) return;

    const cleanNumber = phone.replace(/^\+/, "");

    await fetch(`${url}/message/presence`, {
      method: "POST",
      headers: {
        token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        number: cleanNumber,
        presence,
      }),
    });
  } catch {
    // Ignora erros de typing indicator
  }
}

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
    const rawBody = await req.json();

    // Validação com Zod
    const body = validate(rawBody, invokeAgentSchema);

    const logCtx = {
      contactId: body.contact_id,
      agentId: body.agent_id,
      data: {
        objective: body.objective.slice(0, 50),
        source: body.source,
      },
    };

    logger.info("Invoke agent request received", logCtx);

    // 1. Buscar contact
    const { data: contact, error: contactError } = await supabase
      .from("contacts")
      .select("id, name, phone, email, business_id")
      .eq("id", body.contact_id)
      .single();

    if (contactError || !contact) {
      throw new AppError(
        ErrorCode.NOT_FOUND,
        "Contact not found",
        404,
        { contactId: body.contact_id },
      );
    }

    // 2. Buscar agent
    const { data: agent, error: agentError } = await supabase
      .from("agents")
      .select(
        "id, name, business_id, message_delay, voice_enabled, voice_id, voice_settings",
      )
      .eq("id", body.agent_id)
      .eq("status", "active")
      .single();

    if (agentError || !agent) {
      throw new AppError(
        ErrorCode.NOT_FOUND,
        "Agent not found or inactive",
        404,
        { agentId: body.agent_id },
      );
    }

    // Verificar se contact e agent são do mesmo business
    if (contact.business_id !== agent.business_id) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        "Contact and agent must belong to the same business",
        400,
        {
          contactBusiness: contact.business_id,
          agentBusiness: agent.business_id,
        },
      );
    }

    const businessId = contact.business_id;

    // 3. Verificar se integration está vinculada ao agent
    const { data: agentIntegrationLink, error: agentIntegrationError } =
      await supabase
        .from("agent_integrations")
        .select("integration_id")
        .eq("agent_id", body.agent_id)
        .eq("integration_id", body.integration_id)
        .single();

    if (agentIntegrationError || !agentIntegrationLink) {
      throw new AppError(
        ErrorCode.NOT_FOUND,
        "Integration not found, not linked to this agent, or inactive",
        404,
        { integrationId: body.integration_id, agentId: body.agent_id },
      );
    }

    // 4. Buscar dados da integration
    const { data: integration, error: integrationError } = await supabase
      .from("integrations")
      .select("id, service, credentials")
      .eq("id", body.integration_id)
      .eq("business_id", businessId)
      .eq("status", "active")
      .single();

    if (integrationError || !integration) {
      throw new AppError(
        ErrorCode.NOT_FOUND,
        "Integration not found, not active, or not from this business",
        404,
        { integrationId: body.integration_id },
      );
    }

    // 5. Buscar todas as integrations (para TTS, etc)
    const { data: allIntegrations } = await supabase
      .from("integrations")
      .select("service, provider_type, credentials")
      .eq("business_id", businessId)
      .eq("status", "active");

    // 6. Garantir deal se agent tem pipeline (usa helper centralizado)
    let dealId: string | undefined;

    try {
      const deal = await getOrCreateDeal(contact.id, agent.id, businessId);
      if (deal) {
        dealId = deal.id;
        logger.info("Deal ready", {
          ...logCtx,
          data: { ...logCtx.data, dealId, dealStatus: deal.status },
        });
      }
    } catch (dealError) {
      logger.warn("Failed to get/create deal", {
        ...logCtx,
        error: dealError instanceof Error
          ? dealError.message
          : String(dealError),
      });
      // Continua sem deal - não é crítico
    }

    const elapsed = Math.round(performance.now() - start);

    logger.info("Validation passed, queuing orchestrator execution", {
      ...logCtx,
      data: {
        ...logCtx.data,
        contactName: contact.name,
        agentName: agent.name,
        integrationService: integration.service,
        dealId,
        elapsed,
      },
    });

    // 7. FIRE-AND-FORGET: Invocar orchestrator em background
    // Não aguarda resposta - retorna sucesso imediatamente
    (async () => {
      try {
        // Ativar typing indicator
        setTypingIndicator(
          integration.service,
          integration.credentials as { url?: string; token?: string },
          contact.phone,
          "composing",
        );

        // Invocar orchestrator
        const orchestratorResponse = await supabase.functions.invoke(
          "langchain-orchestrator",
          {
            body: {
              trigger: {
                type: "system_invoke",
                objective: body.objective,
                context: body.context || {},
                constraints: body.constraints || [],
                source: body.source,
              },
              contact: {
                id: contact.id,
                name: contact.name || "",
                phone: contact.phone,
                email: contact.email,
                business_id: businessId,
              },
              agent: {
                id: agent.id,
                name: agent.name,
                message_delay: agent.message_delay,
                voice_enabled: agent.voice_enabled,
                voice_id: agent.voice_id,
                voice_settings: agent.voice_settings,
              },
              deal: dealId ? { id: dealId } : undefined,
              platform: {
                service: integration.service,
                credentials: integration.credentials,
              },
              allIntegrations: allIntegrations || [],
              business_id: businessId,
              integration_id: integration.id,
            },
          },
        );

        if (orchestratorResponse.error) {
          throw orchestratorResponse.error;
        }

        const result = orchestratorResponse.data as {
          success: boolean;
          messages_sent?: number;
          session_id?: string;
          error?: string;
        };

        if (result?.success === false) {
          logger.error("Orchestrator execution failed", {
            ...logCtx,
            error: result.error,
          });
        } else {
          logger.success("Agent executed successfully", {
            ...logCtx,
            data: {
              ...logCtx.data,
              messagesSent: result.messages_sent,
              sessionId: result.session_id,
            },
          });
        }
      } catch (bgError) {
        logger.error("Background orchestrator execution error", {
          ...logCtx,
          error: bgError instanceof Error ? bgError.message : String(bgError),
        });
      }
    })();

    // 8. Retornar sucesso imediatamente (sem aguardar orchestrator)
    // Status 202 Accepted indica que a requisição foi aceita para processamento
    return createSuccessResponse(
      {
        queued: true,
        contact_id: body.contact_id,
        agent_id: body.agent_id,
      },
      elapsed,
    );
  } catch (error) {
    // Error handling tipado
    if (error instanceof AppError) {
      logger.error("Request failed", {
        data: {
          code: error.code,
          message: error.message,
          context: error.context,
        },
      });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }

    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Invoke agent failed", { error: errorMessage });

    return createErrorResponse(
      ErrorCode.PROCESSING_ERROR,
      500,
      errorMessage,
    );
  }
});
