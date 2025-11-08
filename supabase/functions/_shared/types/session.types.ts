// =============================================================================
// SESSION TYPES - Tipos relacionados a sessões
// =============================================================================

import type { Agent } from './agent.types.ts';

export interface Session {
  id: string;
  business_id: string;
  contact_id: string;
  agent_id: string;
  integration_id: string;
  status: string;
  started_at: string;
  ended_at?: string;
  metadata: Record<string, unknown>;
  agents?: Agent; // Join opcional
}
