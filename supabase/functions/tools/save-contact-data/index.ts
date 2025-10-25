// =============================================================================
// TOOL: save-contact-data - Salva dados estruturados no contact_data
// =============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { logger } from "../../_shared/logger.ts";
import { supabase } from "../../_shared/supabase.ts";

interface SaveContactDataRequest {
  contact_id: string;
  agent_id: string;
  data_type: string; // 'consultation', 'ticket', 'survey', etc
  data: Record<string, any>;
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

    // Validações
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
      dataType: body.data_type,
    };

    logger.info("Saving contact data", logCtx);

    // Insert em contact_data
    const { data, error } = await supabase
      .from("contact_data")
      .insert({
        contact_id: body.contact_id,
        agent_id: body.agent_id,
        data_type: body.data_type,
        data: body.data,
      })
      .select()
      .single();

    if (error) throw error;

    logger.success("Contact data saved", { ...logCtx, recordId: data.id });

    const elapsed = Math.round(performance.now() - start);

    return new Response(
      JSON.stringify({
        success: true,
        id: data.id,
        data_type: data.data_type,
        created_at: data.created_at,
        message: `${data.data_type} saved successfully`,
        elapsed_ms: elapsed,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    logger.error("Failed to save contact data", { error });

    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        stack: error.stack,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
