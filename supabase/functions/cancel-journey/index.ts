// =============================================================================
// TOOL: cancel-journey - Cancela journey permanentemente
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";

interface CancelJourneyRequest {
  contact_journey_id: string;
  reason?: string;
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

    const body: CancelJourneyRequest = await req.json();

    // Validações
    if (!body.contact_journey_id) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Missing required field: contact_journey_id",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const logCtx = {
      data: {
        contactJourneyId: body.contact_journey_id,
        reason: body.reason,
      },
    };

    logger.info("Cancelling journey", logCtx);

    // 1. Buscar contact_journey
    const { data: contactJourney, error: journeyError } = await supabase
      .from("contact_journeys")
      .select("*, agent_journeys(name)")
      .eq("id", body.contact_journey_id)
      .single();

    if (journeyError || !contactJourney) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Contact journey not found",
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Verificar se já está cancelada/completa
    if (contactJourney.status === "cancelled") {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Journey is already cancelled",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    if (contactJourney.status === "completed") {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Journey is already completed, cannot cancel",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // 2. Atualizar contact_journey para cancelled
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
          cancelled_by: "system",
        },
      })
      .eq("id", body.contact_journey_id);

    if (updateJourneyError) throw updateJourneyError;

    logger.info("Contact journey marked as cancelled", logCtx);

    // 3. Cancelar scheduled_actions pendentes
    const { data: cancelledActions, error: actionsError } = await supabase
      .from("scheduled_actions")
      .update({
        status: "cancelled",
        updated_at: now,
        error_message: body.reason || "Journey cancelled",
      })
      .eq("contact_journey_id", body.contact_journey_id)
      .eq("status", "pending")
      .select("id");

    if (actionsError) throw actionsError;

    const cancelledCount = cancelledActions?.length || 0;

    logger.success("Journey cancelled successfully", {
      ...logCtx,
      data: {
        ...logCtx.data,
        cancelledActionsCount: cancelledCount,
      },
    });

    const elapsed = Math.round(performance.now() - start);

    return new Response(
      JSON.stringify({
        success: true,
        contact_journey_id: body.contact_journey_id,
        journey_name: contactJourney.agent_journeys?.name || "Unknown",
        cancelled_actions_count: cancelledCount,
        message:
          `Journey cancelled (${cancelledCount} pending actions removed)`,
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
    logger.error("Failed to cancel journey", { error: errorMessage });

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
