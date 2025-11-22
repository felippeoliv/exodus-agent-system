// =============================================================================
// CONTEXT TYPES - Tipos relacionados a contextos de mensagens e brain
// =============================================================================

import type { Agent } from "./agent.types.ts";
import type { Contact } from "./contact.types.ts";
import type { Deal } from "./crm.types.ts";
import type { Integration, IntegrationCredentials } from "./platform.types.ts";
import type { Message } from "./message.types.ts";
import type { Session } from "./session.types.ts";

/**
 * Contexto que o process-message ENVIA para o brain (n8n)
 */
export interface BrainRequestContext {
  message: Message;
  contact: Contact;
  agent: Agent;
  session: Session;
  deal?: Deal | null;
  platform: Integration; // ✅ Objeto completo da integration com credentials
  conversationHistory: unknown[];
  metadata: {
    processedAt: string;
    bufferTime: number;
    mediaProcessed: boolean;
  };
}

/**
 * ✅ Resposta que VOLTA do brain (n8n) - apenas o objeto "response"
 */
export interface BrainResponse {
  fullResponse: string;
  responseMode?: "text" | "audio" | "undefined";
  splitResponse?: string[];
}

/**
 * ✅ Payload COMPLETO que o prepare-message RECEBE
 * (response do brain + todo o contexto original do process-message)
 */
export interface PrepareMessagePayload {
  response: BrainResponse; // ✅ Vem do brain

  // ✅ Abaixo: tudo que veio do process-message
  message: Message;
  contact: Contact;
  agent: Agent;
  session: Session;
  deal?: Deal | null;
  platform: Integration; // ✅ Objeto completo da integration (mudado de string)
  integration_id: string; // ID da integração principal (WhatsApp)
  business_id: string; // ID do business
  conversationHistory: unknown[];
  metadata: {
    processedAt: string;
    bufferTime: number;
    mediaProcessed: boolean;
  };

  // ✅ Adicionado pelo prepare-message para o send-message (deprecated, usar platform)
  allIntegrations?: Integration[];
}

/**
 * ✅ Context que circula INTERNAMENTE entre as Edge Functions
 * (usado pelo receive-message e process-message)
 */
export interface MessageContext {
  message: Message;
  contact: Contact;
  agent: Agent;
  session: Session;
  deal?: Deal | null;

  platform: {
    service: string;
    credentials: IntegrationCredentials;
  };

  integration_hash: string;
  timestamp: number;
  messageId: string;
  chatId: string;
  quotedMessageId?: string;
  rawPayload?: unknown;
  allIntegrations?: Integration[];
  conversationHistory?: unknown[];
  metadata?: Record<string, unknown>;
}
