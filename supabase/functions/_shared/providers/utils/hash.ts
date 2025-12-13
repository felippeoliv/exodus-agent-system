// =============================================================================
// HASH UTILS - Funções de hashing para credentials
// =============================================================================

/**
 * Cria hash SHA-256 de uma string.
 * Usado para gerar credentialsHash para lookup de integrations.
 *
 * @example
 * const hash = await createHash('https://api.uazapi.com/instance123');
 * // hash = 'a1b2c3d4...'
 */
export async function createHash(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Versão síncrona simplificada para casos onde async não é possível.
 * Usa uma hash simples (não criptográfica) para performance.
 *
 * ATENÇÃO: Não usar para propósitos de segurança.
 */
export function createSimpleHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    const char = input.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(16).padStart(8, "0");
}
