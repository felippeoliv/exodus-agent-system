// =============================================================================
// VALIDATION - Utilitarios de validacao para Edge Functions
// =============================================================================

import { AppError, ErrorCode } from "./error-handler.ts";

/**
 * Valida campos obrigatorios em um objeto
 * Lanca AppError se algum campo estiver faltando ou vazio
 *
 * @example
 * validateRequired(body, ["business_id", "contact_id"]);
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

/**
 * Valida formato de email
 *
 * @example
 * if (!validateEmail(body.email)) {
 *   throw new AppError(ErrorCode.VALIDATION_ERROR, "Invalid email format", 400);
 * }
 */
export function validateEmail(email: string): boolean {
  if (!email || typeof email !== "string") return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Valida formato de telefone (internacional)
 * Aceita formatos: +5511999999999, 5511999999999, (11) 99999-9999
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

  // Deve ter entre 10 e 15 digitos (padrao internacional)
  const digits = cleaned.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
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
  if (!uuid || typeof uuid !== "string") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    .test(uuid);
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
  if (!value || typeof value !== "string") {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `${fieldName} must be a string`,
      400,
      { field: fieldName },
    );
  }

  if (value.length < minLength) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `${fieldName} must be at least ${minLength} characters`,
      400,
      { field: fieldName, minLength, actualLength: value.length },
    );
  }

  if (value.length > maxLength) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `${fieldName} must be at most ${maxLength} characters`,
      400,
      { field: fieldName, maxLength, actualLength: value.length },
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
  if (typeof value !== "number" || isNaN(value)) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `${fieldName} must be a number`,
      400,
      { field: fieldName },
    );
  }

  if (value < min || value > max) {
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
  if (!url || typeof url !== "string") return false;

  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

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
  if (cleaned.length <= 11) {
    cleaned = defaultCountryCode + cleaned;
  }

  return "+" + cleaned;
}
