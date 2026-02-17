// =============================================================================
// INSTAGRAM ADAPTER - Provider oficial via Meta Graph API
// =============================================================================

import type {
  BaseCredentials,
  IncomingMessage,
  MediaMessage,
  MessageContent,
  MessagingProvider,
  SendOptions,
  SendResult,
} from "../types.ts";
import { httpRequest } from "../utils/http.ts";
import { createHash } from "../utils/hash.ts";

// =============================================================================
// CREDENTIALS
// =============================================================================

export interface InstagramCredentials extends BaseCredentials {
  provider: "instagram";
  pageAccessToken: string;
  pageId: string;
}

// =============================================================================
// INTERNAL TYPES
// =============================================================================

interface InstagramWebhookPayload {
  object?: string;
  entry?: InstagramEntry[];
}

interface InstagramEntry {
  id?: string;
  time?: number;
  messaging?: InstagramMessaging[];
}

interface InstagramMessaging {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    attachments?: InstagramAttachment[];
    reply_to?: { mid?: string };
  };
}

interface InstagramAttachment {
  type?: string;
  payload?: {
    url?: string;
    sticker_id?: number;
  };
}

// =============================================================================
// ADAPTER IMPLEMENTATION
// =============================================================================

export const instagramAdapter: MessagingProvider<InstagramCredentials> = {
  name: "instagram",
  type: "official",
  apiVersion: "v21.0",
  channel: "instagram",

  capabilities: {
    supportsTyping: true,
    supportsReadReceipts: false,
    supportsReactions: false,
    supportsEditing: false,
    supportsDeleting: false,
    maxTextLength: 1000,
    supportedMediaTypes: ["text", "image", "video"],
  },

  // ─────────────────────────────────────────────────────────────
  // CREDENTIALS
  // ─────────────────────────────────────────────────────────────

  parseCredentials(raw: Record<string, unknown>): InstagramCredentials {
    const pageAccessToken = raw.pageAccessToken as string;
    const pageId = raw.pageId as string;
    if (!pageAccessToken || !pageId) {
      throw new Error(
        "Instagram credentials require 'pageAccessToken' and 'pageId'",
      );
    }
    return {
      provider: "instagram",
      url: (raw.url ||
        `https://graph.facebook.com/${instagramAdapter.apiVersion}`) as string,
      pageAccessToken,
      pageId,
    };
  },

  // ─────────────────────────────────────────────────────────────
  // DETECTION
  // ─────────────────────────────────────────────────────────────

  detect(payload: unknown, _headers: Headers): boolean {
    const body = payload as InstagramWebhookPayload;
    return body.object === "instagram";
  },

  // ─────────────────────────────────────────────────────────────
  // NORMALIZATION
  // ─────────────────────────────────────────────────────────────

  async normalize(
    payload: unknown,
    _headers: Headers,
  ): Promise<IncomingMessage | null> {
    const body = payload as InstagramWebhookPayload;

    if (body.object !== "instagram" || !body.entry?.length) {
      return null;
    }

    const entry = body.entry[0];
    const messaging = entry.messaging?.[0];
    if (!messaging?.message || !messaging.sender?.id) {
      return null;
    }

    const senderId = messaging.sender.id;
    const recipientId = messaging.recipient?.id || "";
    const msg = messaging.message;

    const messageContent = extractMessageContent(msg);
    const credentialsHash = await createHash(recipientId);

    const quotedMessageId = msg.reply_to?.mid;

    return {
      id: msg.mid || crypto.randomUUID(),
      provider: "instagram",
      timestamp: (messaging.timestamp || 0) * 1000,
      from: {
        channel: "instagram",
        channelId: senderId,
        name: senderId,
      },
      chat: {
        id: `${senderId}_${recipientId}`,
        isGroup: false,
      },
      message: messageContent,
      quotedMessageId,
      credentialsHash,
      raw: payload,
    };
  },

  extractCredentialsHash(payload: unknown): string {
    const body = payload as InstagramWebhookPayload;
    const recipientId = body.entry?.[0]?.messaging?.[0]?.recipient?.id || "";
    let hash = 0;
    for (let i = 0; i < recipientId.length; i++) {
      const char = recipientId.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16).padStart(8, "0");
  },

  // ─────────────────────────────────────────────────────────────
  // SENDING
  // ─────────────────────────────────────────────────────────────

  async sendText(
    credentials: InstagramCredentials,
    to: string,
    text: string,
    _options?: SendOptions,
  ): Promise<SendResult> {
    const response = await httpRequest<{ message_id?: string }>(
      `${credentials.url}/me/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${credentials.pageAccessToken}` },
        body: {
          recipient: { id: to },
          message: { text },
        },
      },
    );

    return {
      success: response.ok,
      messageId: response.data?.message_id,
      error: response.error,
      raw: response.data,
    };
  },

  async sendMedia(
    credentials: InstagramCredentials,
    to: string,
    media: MediaMessage,
    _options?: SendOptions,
  ): Promise<SendResult> {
    const attachmentType = media.type === "video" ? "video" : "image";

    const response = await httpRequest<{ message_id?: string }>(
      `${credentials.url}/me/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${credentials.pageAccessToken}` },
        body: {
          recipient: { id: to },
          message: {
            attachment: {
              type: attachmentType,
              payload: { url: media.url, is_reusable: true },
            },
          },
        },
      },
    );

    return {
      success: response.ok,
      messageId: response.data?.message_id,
      error: response.error,
      raw: response.data,
    };
  },

  // ─────────────────────────────────────────────────────────────
  // ACTIONS
  // ─────────────────────────────────────────────────────────────

  async setPresence(
    credentials: InstagramCredentials,
    to: string,
    presence: "composing" | "paused",
  ): Promise<void> {
    const senderAction = presence === "composing" ? "typing_on" : "typing_off";
    await httpRequest(`${credentials.url}/me/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${credentials.pageAccessToken}` },
      body: {
        recipient: { id: to },
        sender_action: senderAction,
      },
    });
  },
};

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

function extractMessageContent(
  msg: NonNullable<InstagramMessaging["message"]>,
): MessageContent {
  // Text message
  if (msg.text && (!msg.attachments || msg.attachments.length === 0)) {
    return { type: "text", text: msg.text };
  }

  // Attachment
  if (msg.attachments?.length) {
    const attachment = msg.attachments[0];

    if (attachment.type === "image" && attachment.payload?.url) {
      return {
        type: "image",
        url: attachment.payload.url,
        caption: msg.text,
      };
    }

    if (attachment.type === "video" && attachment.payload?.url) {
      return {
        type: "video",
        url: attachment.payload.url,
        caption: msg.text,
      };
    }

    if (attachment.type === "audio" && attachment.payload?.url) {
      return {
        type: "audio",
        url: attachment.payload.url,
      };
    }
  }

  // Fallback
  return { type: "text", text: msg.text || "" };
}
