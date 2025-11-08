// =============================================================================
// LOGGER - Multitenant Supabase Edge Functions (clean + emoji level)
// =============================================================================

export interface LogContext {
  businessId?: string;
  sessionId?: string;
  contactPhone?: string;
  agentId?: string;
  platform?: string;
  data?: Record<string, unknown>;
  error?: unknown;
  durationMs?: number;
}

/** Retorna últimos 8 caracteres de um ID */
function short(id: string) {
  return id.slice(-8);
}

/** Mascara telefone para proteção de PII */
function maskPhone(phone?: string) {
  if (!phone) return undefined;
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length < 4) return "****";
  return `****${cleaned.slice(-4)}`;
}

/** Monta contexto legível para o log */
function buildContext(ctx: LogContext) {
  const parts: string[] = [];
  if (ctx.businessId) parts.push(`Business ${short(ctx.businessId)}`);
  if (ctx.sessionId) parts.push(`Session ${short(ctx.sessionId)}`);
  if (ctx.platform) parts.push(`Platform ${ctx.platform}`);
  if (ctx.contactPhone) parts.push(`Contact ${maskPhone(ctx.contactPhone)}`);
  if (ctx.durationMs !== undefined) {
    const perfEmoji = ctx.durationMs > 1000
      ? "🐌"
      : ctx.durationMs > 500
      ? "⏱️"
      : "⚡";
    parts.push(`${perfEmoji}${ctx.durationMs}ms`);
  }
  return parts.length ? `[${parts.join(" | ")}]` : "";
}

/** Emoji por nível de log */
const levelEmoji: Record<string, string> = {
  INFO: "ℹ️",
  SUCCESS: "✅",
  WARN: "⚠️",
  ERROR: "❌",
  DEBUG: "🐛",
};

/** Logger principal */
export function log(
  level: "INFO" | "SUCCESS" | "WARN" | "ERROR" | "DEBUG",
  message: string,
  ctx: LogContext = {},
) {
  const context = buildContext(ctx);
  const data = ctx.data ? ` ${JSON.stringify(ctx.data)}` : "";

  let error = "";
  if (ctx.error) {
    if (ctx.error instanceof Error) {
      error = ` | Error: ${ctx.error.message}`;
      const stack = ctx.error.stack?.split("\n")[1]?.trim();
      if (stack) error += ` at ${stack}`;
    } else {
      error = ` | Error: ${JSON.stringify(ctx.error)}`;
    }
  }

  const logMsg = `${levelEmoji[level]} ${context} ${message}${data}${error}`;

  switch (level) {
    case "ERROR":
      console.error(logMsg);
      break;
    case "WARN":
      console.warn(logMsg);
      break;
    default:
      console.log(logMsg);
  }
}

/** Atalhos convenientes */
export const logger = {
  info: (msg: string, ctx?: LogContext) => log("INFO", msg, ctx),
  success: (msg: string, ctx?: LogContext) => log("SUCCESS", msg, ctx),
  warn: (msg: string, ctx?: LogContext) => log("WARN", msg, ctx),
  error: (msg: string, ctx?: LogContext) => log("ERROR", msg, ctx),
  debug: (msg: string, ctx?: LogContext) => log("DEBUG", msg, ctx),
};
