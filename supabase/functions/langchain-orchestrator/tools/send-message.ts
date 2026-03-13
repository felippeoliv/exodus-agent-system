// deno-lint-ignore-file no-explicit-any

import { logger } from "../../_shared/core/logger.ts";
import { supabase } from "../../_shared/core/supabase.ts";
import type { ToolExecutionContext } from "../types.ts";

// =============================================================================
// TYPING INDICATOR HELPERS
// =============================================================================

export async function setTypingIndicator(
  ctx: ToolExecutionContext,
  presence: "composing" | "paused",
): Promise<void> {
  try {
    if (ctx.platform.service !== "uazapi") return;

    const { url, token } = ctx.platform.credentials;
    if (!url || !token) return;

    // Remove '+' do inicio do numero
    const cleanNumber = ctx.contactPhone.replace(/^\+/, "");

    await fetch(`${url}/message/presence`, {
      method: "POST",
      headers: {
        token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        number: cleanNumber,
        presence,
      }),
    });

    ctx.isTyping = presence === "composing";

    logger.debug(`Typing indicator set to ${presence}`, {
      sessionId: ctx.sessionId,
    });
  } catch {
    // Ignora erros de typing indicator
  }
}

// =============================================================================
// SEND MESSAGE HELPER (Direct to WhatsApp)
// =============================================================================

export async function sendToWhatsApp(
  ctx: ToolExecutionContext,
  text: string,
  type: "text" | "audio" | "image" = "text",
  mediaUrl?: string,
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { service, credentials } = ctx.platform;
    const phone = ctx.contactPhone;

    let result: any;

    if (service === "uazapi") {
      const baseUrl = credentials.url || "https://free.uazapi.com";

      if ((type === "audio" || type === "image") && mediaUrl) {
        // Envia audio ou imagem
        const response = await fetch(`${baseUrl}/send/media`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            token: credentials.token,
          },
          body: JSON.stringify({
            number: phone.replace(/^\+/, ""),
            type: type === "image" ? "image" : "audio",
            file: mediaUrl,
            caption: type === "image" && text ? text : undefined,
          }),
        });
        result = await response.json();
      } else {
        // Envia texto
        const response = await fetch(`${baseUrl}/send/text`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            token: credentials.token,
          },
          body: JSON.stringify({
            number: phone.replace(/^\+/, ""),
            text,
          }),
        });
        result = await response.json();
      }
    } else {
      // TODO: Suporte para Z-API e Evolution
      throw new Error(`Platform ${service} not yet supported for direct send`);
    }

    const messageId = result?.key?.id || result?.id || result?.messageId;

    // Salva no banco de dados
    const { error: dbError } = await supabase.from("messages").insert({
      session_id: ctx.sessionId,
      business_id: ctx.businessId,
      contact_id: ctx.contactId,
      agent_id: ctx.agentId,
      integration_id: ctx.integrationId,
      direction: "outgoing",
      type: type === "audio" ? "audio" : type === "image" ? "image" : "text",
      content: text,
      media_url: mediaUrl || null,
      platform: service,
      platform_message_id: messageId,
      was_transcribed: false,
      was_analyzed: false,
      audio_generated: type === "audio",
      is_split: false,
      metadata: { source: "agent_tool" },
    });

    if (dbError) {
      logger.warn("Failed to save message to DB", {
        sessionId: ctx.sessionId,
        error: dbError.message,
      });
    }

    // Memoria do agent e gerenciada automaticamente pelo PostgresSaver (LangGraph checkpointer)
    // Mensagens sao persistidas na tabela messages acima

    return { success: true, messageId };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    logger.error("Failed to send message to WhatsApp", {
      sessionId: ctx.sessionId,
      error: errorMsg,
    });
    return { success: false, error: errorMsg };
  }
}
