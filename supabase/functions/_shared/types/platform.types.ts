// =============================================================================
// PLATFORM TYPES - Tipos relacionados a plataformas de mensageria
// =============================================================================

export type Platform = string;

export type MessageType =
  | "text"
  | "audio"
  | "image"
  | "video"
  | "document"
  | "sticker"
  | "location"
  | "contact";

export type MessageDirection = "incoming" | "outgoing";

export type IntegrationCredentials = Record<string, unknown>;

export interface Integration {
  id: string;
  business_id: string;
  provider_type: string;
  service: string;
  credentials: IntegrationCredentials;
  status: string;
  name?: string;
  hash?: string;
  created_at: string;
  updated_at: string;
}
