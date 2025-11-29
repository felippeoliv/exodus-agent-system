// =============================================================================
// PROCESS SCHEDULED ACTIONS - Motor do sistema de journeys
// =============================================================================
// Executado via Supabase Cron Job a cada 1 minuto
// Busca scheduled_actions prontas para executar e chama as tools correspondentes
//
// ACTION TYPES:
// - agent_objective: Invoca orchestrator com system_invoke (LLM decide ação)
// - message_static: Envia mensagem pré-definida diretamente
// - add_tag, send_media, etc: Chama tool específica

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import {
  buildVariableContext,
  resolveObjectVariables,
} from "../_shared/journey-helper.ts";
import type {
  JourneyActionType as _JourneyActionType,
  ScheduledAction as _ScheduledAction,
} from "@/types";

const MAX_ACTIONS_PER_RUN = 100;
const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [5000, 15000, 60000]; // 5s, 15s, 1min

// Action types that should invoke the orchestrator with system_invoke
const ORCHESTRATOR_ACTION_TYPES = ["agent_objective"];

serve(async (req) => {
  const startTime = performance.now();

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

    logger.info("Starting scheduled actions processor");

    // 1. Buscar actions prontas para executar
    const { data: actions, error: fetchError } = await supabase
      .from("scheduled_actions")
      .select(`
        id,
        contact_id,
        agent_id,
        journey_id,
        step_id,
        integration_id,
        deal_id,
        contact_journey_id,
        type,
        action_type,
        action_config,
        objective,
        context,
        trigger_source,
        status,
        scheduled_for,
        retry_count,
        contacts(id, name, phone, email, metadata, business_id),
        agents(id, name, message_delay, voice_enabled),
        deals(id, status, metadata),
        agent_journeys(id, name)
      `)
      .eq("status", "pending")
      .lte("scheduled_for", new Date().toISOString())
      .order("scheduled_for", { ascending: true })
      .limit(MAX_ACTIONS_PER_RUN);

    if (fetchError) throw fetchError;

    if (!actions || actions.length === 0) {
      logger.info("No scheduled actions to process");
      return new Response(
        JSON.stringify({
          success: true,
          processed: 0,
          message: "No actions pending",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    logger.info(`Found ${actions.length} actions to process`);

    // 2. Processar cada action
    const results = {
      success: 0,
      failed: 0,
      retrying: 0,
    };

    for (const action of actions) {
      const actionStart = performance.now();
      const logCtx = {
        contactId: action.contact_id,
        data: {
          actionId: action.id,
          actionType: action.action_type,
        },
      };

      // Extract joined relations - Supabase returns single object for FK joins
      const contact = Array.isArray(action.contacts)
        ? action.contacts[0]
        : action.contacts;
      const agent = Array.isArray(action.agents)
        ? action.agents[0]
        : action.agents;
      const deal = Array.isArray(action.deals)
        ? action.deals[0]
        : action.deals;
      const journey = Array.isArray(action.agent_journeys)
        ? action.agent_journeys[0]
        : action.agent_journeys;

      try {
        logger.info("Processing scheduled action", logCtx);

        // Construir contexto de variáveis
        const context = buildVariableContext({
          contact: contact || { id: action.contact_id, phone: "", metadata: {} },
          agent: agent || { id: action.agent_id, name: "Unknown" },
          business: {
            id: contact?.business_id || "",
            name: "",
          },
          deal: deal || null,
          journey: journey ? { id: journey.id, name: journey.name } : null,
          session: null, // Journeys não têm session ativa
        });

        // Resolver variáveis em action_config
        const resolvedConfig = resolveObjectVariables(
          action.action_config,
          context,
        );

        // Determine how to execute the action
        const isOrchestratorAction = ORCHESTRATOR_ACTION_TYPES.includes(
          action.action_type,
        );

        logger.info("Executing action", {
          ...logCtx,
          data: {
            ...logCtx.data,
            actionType: action.action_type,
            isOrchestratorAction,
          },
        });

        let toolData: { success: boolean; error?: string } | null = null;

        if (isOrchestratorAction) {
          // =================================================================
          // ORCHESTRATOR INVOCATION (agent_objective)
          // =================================================================
          // Get objective and context from action
          const objective = action.objective ||
            resolvedConfig.objective ||
            "Interaja com o contato de forma contextualizada.";
          const actionContext = action.context || resolvedConfig.context || {};

          // We need to create/get a session for this interaction
          const businessId = contact?.business_id;

          // Get or create active session
          let sessionId: string;
          const { data: existingSession } = await supabase
            .from("sessions")
            .select("id")
            .eq("contact_id", action.contact_id)
            .eq("agent_id", action.agent_id)
            .eq("status", "active")
            .single();

          if (existingSession) {
            sessionId = existingSession.id;
          } else {
            // Create new session
            const { data: newSession, error: sessionError } = await supabase
              .from("sessions")
              .insert({
                business_id: businessId,
                contact_id: action.contact_id,
                agent_id: action.agent_id,
                integration_id: action.integration_id,
                status: "active",
                trigger_type: "system_invoke",
                trigger_metadata: {
                  source: "journey",
                  journey_id: action.journey_id,
                  step_id: action.step_id,
                  objective,
                },
              })
              .select("id")
              .single();

            if (sessionError) throw sessionError;
            sessionId = newSession.id;
          }

          // Get integration credentials
          const { data: integration } = await supabase
            .from("integrations")
            .select("service, credentials")
            .eq("id", action.integration_id)
            .single();

          // Get agent details
          const { data: agent } = await supabase
            .from("agents")
            .select(
              "id, name, message_delay, voice_enabled, voice_id, voice_settings",
            )
            .eq("id", action.agent_id)
            .single();

          // Call orchestrator with system_invoke trigger
          const orchestratorResponse = await supabase.functions.invoke(
            "langchain-orchestrator",
            {
              body: {
                trigger: {
                  type: "system_invoke",
                  objective,
                  context: actionContext,
                  constraints: resolvedConfig.constraints,
                  source: "journey",
                  journey_id: action.journey_id,
                  step_id: action.step_id,
                },
                contact: {
                  id: action.contact_id,
                  name: contact?.name || "",
                  phone: contact?.phone || "",
                  email: contact?.email,
                  business_id: businessId,
                },
                agent: agent || { id: action.agent_id, name: "Unknown" },
                session: {
                  id: sessionId,
                  status: "active",
                },
                platform: {
                  service: integration?.service || "uazapi",
                  credentials: integration?.credentials || {},
                },
                business_id: businessId,
                integration_id: action.integration_id,
              },
            },
          );

          if (orchestratorResponse.error) throw orchestratorResponse.error;
          toolData = orchestratorResponse.data;
        } else {
          // =================================================================
          // DIRECT TOOL INVOCATION (message_static, add_tag, etc)
          // =================================================================
          const toolResponse = await supabase.functions.invoke(
            action.action_type,
            {
              body: {
                ...resolvedConfig,
                contact_id: action.contact_id,
                agent_id: action.agent_id,
                business_id: contact?.business_id,
                integration_id: action.integration_id,
              },
            },
          );

          if (toolResponse.error) throw toolResponse.error;
          toolData = toolResponse.data;
        }

        // Verificar sucesso
        if (toolData?.success === false) {
          throw new Error(toolData.error || "Action returned success=false");
        }

        // Marcar como sent
        await supabase
          .from("scheduled_actions")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", action.id);

        // Atualizar current_step em contact_journey
        if (action.contact_journey_id) {
          await supabase
            .from("contact_journeys")
            .update({
              current_step: supabase.rpc("increment_step", {
                journey_id: action.contact_journey_id,
              }),
              updated_at: new Date().toISOString(),
            })
            .eq("id", action.contact_journey_id);
        }

        const elapsed = Math.round(performance.now() - actionStart);
        logger.success("Action executed successfully", {
          ...logCtx,
          data: {
            ...logCtx.data,
            elapsed,
          },
        });
        results.success++;
      } catch (error) {
        const elapsed = Math.round(performance.now() - actionStart);
        const errorMessage = error instanceof Error
          ? error.message
          : String(error);
        logger.error("Action execution failed", {
          ...logCtx,
          error: errorMessage,
          data: {
            ...logCtx.data,
            elapsed,
          },
        });

        // Lógica de retry
        const currentRetry = action.retry_count;

        if (currentRetry < MAX_RETRIES) {
          // Agendar retry
          const retryDelay = RETRY_DELAYS_MS[currentRetry] ||
            RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
          const nextRetryTime = new Date(Date.now() + retryDelay).toISOString();

          await supabase
            .from("scheduled_actions")
            .update({
              retry_count: currentRetry + 1,
              scheduled_for: nextRetryTime,
              error_message: errorMessage,
              updated_at: new Date().toISOString(),
            })
            .eq("id", action.id);

          logger.info("Action scheduled for retry", {
            ...logCtx,
            data: {
              ...logCtx.data,
              retry: currentRetry + 1,
              nextRetry: nextRetryTime,
            },
          });
          results.retrying++;
        } else {
          // Max retries atingido, marcar como failed
          await supabase
            .from("scheduled_actions")
            .update({
              status: "failed",
              error_message: `Max retries exceeded: ${errorMessage}`,
              updated_at: new Date().toISOString(),
            })
            .eq("id", action.id);

          logger.error("Action failed permanently", {
            ...logCtx,
            data: {
              ...logCtx.data,
              retries: MAX_RETRIES,
            },
          });
          results.failed++;
        }
      }
    }

    const totalElapsed = Math.round(performance.now() - startTime);

    logger.success("Scheduled actions processing complete", {
      data: {
        ...results,
        total: actions.length,
        elapsed: totalElapsed,
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        processed: actions.length,
        results,
        elapsed_ms: totalElapsed,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const elapsed = Math.round(performance.now() - startTime);
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    logger.error("Scheduled actions processor failed", {
      error: errorMessage,
      data: {
        elapsed,
      },
    });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
        stack: errorStack,
        elapsed_ms: elapsed,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
