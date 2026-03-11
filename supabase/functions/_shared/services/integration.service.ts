// =============================================================================
// INTEGRATION SERVICE - Operacoes com integracoes
// =============================================================================

import type { Integration } from "../types/index.ts";
import { supabase } from "../core/supabase.ts";
import { AppError, ErrorCode } from "../utils/error-handler.ts";

/**
 * Busca integracao ativa por hash de credenciais
 */
export async function getIntegrationByHash(
  integrationHash: string,
): Promise<Integration> {
  const { data: integration, error } = await supabase
    .from("integrations")
    .select("*")
    .eq("hash", integrationHash)
    .eq("status", "active")
    .single();

  if (error || !integration) {
    throw new AppError(
      ErrorCode.NOT_FOUND,
      "Integration not found or inactive",
      404,
      { integrationHash },
    );
  }

  return integration;
}
