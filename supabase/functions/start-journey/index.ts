// =============================================================================
// TOOL: start-journey - Coloca contato em uma journey e agenda todos os steps
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import { calculateScheduledTime } from "../_shared/journey-helper.ts";

interface StartJourneyRequest {
  contact_id: string;
  journey_id: string;
  agent_id: string;
  business_id: string;
  scheduled_start_date?: string; // ISO timestamp para agendar início
}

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

    const body: StartJourneyRequest = await req.json();

    // Validações
    if (
      !body.contact_id || !body.journey_id || !body.agent_id ||
      !body.business_id
    ) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            "Missing required fields: contact_id, journey_id, agent_id, business_id",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const logCtx = {
      contactId: body.contact_id,
      journeyId: body.journey_id,
      agentId: body.agent_id,
    };

    logger.info("Starting journey for contact", logCtx);

    // 1. Buscar journey e verificar se está ativa
    const { data: journey, error: journeyError } = await supabase
      .from("agent_journeys")
      .select("*")
      .eq("id", body.journey_id)
      .eq("agent_id", body.agent_id)
      .single();

    if (journeyError || !journey) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Journey not found or does not belong to this agent",
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    if (journey.status !== "active") {
      return new Response(
        JSON.stringify({
          success: false,
          error: `Journey is ${journey.status}, cannot start`,
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // 2. Verificar se contato já está em journey ativa/agendada
    const { data: existingJourney } = await supabase
      .from("contact_journeys")
      .select("id, status")
      .eq("contact_id", body.contact_id)
      .eq("journey_id", body.journey_id)
      .in("status", ["scheduled", "active", "paused"])
      .single();

    if (existingJourney) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            `Contact already in this journey (status: ${existingJourney.status})`,
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // 3. Buscar todos os steps da journey ordenados
    const { data: steps, error: stepsError } = await supabase
      .from("agent_journey_steps")
      .select("*")
      .eq("journey_id", body.journey_id)
      .order("step", { ascending: true });

    const typedSteps = steps as JourneyStep[] | null;

    if (stepsError) throw stepsError;

    if (!typedSteps || typedSteps.length === 0) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Journey has no steps configured",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    logger.info("Journey steps loaded", {
      ...logCtx,
      data: { stepsCount: steps.length },
    });

    // 4. Buscar deal do contato (se houver)
    const { data: deal } = await supabase
      .from("deals")
      .select("id")
      .eq("contact_id", body.contact_id)
      .eq("status", "open")
      .single();

    // 5. Criar contact_journey (agendada ou ativa)
    const isScheduled = !!body.scheduled_start_date;
    const now = new Date().toISOString();

    const { data: contactJourney, error: contactJourneyError } = await supabase
      .from("contact_journeys")
      .insert({
        contact_id: body.contact_id,
        agent_id: body.agent_id,
        journey_id: body.journey_id,
        status: isScheduled ? "scheduled" : "active",
        current_step: 0,
        scheduled_start_date: body.scheduled_start_date || null,
        started_at: isScheduled ? body.scheduled_start_date : now,
        metadata: {},
      })
      .select()
      .single();

    if (contactJourneyError) throw contactJourneyError;

    logger.info(
      `Contact journey created (${isScheduled ? "scheduled" : "active"})`,
      {
        ...logCtx,
        data: {
          contactJourneyId: contactJourney.id,
          scheduledStartDate: body.scheduled_start_date,
        },
      },
    );

    // 6. Se agendada, NÃO cria scheduled_actions ainda (será feito pelo cron)
    if (isScheduled) {
      const elapsed = Math.round(performance.now() - start);

      return new Response(
        JSON.stringify({
          success: true,
          contact_journey_id: contactJourney.id,
          journey_name: journey.name,
          status: "scheduled",
          scheduled_start_date: body.scheduled_start_date,
          steps_count: typedSteps.length,
          message: `Journey "${journey.name}" agendada para ${
            new Date(body.scheduled_start_date!).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })
          }`,
          elapsed_ms: elapsed,
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // 7. Se ativa, criar scheduled_actions para cada step (comportamento atual)
    const baseDate = new Date();
    const scheduledActions = typedSteps.map((step: JourneyStep) => {
      const scheduledFor = calculateScheduledTime(
        step.day,
        step.time,
        step.timezone,
        baseDate,
      );

      return {
        contact_id: body.contact_id,
        agent_id: body.agent_id,
        journey_id: body.journey_id,
        step_id: step.id,
        integration_id: step.integration_id || "", // Será resolvido em process-scheduled-actions se necessário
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

    const { data: insertedActions, error: actionsError } = await supabase
      .from("scheduled_actions")
      .insert(scheduledActions)
      .select();

    if (actionsError) throw actionsError;

    logger.success("Scheduled actions created", {
      ...logCtx,
      data: { actionsCount: insertedActions.length },
    });

    const elapsed = Math.round(performance.now() - start);

    // Formatar resposta com resumo dos steps agendados
    const stepsSummary = typedSteps.map((step: JourneyStep, index: number) => ({
      step: step.step,
      objective: step.objective || step.action_type, // Usar objective se disponível
      scheduled_for: scheduledActions[index].scheduled_for,
      day: step.day,
      time: step.time,
    }));

    return new Response(
      JSON.stringify({
        success: true,
        contact_journey_id: contactJourney.id,
        journey_name: journey.name,
        steps_scheduled: insertedActions.length,
        steps_summary: stepsSummary,
        message:
          `Journey "${journey.name}" iniciada com ${insertedActions.length} ações agendadas`,
        elapsed_ms: elapsed,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    logger.error("Failed to start journey", { error: errorMessage });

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
