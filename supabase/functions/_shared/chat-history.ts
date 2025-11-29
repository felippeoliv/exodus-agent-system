// =============================================================================
// CHAT HISTORY HELPER - Gerencia memória do agent (chat_histories)
// =============================================================================
// Contexto:
// - LangChain usa chat_histories como memória do agent (via PostgresCheckpointer)
// - Mensagens de journey NÃO passam pelo LangChain, então precisam ser inseridas manualmente
// - Este helper garante que TODAS as mensagens (journey ou não) vão pra memória
//
// Futuro (Native AI):
// - Quando migrar pra Python/TS nativo, este helper se torna o ponto único de memória
// - Pode evoluir pra suportar multiple prompts, RAG, context windows, etc

import { supabase } from "./supabase.ts";
import { logger } from "./logger.ts";

/**
 * Formato do message JSONB em chat_histories (compatível com LangChain)
 */
interface ChatHistoryMessage {
  type: "human" | "ai"; // LangChain message types
  data: {
    content: string; // Texto da mensagem
    additional_kwargs?: Record<string, unknown>; // Metadados extras
  };
}

/**
 * Payload mínimo para salvar em chat_histories
 */
interface SaveToChatHistoryParams {
  session_id: string;
  business_id: string;
  contact_id: string;
  agent_id: string;
  integration_id: string;
  direction: "incoming" | "outgoing";
  content: string; // Texto principal da mensagem
  metadata?: Record<string, unknown>; // Dados extras (journey_id, step_id, etc)
}

/**
 * Salva mensagem em chat_histories (memória do agent)
 *
 * IMPORTANTE:
 * - direction="incoming" → type="human" (mensagem do usuário)
 * - direction="outgoing" → type="ai" (resposta do agent)
 *
 * Uso em journeys:
 * ```typescript
 * await saveToChatHistory({
 *   session_id: "uuid",
 *   business_id: "uuid",
 *   contact_id: "uuid",
 *   agent_id: "uuid",
 *   integration_id: "uuid",
 *   direction: "outgoing",
 *   content: "Olá! Bem-vindo ao onboarding...",
 *   metadata: { journey_id: "uuid", step_id: "uuid", source: "journey" }
 * });
 * ```
 */
export async function saveToChatHistory(
  params: SaveToChatHistoryParams,
): Promise<{ success: boolean; error?: string }> {
  try {
    const {
      session_id,
      business_id,
      contact_id,
      agent_id,
      integration_id,
      direction,
      content,
      metadata = {},
    } = params;

    // Validações
    if (!content?.trim()) {
      logger.warn("Empty content, skipping chat_histories save", {
        sessionId: session_id,
      });
      return { success: false, error: "Empty content" };
    }

    // Monta message JSONB compatível com LangChain
    const message: ChatHistoryMessage = {
      type: direction === "incoming" ? "human" : "ai",
      data: {
        content: content.trim(),
        additional_kwargs: {
          ...metadata,
          saved_at: new Date().toISOString(),
          source: metadata.source || "system", // journey | manual | webhook
        },
      },
    };

    // Insere em chat_histories
    const { error } = await supabase.from("chat_histories").insert({
      session_id,
      business_id,
      contact_id,
      agent_id,
      integration_id,
      direction,
      message,
    });

    if (error) throw error;

    logger.info("Message saved to chat_histories", {
      sessionId: session_id,
      data: {
        direction,
        messageType: message.type,
        source: metadata.source || "system",
        contentLength: content.length,
      },
    });

    return { success: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);

    logger.error("Failed to save to chat_histories", {
      error: errorMessage,
      data: {
        session_id: params.session_id,
        direction: params.direction,
        content_length: params.content?.length || 0,
      },
    });

    return { success: false, error: errorMessage };
  }
}

/**
 * FUTURO: Helper para buscar contexto de memória
 * (útil quando migrar pra AI nativa)
 *
 * Exemplo de uso futuro:
 * ```typescript
 * const history = await getChatHistory(session_id, { limit: 20 });
 * const prompt = buildPromptWithHistory(systemPrompt, history);
 * const response = await callLLM(prompt);
 * ```
 */
export async function getChatHistory(
  session_id: string,
  options: { limit?: number; since?: string } = {},
): Promise<ChatHistoryMessage[]> {
  const { limit = 50, since } = options;

  let query = supabase
    .from("chat_histories")
    .select("message, created_at")
    .eq("session_id", session_id)
    .order("created_at", { ascending: true });

  if (since) {
    query = query.gte("created_at", since);
  }

  if (limit) {
    query = query.limit(limit);
  }

  const { data, error } = await query;

  if (error) {
    logger.error("Failed to get chat history", { error: error.message });
    return [];
  }

  return (data || []).map((row) => row.message as ChatHistoryMessage);
}
