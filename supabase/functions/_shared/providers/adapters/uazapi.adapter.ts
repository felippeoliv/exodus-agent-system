// =============================================================================
// UAZAPI ADAPTER - Provider não-oficial para WhatsApp
// =============================================================================

import type {
  IncomingMessage,
  MediaMessage,
  MessageContent,
  MessagingProvider,
  SendOptions,
  SendResult,
  UAZApiCredentials,
} from "../types.ts";
import { httpRequest } from "../utils/http.ts";
import { createHash } from "../utils/hash.ts";
import { normalizePhone } from "../../utils/phone.ts";

// =============================================================================
// INTERNAL TYPES
// =============================================================================

interface UAZApiWebhookPayload {
  message?: UAZApiMessage;
  chat?: UAZApiChat;
  token?: string;
  location?: { url?: string };
}

interface UAZApiMessage {
  messageid?: string;
  id?: string;
  key?: { id?: string; remoteJid?: string };
  fromMe?: boolean;
  isGroup?: boolean;
  messageType?: string;
  text?: string;
  content?: unknown;
  caption?: string;
  messageTimestamp?: number;
  sender_pn?: string;
  chatid?: string;
  sender?: string;
  senderName?: string;
  pushName?: string;
  fileURL?: string;
  mediaUrl?: string;
  url?: string;
  mimetype?: string;
  fileLength?: number;
  size?: number;
  fileName?: string;
  vcard?: string;
  latitude?: number;
  longitude?: number;
  degreesLatitude?: number;
  degreesLongitude?: number;
  name?: string;
  address?: string;
  quotedMessageId?: string;
  contextInfo?: { stanzaId?: string };
}

interface UAZApiChat {
  phone?: string;
  wa_chatid?: string;
  chatid?: string;
  name?: string;
  wa_name?: string;
  wa_contactName?: string;
  lead_fullName?: string;
  lead_name?: string;
  lead_email?: string;
  wa_isGroup?: boolean;
}

// =============================================================================
// ADAPTER IMPLEMENTATION
// =============================================================================

export const uazapiAdapter: MessagingProvider<UAZApiCredentials> = {
  name: "uazapi",
  type: "unofficial",
  apiVersion: "1.0",
  channel: "whatsapp",

  capabilities: {
    supportsTyping: true,
    supportsReadReceipts: false,
    supportsReactions: false,
    supportsEditing: false,
    supportsDeleting: false,
    maxTextLength: 4096,
    supportedMediaTypes: [
      "text",
      "image",
      "video",
      "audio",
      "document",
      "sticker",
      "location",
      "contact",
    ],
  },

  // ─────────────────────────────────────────────────────────────
  // CREDENTIALS
  // ─────────────────────────────────────────────────────────────

  parseCredentials(raw: Record<string, unknown>): UAZApiCredentials {
    const url = (raw.url || raw.instanceUrl || raw.baseUrl) as string;
    const token = raw.token as string;
    if (!url || !token) {
      throw new Error("UAZApi credentials require 'url' and 'token'");
    }
    return { provider: "uazapi", url, token };
  },

  // ─────────────────────────────────────────────────────────────
  // DETECTION
  // ─────────────────────────────────────────────────────────────

  detect(_payload: unknown, headers: Headers): boolean {
    const userAgent = headers.get("user-agent") || "";
    // UAZApi envia User-Agent: uazapiGO-Webhook/1.0
    return userAgent.toLowerCase().includes("uazapigo-webhook");
  },

  // ─────────────────────────────────────────────────────────────
  // NORMALIZATION
  // ─────────────────────────────────────────────────────────────

  async normalize(
    payload: unknown,
    _headers: Headers,
  ): Promise<IncomingMessage | null> {
    const body = payload as UAZApiWebhookPayload;
    const message = body.message;
    const chat = body.chat;

    // Ignora mensagens próprias ou inválidas
    if (!message || message.fromMe === true) {
      return null;
    }

    // Telefone
    const rawPhone = message.sender_pn || chat?.phone || chat?.wa_chatid ||
      message.chatid || message.sender || "";
    const phone = normalizePhone(rawPhone);

    if (!phone) return null;

    // Nome
    const name = message.senderName || message.pushName || chat?.name ||
      chat?.wa_name || chat?.wa_contactName || chat?.lead_fullName ||
      chat?.lead_name || phone;

    // Email
    const email = chat?.lead_email;

    // Chat ID
    const chatId = message.chatid || message.key?.remoteJid || chat?.chatid ||
      chat?.wa_chatid || phone;

    // É grupo?
    const isGroup = message.isGroup || chat?.wa_isGroup ||
      chatId.includes("@g.us") || false;

    // Extrai conteúdo
    const messageContent = extractMessageContent(message, body);

    // Hash das credenciais
    const credentialsHash = await createHash(body.token || "");

    // Quoted message ID (resposta a outra mensagem)
    const quotedMessageId = message.quotedMessageId ||
      message.contextInfo?.stanzaId;

    return {
      id: message.messageid || message.id || message.key?.id ||
        crypto.randomUUID(),
      provider: "uazapi",
      timestamp: message.messageTimestamp
        ? message.messageTimestamp * 1000
        : Date.now(),
      from: { channel: "whatsapp", channelId: phone, phone, name, email },
      chat: { id: chatId, isGroup },
      message: messageContent,
      quotedMessageId,
      credentialsHash,
      raw: payload,
    };
  },

  extractCredentialsHash(payload: unknown): string {
    const body = payload as UAZApiWebhookPayload;
    // Nota: Retorna hash síncrono simples para compatibilidade
    // O normalize usa a versão async
    const token = body.token || "";
    let hash = 0;
    for (let i = 0; i < token.length; i++) {
      const char = token.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16).padStart(8, "0");
  },

  // ─────────────────────────────────────────────────────────────
  // SENDING
  // ─────────────────────────────────────────────────────────────

  async sendText(
    credentials: UAZApiCredentials,
    to: string,
    text: string,
    _options?: SendOptions,
  ): Promise<SendResult> {
    const response = await httpRequest<{ key?: { id?: string }; id?: string }>(
      `${credentials.url}/send/text`,
      {
        method: "POST",
        headers: { token: credentials.token },
        body: { number: to, text },
      },
    );

    return {
      success: response.ok,
      messageId: response.data?.key?.id || response.data?.id,
      error: response.error,
      raw: response.data,
    };
  },

  async sendMedia(
    credentials: UAZApiCredentials,
    to: string,
    media: MediaMessage,
    _options?: SendOptions,
  ): Promise<SendResult> {
    // Audio tem endpoint específico
    const endpoint = media.type === "audio" ? "/send/audio" : "/send/media";

    const body: Record<string, unknown> = {
      number: to,
      type: media.type,
      file: media.url,
    };

    // Caption para imagens/vídeos
    if (media.caption && (media.type === "image" || media.type === "video")) {
      body.text = media.caption;
    }

    // Nome do documento
    if (media.filename && media.type === "document") {
      body.docName = media.filename;
    }

    const response = await httpRequest<{ key?: { id?: string }; id?: string }>(
      `${credentials.url}${endpoint}`,
      {
        method: "POST",
        headers: { token: credentials.token },
        body,
      },
    );

    return {
      success: response.ok,
      messageId: response.data?.key?.id || response.data?.id,
      error: response.error,
      raw: response.data,
    };
  },

  // ─────────────────────────────────────────────────────────────
  // ACTIONS
  // ─────────────────────────────────────────────────────────────

  async setPresence(
    credentials: UAZApiCredentials,
    to: string,
    presence: "composing" | "paused",
  ): Promise<void> {
    await httpRequest(`${credentials.url}/message/presence`, {
      method: "POST",
      headers: { token: credentials.token },
      body: { number: to, presence },
    });
  },
};

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

function extractMessageContent(
  message: UAZApiMessage,
  _payload: UAZApiWebhookPayload,
): MessageContent {
  const messageType = message.messageType || "";

  // Text
  if (
    messageType === "TextMessage" ||
    messageType === "Conversation" ||
    messageType === "ExtendedTextMessage"
  ) {
    return {
      type: "text",
      text: message.text || (message.content as string) || "",
    };
  }

  // Image
  if (messageType === "ImageMessage") {
    return {
      type: "image",
      url: message.fileURL || message.mediaUrl || message.url || "",
      caption: message.text || message.caption,
      mimeType: message.mimetype,
    };
  }

  // Video
  if (messageType === "VideoMessage") {
    return {
      type: "video",
      url: message.fileURL || message.mediaUrl || message.url || "",
      caption: message.text || message.caption,
      mimeType: message.mimetype,
    };
  }

  // Audio
  if (
    messageType === "AudioMessage" ||
    messageType === "VoiceMessage" ||
    messageType === "PttMessage"
  ) {
    return {
      type: "audio",
      url: message.fileURL || message.mediaUrl || message.url || "",
      mimeType: message.mimetype,
    };
  }

  // Document
  if (messageType === "DocumentMessage") {
    return {
      type: "document",
      url: message.fileURL || message.mediaUrl || message.url || "",
      filename: message.fileName || message.text || "document",
      mimeType: message.mimetype,
    };
  }

  // Sticker
  if (messageType === "StickerMessage") {
    return {
      type: "sticker",
      url: message.fileURL || message.mediaUrl || message.url || "",
    };
  }

  // Location
  if (messageType === "LocationMessage") {
    return {
      type: "location",
      latitude: message.latitude || message.degreesLatitude || 0,
      longitude: message.longitude || message.degreesLongitude || 0,
      name: message.name,
      address: message.address,
    };
  }

  // Contact
  if (messageType === "ContactMessage") {
    return {
      type: "contact",
      vcard: message.vcard || "",
      name: message.name,
    };
  }

  // Fallback: texto vazio
  return { type: "text", text: message.text || "" };
}
