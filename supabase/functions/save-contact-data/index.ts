// =============================================================================
// TOOL: save-contact-data - Salva dados estruturados no contact_data
//
// Sempre cria novo registro (append). Cada chamada = novo registro.
// Ideal para: tickets de suporte, session summaries, interaction logs, etc.
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";

interface SaveContactDataRequest {
  contact_id: string;
  agent_id: string;
  session_id?: string;
  data_type: string; // 'support_ticket', 'session_summary', 'interaction_log', etc
  data: Record<string, unknown>;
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

    const body: SaveContactDataRequest = await req.json();

    // Validations
    if (!body.contact_id || !body.agent_id || !body.data_type || !body.data) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            "Missing required fields: contact_id, agent_id, data_type, data",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const logCtx = {
      contactId: body.contact_id,
      agentId: body.agent_id,
      data: {
        dataType: body.data_type,
      },
    };

    logger.info("Saving contact data", logCtx);

    // Always insert new record (append mode)
    const dataToSave = body.session_id
      ? { ...body.data, session_id: body.session_id }
      : body.data;

    const { data, error } = await supabase
      .from("contact_data")
      .insert({
        contact_id: body.contact_id,
        agent_id: body.agent_id,
        data_type: body.data_type,
        data: dataToSave,
      })
      .select()
      .single();

    if (error) throw error;

    logger.success("Contact data saved", {
      ...logCtx,
      data: {
        ...logCtx.data,
        recordId: data.id,
      },
    });

    const elapsed = Math.round(performance.now() - start);

    return new Response(
      JSON.stringify({
        success: true,
        id: data.id,
        data_type: data.data_type,
        created_at: data.created_at,
        message: `${data.data_type} salvo com sucesso`,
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
    logger.error("Failed to save contact data", { error: errorMessage });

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
