// =============================================================================
// Z-API WEBHOOK NORMALIZER
// =============================================================================

import type { MessageType } from "../types/index.ts";
import { normalizePhone } from "../utils/phone.ts";
import { createHash } from "../utils/hash.ts";
import { logger } from "../logger.ts";
import type {
  NormalizedWebhookMessage,
  WebhookPayload,
  ZApiPayload,
} from "./types.ts";

/**
 * Normaliza payload Z-API para formato padrao
 */
export async function normalizeZApi(
  body: WebhookPayload,
  token: string,
): Promise<NormalizedWebhookMessage | null> {
  try {
    const payload = body as ZApiPayload;

    // Ignora se nao for callback ou for mensagem propria
    if (payload.type !== "ReceivedCallback" || payload.fromMe === true) {
      return null;
    }

    // Telefone
    const rawPhone = payload.phone || "";
    const phone = normalizePhone(rawPhone);

    // Extrai conteudo baseado no tipo
    const { messageType, url, text, mimetype, fileSize, caption } =
      extractMessageContent(payload);

    // Hash das credenciais
    const credentialsHash = await createHash(token);

    return {
      messageId: payload.messageId || crypto.randomUUID(),
      platform: "z-api",
      timestamp: payload.timestamp || Date.now(),
      phone,
      name: payload.senderName || payload.chatName || phone,
      message: {
        type: messageType,
        text,
        url,
        caption,
        mimetype,
        fileSize,
      },
      chatId: payload.chatId || phone,
      isGroup: payload.isGroup || false,
      isFromMe: false,
      credentialsHash,
      rawPayload: body,
    };
  } catch (error) {
    logger.error("Z-API normalization failed", { error });
    return null;
  }
}

/**
 * Extrai conteudo da mensagem baseado no tipo
 */
function extractMessageContent(payload: ZApiPayload): {
  messageType: MessageType;
  url?: string;
  text: string;
  mimetype?: string;
  fileSize?: number;
  caption: string;
} {
  let messageType: MessageType = "text";
  let url;
  let text = payload.text?.message || "";
  let mimetype;
  let fileSize;
  let caption = "";

  if (payload.audio) {
    messageType = "audio";
    url = payload.audio.audioUrl;
    mimetype = payload.audio.mimetype || "audio/ogg";
    text = "";
  } else if (payload.image) {
    messageType = "image";
    url = payload.image.imageUrl;
    mimetype = payload.image.mimetype || "image/jpeg";
    caption = payload.image.caption || text;
  } else if (payload.video) {
    messageType = "video";
    url = payload.video.videoUrl;
    mimetype = payload.video.mimetype || "video/mp4";
    caption = payload.video.caption || text;
  } else if (payload.document) {
    messageType = "document";
    url = payload.document.documentUrl;
    mimetype = payload.document.mimetype;
    caption = payload.document.fileName || text;
  } else if (payload.sticker) {
    messageType = "sticker";
    url = payload.sticker.stickerUrl;
    mimetype = "image/webp";
    text = "";
  } else if (payload.location) {
    messageType = "location";
    url = payload.location.url;
    text = JSON.stringify({
      latitude: payload.location.latitude,
      longitude: payload.location.longitude,
      name: payload.location.name,
      address: payload.location.address,
    });
  }

  return { messageType, url, text, mimetype, fileSize, caption };
}
