// =============================================================================
// CORE - Re-export de infraestrutura (logger, supabase, database types)
// =============================================================================

export { log, logger } from "./logger.ts";
export type { LogContext } from "./logger.ts";
export { getSupabase, supabase } from "./supabase.ts";
