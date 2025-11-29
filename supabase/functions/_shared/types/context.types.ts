// =============================================================================
// CONTEXT TYPES - Tipos relacionados a contextos de mensagens
// =============================================================================

import type { Agent } from "./agent.types.ts";
import type { Contact } from "./contact.types.ts";
import type { Deal } from "./crm.types.ts";
import type { Integration, IntegrationCredentials } from "./platform.types.ts";
import type { Message } from "./message.types.ts";
import type { Session } from "./session.types.ts";

/**
 * Context que circula INTERNAMENTE entre as Edge Functions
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
