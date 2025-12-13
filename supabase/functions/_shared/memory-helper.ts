// =============================================================================
// MEMORY HELPER - Functions to manage contact_memory (long-term memory)
// Follows LangGraph Store pattern with namespace support via scope field
// =============================================================================

import { supabase } from "./supabase.ts";
import type {
  ContactMemory,
  ContactMemoryInput,
  ContactMemoryScope,
} from "@/types";

/**
 * Load all memories for a contact
 * Returns both business-scoped (shared) and agent-scoped memories
 *
 * @param contactId - Contact UUID
 * @param businessId - Business UUID
 * @param agentId - Optional agent UUID for agent-scoped memories
 * @param options - Query options
 */
export async function loadContactMemory(
  contactId: string,
  businessId: string,
  agentId?: string,
  options?: {
    /** Only load memories with these scopes */
    scopes?: ContactMemoryScope[];
    /** Maximum number of memories to return (default: 50) */
    limit?: number;
    /** Exclude expired memories (default: true) */
    excludeExpired?: boolean;
    /** Only load memories with these keys */
    keys?: string[];
  },
): Promise<ContactMemory[]> {
  const limit = options?.limit ?? 50;
  const excludeExpired = options?.excludeExpired ?? true;
  const scopes = options?.scopes ?? ["business", "agent"];

  let query = supabase
    .from("contact_memory")
    .select("*")
    .eq("contact_id", contactId)
    .eq("business_id", businessId)
    .in("scope", scopes)
    .order("updated_at", { ascending: false })
    .limit(limit);

  // Filter by agent_id for agent-scoped memories
  if (agentId && scopes.includes("agent")) {
    // Get both business-scoped (agent_id is null) and this agent's memories
    query = query.or(`agent_id.is.null,agent_id.eq.${agentId}`);
  } else if (!scopes.includes("agent")) {
    // Only business-scoped
    query = query.is("agent_id", null);
  }

  // Exclude expired memories
  if (excludeExpired) {
    query = query.or(
      `expires_at.is.null,expires_at.gt.${new Date().toISOString()}`,
    );
  }

  // Filter by specific keys
  if (options?.keys && options.keys.length > 0) {
    query = query.in("key", options.keys);
  }

  const { data, error } = await query;

  if (error) throw error;

  return data || [];
}

/**
 * Get a specific memory by key
 */
export async function getMemory(
  contactId: string,
  key: string,
  scope: ContactMemoryScope = "business",
  agentId?: string,
): Promise<ContactMemory | null> {
  let query = supabase
    .from("contact_memory")
    .select("*")
    .eq("contact_id", contactId)
    .eq("key", key)
    .eq("scope", scope);

  if (scope === "agent" && agentId) {
    query = query.eq("agent_id", agentId);
  } else {
    query = query.is("agent_id", null);
  }

  const { data, error } = await query.single();

  if (error && error.code !== "PGRST116") {
    // PGRST116 = no rows returned
    throw error;
  }

  return data || null;
}

/**
 * Save a memory (upsert - creates or updates)
 */
export async function saveMemory(
  input: ContactMemoryInput,
): Promise<ContactMemory> {
  const scope = input.scope ?? "business";

  // Validate: agent-scoped requires agent_id
  if (scope === "agent" && !input.agent_id) {
    throw new Error("agent_id is required for agent-scoped memories");
  }

  // Validate: business-scoped should NOT have agent_id
  if (scope === "business" && input.agent_id) {
    throw new Error("agent_id should not be set for business-scoped memories");
  }

  // Calculate expires_at if ttl_minutes is provided
  const expiresAt = input.ttl_minutes
    ? new Date(Date.now() + input.ttl_minutes * 60 * 1000).toISOString()
    : null;

  const memoryData = {
    contact_id: input.contact_id,
    business_id: input.business_id,
    agent_id: scope === "agent" ? input.agent_id : null,
    scope,
    key: input.key,
    value: input.value,
    source: input.source ?? "unknown",
    confidence: input.confidence ?? 1.0,
    expires_at: expiresAt,
  };

  const { data, error } = await supabase
    .from("contact_memory")
    .upsert(memoryData, {
      onConflict: "contact_id,scope,agent_id,key",
      ignoreDuplicates: false,
    })
    .select()
    .single();

  if (error) throw error;

  return data;
}

/**
 * Delete a specific memory
 */
export async function deleteMemory(
  contactId: string,
  key: string,
  scope: ContactMemoryScope = "business",
  agentId?: string,
): Promise<boolean> {
  let query = supabase
    .from("contact_memory")
    .delete()
    .eq("contact_id", contactId)
    .eq("key", key)
    .eq("scope", scope);

  if (scope === "agent" && agentId) {
    query = query.eq("agent_id", agentId);
  } else {
    query = query.is("agent_id", null);
  }

  const { error } = await query;

  if (error) throw error;

  return true;
}

/**
 * Delete all memories for a contact (optional: filter by scope/agent)
 */
export async function clearContactMemories(
  contactId: string,
  options?: {
    scope?: ContactMemoryScope;
    agentId?: string;
  },
): Promise<number> {
  let query = supabase
    .from("contact_memory")
    .delete()
    .eq("contact_id", contactId);

  if (options?.scope) {
    query = query.eq("scope", options.scope);
  }

  if (options?.agentId) {
    query = query.eq("agent_id", options.agentId);
  }

  const { data, error } = await query.select();

  if (error) throw error;

  return data?.length ?? 0;
}

/**
 * Delete all expired memories (for cleanup cron job)
 */
export async function cleanupExpiredMemories(): Promise<number> {
  const { data, error } = await supabase
    .from("contact_memory")
    .delete()
    .lt("expires_at", new Date().toISOString())
    .not("expires_at", "is", null)
    .select();

  if (error) throw error;

  return data?.length ?? 0;
}

/**
 * Search memories by value content (uses JSONB containment)
 */
export async function searchMemories(
  businessId: string,
  searchValue: Record<string, unknown>,
  options?: {
    contactId?: string;
    scope?: ContactMemoryScope;
    agentId?: string;
    limit?: number;
  },
): Promise<ContactMemory[]> {
  let query = supabase
    .from("contact_memory")
    .select("*")
    .eq("business_id", businessId)
    .contains("value", searchValue)
    .order("updated_at", { ascending: false })
    .limit(options?.limit ?? 50);

  if (options?.contactId) {
    query = query.eq("contact_id", options.contactId);
  }

  if (options?.scope) {
    query = query.eq("scope", options.scope);
  }

  if (options?.agentId) {
    query = query.eq("agent_id", options.agentId);
  }

  const { data, error } = await query;

  if (error) throw error;

  return data || [];
}

/**
 * Build memory injection string for system prompt
 */
export function buildMemoryInjection(memories: ContactMemory[]): string {
  if (!memories.length) return "";

  const businessMemories = memories.filter((m) => m.scope === "business");
  const agentMemories = memories.filter((m) => m.scope === "agent");

  let injection = "\n## MEMORIA DO CONTATO\n";

  if (businessMemories.length) {
    injection += "### Informacoes Gerais:\n";
    for (const m of businessMemories) {
      const valueStr = typeof m.value === "string"
        ? m.value
        : JSON.stringify(m.value);
      injection += `- ${m.key}: ${valueStr}`;
      if (m.confidence < 1) {
        injection += ` (confianca: ${Math.round(m.confidence * 100)}%)`;
      }
      injection += "\n";
    }
  }

  if (agentMemories.length) {
    injection += "### Contexto deste Agente:\n";
    for (const m of agentMemories) {
      const valueStr = typeof m.value === "string"
        ? m.value
        : JSON.stringify(m.value);
      injection += `- ${m.key}: ${valueStr}\n`;
    }
  }

  injection += "\nUse save_memory para salvar informacoes importantes.\n";

  return injection;
}
