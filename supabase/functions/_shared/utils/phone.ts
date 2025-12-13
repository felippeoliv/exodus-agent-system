// =============================================================================
// PHONE UTILS - Normalizacao de telefone
// =============================================================================

/**
 * Normaliza numero de telefone para formato +XXXXXXXXXXX
 * Remove espacos, hifens, e sufixos WhatsApp
 * Adiciona + se necessario
 *
 * @param phone Numero raw
 * @returns Numero normalizado
 */
export function normalizePhone(phone: string): string {
  let normalized = phone
    .replace(/[\s\-]/g, "")
    .replace("@s.whatsapp.net", "")
    .replace("@g.us", "");

  if (!normalized.startsWith("+")) {
    normalized = "+" + normalized;
  }

  return normalized;
}

/**
 * Remove + do inicio do telefone
 * Usado para APIs que nao aceitam +
 *
 * @param phone Telefone com +
 * @returns Telefone sem +
 */
export function stripPhonePrefix(phone: string): string {
  return phone.replace(/^\+/, "");
}
