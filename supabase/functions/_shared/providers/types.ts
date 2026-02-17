// =============================================================================
// PROVIDER TYPES - Interfaces e tipos para Messaging Providers
// =============================================================================
// Arquitetura Adapter Pattern para integrar múltiplos providers de mensageria
// (WhatsApp via UAZApi, Z-API, Evolution, e futuramente WhatsApp Cloud API)

// =============================================================================
// PROVIDER IDENTIFICATION
// =============================================================================

/** Provider name - open string for plugin extensibility */
export type ProviderName = string;

/** Channel type - open string for multi-channel support */
export type ChannelType = string;

/** Tipo do provider */
export type ProviderType = "official" | "unofficial";

// =============================================================================
// SENDER IDENTITY - Identidade multi-canal do remetente
// =============================================================================

/** Identidade do remetente normalizada para qualquer canal */
export interface SenderIdentity {
  /** Canal de origem (whatsapp, instagram, webchat, email, etc.) */
  channel: ChannelType;
  /** Identificador único no canal (phone E.164, instagram_id, email, etc.) */
  channelId: string;
  /** Telefone E.164 (presente para WhatsApp, opcional para outros canais) */
  phone?: string;
  /** Nome do remetente */
  name?: string;
  /** Email do remetente */
  email?: string;
}

// =============================================================================
// CREDENTIALS - Discriminated Union para type-safety
// =============================================================================

/** Credentials base que todo provider deve ter */
export interface BaseCredentials {
  url: string;
}

/** UAZApi credentials */
export interface UAZApiCredentials extends BaseCredentials {
  provider: "uazapi";
  token: string;
}

/** Z-API credentials */
export interface ZApiCredentials extends BaseCredentials {
  provider: "z-api";
  token: string;
  clientToken: string;
}

/** Evolution API credentials */
export interface EvolutionCredentials extends BaseCredentials {
  provider: "evolution";
  apikey: string;
  instanceName: string;
}

/** WhatsApp Cloud API credentials (Meta oficial) */
export interface WhatsAppCloudCredentials extends BaseCredentials {
  provider: "whatsapp-cloud";
  accessToken: string;
  phoneNumberId: string;
  businessAccountId: string;
}

/** Union de todos os tipos de credentials */
export type ProviderCredentials =
  | UAZApiCredentials
  | ZApiCredentials
  | EvolutionCredentials
  | WhatsAppCloudCredentials;

// =============================================================================
// MESSAGE CONTENT - Tipos de conteúdo de mensagem
// =============================================================================

/** Mensagem de texto */
export interface TextContent {
  type: "text";
  text: string;
}

/** Mensagem de imagem */
export interface ImageContent {
  type: "image";
  url: string;
  caption?: string;
  mimeType?: string;
}

/** Mensagem de vídeo */
export interface VideoContent {
  type: "video";
  url: string;
  caption?: string;
  mimeType?: string;
}

/** Mensagem de áudio */
export interface AudioContent {
  type: "audio";
  url: string;
  duration?: number;
  mimeType?: string;
  ptt?: boolean; // Push-to-talk (voice note)
}

/** Mensagem de documento */
export interface DocumentContent {
  type: "document";
  url: string;
  filename: string;
  mimeType?: string;
}

/** Mensagem de sticker */
export interface StickerContent {
  type: "sticker";
  url: string;
}

/** Mensagem de localização */
export interface LocationContent {
  type: "location";
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
}

/** Mensagem de contato */
export interface ContactContent {
  type: "contact";
  vcard: string;
  name?: string;
}

/** Union de todos os tipos de conteúdo */
export type MessageContent =
  | TextContent
  | ImageContent
  | VideoContent
  | AudioContent
  | DocumentContent
  | StickerContent
  | LocationContent
  | ContactContent;

/** Tipos de mensagem suportados */
export type MessageType = MessageContent["type"];

// =============================================================================
// INCOMING MESSAGE - Mensagem normalizada recebida
// =============================================================================

/** Mensagem normalizada de entrada (webhook) */
export interface IncomingMessage {
  /** ID único da mensagem no provider */
  id: string;

  /** Provider que enviou */
  provider: ProviderName;

  /** Timestamp Unix (ms) */
  timestamp: number;

  /** Dados do remetente (multi-canal) */
  from: SenderIdentity;

  /** Dados do chat */
  chat: {
    id: string;
    isGroup: boolean;
  };

  /** Conteúdo da mensagem */
  message: MessageContent;

  /** ID da mensagem citada (se for resposta) */
  quotedMessageId?: string;

  /** Hash das credentials para lookup */
  credentialsHash: string;

  /** Payload original para debug */
  raw: unknown;
}

// =============================================================================
// OUTGOING MESSAGE - Mensagem para envio
// =============================================================================

/** Mídia para envio */
export interface MediaMessage {
  type: "image" | "video" | "audio" | "document";
  url: string;
  caption?: string;
  filename?: string;
  mimeType?: string;
}

/** Opções de envio */
export interface SendOptions {
  /** ID da mensagem para responder */
  quotedMessageId?: string;
  /** Telefones para mencionar */
  mentionedPhones?: string[];
  /** Delay antes de enviar (ms) */
  delay?: number;
}

/** Resultado do envio */
export interface SendResult {
  /** Se enviou com sucesso */
  success: boolean;
  /** ID da mensagem enviada */
  messageId?: string;
  /** Erro se falhou */
  error?: string;
  /** Resposta raw do provider */
  raw?: unknown;
}

// =============================================================================
// PROVIDER CAPABILITIES - O que cada provider suporta
// =============================================================================

/** Capabilities declaradas por cada provider */
export interface ProviderCapabilities {
  /** Suporta indicador de digitação */
  supportsTyping: boolean;
  /** Suporta confirmação de leitura */
  supportsReadReceipts: boolean;
  /** Suporta reações em mensagens */
  supportsReactions: boolean;
  /** Suporta edição de mensagens */
  supportsEditing: boolean;
  /** Suporta exclusão de mensagens */
  supportsDeleting: boolean;
  /** Tamanho máximo de texto */
  maxTextLength: number;
  /** Tipos de mídia suportados */
  supportedMediaTypes: MessageType[];
}

// =============================================================================
// MESSAGING PROVIDER - Interface principal do Adapter Pattern
// =============================================================================

/**
 * Interface que todo provider de mensageria deve implementar.
 * Inspirado no padrão Adapter do Gang of Four (GoF).
 *
 * Cada provider encapsula:
 * - Detecção de webhooks
 * - Normalização de mensagens recebidas
 * - Envio de mensagens
 * - Ações específicas (typing, read receipts, etc.)
 */
export interface MessagingProvider<
  TCredentials extends BaseCredentials = BaseCredentials,
> {
  // ─────────────────────────────────────────────────────────────
  // IDENTIFICATION
  // ─────────────────────────────────────────────────────────────

  /** Nome único do provider */
  readonly name: ProviderName;

  /** Tipo: oficial (Meta) ou não-oficial (terceiros) */
  readonly type: ProviderType;

  /** Versão da API do provider */
  readonly apiVersion: string;

  /** Capabilities suportadas */
  readonly capabilities: ProviderCapabilities;

  /** Canal que este provider opera (ex: "whatsapp", "instagram") */
  readonly channel: ChannelType;

  // ─────────────────────────────────────────────────────────────
  // CREDENTIALS
  // ─────────────────────────────────────────────────────────────

  /**
   * Parseia credentials brutos (JSONB do banco) para o formato tipado do provider.
   * Elimina a necessidade de switches hardcoded em send-message/receive-message.
   */
  parseCredentials(raw: Record<string, unknown>): TCredentials;

  // ─────────────────────────────────────────────────────────────
  // INCOMING: Recebimento de webhooks
  // ─────────────────────────────────────────────────────────────

  /**
   * Detecta se o payload/headers pertencem a este provider.
   * Usado para routing automático de webhooks.
   */
  detect(payload: unknown, headers: Headers): boolean;

  /**
   * Normaliza webhook para formato padrão IncomingMessage.
   * Retorna null se a mensagem deve ser ignorada (status update, etc).
   */
  normalize(
    payload: unknown,
    headers: Headers,
  ): Promise<IncomingMessage | null>;

  /**
   * Extrai hash de credentials do payload.
   * Usado para identificar qual integration enviou o webhook.
   */
  extractCredentialsHash(payload: unknown): string;

  // ─────────────────────────────────────────────────────────────
  // OUTGOING: Envio de mensagens
  // ─────────────────────────────────────────────────────────────

  /**
   * Envia mensagem de texto.
   */
  sendText(
    credentials: TCredentials,
    to: string,
    text: string,
    options?: SendOptions,
  ): Promise<SendResult>;

  /**
   * Envia mídia (imagem, vídeo, áudio, documento).
   */
  sendMedia(
    credentials: TCredentials,
    to: string,
    media: MediaMessage,
    options?: SendOptions,
  ): Promise<SendResult>;

  // ─────────────────────────────────────────────────────────────
  // ACTIONS: Operações específicas
  // ─────────────────────────────────────────────────────────────

  /**
   * Define presença (digitando, pausado).
   */
  setPresence(
    credentials: TCredentials,
    to: string,
    presence: "composing" | "paused",
  ): Promise<void>;

  /**
   * Marca mensagem como lida (opcional).
   */
  markAsRead?(credentials: TCredentials, messageId: string): Promise<void>;

  /**
   * Reage a uma mensagem (opcional).
   */
  react?(
    credentials: TCredentials,
    messageId: string,
    emoji: string,
  ): Promise<void>;
}

// =============================================================================
// HTTP UTILITIES - Tipos para request helper
// =============================================================================

/** Opções para HTTP request */
export interface HttpRequestOptions {
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  headers?: Record<string, string>;
  body?: unknown;
  timeout?: number;
}

/** Resultado do HTTP request */
export interface HttpResponse<T = unknown> {
  ok: boolean;
  status: number;
  data: T;
  error?: string;
}
