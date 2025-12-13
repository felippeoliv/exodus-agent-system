// =============================================================================
// WEBHOOK TYPES - Tipos para payloads de plataformas WhatsApp
// =============================================================================

import type { Message } from "../types/index.ts";

/** Plataforma WhatsApp suportada */
export type WebhookPlatform = "uazapi" | "z-api" | "evolution";

/** Mensagem normalizada de webhook */
export interface NormalizedWebhookMessage {
  messageId: string;
  platform: WebhookPlatform;
  timestamp: number;
  phone: string;
  name: string;
  email?: string;
  message: Message;
  chatId: string;
  isGroup: boolean;
  isFromMe: boolean;
  quotedMessageId?: string;
  credentialsHash: string;
  rawPayload: Record<string, unknown>;
}

/** Payload generico de webhook */
export interface WebhookPayload {
  [key: string]: unknown;
}

// =============================================================================
// UAZAPI TYPES
// =============================================================================

export interface UAZApiPayload extends WebhookPayload {
  message?: {
    messageid?: string;
    id?: string;
    key?: {
      id?: string;
      remoteJid?: string;
    };
    messageType?: string;
    messageTimestamp?: number;
    text?: string;
    content?: string | { displayName?: string };
    fromMe?: boolean;
    sender_pn?: string;
    chatid?: string;
    sender?: string;
    senderName?: string;
    pushName?: string;
    isGroup?: boolean;
    quotedMessageId?: string;
    contextInfo?: { stanzaId?: string };
    fileURL?: string;
    mediaUrl?: string;
    url?: string;
    caption?: string;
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
  };
  chat?: {
    phone?: string;
    wa_chatid?: string;
    chatid?: string;
    name?: string;
    wa_name?: string;
    wa_contactName?: string;
    wa_isGroup?: boolean;
    lead_fullName?: string;
    lead_name?: string;
    lead_email?: string;
  };
  location?: {
    url?: string;
  };
  token?: string;
}

// =============================================================================
// Z-API TYPES
// =============================================================================

export interface ZApiPayload extends WebhookPayload {
  type?: string;
  fromMe?: boolean;
  phone?: string;
  messageId?: string;
  timestamp?: number;
  senderName?: string;
  chatName?: string;
  chatId?: string;
  isGroup?: boolean;
  text?: {
    message?: string;
  };
  audio?: {
    audioUrl?: string;
    mimetype?: string;
  };
  image?: {
    imageUrl?: string;
    mimetype?: string;
    caption?: string;
  };
  video?: {
    videoUrl?: string;
    mimetype?: string;
    caption?: string;
  };
  document?: {
    documentUrl?: string;
    mimetype?: string;
    fileName?: string;
  };
  sticker?: {
    stickerUrl?: string;
  };
  location?: {
    url?: string;
    latitude?: number;
    longitude?: number;
    name?: string;
    address?: string;
  };
}

// =============================================================================
// EVOLUTION API TYPES
// =============================================================================

export interface EvolutionPayload extends WebhookPayload {
  event?: string;
  instance?: string;
  data?: {
    key?: {
      id?: string;
      remoteJid?: string;
      fromMe?: boolean;
    };
    messageTimestamp?: number;
    pushName?: string;
    message?: {
      conversation?: string;
      extendedTextMessage?: {
        text?: string;
      };
      imageMessage?: {
        url?: string;
        mimetype?: string;
        fileLength?: number;
        caption?: string;
      };
      videoMessage?: {
        url?: string;
        mimetype?: string;
        fileLength?: number;
        caption?: string;
      };
      audioMessage?: {
        url?: string;
        mimetype?: string;
        fileLength?: number;
      };
      documentMessage?: {
        url?: string;
        mimetype?: string;
        fileLength?: number;
        fileName?: string;
      };
      stickerMessage?: {
        url?: string;
      };
      locationMessage?: {
        degreesLatitude?: number;
        degreesLongitude?: number;
        name?: string;
        address?: string;
      };
    };
  };
}
