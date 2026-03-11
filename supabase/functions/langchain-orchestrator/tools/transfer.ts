import { logger } from "../../_shared/core/logger.ts";
import { supabase } from "../../_shared/core/supabase.ts";
import type { ToolExecutionContext, TransferableAgent } from "../types.ts";

// =============================================================================
// EXECUTE TRANSFER (shared logic for dynamic transfer tools)
// =============================================================================

export async function executeTransfer(
  ctx: ToolExecutionContext,
  targetAgent: TransferableAgent,
  transferReason: string,
): Promise<{ success: boolean; message: string; error?: string }> {
  try {
    logger.info("Executing transfer", {
      sessionId: ctx.sessionId,
      data: {
        fromAgent: ctx.agentId,
        toAgent: targetAgent.id,
        toAgentName: targetAgent.name,
        reason: transferReason,
      },
    });

    // 1. Update session with new agent_id
    const { error: sessionError } = await supabase
      .from("sessions")
      .update({ agent_id: targetAgent.id })
      .eq("id", ctx.sessionId)
      .eq("business_id", ctx.businessId);

    if (sessionError) {
      logger.error("Failed to update session for transfer", {
        sessionId: ctx.sessionId,
        error: sessionError.message,
      });
      return {
        success: false,
        message: "Falha ao transferir sessao",
        error: sessionError.message,
      };
    }

    // 2. Create transfer record in chat_assignments
    const { error: assignmentError } = await supabase
      .from("chat_assignments")
      .insert({
        business_id: ctx.businessId,
        session_id: ctx.sessionId,
        recipient_type: "agent",
        recipient_id: targetAgent.id,
        sender_type: "agent",
        sender_id: ctx.agentId,
        transfer_reason: transferReason,
      });

    if (assignmentError) {
      logger.warn("Failed to create assignment record", {
        sessionId: ctx.sessionId,
        error: assignmentError.message,
      });
      // Don't fail transfer if only logging fails
    }

    logger.success("Transfer completed", {
      sessionId: ctx.sessionId,
      data: {
        fromAgent: ctx.agentId,
        toAgent: targetAgent.id,
        toAgentName: targetAgent.name,
      },
    });

    return {
      success: true,
      message:
        `Transferencia concluida para ${targetAgent.name}. A proxima mensagem do usuario sera processada por este agente.`,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    logger.error("Transfer execution failed", {
      sessionId: ctx.sessionId,
      error: errorMsg,
    });
    return {
      success: false,
      message: "Erro ao executar transferencia",
      error: errorMsg,
    };
  }
}
