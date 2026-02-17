// =============================================================================
// PROVIDERS MODULE - API pública para messaging providers
// =============================================================================
//
// Este módulo implementa o Adapter Pattern para abstrair diferentes providers
// de mensageria (WhatsApp APIs oficiais e não-oficiais).
//
// USAGE:
//   import { detectProvider, normalizeIncoming, sendText } from '../_shared/providers/index.ts';
//
//   // Recebimento (webhook)
//   const incoming = await normalizeIncoming(payload, headers);
//
//   // Envio
//   await sendText('uazapi', credentials, phone, 'Hello!');
//
// =============================================================================

import { registry } from "./registry.ts";
import { uazapiAdapter } from "./adapters/uazapi.adapter.ts";
import { zapiAdapter } from "./adapters/z-api.adapter.ts";
import { evolutionAdapter } from "./adapters/evolution.adapter.ts";
import { instagramAdapter } from "./adapters/instagram.adapter.ts";

// Re-export types for consumers
export type {
  BaseCredentials,
  ChannelType,
  EvolutionCredentials,
  IncomingMessage,
  MediaMessage,
  MessageContent,
  MessagingProvider,
  ProviderCapabilities,
  ProviderCredentials,
  ProviderName,
  ProviderType,
  SenderIdentity,
  SendOptions,
  SendResult,
  UAZApiCredentials,
  WhatsAppCloudCredentials,
  ZApiCredentials,
} from "./types.ts";
export type { InstagramCredentials } from "./adapters/instagram.adapter.ts";

// Re-export registry for advanced use cases
export { registry } from "./registry.ts";

// =============================================================================
// PROVIDER REGISTRATION
// =============================================================================

// Registra todos os providers disponíveis no startup do módulo
registry.register(uazapiAdapter);
registry.register(zapiAdapter);
registry.register(evolutionAdapter);
registry.register(instagramAdapter);

// =============================================================================
// PUBLIC API - Funções de alto nível
// =============================================================================

import type {
  IncomingMessage,
  MediaMessage,
  MessageContent,
  MessagingProvider,
  ProviderCredentials,
  ProviderName,
  SendResult,
} from "./types.ts";

/**
 * Obtém um provider pelo nome.
 *
 * @param name - Nome do provider ('uazapi', 'z-api', 'evolution')
 * @returns Provider registrado
 * @throws Error se provider não existir
 *
 * @example
 * const provider = getProvider('uazapi');
 * console.log(provider.capabilities);
 */
export function getProvider(name: ProviderName): MessagingProvider {
  return registry.get(name);
}

/**
 * Tenta obter um provider pelo nome, retorna null se não existir.
 *
 * @param name - Nome do provider
 * @returns Provider ou null
 */
export function tryGetProvider(name: ProviderName): MessagingProvider | null {
  return registry.tryGet(name);
}

/**
 * Detecta qual provider deve processar o webhook baseado no payload e headers.
 *
 * @param payload - Body do webhook
 * @param headers - Headers da requisição
 * @returns Provider detectado ou null
 *
 * @example
 * const provider = detectProvider(body, req.headers);
 * if (provider) {
 *   console.log(`Detected: ${provider.name}`);
 * }
 */
export function detectProvider(
  payload: unknown,
  headers: Headers,
): MessagingProvider | null {
  return registry.detect(payload, headers);
}

/**
 * Normaliza webhook detectando automaticamente o provider.
 * Função principal para receive-message.
 *
 * @param payload - Body do webhook
 * @param headers - Headers da requisição
 * @returns Mensagem normalizada ou null (se ignorar)
 *
 * @example
 * const incoming = await normalizeIncoming(body, req.headers);
 * if (!incoming) {
 *   return createSuccessResponse({ message: 'Skipped' });
 * }
 * // incoming.provider, incoming.from.channel, incoming.from.channelId, etc.
 */
export async function normalizeIncoming(
  payload: unknown,
  headers: Headers,
): Promise<IncomingMessage | null> {
  const provider = detectProvider(payload, headers);
  if (!provider) return null;

  return await provider.normalize(payload, headers);
}

/**
 * Envia mensagem de texto via provider.
 *
 * @param providerName - Nome do provider
 * @param credentials - Credenciais do provider
 * @param to - Número de destino (com código do país)
 * @param text - Texto da mensagem
 * @returns Resultado do envio
 *
 * @example
 * const result = await sendText('uazapi', credentials, '5511999999999', 'Olá!');
 * if (result.success) {
 *   console.log(`Sent: ${result.messageId}`);
 * }
 */
export async function sendText(
  providerName: ProviderName,
  credentials: ProviderCredentials,
  to: string,
  text: string,
): Promise<SendResult> {
  const provider = registry.get(providerName);
  return await provider.sendText(credentials, to, text);
}

/**
 * Envia mídia via provider.
 *
 * @param providerName - Nome do provider
 * @param credentials - Credenciais do provider
 * @param to - Número de destino
 * @param media - Dados da mídia
 * @returns Resultado do envio
 *
 * @example
 * const result = await sendMedia('uazapi', credentials, '5511999999999', {
 *   type: 'image',
 *   url: 'https://...',
 *   caption: 'Confira!'
 * });
 */
export async function sendMedia(
  providerName: ProviderName,
  credentials: ProviderCredentials,
  to: string,
  media: MediaMessage,
): Promise<SendResult> {
  const provider = registry.get(providerName);
  return await provider.sendMedia(credentials, to, media);
}

/**
 * Define presença (typing indicator).
 *
 * @param providerName - Nome do provider
 * @param credentials - Credenciais do provider
 * @param to - Número de destino
 * @param presence - Tipo de presença
 *
 * @example
 * await setPresence('uazapi', credentials, phone, 'composing');
 * // ... fazer algo ...
 * await setPresence('uazapi', credentials, phone, 'paused');
 */
export async function setPresence(
  providerName: ProviderName,
  credentials: ProviderCredentials,
  to: string,
  presence: "composing" | "paused",
): Promise<void> {
  const provider = registry.get(providerName);
  await provider.setPresence(credentials, to, presence);
}

/**
 * Marca mensagem como lida (se suportado pelo provider).
 *
 * @param providerName - Nome do provider
 * @param credentials - Credenciais do provider
 * @param messageId - ID da mensagem
 *
 * @example
 * if (getProvider('z-api').capabilities.supportsReadReceipts) {
 *   await markAsRead('z-api', credentials, messageId);
 * }
 */
export async function markAsRead(
  providerName: ProviderName,
  credentials: ProviderCredentials,
  messageId: string,
): Promise<void> {
  const provider = registry.get(providerName);
  if (provider.markAsRead) {
    await provider.markAsRead(credentials, messageId);
  }
}

/**
 * Reage a uma mensagem (se suportado pelo provider).
 *
 * @param providerName - Nome do provider
 * @param credentials - Credenciais do provider
 * @param messageId - ID da mensagem
 * @param emoji - Emoji da reação
 */
export async function react(
  providerName: ProviderName,
  credentials: ProviderCredentials,
  messageId: string,
  emoji: string,
): Promise<void> {
  const provider = registry.get(providerName);
  if (provider.react) {
    await provider.react(credentials, messageId, emoji);
  }
}

/**
 * Lista todos os providers registrados.
 *
 * @returns Array de nomes de providers
 */
export function listProviders(): ProviderName[] {
  return registry.list();
}

/**
 * Verifica se um provider está disponível.
 *
 * @param name - Nome do provider
 * @returns true se registrado
 */
export function hasProvider(name: ProviderName): boolean {
  return registry.has(name);
}

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Extrai credentials hash do payload para lookup de integration.
 * Útil quando precisa buscar integration antes de normalizar.
 *
 * @param payload - Body do webhook
 * @param headers - Headers da requisição
 * @returns Hash ou null se não detectar provider
 */
export function extractCredentialsHash(
  payload: unknown,
  headers: Headers,
): string | null {
  const provider = detectProvider(payload, headers);
  if (!provider) return null;

  return provider.extractCredentialsHash(payload);
}

/**
 * Converte MessageContent (discriminated union) para Message (formato legado).
 * Mantém compatibilidade com código existente que usa o formato plano.
 *
 * @param content - Conteúdo da mensagem no novo formato
 * @returns Message no formato legado
 */
export function toMessage(content: MessageContent): {
  type: MessageContent["type"];
  text: string;
  url?: string;
  caption?: string;
  mimetype?: string;
  docName?: string;
  latitude?: number;
  longitude?: number;
  vcard?: string;
} {
  switch (content.type) {
    case "text":
      return {
        type: "text",
        text: content.text,
      };

    case "image":
      return {
        type: "image",
        text: content.caption || "",
        url: content.url,
        caption: content.caption,
        mimetype: content.mimeType,
      };

    case "video":
      return {
        type: "video",
        text: content.caption || "",
        url: content.url,
        caption: content.caption,
        mimetype: content.mimeType,
      };

    case "audio":
      return {
        type: "audio",
        text: "",
        url: content.url,
        mimetype: content.mimeType,
      };

    case "document":
      return {
        type: "document",
        text: "",
        url: content.url,
        mimetype: content.mimeType,
        docName: content.filename,
      };

    case "sticker":
      return {
        type: "sticker",
        text: "",
        url: content.url,
      };

    case "location":
      return {
        type: "location",
        text: content.name || content.address || "",
        latitude: content.latitude,
        longitude: content.longitude,
      };

    case "contact":
      return {
        type: "contact",
        text: content.name || "",
        vcard: content.vcard,
      };

    default: {
      // Exhaustive check - should never reach here
      const _exhaustiveCheck: never = content;
      return { type: "text", text: "" };
    }
  }
}

/**
 * Verifica se o provider suporta uma capability específica.
 *
 * @param providerName - Nome do provider
 * @param capability - Nome da capability
 * @returns true se suportado
 *
 * @example
 * if (supportsCapability('evolution', 'supportsReactions')) {
 *   await react('evolution', credentials, messageId, '👍');
 * }
 */
export function supportsCapability(
  providerName: ProviderName,
  capability: keyof MessagingProvider["capabilities"],
): boolean {
  const provider = registry.tryGet(providerName);
  if (!provider) return false;

  const value = provider.capabilities[capability];
  return typeof value === "boolean" ? value : false;
}
