// =============================================================================
// PROCESS SCHEDULED ACTIONS - Motor do sistema de journeys
// =============================================================================
// Executado via Supabase Cron Job a cada 1 minuto
// Busca scheduled_actions prontas para executar e chama as tools correspondentes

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
        *,
        contacts(id, name, phone, email, metadata),
        agents(id, name),
        deals(id, title, value, status, metadata),
        agent_journeys(id, name),
        sessions:contact_id(id, metadata)
      `)
      .eq("status", "waiting")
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

      try {
        logger.info("Processing scheduled action", logCtx);

        // Construir contexto de variáveis
        const context = buildVariableContext({
          contact: action.contacts ||
            { id: action.contact_id, phone: "", metadata: {} },
          agent: action.agents || { id: action.agent_id, name: "Unknown" },
          business: {
            id: (action.contacts as { business_id?: string } | null)
              ?.business_id || "",
            name: "",
          },
          deal: action.deals || null,
          journey: action.agent_journeys
            ? { id: action.agent_journeys.id, name: action.agent_journeys.name }
            : null,
          session: null, // Journeys não têm session ativa
        });

        // Resolver variáveis em action_config
        const resolvedConfig = resolveObjectVariables(
          action.action_config,
          context,
        );

        logger.info("Calling tool", {
          ...logCtx,
          data: {
            ...logCtx.data,
            tool: action.action_type,
          },
        });

        // Chamar tool correspondente
        const toolResponse = await supabase.functions.invoke(
          action.action_type,
          {
            body: {
              ...resolvedConfig,
              // Garantir campos essenciais
              contact_id: action.contact_id,
              agent_id: action.agent_id,
              business_id: (action.contacts as { business_id?: string } | null)
                ?.business_id,
              integration_id: action.integration_id,
            },
          },
        );

        if (toolResponse.error) throw toolResponse.error;

        const toolData = toolResponse.data;

        // Verificar sucesso
        if (toolData?.success === false) {
          throw new Error(toolData.error || "Tool returned success=false");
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
