// =============================================================================
// TOOL: add-contact-tag - Adiciona tag a um contato
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/core/logger.ts";
import {
  addContactTag,
  getContactTags,
  getOrCreateTag,
} from "../_shared/services/tags.service.ts";

interface AddContactTagRequest {
  contact_id: string;
  tag_name: string;
  business_id: string;
  added_by?: string; // agent_id ou user_id
  options?: {
    color?: string;
    category?: string;
    description?: string;
  };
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

    const body: AddContactTagRequest = await req.json();

    // Validações
    if (!body.contact_id || !body.tag_name || !body.business_id) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Missing required fields: contact_id, tag_name, business_id",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const logCtx = {
      contactId: body.contact_id,
      tagName: body.tag_name,
      businessId: body.business_id,
    };

    logger.info("Adding tag to contact", logCtx);

    // 1. Buscar ou criar tag
    const tag = await getOrCreateTag(
      body.business_id,
      body.tag_name,
      body.options,
    );

    logger.info("Tag resolved", { ...logCtx, data: { tagId: tag.id } });

    // 2. Adicionar tag ao contato
    await addContactTag(
      body.contact_id,
      tag.id,
      body.added_by || "system",
    );

    logger.success("Tag added to contact", logCtx);

    // 3. Buscar todas as tags atuais do contato
    const allTags = await getContactTags(body.contact_id);

    const elapsed = Math.round(performance.now() - start);

    return new Response(
      JSON.stringify({
        success: true,
        tag: {
          id: tag.id,
          name: tag.name,
          slug: tag.slug,
          color: tag.color,
          category: tag.category,
        },
        all_tags: allTags.map((t) => ({
          name: t.name,
          slug: t.slug,
          color: t.color,
        })),
        message: `Tag "${tag.name}" adicionada com sucesso`,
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
    logger.error("Failed to add tag", { error: errorMessage });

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
