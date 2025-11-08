// =============================================================================
// TRANSFER AGENT TYPES - Tipos relacionados à transferência de agentes
// =============================================================================

/**
 * Payload para a tool transfer-agent
 * Enviado pelo brain (n8n) quando detecta necessidade de transferência
 */
export interface TransferAgentPayload {
  sessionId: string;
  currentAgentId: string;
  newAgentId: string;
  businessId: string;
  transferReason?: string;
  contextSummary: string; // Resumo que será enviado ao brain como mensagem
}

/**
 * Resposta da tool transfer-agent
 */
export interface TransferAgentResponse {
  success: boolean;
  newAgentId?: string;
  newAgentName?: string;
  elapsed_ms?: number;
  error?: string;
  message?: string;
}

/**
 * Estrutura da tabela chat_assignments
 */
export interface ChatAssignment {
  id: string;
  business_id: string;
  session_id: string;
  recipient_type: 'agent' | 'user';
  recipient_id: string;
  sender_type?: 'agent' | 'user' | null;
  sender_id?: string | null;
  transfer_reason?: string | null;
  context_summary?: string | null;
  transferred_at: string;
}
