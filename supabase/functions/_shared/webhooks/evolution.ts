// =============================================================================
// EVOLUTION API WEBHOOK NORMALIZER
// =============================================================================

import type { MessageType } from "../types/index.ts";
import { normalizePhone } from "../utils/phone.ts";
import { createHash } from "../utils/hash.ts";
import { logger } from "../logger.ts";
import type {
  EvolutionPayload,
  NormalizedWebhookMessage,
  WebhookPayload,
} from "./types.ts";

/**
 * Normaliza payload Evolution API para formato padrao
 */
export async function normalizeEvolution(
  body: WebhookPayload,
): Promise<NormalizedWebhookMessage | null> {
  try {
    const payload = body as EvolutionPayload;
    const data = payload.data;
    if (!data) return null;

    const key = data.key;
    const message = data.message;

    // Validacoes basicas
    if (!key || !key.remoteJid || !message || key.fromMe === true) {
      return null;
    }

    // Telefone
    const rawPhone = key.remoteJid;
    const phone = normalizePhone(rawPhone);

    // Nome
    const name = data.pushName || phone;

    // Extrai conteudo baseado no tipo
    const { messageType, text, url, mimetype, fileSize, caption } =
      extractMessageContent(message);

    // Hash das credenciais
    const credentialsHash = await createHash(payload.instance || "");

    return {
      messageId: key.id || crypto.randomUUID(),
      platform: "evolution",
      timestamp: (data.messageTimestamp || 0) * 1000,
      phone,
      name,
      message: {
        type: messageType,
        text,
        url,
        caption,
        mimetype,
        fileSize,
      },
      chatId: key.remoteJid,
      isGroup: key.remoteJid.includes("@g.us"),
      isFromMe: false,
      credentialsHash,
      rawPayload: body,
    };
  } catch (error) {
    logger.error("Evolution normalization failed", { error });
    return null;
  }
}

/**
 * Tipo do message do Evolution
 */
type EvolutionMessage = NonNullable<
  NonNullable<EvolutionPayload["data"]>["message"]
>;

/**
 * Extrai conteudo da mensagem baseado no tipo
 */
function extractMessageContent(
  message: EvolutionMessage | undefined,
): {
  messageType: MessageType;
  text: string;
  url?: string;
  mimetype?: string;
  fileSize?: number;
  caption: string;
} {
  if (!message) {
    return {
      messageType: "text",
      text: "",
      caption: "",
    };
  }

  let messageType: MessageType = "text";
  let text = "";
  let url;
  let mimetype;
  let fileSize;
  let caption = "";

  if (message.conversation) {
    text = message.conversation;
  } else if (message.extendedTextMessage) {
    text = message.extendedTextMessage.text || "";
  } else if (message.imageMessage) {
    messageType = "image";
    caption = message.imageMessage.caption || "";
    text = caption;
    url = message.imageMessage.url;
    mimetype = message.imageMessage.mimetype;
    fileSize = message.imageMessage.fileLength;
  } else if (message.videoMessage) {
    messageType = "video";
    caption = message.videoMessage.caption || "";
    text = caption;
    url = message.videoMessage.url;
    mimetype = message.videoMessage.mimetype;
    fileSize = message.videoMessage.fileLength;
  } else if (message.audioMessage) {
    messageType = "audio";
    url = message.audioMessage.url;
    mimetype = message.audioMessage.mimetype;
    fileSize = message.audioMessage.fileLength;
  } else if (message.documentMessage) {
    messageType = "document";
    caption = message.documentMessage.fileName || "";
    text = caption;
    url = message.documentMessage.url;
    mimetype = message.documentMessage.mimetype;
    fileSize = message.documentMessage.fileLength;
  } else if (message.stickerMessage) {
    messageType = "sticker";
    url = message.stickerMessage.url;
    mimetype = "image/webp";
  } else if (message.locationMessage) {
    messageType = "location";
    text = JSON.stringify({
      latitude: message.locationMessage.degreesLatitude,
      longitude: message.locationMessage.degreesLongitude,
      name: message.locationMessage.name,
      address: message.locationMessage.address,
    });
  }

  return { messageType, text, url, mimetype, fileSize, caption };
}
