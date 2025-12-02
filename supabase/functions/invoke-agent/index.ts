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

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import { getOrCreateDeal } from "../_shared/crm-helper.ts";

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

interface InvokeAgentRequest {
  contact_id: string;
  agent_id: string;
  integration_id: string; // Obrigatório - define o canal (WhatsApp, Email, etc)
  objective: string;
  context?: Record<string, unknown>;
  constraints?: string[];
  source?: string; // Origem da invocação (api, webhook, manual, etc)
}

serve(async (req) => {
  const start = performance.now();

  try {
    // CORS
    if (req.method === "OPTIONS") {
      return new Response("ok", {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers":
            "authorization, x-client-info, apikey, content-type",
        },
      });
    }

    const body: InvokeAgentRequest = await req.json();

    // Validações básicas
    if (
      !body.contact_id || !body.agent_id || !body.integration_id ||
      !body.objective
    ) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            "Missing required fields: contact_id, agent_id, integration_id, objective",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const logCtx = {
      contactId: body.contact_id,
      agentId: body.agent_id,
      data: {
        objective: body.objective.slice(0, 50),
        source: body.source || "api",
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
      logger.error("Contact not found", {
        ...logCtx,
        error: contactError?.message,
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: "Contact not found",
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" },
        },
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
      logger.error("Agent not found or inactive", {
        ...logCtx,
        error: agentError?.message,
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: "Agent not found or inactive",
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Verificar se contact e agent são do mesmo business
    if (contact.business_id !== agent.business_id) {
      logger.error("Contact and agent belong to different businesses", logCtx);
      return new Response(
        JSON.stringify({
          success: false,
          error: "Contact and agent must belong to the same business",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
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
      logger.error("Integration not linked to agent", {
        ...logCtx,
        error: agentIntegrationError?.message,
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: "Integration not found, not linked to this agent, or inactive",
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" },
        },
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
      logger.error("Integration not found or inactive", {
        ...logCtx,
        error: integrationError?.message,
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: "Integration not found, not linked to this agent, or inactive",
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" },
        },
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
                source: body.source || "api",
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
    return new Response(
      JSON.stringify({
        success: true,
        queued: true,
        elapsed_ms: elapsed,
      }),
      {
        status: 202,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;

    logger.error("Invoke agent failed", { error: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
        stack: errorStack,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
