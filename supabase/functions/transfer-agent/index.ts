// =============================================================================
// TRANSFER-AGENT TOOL - Transfere atendimento para outro agente
// =============================================================================
// Chamado pelo LangChain agent como tool quando detecta necessidade de transferência
//
// Fluxo:
// 1. Atualiza session.agent_id para novo agente
// 2. Registra transferência em chat_assignments
// 3. Retorna sucesso para o agent que iniciou a transferência
// =============================================================================

import { serve } from "std/http/server.ts";
import { supabase } from "../_shared/supabase.ts";
import { type LogContext as _LogContext, logger } from "../_shared/logger.ts";
import type { TransferAgentPayload } from "@/types";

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

    const payload: TransferAgentPayload = await req.json();
    const {
      sessionId,
      currentAgentId,
      newAgentId,
      transferReason,
      contextSummary,
      businessId,
    } = payload;

    const logCtx = {
      businessId,
      sessionId,
      fromAgent: currentAgentId,
      toAgent: newAgentId,
    };

    logger.info("Transfer initiated", logCtx);

    // 1. Buscar novo agente e validar
    const { data: newAgent, error: agentError } = await supabase
      .from("agents")
      .select("id, name, business_id")
      .eq("id", newAgentId)
      .eq("business_id", businessId)
      .single();

    if (agentError || !newAgent) {
      logger.error("New agent not found", {
        ...logCtx,
        error: agentError?.message,
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: "Agent not found or unauthorized",
        }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      );
    }

    // 2. Atualizar session com novo agent_id
    const { error: sessionError } = await supabase
      .from("sessions")
      .update({ agent_id: newAgentId })
      .eq("id", sessionId)
      .eq("business_id", businessId);

    if (sessionError) {
      logger.error("Failed to update session", {
        ...logCtx,
        error: sessionError.message,
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: "Failed to update session",
        }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    }

    logger.success("Session updated", logCtx);

    // 3. Criar registro de transferência em chat_assignments
    const { error: assignmentError } = await supabase
      .from("chat_assignments")
      .insert({
        business_id: businessId,
        session_id: sessionId,
        recipient_type: "agent",
        recipient_id: newAgentId,
        sender_type: "agent",
        sender_id: currentAgentId,
        transfer_reason: transferReason,
        context_summary: contextSummary,
      });

    if (assignmentError) {
      logger.warn("Failed to create assignment record", {
        ...logCtx,
        error: assignmentError.message,
      });
      // Não falha a transferência se só o log falhar
    }

    const elapsed = Math.round(performance.now() - start);

    logger.success("Transfer completed", { ...logCtx, durationMs: elapsed });

    return new Response(
      JSON.stringify({
        success: true,
        newAgentId,
        newAgentName: newAgent.name,
        elapsed_ms: elapsed,
        message:
          `Transferência concluída. A próxima mensagem do usuário será processada pelo agente "${newAgent.name}".`,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Transfer failed", { error: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
});
