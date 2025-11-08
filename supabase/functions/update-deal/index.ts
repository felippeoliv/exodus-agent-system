// =============================================================================
// TOOL: update-deal - Atualiza informações de um deal (tool única e flexível)
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";

interface UpdateDealRequest {
  deal_id: string;
  business_id: string;

  // Status & Lifecycle
  status?: "open" | "won" | "lost" | "archived";
  status_reason?: string;

  // Qualificação
  qualification_status?:
    | "qualified"
    | "unqualified"
    | "in_review"
    | "not_qualified";
  qualification_summary?: string;

  // Campos personalizados (salvos em metadata)
  custom_fields?: Record<string, unknown>;

  // Informações do negócio
  title?: string;
  value?: number;
  expected_close_date?: string; // YYYY-MM-DD

  // Stage (opcional - converte nome para ID)
  stage_name?: string;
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

    const body: UpdateDealRequest = await req.json();

    // Validações
    if (!body.deal_id || !body.business_id) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Missing required fields: deal_id, business_id",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const logCtx = {
      dealId: body.deal_id,
      businessId: body.business_id,
    };

    logger.info("Updating deal", logCtx);

    // 1. Buscar deal atual para merge de metadata
    const { data: currentDeal, error: dealError } = await supabase
      .from("deals")
      .select("id, metadata")
      .eq("id", body.deal_id)
      .eq("business_id", body.business_id)
      .single();

    if (dealError || !currentDeal) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Deal not found or does not belong to this business",
        }),
        {
          status: 404,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // 2. Preparar update data (apenas campos presentes)
    const updateData: Record<string, unknown> = {
      last_activity_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Campos diretos
    if (body.status !== undefined) updateData.status = body.status;
    if (body.qualification_status !== undefined) {
      updateData.qualification_status = body.qualification_status;
    }
    if (body.qualification_summary !== undefined) {
      updateData.qualification_summary = body.qualification_summary;
    }
    if (body.title !== undefined) updateData.title = body.title;
    if (body.value !== undefined) updateData.value = body.value;
    if (body.expected_close_date !== undefined) {
      updateData.expected_close_date = body.expected_close_date;
    }

    // 3. Buscar stage_id se stage_name foi passado
    let stageId = null;
    if (body.stage_name) {
      const { data: stage, error: stageError } = await supabase
        .from("stages")
        .select("id, name, pipelines!inner(business_id)")
        .eq("name", body.stage_name)
        .eq("pipelines.business_id", body.business_id)
        .single();

      if (stageError || !stage) {
        return new Response(
          JSON.stringify({
            success: false,
            error: `Stage "${body.stage_name}" not found for this business`,
          }),
          {
            status: 404,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      stageId = stage.id;
      updateData.stage_id = stageId;
      logger.info("Stage resolved", {
        ...logCtx,
        data: {
          stageName: body.stage_name,
          stageId,
        },
      });
    }

    // 4. Merge metadata (preserva dados existentes + adiciona novos)
    const newMetadata: Record<string, unknown> = {};
    if (body.status_reason) newMetadata.status_reason = body.status_reason;
    if (body.status === "won" || body.status === "lost") {
      newMetadata.closed_at = new Date().toISOString();
    }

    // Merge custom_fields em metadata.custom_fields
    if (body.custom_fields) {
      newMetadata.custom_fields = {
        ...(currentDeal.metadata?.custom_fields || {}),
        ...body.custom_fields,
      };
    }

    updateData.metadata = {
      ...(currentDeal.metadata || {}),
      ...newMetadata,
    };

    // 5. Update deal
    const { data: updatedDeal, error: updateError } = await supabase
      .from("deals")
      .update(updateData)
      .eq("id", body.deal_id)
      .select()
      .single();

    if (updateError) throw updateError;

    logger.success("Deal updated", logCtx);

    const elapsed = Math.round(performance.now() - start);

    // Listar campos atualizados
    const updatedFields = Object.keys(updateData).filter(
      (key) => !["last_activity_at", "updated_at", "metadata"].includes(key),
    );

    return new Response(
      JSON.stringify({
        success: true,
        deal_id: updatedDeal.id,
        updated_fields: updatedFields,
        deal: {
          title: updatedDeal.title,
          value: updatedDeal.value,
          status: updatedDeal.status,
          qualification_status: updatedDeal.qualification_status,
          expected_close_date: updatedDeal.expected_close_date,
        },
        message: `Deal atualizado: ${updatedFields.join(", ") || "timestamps"}`,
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
    logger.error("Failed to update deal", { error: errorMessage });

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
