// =============================================================================
// VALIDATION - Validacao com Zod para Edge Functions
// =============================================================================

import { z, type ZodError, type ZodSchema } from "zod";
import { AppError, ErrorCode } from "./error-handler.ts";

// =============================================================================
// SCHEMAS BASE - Reutilizaveis em toda aplicacao
// =============================================================================

/** Schema para UUID v4 */
export const uuidSchema = z.string().uuid("Invalid UUID format");

/** Schema para email */
export const emailSchema = z.string().email("Invalid email format");

/** Schema para telefone internacional */
export const phoneSchema = z.string().regex(
  /^\+?[1-9]\d{9,14}$/,
  "Invalid phone format. Use international format: +5511999999999",
);

/** Schema para URL */
export const urlSchema = z.string().url("Invalid URL format");

/** Schema para timestamp ISO */
export const timestampSchema = z.string().datetime("Invalid ISO timestamp");

/** Schema para IDs de business, contact, agent, session */
export const businessIdSchema = uuidSchema.describe("Business ID");
export const contactIdSchema = uuidSchema.describe("Contact ID");
export const agentIdSchema = uuidSchema.describe("Agent ID");
export const sessionIdSchema = uuidSchema.describe("Session ID");
export const dealIdSchema = uuidSchema.describe("Deal ID");

// =============================================================================
// SCHEMAS COMPOSTOS - Para requests comuns
// =============================================================================

/** Schema base para requests que requerem business_id e contact_id */
export const baseContactRequestSchema = z.object({
  business_id: businessIdSchema,
  contact_id: contactIdSchema,
});

/** Schema base para requests que requerem session */
export const baseSessionRequestSchema = baseContactRequestSchema.extend({
  session_id: sessionIdSchema,
  agent_id: agentIdSchema,
});

/** Schema para mensagem de texto */
export const textMessageSchema = z.object({
  type: z.literal("text"),
  content: z.string().min(1, "Message content cannot be empty"),
});

/** Schema para mensagem de audio */
export const audioMessageSchema = z.object({
  type: z.literal("audio"),
  url: urlSchema,
  duration_seconds: z.number().positive().optional(),
});

/** Schema para mensagem de imagem */
export const imageMessageSchema = z.object({
  type: z.literal("image"),
  url: urlSchema,
  caption: z.string().optional(),
});

/** Schema para mensagem de video */
export const videoMessageSchema = z.object({
  type: z.literal("video"),
  url: urlSchema,
  caption: z.string().optional(),
});

/** Schema para mensagem de documento */
export const documentMessageSchema = z.object({
  type: z.literal("document"),
  url: urlSchema,
  filename: z.string(),
  mime_type: z.string().optional(),
});

/** Union de todos os tipos de mensagem */
export const messagePayloadSchema = z.discriminatedUnion("type", [
  textMessageSchema,
  audioMessageSchema,
  imageMessageSchema,
  videoMessageSchema,
  documentMessageSchema,
]);

// =============================================================================
// FUNCOES DE VALIDACAO
// =============================================================================

/**
 * Valida dados contra um schema Zod e retorna dados tipados
 * Lanca AppError com VALIDATION_ERROR se falhar
 *
 * @example
 * const schema = z.object({
 *   business_id: uuidSchema,
 *   message: z.string().min(1),
 * });
 *
 * const data = validate(body, schema);
 * // data e tipado como { business_id: string, message: string }
 *
 * @throws AppError com VALIDATION_ERROR se validacao falhar
 */
export function validate<T>(data: unknown, schema: ZodSchema<T>): T {
  const result = schema.safeParse(data);

  if (!result.success) {
    const errors = formatZodErrors(result.error);
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Validation failed: ${errors.join("; ")}`,
      400,
      { errors: result.error.flatten().fieldErrors },
    );
  }

  return result.data;
}

/**
 * Valida dados e retorna resultado sem lancar erro
 * Util quando voce quer tratar o erro de forma customizada
 *
 * @example
 * const result = safeValidate(body, schema);
 * if (!result.success) {
 *   logger.warn("Invalid data", { errors: result.error });
 *   return createErrorResponse(...);
 * }
 * const data = result.data;
 */
export function safeValidate<T>(
  data: unknown,
  schema: ZodSchema<T>,
): { success: true; data: T } | { success: false; error: ZodError<T> } {
  const result = schema.safeParse(data);

  if (result.success) {
    return { success: true, data: result.data };
  }

  return { success: false, error: result.error };
}

/**
 * Valida campos obrigatorios em um objeto (compatibilidade com codigo legado)
 * DEPRECADO: Prefira usar validate() com schema Zod
 *
 * @deprecated Use validate() com schema Zod
 * @example
 * // Legado
 * validateRequired(body, ["business_id", "contact_id"]);
 *
 * // Novo (preferido)
 * const schema = z.object({
 *   business_id: uuidSchema,
 *   contact_id: uuidSchema,
 * });
 * const data = validate(body, schema);
 *
 * @throws AppError com VALIDATION_ERROR se campos estiverem faltando
 */
export function validateRequired<T extends Record<string, unknown>>(
  data: T,
  fields: (keyof T)[],
): void {
  const missing = fields.filter((field) => {
    const value = data[field];
    return value === undefined || value === null || value === "";
  });

  if (missing.length > 0) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Missing required fields: ${missing.join(", ")}`,
      400,
      { missingFields: missing as string[] },
    );
  }
}

// =============================================================================
// FUNCOES DE VALIDACAO INDIVIDUAIS (para uso em condicoes)
// =============================================================================

/**
 * Valida formato de email
 *
 * @example
 * if (!validateEmail(body.email)) {
 *   throw new AppError(ErrorCode.VALIDATION_ERROR, "Invalid email format", 400);
 * }
 */
export function validateEmail(email: string): boolean {
  return emailSchema.safeParse(email).success;
}

/**
 * Valida formato de telefone (internacional)
 * Aceita formatos: +5511999999999, 5511999999999
 *
 * @example
 * if (!validatePhone(body.phone)) {
 *   throw new AppError(ErrorCode.VALIDATION_ERROR, "Invalid phone format", 400);
 * }
 */
export function validatePhone(phone: string): boolean {
  if (!phone || typeof phone !== "string") return false;

  // Remove caracteres nao numericos exceto +
  const cleaned = phone.replace(/[^\d+]/g, "");

  return phoneSchema.safeParse(cleaned).success;
}

/**
 * Valida se string e um UUID valido
 *
 * @example
 * if (!validateUUID(body.contact_id)) {
 *   throw new AppError(ErrorCode.VALIDATION_ERROR, "Invalid contact_id format", 400);
 * }
 */
export function validateUUID(uuid: string): boolean {
  return uuidSchema.safeParse(uuid).success;
}

/**
 * Valida se valor esta dentro de uma lista de opcoes validas
 *
 * @example
 * validateEnum(body.status, ["active", "inactive", "pending"], "status");
 *
 * @throws AppError se valor nao estiver na lista
 */
export function validateEnum<T extends string>(
  value: T,
  allowedValues: readonly T[],
  fieldName: string,
): void {
  if (!allowedValues.includes(value)) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Invalid ${fieldName}: must be one of ${allowedValues.join(", ")}`,
      400,
      { field: fieldName, value, allowedValues },
    );
  }
}

/**
 * Valida tamanho de string
 *
 * @example
 * validateStringLength(body.message, 1, 4096, "message");
 *
 * @throws AppError se string estiver fora dos limites
 */
export function validateStringLength(
  value: string,
  minLength: number,
  maxLength: number,
  fieldName: string,
): void {
  const schema = z.string().min(minLength).max(maxLength);
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `${fieldName} must be between ${minLength} and ${maxLength} characters`,
      400,
      { field: fieldName, minLength, maxLength, actualLength: value?.length },
    );
  }
}

/**
 * Valida numero dentro de um range
 *
 * @example
 * validateNumberRange(body.priority, 1, 5, "priority");
 */
export function validateNumberRange(
  value: number,
  min: number,
  max: number,
  fieldName: string,
): void {
  const schema = z.number().min(min).max(max);
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `${fieldName} must be between ${min} and ${max}`,
      400,
      { field: fieldName, min, max, actualValue: value },
    );
  }
}

/**
 * Valida URL
 */
export function validateURL(url: string): boolean {
  return urlSchema.safeParse(url).success;
}

// =============================================================================
// SANITIZACAO
// =============================================================================

/**
 * Sanitiza string removendo caracteres perigosos
 */
export function sanitizeString(input: string): string {
  if (!input || typeof input !== "string") return "";

  return input
    .replace(/[<>]/g, "") // Remove < e >
    .replace(/javascript:/gi, "") // Remove javascript:
    .replace(/on\w+=/gi, "") // Remove event handlers
    .trim();
}

/**
 * Normaliza telefone para formato internacional
 *
 * @example
 * normalizePhone("(11) 99999-9999") // "+5511999999999"
 * normalizePhone("+1 555 123 4567") // "+15551234567"
 */
export function normalizePhone(
  phone: string,
  defaultCountryCode = "55",
): string {
  if (!phone) return "";

  // Remove tudo exceto digitos e +
  let cleaned = phone.replace(/[^\d+]/g, "");

  // Se comeca com +, mantem
  if (cleaned.startsWith("+")) {
    return cleaned;
  }

  // Se nao tem codigo de pais, adiciona o padrao (Brasil)
  // 10-11 digitos = numero local (DDD + numero); 12+ digitos = ja tem codigo de pais
  if (cleaned.length === 10 || cleaned.length === 11) {
    cleaned = defaultCountryCode + cleaned;
  }

  return "+" + cleaned;
}

// =============================================================================
// HELPERS
// =============================================================================

/**
 * Formata erros do Zod em mensagens legíveis
 */
function formatZodErrors(error: ZodError): string[] {
  return error.errors.map(
    (err: { path: (string | number)[]; message: string }) => {
      const path = err.path.join(".");
      return path ? `${path}: ${err.message}` : err.message;
    },
  );
}

// =============================================================================
// RE-EXPORT ZOD
// =============================================================================

export { z } from "zod";
export type { ZodError, ZodSchema } from "zod";
