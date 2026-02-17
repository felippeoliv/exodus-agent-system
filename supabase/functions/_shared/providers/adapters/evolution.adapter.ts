// =============================================================================
// EVOLUTION API ADAPTER - Provider não-oficial para WhatsApp
// =============================================================================

import type {
  EvolutionCredentials,
  IncomingMessage,
  MediaMessage,
  MessageContent,
  MessagingProvider,
  SendOptions,
  SendResult,
} from "../types.ts";
import { httpRequest } from "../utils/http.ts";
import { createHash } from "../utils/hash.ts";
import { normalizePhone } from "../../utils/phone.ts";

// =============================================================================
// INTERNAL TYPES
// =============================================================================

interface EvolutionWebhookPayload {
  event?: string;
  instance?: string;
  data?: {
    key?: {
      id?: string;
      remoteJid?: string;
      fromMe?: boolean;
    };
    pushName?: string;
    messageTimestamp?: number;
    message?: EvolutionMessage;
  };
}

interface EvolutionMessage {
  conversation?: string;
  extendedTextMessage?: { text?: string; contextInfo?: { stanzaId?: string } };
  imageMessage?: {
    url?: string;
    caption?: string;
    mimetype?: string;
    fileLength?: number;
    contextInfo?: { stanzaId?: string };
  };
  videoMessage?: {
    url?: string;
    caption?: string;
    mimetype?: string;
    fileLength?: number;
    contextInfo?: { stanzaId?: string };
  };
  audioMessage?: {
    url?: string;
    mimetype?: string;
    fileLength?: number;
    contextInfo?: { stanzaId?: string };
  };
  documentMessage?: {
    url?: string;
    fileName?: string;
    mimetype?: string;
    fileLength?: number;
    contextInfo?: { stanzaId?: string };
  };
  stickerMessage?: {
    url?: string;
    contextInfo?: { stanzaId?: string };
  };
  locationMessage?: {
    degreesLatitude?: number;
    degreesLongitude?: number;
    name?: string;
    address?: string;
    contextInfo?: { stanzaId?: string };
  };
}

// =============================================================================
// ADAPTER IMPLEMENTATION
// =============================================================================

export const evolutionAdapter: MessagingProvider<EvolutionCredentials> = {
  name: "evolution",
  type: "unofficial",
  apiVersion: "1.0",
  channel: "whatsapp",

  capabilities: {
    supportsTyping: true,
    supportsReadReceipts: true,
    supportsReactions: true,
    supportsEditing: false,
    supportsDeleting: true,
    maxTextLength: 4096,
    supportedMediaTypes: [
      "text",
      "image",
      "video",
      "audio",
      "document",
      "sticker",
      "location",
    ],
  },

  // ─────────────────────────────────────────────────────────────
  // CREDENTIALS
  // ─────────────────────────────────────────────────────────────

  parseCredentials(raw: Record<string, unknown>): EvolutionCredentials {
    const url = (raw.url || raw.baseUrl) as string;
    const apikey = raw.apikey as string;
    const instanceName = (raw.instanceName || raw.instance) as string;
    if (!url || !apikey || !instanceName) {
      throw new Error(
        "Evolution credentials require 'url', 'apikey', and 'instanceName'",
      );
    }
    return { provider: "evolution", url, apikey, instanceName };
  },

  // ─────────────────────────────────────────────────────────────
  // DETECTION
  // ─────────────────────────────────────────────────────────────

  detect(payload: unknown, _headers: Headers): boolean {
    const body = payload as EvolutionWebhookPayload;
    // Evolution envia event + instance + data.key.remoteJid
    return !!(body.event && body.instance && body.data?.key?.remoteJid);
  },

  // ─────────────────────────────────────────────────────────────
  // NORMALIZATION
  // ─────────────────────────────────────────────────────────────

  async normalize(
    payload: unknown,
    _headers: Headers,
  ): Promise<IncomingMessage | null> {
    const body = payload as EvolutionWebhookPayload;
    const data = body.data;

    if (!data) return null;

    const key = data.key;
    const message = data.message;

    // Validações básicas
    if (!key || !key.remoteJid || !message || key.fromMe === true) {
      return null;
    }

    const phone = normalizePhone(key.remoteJid);
    if (!phone) return null;

    const name = data.pushName || phone;
    const messageContent = extractMessageContent(message);
    const credentialsHash = await createHash(body.instance || "");

    // Extract quotedMessageId from contextInfo in any message type
    const quotedMessageId =
      message.extendedTextMessage?.contextInfo?.stanzaId ||
      message.imageMessage?.contextInfo?.stanzaId ||
      message.videoMessage?.contextInfo?.stanzaId ||
      message.audioMessage?.contextInfo?.stanzaId ||
      message.documentMessage?.contextInfo?.stanzaId ||
      message.stickerMessage?.contextInfo?.stanzaId ||
      message.locationMessage?.contextInfo?.stanzaId;

    return {
      id: key.id || crypto.randomUUID(),
      provider: "evolution",
      timestamp: (data.messageTimestamp || 0) * 1000,
      from: { channel: "whatsapp", channelId: phone, phone, name },
      chat: {
        id: key.remoteJid,
        isGroup: key.remoteJid.includes("@g.us"),
      },
      message: messageContent,
      quotedMessageId,
      credentialsHash,
      raw: payload,
    };
  },

  extractCredentialsHash(payload: unknown): string {
    const body = payload as EvolutionWebhookPayload;
    const input = body.instance || "";
    let hash = 0;
    for (let i = 0; i < input.length; i++) {
      const char = input.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16).padStart(8, "0");
  },

  // ─────────────────────────────────────────────────────────────
  // SENDING
  // ─────────────────────────────────────────────────────────────

  async sendText(
    credentials: EvolutionCredentials,
    to: string,
    text: string,
    _options?: SendOptions,
  ): Promise<SendResult> {
    const response = await httpRequest<{ key?: { id?: string } }>(
      `${credentials.url}/message/sendText/${credentials.instanceName}`,
      {
        method: "POST",
        headers: { apikey: credentials.apikey },
        body: { number: to, text },
      },
    );

    return {
      success: response.ok,
      messageId: response.data?.key?.id,
      error: response.error,
      raw: response.data,
    };
  },

  async sendMedia(
    credentials: EvolutionCredentials,
    to: string,
    media: MediaMessage,
    _options?: SendOptions,
  ): Promise<SendResult> {
    let endpoint = "";
    const body: Record<string, unknown> = {
      number: to,
      mediaUrl: media.url,
    };

    if (media.caption) body.caption = media.caption;
    if (media.filename) body.fileName = media.filename;

    switch (media.type) {
      case "image":
        endpoint = `/message/sendMedia/${credentials.instanceName}`;
        body.mediatype = "image";
        break;
      case "video":
        endpoint = `/message/sendMedia/${credentials.instanceName}`;
        body.mediatype = "video";
        break;
      case "audio":
        endpoint = `/message/sendWhatsAppAudio/${credentials.instanceName}`;
        break;
      case "document":
        endpoint = `/message/sendMedia/${credentials.instanceName}`;
        body.mediatype = "document";
        break;
      default:
        return {
          success: false,
          error: `Unsupported media type: ${media.type}`,
        };
    }

    const response = await httpRequest<{ key?: { id?: string } }>(
      `${credentials.url}${endpoint}`,
      {
        method: "POST",
        headers: { apikey: credentials.apikey },
        body,
      },
    );

    return {
      success: response.ok,
      messageId: response.data?.key?.id,
      error: response.error,
      raw: response.data,
    };
  },

  // ─────────────────────────────────────────────────────────────
  // ACTIONS
  // ─────────────────────────────────────────────────────────────

  async setPresence(
    credentials: EvolutionCredentials,
    to: string,
    presence: "composing" | "paused",
  ): Promise<void> {
    await httpRequest(
      `${credentials.url}/chat/presence/${credentials.instanceName}`,
      {
        method: "POST",
        headers: { apikey: credentials.apikey },
        body: { number: to, presence },
      },
    );
  },

  async markAsRead(
    credentials: EvolutionCredentials,
    messageId: string,
  ): Promise<void> {
    await httpRequest(
      `${credentials.url}/chat/markMessageAsRead/${credentials.instanceName}`,
      {
        method: "PUT",
        headers: { apikey: credentials.apikey },
        body: { read_messages: [{ id: messageId }] },
      },
    );
  },

  async react(
    credentials: EvolutionCredentials,
    messageId: string,
    emoji: string,
  ): Promise<void> {
    await httpRequest(
      `${credentials.url}/message/sendReaction/${credentials.instanceName}`,
      {
        method: "POST",
        headers: { apikey: credentials.apikey },
        body: { key: { id: messageId }, reaction: emoji },
      },
    );
  },
};

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

function extractMessageContent(message: EvolutionMessage): MessageContent {
  // Text
  if (message.conversation) {
    return { type: "text", text: message.conversation };
  }

  if (message.extendedTextMessage?.text) {
    return { type: "text", text: message.extendedTextMessage.text };
  }

  // Image
  if (message.imageMessage) {
    return {
      type: "image",
      url: message.imageMessage.url || "",
      caption: message.imageMessage.caption,
      mimeType: message.imageMessage.mimetype,
    };
  }

  // Video
  if (message.videoMessage) {
    return {
      type: "video",
      url: message.videoMessage.url || "",
      caption: message.videoMessage.caption,
      mimeType: message.videoMessage.mimetype,
    };
  }

  // Audio
  if (message.audioMessage) {
    return {
      type: "audio",
      url: message.audioMessage.url || "",
      mimeType: message.audioMessage.mimetype,
    };
  }

  // Document
  if (message.documentMessage) {
    return {
      type: "document",
      url: message.documentMessage.url || "",
      filename: message.documentMessage.fileName || "document",
      mimeType: message.documentMessage.mimetype,
    };
  }

  // Sticker
  if (message.stickerMessage) {
    return {
      type: "sticker",
      url: message.stickerMessage.url || "",
    };
  }

  // Location
  if (message.locationMessage) {
    return {
      type: "location",
      latitude: message.locationMessage.degreesLatitude || 0,
      longitude: message.locationMessage.degreesLongitude || 0,
      name: message.locationMessage.name,
      address: message.locationMessage.address,
    };
  }

  // Fallback
  return { type: "text", text: "" };
}
