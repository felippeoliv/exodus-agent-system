// =============================================================================
// TOOL: end-session - Encerra sessão de chat
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";

interface EndSessionRequest {
  session_id: string;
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

    const body: EndSessionRequest = await req.json();

    if (!body.session_id) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Missing required field: session_id",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    logger.info("Ending session", { sessionId: body.session_id });

    // Update session status
    const { data, error } = await supabase
      .from("sessions")
      .update({
        status: "ended",
        ended_at: new Date().toISOString(),
      })
      .eq("id", body.session_id)
      .select()
      .single();

    if (error) throw error;

    logger.success("Session ended", { sessionId: body.session_id });

    const elapsed = Math.round(performance.now() - start);

    return new Response(
      JSON.stringify({
        success: true,
        session_id: data.id,
        status: data.status,
        ended_at: data.ended_at,
        message: "Sessão encerrada com sucesso",
        elapsed_ms: elapsed,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Failed to end session", { error: errorMessage });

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
