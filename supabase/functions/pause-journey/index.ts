// =============================================================================
// TOOL: pause-journey - Pausa journey temporariamente (pode ser retomada)
// =============================================================================

import "@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import { handleCORS } from "../_shared/utils/cors.ts";
import {
  createErrorResponse,
  createSuccessResponse,
} from "../_shared/utils/response.ts";
import {
  AppError,
  ErrorCode,
  isAppError,
} from "../_shared/utils/error-handler.ts";

interface PauseJourneyRequest {
  contact_journey_id?: string;
  contact_id?: string;
  agent_id?: string;
  reason?: string;
}

interface PausedActionInfo {
  id: string;
  step_id: string;
  scheduled_for: string;
  objective: string;
}

Deno.serve(async (req) => {
  // 1. CORS
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  const start = performance.now();

  try {
    // 2. Parse e validacao
    const body: PauseJourneyRequest = await req.json();

    // Precisa de contact_journey_id OU (contact_id + agent_id)
    if (!body.contact_journey_id && (!body.contact_id || !body.agent_id)) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        "Missing required fields: contact_journey_id OR (contact_id + agent_id)",
        400,
      );
    }

    let contactJourneyId = body.contact_journey_id;

    // 3. Se não tem contact_journey_id, busca a journey ativa do contato
    if (!contactJourneyId && body.contact_id && body.agent_id) {
      const { data: activeJourney, error: searchError } = await supabase
        .from("contact_journeys")
        .select("id")
        .eq("contact_id", body.contact_id)
        .eq("agent_id", body.agent_id)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (searchError || !activeJourney) {
        throw new AppError(
          ErrorCode.NOT_FOUND,
          "No active journey found for this contact",
          404,
          { contactId: body.contact_id, agentId: body.agent_id },
        );
      }

      contactJourneyId = activeJourney.id;
    }

    const logCtx = {
      data: {
        contactJourneyId,
        reason: body.reason,
      },
    };

    logger.info("Pausing journey", logCtx);

    // 4. Buscar contact_journey
    const { data: contactJourney, error: journeyError } = await supabase
      .from("contact_journeys")
      .select("*, agent_journeys(name)")
      .eq("id", contactJourneyId)
      .single();

    if (journeyError || !contactJourney) {
      throw new AppError(
        ErrorCode.NOT_FOUND,
        "Contact journey not found",
        404,
        { contactJourneyId },
      );
    }

    // 5. Validar status atual
    if (contactJourney.status === "paused") {
      throw new AppError(
        ErrorCode.CONFLICT,
        "Journey is already paused",
        409,
        { currentStatus: contactJourney.status },
      );
    }

    if (contactJourney.status === "cancelled") {
      throw new AppError(
        ErrorCode.CONFLICT,
        "Cannot pause a cancelled journey",
        409,
        { currentStatus: contactJourney.status },
      );
    }

    if (contactJourney.status === "completed") {
      throw new AppError(
        ErrorCode.CONFLICT,
        "Cannot pause a completed journey",
        409,
        { currentStatus: contactJourney.status },
      );
    }

    const now = new Date().toISOString();

    // 6. Buscar acoes pendentes ANTES de pausar (para guardar no metadata)
    const { data: pendingActions, error: actionsQueryError } = await supabase
      .from("scheduled_actions")
      .select("id, step_id, scheduled_for, objective")
      .eq("contact_journey_id", contactJourneyId)
      .eq("status", "pending")
      .order("scheduled_for", { ascending: true });

    if (actionsQueryError) {
      throw new AppError(
        ErrorCode.DATABASE_ERROR,
        "Failed to fetch pending actions",
        500,
        { error: actionsQueryError.message },
      );
    }

    // 7. Guardar info das acoes pausadas no metadata (para resume)
    const pausedActionsInfo: PausedActionInfo[] = (pendingActions || []).map(
      (action) => ({
        id: action.id,
        step_id: action.step_id,
        scheduled_for: action.scheduled_for,
        objective: action.objective,
      }),
    );

    // 8. Atualizar contact_journey para paused
    const { error: updateJourneyError } = await supabase
      .from("contact_journeys")
      .update({
        status: "paused",
        paused_at: now,
        updated_at: now,
        metadata: {
          ...contactJourney.metadata,
          pause_reason: body.reason || "No reason provided",
          paused_by: "api",
          paused_actions: pausedActionsInfo,
          previous_status: contactJourney.status,
        },
      })
      .eq("id", contactJourneyId);

    if (updateJourneyError) {
      throw new AppError(
        ErrorCode.DATABASE_ERROR,
        "Failed to update journey status",
        500,
        { error: updateJourneyError.message },
      );
    }

    logger.info("Contact journey marked as paused", logCtx);

    // 9. Pausar scheduled_actions pendentes (marcar como cancelled com motivo)
    const { data: pausedActions, error: actionsError } = await supabase
      .from("scheduled_actions")
      .update({
        status: "cancelled",
        updated_at: now,
        error_message: `Paused: ${body.reason || "No reason provided"}`,
      })
      .eq("contact_journey_id", contactJourneyId)
      .eq("status", "pending")
      .select("id");

    if (actionsError) {
      throw new AppError(
        ErrorCode.DATABASE_ERROR,
        "Failed to pause scheduled actions",
        500,
        { error: actionsError.message },
      );
    }

    const pausedCount = pausedActions?.length || 0;

    logger.success("Journey paused successfully", {
      ...logCtx,
      data: {
        ...logCtx.data,
        pausedActionsCount: pausedCount,
      },
    });

    const elapsed = Math.round(performance.now() - start);

    return createSuccessResponse(
      {
        contact_journey_id: contactJourneyId,
        journey_name: contactJourney.agent_journeys?.name || "Unknown",
        paused_actions_count: pausedCount,
        can_resume: true,
        message: `Journey paused (${pausedCount} pending actions suspended)`,
      },
      elapsed,
    );
  } catch (error) {
    if (isAppError(error)) {
      logger.error("Failed to pause journey", {
        data: {
          code: error.code,
          message: error.message,
          context: error.context,
        },
      });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }

    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Unexpected error pausing journey", { error: errorMessage });

    return createErrorResponse(
      ErrorCode.PROCESSING_ERROR,
      500,
      errorMessage,
    );
  }
});
