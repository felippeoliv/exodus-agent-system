// =============================================================================
// SESSION HELPER - Operacoes com sessoes e deteccao de agente
// =============================================================================

import type { Agent, Session } from "../types/index.ts";
import { supabase } from "../supabase.ts";
import { logger } from "../logger.ts";

/**
 * Detecta agente baseado em trigger (keyword ou any)
 *
 * @param integrationId UUID da integracao
 * @param messageText Texto da mensagem
 * @returns Agent ou null se nenhum match
 */
export async function detectAgent(
  integrationId: string,
  messageText: string,
): Promise<Agent | null> {
  const { data: agentIntegrations, error } = await supabase
    .from("agent_integrations")
    .select(`*, agents!inner(*)`)
    .eq("integration_id", integrationId)
    .eq("agents.status", "active");

  if (error || !agentIntegrations || agentIntegrations.length === 0) {
    logger.warn("No active agents for integration", {
      data: { integrationId },
    });
    return null;
  }

  const lowerText = messageText.toLowerCase();

  // 1. KEYWORD match (prioridade)
  const keywordAgents = agentIntegrations.filter((ai) =>
    ai.trigger_type === "keyword"
  );

  for (const ai of keywordAgents) {
    if (ai.trigger_keywords && Array.isArray(ai.trigger_keywords)) {
      for (const keyword of ai.trigger_keywords) {
        if (lowerText.includes(keyword.toLowerCase())) {
          logger.info("Agent detected via keyword", {
            data: {
              agentId: ai.agents.id,
              keyword,
            },
          });
          return ai.agents;
        }
      }
    }
  }

  // 2. ANY (catch-all)
  const anyAgent = agentIntegrations.find((ai) => ai.trigger_type === "any");
  if (anyAgent) {
    logger.info("Agent detected via ANY trigger", {
      data: { agentId: anyAgent.agents.id },
    });
    return anyAgent.agents;
  }

  logger.info("No agent matched", { data: { integrationId } });
  return null;
}

/**
 * Busca ou cria sessao ativa
 *
 * @param contactId UUID do contato
 * @param agentId UUID do agente
 * @param integrationId UUID da integracao
 * @param businessId UUID do business
 * @returns Session
 */
export async function getOrCreateSession(
  contactId: string,
  agentId: string,
  integrationId: string,
  businessId: string,
): Promise<Session> {
  // Busca sessao ativa existente
  const { data: existingSession } = await supabase
    .from("sessions")
    .select("*")
    .eq("contact_id", contactId)
    .eq("agent_id", agentId)
    .eq("status", "active")
    .single();

  if (existingSession) {
    logger.info("Using existing session", {
      data: { sessionId: existingSession.id },
    });
    return existingSession;
  }

  // Cria nova sessao
  const { data: newSession, error } = await supabase
    .from("sessions")
    .insert({
      business_id: businessId,
      contact_id: contactId,
      agent_id: agentId,
      integration_id: integrationId,
      status: "active",
    })
    .select()
    .single();

  if (error) {
    logger.error("Failed to create session", {
      data: {
        contactId,
        agentId,
        error: error.message,
      },
    });
    throw error;
  }

  logger.success("Session created", {
    data: {
      sessionId: newSession.id,
      contactId,
      agentId,
    },
  });

  return newSession;
}
