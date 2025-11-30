// =============================================================================
// ACTIVATE SCHEDULED JOURNEYS - Ativa journeys agendadas
// =============================================================================
// Executado via Supabase Cron Job a cada 1 minuto
// Busca contact_journeys com status="scheduled" e scheduled_start_date <= NOW
// Ativa a journey criando os scheduled_actions

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import { calculateScheduledTime } from "../_shared/journey-helper.ts";

interface JourneyStep {
  id: string;
  step: number;
  action_type: string;
  action_config: Record<string, unknown>;
  day: number;
  time: string;
  timezone: string;
  integration_id?: string;
  // Campos para orchestrator (tudo passa pelo LLM)
  objective?: string;
  context?: Record<string, unknown>;
  constraints?: string[];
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

    logger.info("Starting scheduled journeys activation");

    // 1. Buscar journeys prontas para ativar
    const { data: scheduledJourneys, error: fetchError } = await supabase
      .from("contact_journeys")
      .select(`
        *,
        agent_journeys(id, name)
      `)
      .eq("status", "scheduled")
      .lte("scheduled_start_date", new Date().toISOString())
      .order("scheduled_start_date", { ascending: true })
      .limit(50);

    if (fetchError) throw fetchError;

    if (!scheduledJourneys || scheduledJourneys.length === 0) {
      logger.info("No scheduled journeys to activate");
      return new Response(
        JSON.stringify({
          success: true,
          activated: 0,
          message: "No journeys ready to activate",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    logger.info(`Found ${scheduledJourneys.length} journeys to activate`);

    const results = {
      success: 0,
      failed: 0,
    };

    // 2. Processar cada journey agendada
    for (const contactJourney of scheduledJourneys) {
      const logCtx = {
        contactId: contactJourney.contact_id,
        data: {
          contactJourneyId: contactJourney.id,
          journeyId: contactJourney.journey_id,
          journeyName: contactJourney.agent_journeys?.name,
        },
      };

      try {
        logger.info("Activating scheduled journey", logCtx);

        // 2.1. Buscar steps da journey
        const { data: steps, error: stepsError } = await supabase
          .from("agent_journey_steps")
          .select("*")
          .eq("journey_id", contactJourney.journey_id)
          .order("step", { ascending: true });

        const typedSteps = steps as JourneyStep[] | null;

        if (stepsError || !typedSteps || typedSteps.length === 0) {
          throw new Error(
            `Failed to load journey steps: ${
              stepsError?.message || "No steps found"
            }`,
          );
        }

        // 2.2. Buscar deal do contato (se houver)
        const { data: deal } = await supabase
          .from("deals")
          .select("id")
          .eq("contact_id", contactJourney.contact_id)
          .eq("status", "open")
          .single();

        // 2.3. Criar scheduled_actions baseados no scheduled_start_date
        const baseDate = new Date(contactJourney.scheduled_start_date);
        const scheduledActions = typedSteps.map((step: JourneyStep) => {
          const scheduledFor = calculateScheduledTime(
            step.day,
            step.time,
            step.timezone,
            baseDate,
          );

          return {
            contact_id: contactJourney.contact_id,
            agent_id: contactJourney.agent_id,
            journey_id: contactJourney.journey_id,
            step_id: step.id,
            integration_id: step.integration_id || "",
            deal_id: deal?.id || null,
            contact_journey_id: contactJourney.id,
            type: "journey" as const,
            action_type: step.action_type,
            action_config: step.action_config,
            // Campos para orchestrator (tudo passa pelo LLM)
            objective: step.objective || null,
            context: step.context || {},
            constraints: step.constraints || null,
            trigger_source: "journey",
            status: "pending" as const,
            scheduled_for: scheduledFor,
            retry_count: 0,
          };
        });

        const { error: actionsError } = await supabase
          .from("scheduled_actions")
          .insert(scheduledActions);

        if (actionsError) throw actionsError;

        // 2.4. Atualizar contact_journey para "active"
        const { error: updateError } = await supabase
          .from("contact_journeys")
          .update({
            status: "active",
            updated_at: new Date().toISOString(),
          })
          .eq("id", contactJourney.id);

        if (updateError) throw updateError;

        logger.success("Journey activated successfully", {
          ...logCtx,
          data: {
            ...logCtx.data,
            actionsCreated: scheduledActions.length,
          },
        });

        results.success++;
      } catch (error) {
        const errorMessage = error instanceof Error
          ? error.message
          : String(error);

        logger.error("Failed to activate journey", {
          ...logCtx,
          error: errorMessage,
        });

        // Marcar journey como failed
        await supabase
          .from("contact_journeys")
          .update({
            status: "cancelled",
            cancelled_at: new Date().toISOString(),
            metadata: {
              activation_error: errorMessage,
              failed_at: new Date().toISOString(),
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", contactJourney.id);

        results.failed++;
      }
    }

    const elapsed = Math.round(performance.now() - startTime);

    logger.success("Scheduled journeys activation complete", {
      data: {
        ...results,
        total: scheduledJourneys.length,
        elapsed,
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        activated: results.success,
        failed: results.failed,
        total: scheduledJourneys.length,
        elapsed_ms: elapsed,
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

    logger.error("Scheduled journeys activation failed", {
      error: errorMessage,
      data: { elapsed },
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
