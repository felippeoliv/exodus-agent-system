// =============================================================================
// TOOL: start-journey - Coloca contato em uma journey e agenda todos os steps
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import { calculateAllStepsSchedule } from "../_shared/services/journey.service.ts";
import type { AgentJourneyStep, ScheduleMode } from "../_shared/types/index.ts";

interface StartJourneyRequest {
  contact_id: string;
  journey_id: string;
  agent_id: string;
  business_id: string;
  integration_id?: string; // Falls back to agent's default integration
  scheduled_start_date?: string; // ISO timestamp para agendar início
}

// Tipo para os steps vindos do banco (com novos campos opcionais)
interface JourneyStepFromDB {
  id: string;
  step: number;
  // Novos campos de agendamento
  schedule_mode?: ScheduleMode;
  delay_minutes?: number;
  // Campos legados (para retrocompatibilidade)
  day?: number | null;
  time?: string | null;
  timezone?: string;
  integration_id?: string;
  // Campos para orchestrator (tudo passa pelo LLM)
  objective: string;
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

    // 2. Verificar se contato já está em QUALQUER journey ativa/agendada
    // Regra: um contato só pode ter uma journey ativa por vez
    const { data: existingJourneys } = await supabase
      .from("contact_journeys")
      .select("id, status, journey_id, agent_journeys!inner(name)")
      .eq("contact_id", body.contact_id)
      .in("status", ["scheduled", "active", "paused"])
      .limit(1);

    const existingJourney = existingJourneys?.[0];

    if (existingJourney) {
      const journeyName =
        (existingJourney.agent_journeys as { name?: string })?.name ||
        existingJourney.journey_id;
      return new Response(
        JSON.stringify({
          success: false,
          error:
            `Contact already in a journey: "${journeyName}" (status: ${existingJourney.status}). Cancel it first.`,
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

    const typedSteps = steps as JourneyStepFromDB[] | null;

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

    // 5. Resolver integration_id (step > request > agent default)
    let defaultIntegrationId = body.integration_id || null;
    if (!defaultIntegrationId) {
      const { data: agentInt } = await supabase
        .from("agent_integrations")
        .select("integration_id")
        .eq("agent_id", body.agent_id)
        .limit(1)
        .single();
      defaultIntegrationId = agentInt?.integration_id || null;
    }

    if (!defaultIntegrationId) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            "No integration found. Provide integration_id or link agent to an integration.",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // 6. Criar contact_journey (agendada ou ativa)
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

    // 7. Se ativa, criar scheduled_actions para cada step
    const baseDate = new Date();

    // Converter steps do banco para o formato esperado por calculateAllStepsSchedule
    const stepsForCalc: AgentJourneyStep[] = typedSteps.map((step) => ({
      id: step.id,
      journey_id: body.journey_id,
      step: step.step,
      schedule_mode: step.schedule_mode || "absolute",
      day: step.day,
      time: step.time,
      timezone: step.timezone || "America/Sao_Paulo",
      delay_minutes: step.delay_minutes || 0,
      objective: step.objective,
      context: step.context,
      constraints: step.constraints,
      integration_id: step.integration_id,
      created_at: "", // Não usado no cálculo
    }));

    // Calcular scheduled_for para todos os steps de uma vez
    // Isso lida com todos os schedule_modes: absolute, immediate, relative_previous, relative_start
    const scheduleResults = calculateAllStepsSchedule(stepsForCalc, baseDate);

    const scheduledActions = typedSteps.map(
      (step: JourneyStepFromDB, index: number) => {
        const scheduleResult = scheduleResults[index];

        return {
          contact_id: body.contact_id,
          agent_id: body.agent_id,
          journey_id: body.journey_id,
          step_id: step.id,
          integration_id: step.integration_id || defaultIntegrationId,
          deal_id: deal?.id || null,
          contact_journey_id: contactJourney.id,
          type: "journey" as const,
          // Campos para orchestrator (tudo passa pelo LLM)
          objective: step.objective,
          context: step.context || {},
          constraints: step.constraints || null,
          trigger_source: "journey",
          status: "pending" as const,
          scheduled_for: scheduleResult.scheduledFor,
          retry_count: 0,
        };
      },
    );

    const { data: insertedActions, error: actionsError } = await supabase
      .from("scheduled_actions")
      .insert(scheduledActions)
      .select();

    if (actionsError) throw actionsError;

    // Contar steps imediatos vs agendados
    const immediateCount = scheduleResults.filter((r) => r.isImmediate).length;
    const scheduledCount = scheduleResults.length - immediateCount;

    logger.success("Scheduled actions created", {
      ...logCtx,
      data: {
        actionsCount: insertedActions.length,
        immediateCount,
        scheduledCount,
      },
    });

    const elapsed = Math.round(performance.now() - start);

    // Formatar resposta com resumo dos steps agendados
    const stepsSummary = typedSteps.map(
      (step: JourneyStepFromDB, index: number) => {
        const scheduleResult = scheduleResults[index];
        return {
          step: step.step,
          objective: step.objective,
          scheduled_for: scheduleResult.scheduledFor,
          schedule_mode: step.schedule_mode || "absolute",
          is_immediate: scheduleResult.isImmediate,
          // Incluir campos específicos do modo
          ...(step.schedule_mode === "absolute" && {
            day: step.day,
            time: step.time,
          }),
          ...((step.schedule_mode === "relative_previous" ||
            step.schedule_mode === "relative_start") && {
            delay_minutes: step.delay_minutes,
          }),
        };
      },
    );

    return new Response(
      JSON.stringify({
        success: true,
        contact_journey_id: contactJourney.id,
        journey_name: journey.name,
        steps_scheduled: insertedActions.length,
        immediate_steps: immediateCount,
        steps_summary: stepsSummary,
        message:
          `Journey "${journey.name}" iniciada com ${insertedActions.length} ações agendadas` +
          (immediateCount > 0 ? ` (${immediateCount} imediatas)` : ""),
        elapsed_ms: elapsed,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error
      ? error.message
      : (typeof error === "object" && error !== null && "message" in error)
      ? String((error as Record<string, unknown>).message)
      : JSON.stringify(error);
    logger.error("Failed to start journey", { error: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
