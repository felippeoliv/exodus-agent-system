// =============================================================================
// AGENT TYPES - Tipos relacionados a agentes
// =============================================================================

export interface VoiceSettings {
  style: number;
  stability: number;
  similarity_boost: number;
  use_speaker_boost: boolean;
}

export interface Agent {
  id: string;
  business_id: string;
  name: string;
  description?: string;
  status: string;
  buffer_time: number;
  message_style: 'split' | 'full';
  voice_enabled: boolean;
  voice_id?: string;
  voice_settings?: VoiceSettings;
  brain_webhook_url?: string;
  webhook_url?: string; // Legacy
  created_at: string;
  updated_at: string;
}
