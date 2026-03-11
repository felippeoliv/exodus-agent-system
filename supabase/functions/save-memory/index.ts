// =============================================================================
// TOOL: save-memory - Saves long-term memory for contacts
//
// Upsert operation: creates new or updates existing memory by key.
// Supports business-scoped (shared) and agent-scoped memories.
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/core/logger.ts";
import { saveMemory } from "../_shared/services/memory.service.ts";
import type {
  ContactMemoryInput,
  ContactMemoryScope,
} from "../_shared/types/index.ts";

interface SaveMemoryRequest {
  contact_id: string;
  business_id: string;
  agent_id?: string;
  scope?: ContactMemoryScope;
  key: string;
  value: unknown;
  source?: string;
  confidence?: number;
  ttl_minutes?: number;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  const start = performance.now();

  // CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const body: SaveMemoryRequest = await req.json();

    // Validations
    const missingFields: string[] = [];
    if (!body.contact_id) missingFields.push("contact_id");
    if (!body.business_id) missingFields.push("business_id");
    if (!body.key) missingFields.push("key");
    if (body.value === undefined) missingFields.push("value");

    if (missingFields.length > 0) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "VALIDATION_ERROR",
          message: `Missing required fields: ${missingFields.join(", ")}`,
        }),
        {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        },
      );
    }

    // Validate scope + agent_id combination
    const scope = body.scope ?? "business";
    if (scope === "agent" && !body.agent_id) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "VALIDATION_ERROR",
          message: "agent_id is required when scope is 'agent'",
        }),
        {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        },
      );
    }

    const logCtx = {
      contactId: body.contact_id,
      businessId: body.business_id,
      agentId: body.agent_id,
      key: body.key,
      scope,
    };

    logger.info("Saving memory", logCtx);

    // Build input for helper
    const input: ContactMemoryInput = {
      contact_id: body.contact_id,
      business_id: body.business_id,
      agent_id: scope === "agent" ? body.agent_id : undefined,
      scope,
      key: body.key,
      value: body.value,
      source: body.source,
      confidence: body.confidence,
      ttl_minutes: body.ttl_minutes,
    };

    // Save memory (upsert)
    const result = await saveMemory(input);

    const isNew = result.created_at === result.updated_at;

    logger.success("Memory saved", {
      ...logCtx,
      data: {
        memoryId: result.id,
        isNew,
      },
    });

    const elapsed = Math.round(performance.now() - start);

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          id: result.id,
          key: result.key,
          scope: result.scope,
          created: isNew,
          updated: !isNew,
        },
        message: isNew
          ? `Memoria '${body.key}' criada com sucesso`
          : `Memoria '${body.key}' atualizada com sucesso`,
        elapsed_ms: elapsed,
      }),
      {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Failed to save memory", { error: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: "PROCESSING_ERROR",
        message: errorMessage,
      }),
      {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      },
    );
  }
});
