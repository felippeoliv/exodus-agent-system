// =============================================================================
// TOOL: get-contact-context - Retorna contexto completo do contato
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import { getContactTags } from "../_shared/services/tags.service.ts";

interface GetContactContextRequest {
  contact_id: string;
  agent_id?: string;
  include_history?: boolean;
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

    const body: GetContactContextRequest = await req.json();

    // Validações
    if (!body.contact_id) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Missing required field: contact_id",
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
    };

    logger.info("Fetching contact context", logCtx);

    // 1. Contact base
    const { data: contact, error: contactError } = await supabase
      .from("contacts")
      .select("*")
      .eq("id", body.contact_id)
      .single();

    if (contactError || !contact) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Contact not found",
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // 2. Tags
    const tags = await getContactTags(body.contact_id);

    // 3. Contact memory (long-term facts)
    let memories: Array<{
      key: string;
      value: unknown;
      scope: string;
      confidence: number;
      source: string;
    }> = [];
    {
      let query = supabase
        .from("contact_memory")
        .select("key, value, scope, confidence, source")
        .eq("contact_id", body.contact_id)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order("updated_at", { ascending: false })
        .limit(30);

      // Filter by agent_id if provided
      if (body.agent_id) {
        query = query.or(`agent_id.is.null,agent_id.eq.${body.agent_id}`);
      } else {
        query = query.is("agent_id", null); // Only business-scoped
      }

      const { data } = await query;
      memories = data || [];
    }

    // 4. Deal aberto (se houver)
    const { data: deal } = await supabase
      .from("deals")
      .select("*, pipelines(name), stages(name, sort_order)")
      .eq("contact_id", body.contact_id)
      .eq("status", "open")
      .single();

    // 5. Histórico recente (se solicitado)
    let recentMessages: Array<
      { direction: string; message: unknown; created_at: string }
    > = [];
    if (body.include_history) {
      const { data } = await supabase
        .from("messages")
        .select("direction, message, created_at")
        .eq("contact_id", body.contact_id)
        .order("created_at", { ascending: false })
        .limit(10);

      recentMessages = data || [];
    }

    logger.success("Contact context retrieved", logCtx);

    const elapsed = Math.round(performance.now() - start);

    return new Response(
      JSON.stringify({
        success: true,
        contact: {
          id: contact.id,
          name: contact.name,
          phone: contact.phone,
          email: contact.email,
          custom_fields: contact.custom_fields,
        },
        tags: tags.map((t) => ({
          name: t.name,
          color: t.color,
          category: t.category,
        })),
        memory: memories,
        deal: deal
          ? {
            id: deal.id,
            pipeline: deal.pipelines?.name,
            stage: deal.stages?.name,
            stage_order: deal.stages?.sort_order,
            status: deal.status,
            custom_fields: deal.custom_fields,
          }
          : null,
        recent_messages: recentMessages,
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
    logger.error("Failed to get contact context", { error: errorMessage });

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
