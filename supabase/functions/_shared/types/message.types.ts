// =============================================================================
// MESSAGE TYPES - Tipos relacionados a mensagens
// =============================================================================

import type { MessageDirection, MessageType } from "./platform.types.ts";

export interface Message {
  type: MessageType;
  text: string;
  url?: string;
  caption?: string;
  mimetype?: string;
  fileSize?: number;

  /**
   * Tipo final da mensagem após processamento (ex: texto vira áudio via TTS)
   * Usado apenas em mensagens outgoing
   */
  outputType?: MessageType;

  docName?: string;
  originalText?: string;
  messagesCount?: number;
}

/**
 * Estrutura para inserção na tabela messages
 */
export interface MessageInsert {
  session_id: string;
  business_id: string;
  contact_id: string;
  agent_id: string;
  integration_id: string;

  direction: MessageDirection;
  type: MessageType;

  content: string;
  original_content?: string;

  media_url?: string | null;
  media_type?: string | null;
  media_size?: number | null;

  platform: string;
  platform_message_id?: string | null;

  was_transcribed: boolean;
  was_analyzed: boolean;
  audio_generated: boolean;

  is_split: boolean;
  split_index?: number | null;
  total_parts?: number | null;
  split_group_id?: string | null;

  metadata?: Record<string, unknown>;
}
