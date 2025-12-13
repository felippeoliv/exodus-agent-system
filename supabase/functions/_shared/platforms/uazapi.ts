// =============================================================================
// UAZAPI PLATFORM - Operacoes especificas da plataforma UAZApi
// =============================================================================

import { Redis } from "@upstash/redis";
import { logger } from "../logger.ts";
import type { IntegrationCredentials } from "../types/index.ts";
import { stripPhonePrefix } from "../utils/phone.ts";

/** Credenciais UAZApi */
interface UAZApiCredentials extends IntegrationCredentials {
  url: string;
  token?: string;
}

/**
 * Ativa typing indicator (com debounce via Redis)
 * Evita ativar multiplas vezes em curto periodo
 *
 * @param contactId UUID do contato (para debounce key)
 * @param phone Telefone do contato
 * @param credentials Credenciais UAZApi
 * @param debounceSeconds Segundos de debounce (default: 5)
 */
export async function activateTypingIndicator(
  contactId: string,
  phone: string,
  credentials: UAZApiCredentials,
  debounceSeconds = 5,
): Promise<void> {
  const redisUrl = Deno.env.get("UPSTASH_REDIS_URL");
  const redisToken = Deno.env.get("UPSTASH_REDIS_TOKEN");

  // Se Redis nao configurado, skip
  if (!redisUrl || !redisToken) {
    return;
  }

  try {
    const redis = new Redis({ url: redisUrl, token: redisToken });
    const typingKey = `typing:${contactId}`;

    // SET NX = so seta se nao existir (retorna "OK" se setou, null se ja existia)
    const result = await redis.set(typingKey, "1", {
      nx: true,
      ex: debounceSeconds,
    });

    // Se ja tinha typing ativo, skip
    if (result !== "OK") {
      return;
    }

    // Envia presence "composing"
    const cleanPhone = stripPhonePrefix(phone);
    await fetch(`${credentials.url}/message/presence`, {
      method: "POST",
      headers: {
        token: credentials.token || "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        number: cleanPhone,
        presence: "composing",
      }),
    });

    logger.debug("Typing indicator activated", { data: { contactId } });
  } catch (error) {
    // Ignora erros (typing e best-effort)
    logger.debug("Failed to activate typing indicator", { error });
  }
}
