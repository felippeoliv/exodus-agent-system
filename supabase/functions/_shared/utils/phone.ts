// =============================================================================
// PHONE UTILS - Normalizacao de telefone
// =============================================================================

/**
 * Normaliza numero de telefone para formato E.164: +XXXXXXXXXXX
 * - Remove espacos, hifens, parenteses e caracteres especiais
 * - Remove sufixos WhatsApp (@s.whatsapp.net, @c.us, @g.us)
 * - Adiciona codigo do pais (55 Brasil) para numeros curtos
 * - SEMPRE adiciona + no inicio
 *
 * @param phone Numero raw de qualquer formato
 * @param defaultCountryCode Codigo do pais padrao (default: "55" Brasil)
 * @returns Numero normalizado no formato +XXXXXXXXXXX
 *
 * @example
 * normalizePhone("11999999999")           // "+5511999999999"
 * normalizePhone("5511999999999")         // "+5511999999999"
 * normalizePhone("+5511999999999")        // "+5511999999999"
 * normalizePhone("11 99999-9999")         // "+5511999999999"
 * normalizePhone("5511999999999@s.whatsapp.net") // "+5511999999999"
 */
export function normalizePhone(
  phone: string,
  defaultCountryCode = "55",
): string {
  if (!phone) return "";

  // 1. Remove sufixos WhatsApp
  let cleaned = phone
    .replace(/@s\.whatsapp\.net$/i, "")
    .replace(/@c\.us$/i, "")
    .replace(/@g\.us$/i, "");

  // 2. Remove tudo exceto digitos e +
  cleaned = cleaned.replace(/[^\d+]/g, "");

  // 3. Se ja comeca com +, retorna como esta (ja normalizado)
  if (cleaned.startsWith("+")) {
    return cleaned;
  }

  // 4. Adiciona codigo do pais para numeros brasileiros curtos
  // 10 digitos = DDD (2) + numero fixo (8)
  // 11 digitos = DDD (2) + numero celular (9)
  if (cleaned.length === 10 || cleaned.length === 11) {
    // Verifica se nao comeca com codigo de pais conhecido
    // (numeros brasileiros nao comecam com 1, 2, 3, etc que sao codigos de pais)
    if (!cleaned.startsWith("1")) {
      cleaned = defaultCountryCode + cleaned;
    }
  }

  // 5. SEMPRE adiciona + no inicio
  return "+" + cleaned;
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
