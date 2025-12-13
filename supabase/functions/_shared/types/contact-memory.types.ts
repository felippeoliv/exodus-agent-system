// =============================================================================
// CONTACT MEMORY TYPES - Long-term memory for contacts (cross-session)
// Follows LangGraph Store pattern with namespace support via scope field
// =============================================================================

/** Scope of memory: business (shared) or agent (specific) */
export type ContactMemoryScope = "business" | "agent";

/**
 * ContactMemory: Long-term persistent memory for contacts
 * This replaces contact_data with a more flexible key-value store
 * that supports cross-agent sharing via scope field.
 */
export interface ContactMemory {
  id: string;
  contact_id: string;
  business_id: string;
  /** NULL if scope='business', required if scope='agent' */
  agent_id: string | null;
  /** 'business' = shared across all agents, 'agent' = specific to one agent */
  scope: ContactMemoryScope;
  /** Memory key (e.g., 'name', 'company', 'pain_points') */
  key: string;
  /** Memory value as flexible JSON */
  value: unknown;
  /** Who saved this memory (agent name, 'system', 'auto_extract') */
  source: string;
  /** Confidence score 0.0-1.0 for uncertain facts */
  confidence: number;
  /** Optional TTL - memory will be ignored after this timestamp */
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Input for saving a memory (used by save-memory Edge Function)
 */
export interface ContactMemoryInput {
  contact_id: string;
  business_id: string;
  /** Required if scope='agent' */
  agent_id?: string;
  /** Default: 'business' */
  scope?: ContactMemoryScope;
  key: string;
  value: unknown;
  /** Who is saving (agent name, 'system') */
  source?: string;
  /** Confidence score 0.0-1.0 */
  confidence?: number;
  /** TTL in minutes - if provided, sets expires_at */
  ttl_minutes?: number;
}

/**
 * Response from save-memory operation
 */
export interface ContactMemorySaveResponse {
  id: string;
  key: string;
  scope: ContactMemoryScope;
  created: boolean;
  updated: boolean;
}

/**
 * Well-known memory keys for common use cases
 * These are suggestions, any key can be used
 */
export const WELL_KNOWN_MEMORY_KEYS = {
  // Contact identity
  NAME: "name",
  COMPANY: "company",
  ROLE: "role",
  EMAIL: "email",

  // Sales qualification
  BUDGET_RANGE: "budget_range",
  TIMELINE: "timeline",
  DECISION_MAKER: "decision_maker",
  PAIN_POINTS: "pain_points",
  OBJECTIONS: "objections",

  // Session context
  LAST_TOPIC: "last_topic",
  LAST_SESSION_SUMMARY: "last_session_summary",
  INTERESTS: "interests",

  // Deal context
  DEAL_CONTEXT: "deal_context",
  QUALIFICATION_NOTES: "qualification_notes",
} as const;

export type WellKnownMemoryKey =
  (typeof WELL_KNOWN_MEMORY_KEYS)[keyof typeof WELL_KNOWN_MEMORY_KEYS];
