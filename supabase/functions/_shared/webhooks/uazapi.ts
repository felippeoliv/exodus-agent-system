// =============================================================================
// UAZAPI WEBHOOK NORMALIZER
// =============================================================================

import type { MessageType } from "../types/index.ts";
import { normalizePhone } from "../utils/phone.ts";
import { createHash } from "../utils/hash.ts";
import { logger } from "../logger.ts";
import type {
  NormalizedWebhookMessage,
  UAZApiPayload,
  WebhookPayload,
} from "./types.ts";

/**
 * Normaliza payload UAZApi para formato padrao
 */
export async function normalizeUAZApi(
  body: WebhookPayload,
): Promise<NormalizedWebhookMessage | null> {
  try {
    const payload = body as UAZApiPayload;
    const message = payload.message;
    const chat = payload.chat;

    // Ignora mensagens proprias
    if (!message || message.fromMe === true) {
      return null;
    }

    // Extrai conteudo baseado no tipo
    const { messageType, text, mimetype, fileSize, mediaUrl, caption } =
      extractMessageContent(message, payload);

    // Telefone
    const rawPhone = message.sender_pn || chat?.phone || chat?.wa_chatid ||
      message.chatid || message.sender || "";
    const phone = normalizePhone(rawPhone);

    // Nome
    const name = message.senderName || message.pushName || chat?.name ||
      chat?.wa_name || chat?.wa_contactName || chat?.lead_fullName ||
      chat?.lead_name || phone;

    // Email (se disponivel)
    const email = chat?.lead_email || undefined;

    // Chat ID
    const chatId = message.chatid || message.key?.remoteJid || chat?.chatid ||
      chat?.wa_chatid || phone;

    // Grupo?
    const isGroup = message.isGroup || chat?.wa_isGroup ||
      chatId.includes("@g.us") || false;

    // Hash das credenciais
    const credentialsHash = await createHash(payload.token || "");

    return {
      messageId: message.messageid || message.id || message.key?.id ||
        crypto.randomUUID(),
      platform: "uazapi",
      timestamp: message.messageTimestamp
        ? message.messageTimestamp * 1000
        : Date.now(),
      phone,
      name,
      email,
      message: {
        type: messageType,
        text: typeof text === "string" ? text : "",
        url: mediaUrl || undefined,
        caption,
        mimetype: mimetype || undefined,
        fileSize: fileSize || undefined,
      },
      chatId,
      isGroup,
      isFromMe: message.fromMe || false,
      quotedMessageId: message.quotedMessageId ||
        message.contextInfo?.stanzaId || undefined,
      credentialsHash,
      rawPayload: body,
    };
  } catch (error) {
    logger.error("UAZApi normalization failed", { error });
    return null;
  }
}

/**
 * Extrai conteudo da mensagem baseado no tipo
 */
function extractMessageContent(
  message: UAZApiPayload["message"],
  payload: UAZApiPayload,
): {
  messageType: MessageType;
  text: string | null;
  mimetype: string | null;
  fileSize: number | null;
  mediaUrl: string | null;
  caption: string;
} {
  if (!message) {
    return {
      messageType: "text",
      text: null,
      mimetype: null,
      fileSize: null,
      mediaUrl: null,
      caption: "",
    };
  }

  let messageType: MessageType = "text";
  let text = null;
  let mimetype = null;
  let fileSize = null;
  let mediaUrl = null;
  let caption = "";

  switch (message.messageType) {
    case "TextMessage":
    case "Conversation":
    case "ExtendedTextMessage":
      messageType = "text";
      text = message.text || message.content || null;
      break;

    case "ImageMessage":
      messageType = "image";
      caption = message.text || message.caption || "";
      text = caption;
      mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
      mimetype = message.mimetype || "image/jpeg";
      fileSize = message.fileLength || message.size || null;
      break;

    case "VideoMessage":
      messageType = "video";
      caption = message.text || message.caption || "";
      text = caption;
      mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
      mimetype = message.mimetype || "video/mp4";
      fileSize = message.fileLength || message.size || null;
      break;

    case "AudioMessage":
    case "VoiceMessage":
    case "PttMessage":
      messageType = "audio";
      text = null;
      mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
      mimetype = message.mimetype || "audio/ogg";
      fileSize = message.fileLength || message.size || null;
      break;

    case "DocumentMessage":
      messageType = "document";
      caption = message.text || message.caption || message.fileName || "";
      text = caption;
      mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
      mimetype = message.mimetype || "application/pdf";
      fileSize = message.fileLength || message.size || null;
      break;

    case "StickerMessage":
      messageType = "sticker";
      text = "";
      mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
      mimetype = message.mimetype || "image/webp";
      fileSize = message.fileLength || message.size || null;
      break;

    case "ContactMessage": {
      messageType = "contact";
      let contactText: string | null = null;
      if (message.text) {
        contactText = message.text;
      } else if (
        typeof message.content === "object" &&
        message.content?.displayName
      ) {
        contactText = message.content.displayName;
      } else if (message.vcard) {
        contactText = message.vcard;
      }
      text = contactText;
      break;
    }

    case "LocationMessage":
      messageType = "location";
      text = JSON.stringify({
        latitude: message.latitude || message.degreesLatitude,
        longitude: message.longitude || message.degreesLongitude,
        name: message.name,
        address: message.address,
      });
      mediaUrl = payload.location?.url || null;
      break;

    default:
      logger.warn("Unsupported UAZApi message type", {
        data: { type: message.messageType },
      });
      return {
        messageType: "text",
        text: null,
        mimetype: null,
        fileSize: null,
        mediaUrl: null,
        caption: "",
      };
  }

  // Garante que text seja string | null
  const finalText = typeof text === "string" ? text : null;

  return {
    messageType,
    text: finalText,
    mimetype,
    fileSize,
    mediaUrl,
    caption,
  };
}
