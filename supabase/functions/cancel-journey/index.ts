// =============================================================================
// TOOL: cancel-journey - Cancela journey permanentemente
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

interface CancelJourneyRequest {
  contact_journey_id?: string;
  contact_id?: string;
  agent_id?: string;
  reason?: string;
}

Deno.serve(async (req) => {
  // 1. CORS
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  const start = performance.now();

  try {
    // 2. Parse e validacao
    const body: CancelJourneyRequest = await req.json();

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
        .in("status", ["active", "paused", "scheduled"])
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

    logger.info("Cancelling journey", logCtx);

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
    if (contactJourney.status === "cancelled") {
      throw new AppError(
        ErrorCode.CONFLICT,
        "Journey is already cancelled",
        409,
        { currentStatus: contactJourney.status },
      );
    }

    if (contactJourney.status === "completed") {
      throw new AppError(
        ErrorCode.CONFLICT,
        "Journey is already completed, cannot cancel",
        409,
        { currentStatus: contactJourney.status },
      );
    }

    // 6. Atualizar contact_journey para cancelled
    const now = new Date().toISOString();
    const { error: updateJourneyError } = await supabase
      .from("contact_journeys")
      .update({
        status: "cancelled",
        cancelled_at: now,
        updated_at: now,
        metadata: {
          ...contactJourney.metadata,
          cancel_reason: body.reason || "No reason provided",
          cancelled_by: "api",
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

    logger.info("Contact journey marked as cancelled", logCtx);

    // 7. Cancelar scheduled_actions pendentes
    const { data: cancelledActions, error: actionsError } = await supabase
      .from("scheduled_actions")
      .update({
        status: "cancelled",
        updated_at: now,
        error_message: body.reason || "Journey cancelled",
      })
      .eq("contact_journey_id", contactJourneyId)
      .eq("status", "pending")
      .select("id");

    if (actionsError) {
      throw new AppError(
        ErrorCode.DATABASE_ERROR,
        "Failed to cancel scheduled actions",
        500,
        { error: actionsError.message },
      );
    }

    const cancelledCount = cancelledActions?.length || 0;

    logger.success("Journey cancelled successfully", {
      data: {
        ...logCtx.data,
        cancelledActionsCount: cancelledCount,
      },
    });

    const elapsed = Math.round(performance.now() - start);

    return createSuccessResponse(
      {
        contact_journey_id: contactJourneyId,
        journey_name: contactJourney.agent_journeys?.name || "Unknown",
        cancelled_actions_count: cancelledCount,
        message:
          `Journey cancelled (${cancelledCount} pending actions removed)`,
      },
      elapsed,
    );
  } catch (error) {
    if (isAppError(error)) {
      logger.error("Failed to cancel journey", {
        data: {
          code: error.code,
          message: error.message,
          context: error.context,
        },
      });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }

    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Unexpected error cancelling journey", {
      error: errorMessage,
    });

    return createErrorResponse(
      ErrorCode.PROCESSING_ERROR,
      500,
      errorMessage,
    );
  }
});
