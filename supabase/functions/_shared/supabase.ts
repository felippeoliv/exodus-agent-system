// =============================================================================
// SUPABASE CLIENT - Singleton otimizado para Edge Functions
// =============================================================================
// Baseado nas melhores práticas:
// - Inicialização FORA do handler para reduzir cold starts
// - Singleton reutilizável em todas as functions
// - Service role key para operações privilegiadas
// =============================================================================

import {
  createClient,
  SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Singleton do Supabase Client
 * Inicializa UMA vez e reutiliza em todas as invocações
 */
let supabaseClient: SupabaseClient | null = null;

/**
 * Retorna instância do Supabase Client (cria se não existir)
 *
 * @example
 * const supabase = getSupabase();
 * const { data } = await supabase.from('contacts').select('*');
 */
export function getSupabase(): SupabaseClient {
  if (supabaseClient) {
    return supabaseClient;
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables",
    );
  }

  supabaseClient = createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  return supabaseClient;
}

/**
 * Exporta instância padrão (lazy initialization)
 */
export const supabase = getSupabase();
