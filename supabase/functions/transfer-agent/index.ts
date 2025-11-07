// =============================================================================
// TRANSFER-AGENT TOOL - Transfere atendimento para outro agente
// =============================================================================
// Chamado pelo brain (n8n) como tool quando detecta necessidade de transferência
//
// Fluxo:
// 1. Atualiza session.agent_id para novo agente
// 2. Registra transferência em chat_assignments
// 3. Chama brain novamente com novo agente + contextSummary como mensagem
// 4. Brain responde com mensagem de boas-vindas do novo agente
// =============================================================================

import { serve } from "std/http/server.ts";
import { supabase } from "../_shared/supabase.ts";
import { type LogContext as _LogContext, logger } from "../_shared/logger.ts";
import type { BrainRequestContext, TransferAgentPayload } from "@/types";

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
      .select("id, name, business_id, brain_webhook_url")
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

    // 4. Buscar dados completos da sessão para chamar o brain
    const { data: session, error: sessionFetchError } = await supabase
      .from("sessions")
      .select(`
        *,
        agents!inner(*),
        contacts!inner(*),
        integrations!inner(*)
      `)
      .eq("id", sessionId)
      .single();

    if (sessionFetchError || !session) {
      logger.error("Failed to fetch session data", {
        ...logCtx,
        error: sessionFetchError?.message,
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: "Failed to fetch session data",
        }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    }

    // Pega a plataforma da integração
    const platform = session.integrations?.service || "unknown";

    // 5. Buscar deal associado (se houver)
    const { data: deal } = await supabase
      .from("deals")
      .select("*")
      .eq("contact_id", session.contact_id)
      .eq("agent_id", newAgentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    // 6. Buscar últimas 10 mensagens para contexto
    const { data: conversationHistory } = await supabase
      .from("messages")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false })
      .limit(10);

    // 7. Montar payload para brain (igual ao process-message)
    const brainPayload: BrainRequestContext = {
      message: {
        type: "text",
        text: contextSummary, // ✅ contextSummary vira a mensagem
      },
      contact: session.contacts,
      agent: session.agents,
      session: {
        id: session.id,
        business_id: session.business_id,
        contact_id: session.contact_id,
        agent_id: session.agent_id,
        integration_id: session.integration_id,
        status: session.status,
        started_at: session.started_at,
        ended_at: session.ended_at,
        metadata: session.metadata,
      },
      deal: deal || null,
      platform: platform, // ✅ Plataforma real da integração
      conversationHistory: conversationHistory?.reverse() || [],
      metadata: {
        processedAt: new Date().toISOString(),
        bufferTime: 0,
        mediaProcessed: false,
      },
    };

    const brainWebhookUrl = newAgent.brain_webhook_url;

    if (!brainWebhookUrl) {
      logger.warn("No webhook configured for new agent", logCtx);
      return new Response(
        JSON.stringify({
          success: true,
          message: "Transfer completed but no webhook configured",
          newAgentId,
          newAgentName: newAgent.name,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    // 8. Chamar brain (fire-and-forget, igual ao process-message)
    logger.info("Calling brain for new agent handoff", logCtx);

    fetch(brainWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(brainPayload),
    })
      .then((res) => {
        if (res.ok) {
          logger.success("Brain webhook called successfully", logCtx);
        } else {
          logger.warn("Brain webhook returned non-OK status", {
            ...logCtx,
            data: { status: res.status },
          });
        }
      })
      .catch((err) => {
        logger.error("Brain webhook failed", { ...logCtx, error: err });
      });

    const elapsed = Math.round(performance.now() - start);

    logger.success("Transfer completed", { ...logCtx, durationMs: elapsed });

    return new Response(
      JSON.stringify({
        success: true,
        newAgentId,
        newAgentName: newAgent.name,
        elapsed_ms: elapsed,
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
