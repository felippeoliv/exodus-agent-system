// =============================================================================
// TAG TYPES - Tipos relacionados a tags de contato
// =============================================================================

/**
 * Tag: Etiqueta para segmentação e filtros
 * Business-scoped, pode ter categorias (status, priority, segment, etc)
 */
export interface Tag {
  id: string;
  business_id: string;
  name: string;
  slug: string; // URL-friendly (auto-generated)
  color?: string; // Hex color
  category?: string; // 'status', 'priority', 'segment', 'lifecycle'
  description?: string;
  created_at: string;
  updated_at: string;
}

/**
 * ContactTag: Associação M:N entre contact e tag
 */
export interface ContactTag {
  contact_id: string;
  tag_id: string;
  added_by?: string; // agent_id, user_id, ou 'system'
  added_at: string;
}
