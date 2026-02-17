// =============================================================================
// Z-API ADAPTER - Provider não-oficial para WhatsApp
// =============================================================================

import type {
  IncomingMessage,
  MediaMessage,
  MessageContent,
  MessagingProvider,
  SendOptions,
  SendResult,
  ZApiCredentials,
} from "../types.ts";
import { httpRequest } from "../utils/http.ts";
import { createHash } from "../utils/hash.ts";
import { normalizePhone } from "../../utils/phone.ts";

// =============================================================================
// INTERNAL TYPES
// =============================================================================

interface ZApiWebhookPayload {
  type?: string;
  phone?: string;
  fromMe?: boolean;
  messageId?: string;
  timestamp?: number;
  senderName?: string;
  chatName?: string;
  chatId?: string;
  isGroup?: boolean;
  quotedMessageId?: string;
  text?: { message?: string };
  audio?: { audioUrl?: string; mimetype?: string };
  image?: { imageUrl?: string; mimetype?: string; caption?: string };
  video?: { videoUrl?: string; mimetype?: string; caption?: string };
  document?: { documentUrl?: string; mimetype?: string; fileName?: string };
  sticker?: { stickerUrl?: string };
  location?: {
    latitude?: number;
    longitude?: number;
    name?: string;
    address?: string;
    url?: string;
  };
}

// =============================================================================
// ADAPTER IMPLEMENTATION
// =============================================================================

export const zapiAdapter: MessagingProvider<ZApiCredentials> = {
  name: "z-api",
  type: "unofficial",
  apiVersion: "1.0",
  channel: "whatsapp",

  capabilities: {
    supportsTyping: true,
    supportsReadReceipts: true,
    supportsReactions: false,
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

  parseCredentials(raw: Record<string, unknown>): ZApiCredentials {
    const url = (raw.url || raw.instanceUrl) as string;
    const token = raw.token as string;
    const clientToken = raw.clientToken as string;
    if (!url || !token || !clientToken) {
      throw new Error(
        "Z-API credentials require 'url', 'token', and 'clientToken'",
      );
    }
    return { provider: "z-api", url, token, clientToken };
  },

  // ─────────────────────────────────────────────────────────────
  // DETECTION
  // ─────────────────────────────────────────────────────────────

  detect(payload: unknown, headers: Headers): boolean {
    // Z-API envia z-api-token no header
    const zapiToken = headers.get("z-api-token");
    if (zapiToken) return true;

    // Ou payload com type: ReceivedCallback
    const body = payload as ZApiWebhookPayload;
    return body.type === "ReceivedCallback";
  },

  // ─────────────────────────────────────────────────────────────
  // NORMALIZATION
  // ─────────────────────────────────────────────────────────────

  async normalize(
    payload: unknown,
    headers: Headers,
  ): Promise<IncomingMessage | null> {
    const body = payload as ZApiWebhookPayload;

    // Ignora se não for callback ou for mensagem própria
    if (body.type !== "ReceivedCallback" || body.fromMe === true) {
      return null;
    }

    const phone = normalizePhone(body.phone || "");
    if (!phone) return null;

    // Extrai conteúdo
    const messageContent = extractMessageContent(body);

    // Hash das credenciais (do header z-api-token)
    const token = headers.get("z-api-token") || "";
    const credentialsHash = await createHash(token);

    return {
      id: body.messageId || crypto.randomUUID(),
      provider: "z-api",
      timestamp: body.timestamp || Date.now(),
      from: {
        channel: "whatsapp",
        channelId: phone,
        phone,
        name: body.senderName || body.chatName || phone,
      },
      chat: {
        id: body.chatId || phone,
        isGroup: body.isGroup || false,
      },
      message: messageContent,
      quotedMessageId: body.quotedMessageId,
      credentialsHash,
      raw: payload,
    };
  },

  extractCredentialsHash(payload: unknown): string {
    // Z-API: hash baseado no token do header (não disponível aqui)
    // Retorna hash do messageId como fallback
    const body = payload as ZApiWebhookPayload;
    const input = body.messageId || "";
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
    credentials: ZApiCredentials,
    to: string,
    text: string,
    _options?: SendOptions,
  ): Promise<SendResult> {
    const response = await httpRequest<{ messageId?: string }>(
      `${credentials.url}/send-text`,
      {
        method: "POST",
        headers: {
          "Client-Token": credentials.clientToken,
          "Authorization": `Bearer ${credentials.token}`,
        },
        body: { phone: to, message: text },
      },
    );

    return {
      success: response.ok,
      messageId: response.data?.messageId,
      error: response.error,
      raw: response.data,
    };
  },

  async sendMedia(
    credentials: ZApiCredentials,
    to: string,
    media: MediaMessage,
    _options?: SendOptions,
  ): Promise<SendResult> {
    let endpoint = "";
    const body: Record<string, unknown> = { phone: to };

    switch (media.type) {
      case "image":
        endpoint = "/send-image";
        body.image = media.url;
        if (media.caption) body.caption = media.caption;
        break;
      case "video":
        endpoint = "/send-video";
        body.video = media.url;
        if (media.caption) body.caption = media.caption;
        break;
      case "audio":
        endpoint = "/send-audio";
        body.audio = media.url;
        break;
      case "document":
        endpoint = "/send-document";
        body.document = media.url;
        if (media.filename) body.fileName = media.filename;
        break;
      default:
        return {
          success: false,
          error: `Unsupported media type: ${media.type}`,
        };
    }

    const response = await httpRequest<{ messageId?: string }>(
      `${credentials.url}${endpoint}`,
      {
        method: "POST",
        headers: {
          "Client-Token": credentials.clientToken,
          "Authorization": `Bearer ${credentials.token}`,
        },
        body,
      },
    );

    return {
      success: response.ok,
      messageId: response.data?.messageId,
      error: response.error,
      raw: response.data,
    };
  },

  // ─────────────────────────────────────────────────────────────
  // ACTIONS
  // ─────────────────────────────────────────────────────────────

  async setPresence(
    credentials: ZApiCredentials,
    to: string,
    presence: "composing" | "paused",
  ): Promise<void> {
    const endpoint = presence === "composing" ? "/typing" : "/typing-stop";
    await httpRequest(`${credentials.url}${endpoint}`, {
      method: "POST",
      headers: {
        "Client-Token": credentials.clientToken,
        "Authorization": `Bearer ${credentials.token}`,
      },
      body: { phone: to },
    });
  },

  async markAsRead(
    credentials: ZApiCredentials,
    messageId: string,
  ): Promise<void> {
    await httpRequest(`${credentials.url}/read-message`, {
      method: "POST",
      headers: {
        "Client-Token": credentials.clientToken,
        "Authorization": `Bearer ${credentials.token}`,
      },
      body: { messageId },
    });
  },
};

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

function extractMessageContent(payload: ZApiWebhookPayload): MessageContent {
  // Audio
  if (payload.audio?.audioUrl) {
    return {
      type: "audio",
      url: payload.audio.audioUrl,
      mimeType: payload.audio.mimetype || "audio/ogg",
    };
  }

  // Image
  if (payload.image?.imageUrl) {
    return {
      type: "image",
      url: payload.image.imageUrl,
      caption: payload.image.caption,
      mimeType: payload.image.mimetype || "image/jpeg",
    };
  }

  // Video
  if (payload.video?.videoUrl) {
    return {
      type: "video",
      url: payload.video.videoUrl,
      caption: payload.video.caption,
      mimeType: payload.video.mimetype || "video/mp4",
    };
  }

  // Document
  if (payload.document?.documentUrl) {
    return {
      type: "document",
      url: payload.document.documentUrl,
      filename: payload.document.fileName || "document",
      mimeType: payload.document.mimetype,
    };
  }

  // Sticker
  if (payload.sticker?.stickerUrl) {
    return {
      type: "sticker",
      url: payload.sticker.stickerUrl,
    };
  }

  // Location
  if (payload.location?.latitude !== undefined) {
    return {
      type: "location",
      latitude: payload.location.latitude,
      longitude: payload.location.longitude || 0,
      name: payload.location.name,
      address: payload.location.address,
    };
  }

  // Text (default)
  return {
    type: "text",
    text: payload.text?.message || "",
  };
}
