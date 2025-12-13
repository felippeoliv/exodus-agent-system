// =============================================================================
// WEBHOOKS - Normalizacao unificada de webhooks WhatsApp
// =============================================================================

import { normalizeUAZApi } from "./uazapi.ts";
import { normalizeZApi } from "./z-api.ts";
import { normalizeEvolution } from "./evolution.ts";
import type {
  NormalizedWebhookMessage,
  WebhookPayload,
  WebhookPlatform,
} from "./types.ts";

// Re-export types
export type {
  EvolutionPayload,
  NormalizedWebhookMessage,
  UAZApiPayload,
  WebhookPayload,
  WebhookPlatform,
  ZApiPayload,
} from "./types.ts";

/**
 * Detecta plataforma WhatsApp baseado em headers e payload
 */
export function detectPlatform(
  body: WebhookPayload,
  headers: Record<string, string>,
): WebhookPlatform | null {
  // UAZApi: User-Agent especifico
  const userAgent = headers["user-agent"] || headers["User-Agent"];
  if (userAgent?.includes("uazapiGO-Webhook/1.0")) {
    return "uazapi";
  }

  // Z-API: header especifico
  const zApiToken = headers["z-api-token"] || headers["Z-Api-Token"];
  if (zApiToken && body?.type === "ReceivedCallback") {
    return "z-api";
  }

  // Evolution API: estrutura especifica
  if (
    body.event &&
    body.instance &&
    (body as { data?: { key?: { remoteJid?: string } } }).data?.key?.remoteJid
  ) {
    return "evolution";
  }

  return null;
}

/**
 * Normaliza payload de webhook para formato padrao
 * Roteia para normalizador especifico da plataforma
 */
export async function normalizeWebhook(
  body: WebhookPayload,
  platform: WebhookPlatform,
  headers: Record<string, string>,
): Promise<NormalizedWebhookMessage | null> {
  switch (platform) {
    case "uazapi":
      return await normalizeUAZApi(body);

    case "z-api": {
      const token = headers["z-api-token"] || headers["Z-Api-Token"] || "";
      return await normalizeZApi(body, token);
    }

    case "evolution":
      return await normalizeEvolution(body);

    default:
      return null;
  }
}

/**
 * Valida mensagem normalizada
 * Verifica campos obrigatorios e formatos
 */
export function validateNormalizedMessage(
  msg: NormalizedWebhookMessage,
): boolean {
  // Campos obrigatorios
  if (!msg.messageId || !msg.phone || !msg.chatId) {
    return false;
  }

  // Formato de telefone
  if (!msg.phone.match(/^\+\d{10,15}$/)) {
    return false;
  }

  // Formato de URL (se presente)
  if (msg.message.url && !msg.message.url.match(/^https?:\/\/.+/)) {
    return false;
  }

  return true;
}
