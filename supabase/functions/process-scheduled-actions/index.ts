// =============================================================================
// PROCESS SCHEDULED ACTIONS - Motor do sistema de journeys
// =============================================================================
// Executado via Supabase Cron Job a cada 1 minuto
// Busca scheduled_actions prontas para executar e invoca o orchestrator
//
// ARQUITETURA: Tudo passa pelo langchain-orchestrator via system_invoke
// O orchestrator recebe objective + context + constraints e decide a ação
// A sessão é criada automaticamente pelo orchestrator se necessário

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";

const MAX_ACTIONS_PER_RUN = 100;
const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [5000, 15000, 60000]; // 5s, 15s, 1min
const RATE_LIMIT_RETRY_DELAY_MS = 120_000; // 2min for 429 errors

/**
 * Detect errors that should not be retried (corrupted checkpoint / invalid tool results).
 * The orchestrator now self-heals these (cleans checkpoint and retries internally),
 * so if the error still surfaces here, retrying won't help.
 */
function isCorruptedCheckpointError(msg: string): boolean {
  return (
    (msg.includes("tool_use") && msg.includes("tool_result")) ||
    msg.includes("INVALID_TOOL_RESULTS")
  );
}

/** Detect rate limit errors (429) that need longer backoff */
function isRateLimitError(msg: string): boolean {
  return msg.includes("rate_limit") || msg.includes("429") ||
    msg.includes("Rate limit");
}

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

    // 1. Atomically claim actions (pending → processing) to prevent duplicates.
    // This also filters out actions whose contact_journey is not active.
    const { data: claimedIds, error: claimError } = await supabase
      .rpc("claim_scheduled_actions", { max_actions: MAX_ACTIONS_PER_RUN });

    if (claimError) throw claimError;

    if (!claimedIds || claimedIds.length === 0) {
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

    // 2. Fetch full action data for claimed IDs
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
        objective,
        context,
        constraints,
        trigger_source,
        status,
        scheduled_for,
        retry_count,
        contacts(id, name, phone, email, business_id)
      `)
      .in("id", claimedIds);

    if (fetchError) throw fetchError;

    if (!actions || actions.length === 0) {
      logger.warn("Claimed actions but fetch returned empty");
      return new Response(
        JSON.stringify({
          success: true,
          processed: 0,
          message: "No actions after fetch",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    logger.info(`Claimed ${actions.length} actions to process`);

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
          objective: action.objective?.slice(0, 30),
        },
      };

      // Extract contact from joined relation
      const contact = Array.isArray(action.contacts)
        ? action.contacts[0]
        : action.contacts;

      try {
        logger.info("Processing scheduled action", logCtx);

        // =====================================================================
        // ORCHESTRATOR INVOCATION (tudo passa pelo orchestrator)
        // =====================================================================
        const objective = action.objective ||
          "Interaja com o contato de forma contextualizada.";
        const actionContext = action.context || {};
        const constraints = action.constraints;

        const businessId = contact?.business_id;

        logger.info("Invoking orchestrator", {
          ...logCtx,
          data: {
            ...logCtx.data,
            objective: objective.slice(0, 50),
            source: action.trigger_source || "journey",
          },
        });

        // Get integration credentials
        const { data: integration } = await supabase
          .from("integrations")
          .select("service, credentials")
          .eq("id", action.integration_id)
          .single();

        // Get agent details (full)
        const { data: agentDetails } = await supabase
          .from("agents")
          .select(
            "id, name, message_delay, voice_enabled, voice_id, voice_settings",
          )
          .eq("id", action.agent_id)
          .single();

        // Buscar sessão ativa existente para reutilizar
        // Um contato = uma sessão ativa (global, sem filtro de agent/integration)
        const { data: existingSessions } = await supabase
          .from("sessions")
          .select("id, status")
          .eq("contact_id", action.contact_id)
          .eq("status", "active")
          .order("started_at", { ascending: false })
          .limit(1);

        const activeSession = existingSessions?.[0] ?? null;

        // Invocar orchestrator - passa session se existir, senão orchestrator cria
        const orchestratorResponse = await supabase.functions.invoke(
          "langchain-orchestrator",
          {
            body: {
              trigger: {
                type: "system_invoke",
                objective,
                context: actionContext,
                constraints,
                source: action.trigger_source || "journey",
                journey_id: action.journey_id,
                step_id: action.step_id,
                contact_journey_id: action.contact_journey_id,
              },
              contact: {
                id: action.contact_id,
                name: contact?.name || "",
                phone: contact?.phone || "",
                email: contact?.email,
                business_id: businessId,
              },
              agent: agentDetails || { id: action.agent_id, name: "Unknown" },
              session: activeSession
                ? { id: activeSession.id, status: activeSession.status }
                : undefined,
              platform: {
                service: integration?.service || "uazapi",
                credentials: integration?.credentials || {},
              },
              business_id: businessId,
              integration_id: action.integration_id,
            },
          },
        );

        if (orchestratorResponse.error) {
          // Extract error body from FunctionsHttpError
          let detail = String(orchestratorResponse.error);
          try {
            const errContext =
              (orchestratorResponse.error as { context?: Response })?.context;
            if (errContext?.json) {
              const errBody = await errContext.json();
              detail = errBody?.error || errBody?.message ||
                JSON.stringify(errBody);
            }
          } catch {
            // Fall back to data if context parsing fails
            const errData = orchestratorResponse.data as {
              error?: string;
            } | null;
            if (errData?.error) detail = errData.error;
          }
          throw new Error(`Orchestrator: ${detail}`);
        }

        const toolData = orchestratorResponse.data as {
          success: boolean;
          error?: string;
        };

        // Verificar sucesso
        if (toolData?.success === false) {
          throw new Error(
            toolData.error || "Orchestrator returned success=false",
          );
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
          const { data: newStep, error: stepError } = await supabase
            .rpc("increment_step", {
              p_journey_id: action.contact_journey_id,
            });

          if (stepError) {
            logger.warn("Failed to increment journey step", {
              ...logCtx,
              error: stepError.message,
            });
          } else {
            logger.info("Journey step incremented", {
              ...logCtx,
              data: { ...logCtx.data, newStep },
            });
          }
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

        // Lógica de retry com tratamento especial por tipo de erro
        const currentRetry = action.retry_count;

        if (isCorruptedCheckpointError(errorMessage)) {
          // Corrupted checkpoint — orchestrator tried self-heal but still failed.
          // Retrying won't help. Mark as failed immediately (dead letter).
          await supabase
            .from("scheduled_actions")
            .update({
              status: "failed",
              error_message:
                `Corrupted checkpoint (unrecoverable): ${errorMessage}`,
              updated_at: new Date().toISOString(),
            })
            .eq("id", action.id);

          logger.error("Action failed: corrupted checkpoint (no retry)", {
            ...logCtx,
            data: { ...logCtx.data, errorType: "corrupted_checkpoint" },
          });
          results.failed++;
        } else if (currentRetry < MAX_RETRIES) {
          // Retryable error — use longer backoff for rate limits
          const retryDelay = isRateLimitError(errorMessage)
            ? RATE_LIMIT_RETRY_DELAY_MS
            : (RETRY_DELAYS_MS[currentRetry] ||
              RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]);
          const nextRetryTime = new Date(Date.now() + retryDelay).toISOString();

          await supabase
            .from("scheduled_actions")
            .update({
              status: "pending",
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
              isRateLimit: isRateLimitError(errorMessage),
            },
          });
          results.retrying++;
        } else {
          // Max retries exceeded — mark as failed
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
        elapsed_ms: elapsed,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
