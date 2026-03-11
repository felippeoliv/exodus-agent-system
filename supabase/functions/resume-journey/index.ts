// =============================================================================
// TOOL: resume-journey - Retoma journey pausada a partir do step atual
// =============================================================================

import "@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import { handleCORS } from "../_shared/utils/cors.ts";
import { validateRequired } from "../_shared/utils/validation.ts";
import {
  createErrorResponse,
  createSuccessResponse,
} from "../_shared/utils/response.ts";
import {
  AppError,
  ErrorCode,
  isAppError,
} from "../_shared/utils/error-handler.ts";
import { calculateAllStepsSchedule } from "../_shared/services/journey.service.ts";
import type { AgentJourneyStep, ScheduleMode } from "../_shared/types/index.ts";

interface ResumeJourneyRequest {
  contact_journey_id: string;
}

interface JourneyStepFromDB {
  id: string;
  step: number;
  schedule_mode?: ScheduleMode;
  delay_minutes?: number;
  day?: number | null;
  time?: string | null;
  timezone?: string;
  integration_id?: string;
  objective: string;
  context?: Record<string, unknown>;
  constraints?: string[];
}

Deno.serve(async (req) => {
  // 1. CORS
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  const start = performance.now();

  try {
    // 2. Parse e validacao
    const body: ResumeJourneyRequest = await req.json();
    validateRequired(
      body as unknown as Record<string, unknown>,
      ["contact_journey_id"],
    );

    const logCtx = {
      data: {
        contactJourneyId: body.contact_journey_id,
      },
    };

    logger.info("Resuming journey", logCtx);

    // 3. Buscar contact_journey com journey e steps
    const { data: contactJourney, error: journeyError } = await supabase
      .from("contact_journeys")
      .select(`
        *,
        agent_journeys(
          id,
          name,
          status
        )
      `)
      .eq("id", body.contact_journey_id)
      .single();

    if (journeyError || !contactJourney) {
      throw new AppError(
        ErrorCode.NOT_FOUND,
        "Contact journey not found",
        404,
        { contactJourneyId: body.contact_journey_id },
      );
    }

    // 4. Validar status atual
    if (contactJourney.status !== "paused") {
      throw new AppError(
        ErrorCode.CONFLICT,
        `Cannot resume journey with status '${contactJourney.status}'. Only paused journeys can be resumed.`,
        409,
        { currentStatus: contactJourney.status },
      );
    }

    // 5. Verificar se a journey ainda está ativa
    if (contactJourney.agent_journeys?.status !== "active") {
      throw new AppError(
        ErrorCode.CONFLICT,
        `Journey is ${contactJourney.agent_journeys?.status}, cannot resume`,
        409,
        { journeyStatus: contactJourney.agent_journeys?.status },
      );
    }

    // 6. Buscar steps restantes (a partir do current_step)
    const { data: remainingSteps, error: stepsError } = await supabase
      .from("agent_journey_steps")
      .select("*")
      .eq("journey_id", contactJourney.journey_id)
      .gte("step", contactJourney.current_step + 1) // Steps após o atual
      .order("step", { ascending: true });

    if (stepsError) {
      throw new AppError(
        ErrorCode.DATABASE_ERROR,
        "Failed to fetch journey steps",
        500,
        { error: stepsError.message },
      );
    }

    const typedSteps = remainingSteps as JourneyStepFromDB[] | null;

    // Se não há mais steps, marcar como completed
    if (!typedSteps || typedSteps.length === 0) {
      const now = new Date().toISOString();

      await supabase
        .from("contact_journeys")
        .update({
          status: "completed",
          completed_at: now,
          updated_at: now,
          metadata: {
            ...contactJourney.metadata,
            completed_reason: "No remaining steps on resume",
          },
        })
        .eq("id", body.contact_journey_id);

      const elapsed = Math.round(performance.now() - start);

      return createSuccessResponse(
        {
          contact_journey_id: body.contact_journey_id,
          journey_name: contactJourney.agent_journeys?.name || "Unknown",
          status: "completed",
          message: "Journey completed (no remaining steps)",
        },
        elapsed,
      );
    }

    // 7. Buscar deal do contato (se houver)
    const { data: deal } = await supabase
      .from("deals")
      .select("id")
      .eq("contact_id", contactJourney.contact_id)
      .eq("status", "open")
      .single();

    // 8. Calcular novos scheduled_for a partir de AGORA
    const baseDate = new Date();

    const stepsForCalc: AgentJourneyStep[] = typedSteps.map((step) => ({
      id: step.id,
      journey_id: contactJourney.journey_id,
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
      created_at: "",
    }));

    const scheduleResults = calculateAllStepsSchedule(stepsForCalc, baseDate);

    // 9. Criar novas scheduled_actions
    const scheduledActions = typedSteps.map(
      (step: JourneyStepFromDB, index: number) => {
        const scheduleResult = scheduleResults[index];

        return {
          contact_id: contactJourney.contact_id,
          agent_id: contactJourney.agent_id,
          journey_id: contactJourney.journey_id,
          step_id: step.id,
          integration_id: step.integration_id || "",
          deal_id: deal?.id || null,
          contact_journey_id: contactJourney.id,
          type: "journey" as const,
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

    if (actionsError) {
      throw new AppError(
        ErrorCode.DATABASE_ERROR,
        "Failed to create scheduled actions",
        500,
        { error: actionsError.message },
      );
    }

    // 10. Atualizar contact_journey para active
    const now = new Date().toISOString();

    const { error: updateError } = await supabase
      .from("contact_journeys")
      .update({
        status: "active",
        paused_at: null,
        updated_at: now,
        metadata: {
          ...contactJourney.metadata,
          resumed_at: now,
          resumed_from_step: contactJourney.current_step,
          // Limpar dados de pausa
          pause_reason: undefined,
          paused_by: undefined,
          paused_actions: undefined,
        },
      })
      .eq("id", body.contact_journey_id);

    if (updateError) {
      throw new AppError(
        ErrorCode.DATABASE_ERROR,
        "Failed to update journey status",
        500,
        { error: updateError.message },
      );
    }

    // Contar steps imediatos vs agendados
    const immediateCount = scheduleResults.filter((r) => r.isImmediate).length;

    logger.success("Journey resumed successfully", {
      data: {
        ...logCtx.data,
        rescheduledCount: insertedActions?.length || 0,
        immediateCount,
      },
    });

    const elapsed = Math.round(performance.now() - start);

    // Formatar resposta
    const stepsSummary = typedSteps.map(
      (step: JourneyStepFromDB, index: number) => {
        const scheduleResult = scheduleResults[index];
        return {
          step: step.step,
          objective: step.objective,
          scheduled_for: scheduleResult.scheduledFor,
          is_immediate: scheduleResult.isImmediate,
        };
      },
    );

    return createSuccessResponse(
      {
        contact_journey_id: body.contact_journey_id,
        journey_name: contactJourney.agent_journeys?.name || "Unknown",
        status: "active",
        rescheduled_actions_count: insertedActions?.length || 0,
        immediate_steps: immediateCount,
        steps_summary: stepsSummary,
        message:
          `Journey resumed with ${
            insertedActions?.length || 0
          } actions rescheduled` +
          (immediateCount > 0 ? ` (${immediateCount} immediate)` : ""),
      },
      elapsed,
    );
  } catch (error) {
    if (isAppError(error)) {
      logger.error("Failed to resume journey", {
        data: {
          code: error.code,
          message: error.message,
          context: error.context,
        },
      });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }

    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Unexpected error resuming journey", { error: errorMessage });

    return createErrorResponse(
      ErrorCode.PROCESSING_ERROR,
      500,
      errorMessage,
    );
  }
});
