// =============================================================================
// CONTACT TYPES - Tipos relacionados a contatos
// =============================================================================

export interface Contact {
  id: string;
  business_id: string;
  phone: string;
  name: string;
  email?: string;
  instagram?: string;
  status: string;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  sessionID?: string; // Adicionado dinamicamente pelo receive-message
}

/**
 * ContactData: Dados históricos pesados por agent
 * Use esta tabela para armazenar grandes volumes de dados agent-specific
 * ao invés de contact.metadata (ex: consultas médicas, tickets, transações)
 */
export interface ContactData {
  id: string;
  contact_id: string;
  agent_id: string;
  data_type: string; // 'consultation', 'exam', 'ticket', 'transaction', etc
  data: Record<string, unknown>;
  created_at: string;
}
