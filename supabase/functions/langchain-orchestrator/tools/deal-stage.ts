import { logger } from "../../_shared/core/logger.ts";
import { supabase } from "../../_shared/core/supabase.ts";
import type { PipelineStage, ToolExecutionContext } from "../types.ts";

// =============================================================================
// MOVE DEAL TO STAGE
// =============================================================================

/**
 * Move deal para um stage especifico
 */
export async function executeMoveDealToStage(
  ctx: ToolExecutionContext,
  targetStage: PipelineStage,
): Promise<{ success: boolean; message: string; error?: string }> {
  // Verificar se existe deal para o contato
  if (!ctx.dealId) {
    return {
      success: false,
      message: "Contato nao tem deal associado",
      error: "NO_DEAL",
    };
  }

  // Atualizar stage do deal
  const { error } = await supabase
    .from("deals")
    .update({
      stage_id: targetStage.id,
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", ctx.dealId);

  if (error) {
    logger.error("Failed to move deal to stage", {
      sessionId: ctx.sessionId,
      data: {
        dealId: ctx.dealId,
        stageId: targetStage.id,
        error: error.message,
      },
    });
    return {
      success: false,
      message: `Erro ao mover deal: ${error.message}`,
      error: error.message,
    };
  }

  logger.success("Deal moved to stage", {
    sessionId: ctx.sessionId,
    data: { dealId: ctx.dealId, stageName: targetStage.name },
  });

  return {
    success: true,
    message: `Deal movido para "${targetStage.name}"`,
  };
}
