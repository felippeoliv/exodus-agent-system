// =============================================================================
// CRON: session-timeout-cron - Encerra sessões que excederam o timeout
//
// Executar via Supabase Dashboard > Database > Extensions > pg_cron
// Exemplo: SELECT cron.schedule('session-timeout', '*/5 * * * *', $$
//   SELECT net.http_post(
//     url := 'https://<project>.supabase.co/functions/v1/session-timeout-cron',
//     headers := '{"Authorization": "Bearer <service_role_key>"}'::jsonb
//   );
// $$);
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";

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

    logger.info("Session timeout cron started");

    // 1. Buscar sessões ativas com seus agentes
    const { data: activeSessions, error: queryError } = await supabase
      .from("sessions")
      .select(`
        id,
        contact_id,
        agent_id,
        started_at,
        agents!inner (
          id,
          name,
          session_timeout_minutes
        )
      `)
      .eq("status", "active");

    if (queryError) {
      throw new Error(`Failed to query sessions: ${queryError.message}`);
    }

    if (!activeSessions || activeSessions.length === 0) {
      logger.info("No active sessions to check");
      return new Response(
        JSON.stringify({
          success: true,
          checked: 0,
          expired: 0,
          message: "No active sessions",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const now = new Date();
    const sessionsToEnd: Array<{
      id: string;
      agentName: string;
      minutesInactive: number;
    }> = [];

    // 2. Para cada sessão, verificar a última mensagem
    for (const session of activeSessions) {
      const agent = session.agents as unknown as {
        name: string;
        session_timeout_minutes: number;
      };
      const timeoutMinutes = agent.session_timeout_minutes || 120;

      // Buscar a última mensagem da sessão
      const { data: lastMessage } = await supabase
        .from("messages")
        .select("created_at")
        .eq("session_id", session.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      // Se não tem mensagem, usar started_at da sessão
      const lastActivityAt = lastMessage?.created_at || session.started_at;

      if (!lastActivityAt) continue;

      const lastActivity = new Date(lastActivityAt);
      const minutesInactive = Math.floor(
        (now.getTime() - lastActivity.getTime()) / (1000 * 60),
      );

      if (minutesInactive >= timeoutMinutes) {
        sessionsToEnd.push({
          id: session.id,
          agentName: agent.name,
          minutesInactive,
        });
      }
    }

    if (sessionsToEnd.length === 0) {
      logger.info("No expired sessions found", {
        data: { checked: activeSessions.length },
      });
      return new Response(
        JSON.stringify({
          success: true,
          checked: activeSessions.length,
          expired: 0,
          message: "No sessions exceeded timeout",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    logger.info("Found expired sessions", {
      data: {
        checked: activeSessions.length,
        expired: sessionsToEnd.length,
      },
    });

    // 2. Encerrar sessões expiradas uma a uma (para preservar metadata)
    const sessionIds = sessionsToEnd.map((s) => s.id);
    const errors: string[] = [];

    for (const sessionId of sessionIds) {
      // Buscar metadata atual
      const { data: currentSession } = await supabase
        .from("sessions")
        .select("metadata")
        .eq("id", sessionId)
        .single();

      const currentMetadata = currentSession?.metadata || {};
      const updatedMetadata = {
        ...currentMetadata,
        ended_by: "timeout_cron",
        ended_reason: "session_timeout",
      };

      const { error: updateError } = await supabase
        .from("sessions")
        .update({
          status: "ended",
          ended_at: now.toISOString(),
          metadata: updatedMetadata,
        })
        .eq("id", sessionId);

      if (updateError) {
        errors.push(`${sessionId}: ${updateError.message}`);
      }
    }

    if (errors.length > 0) {
      logger.warn("Some sessions failed to end", { data: { errors } });
    }

    // Log cada sessão encerrada
    for (const session of sessionsToEnd) {
      logger.info("Session ended by timeout", {
        sessionId: session.id,
        data: {
          agentName: session.agentName,
          minutesInactive: session.minutesInactive,
        },
      });
    }

    logger.success("Session timeout cron completed", {
      data: {
        checked: activeSessions.length,
        ended: sessionsToEnd.length,
      },
    });

    const elapsed = Math.round(performance.now() - start);

    return new Response(
      JSON.stringify({
        success: true,
        checked: activeSessions.length,
        expired: sessionsToEnd.length,
        ended_sessions: sessionsToEnd.map((s) => ({
          id: s.id,
          agent: s.agentName,
          minutes_inactive: s.minutesInactive,
        })),
        elapsed_ms: elapsed,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Session timeout cron failed", { error: errorMessage });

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
