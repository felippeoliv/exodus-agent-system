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

// ContactData was replaced by ContactMemory
// See contact-memory.types.ts for the new long-term memory system
