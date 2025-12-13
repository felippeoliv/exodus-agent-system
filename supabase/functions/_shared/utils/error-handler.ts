// =============================================================================
// ERROR HANDLER - Tratamento de erros tipado para Edge Functions
// =============================================================================

/**
 * Codigos de erro padronizados do sistema
 * Use estes codigos para identificar tipos de erro de forma consistente
 */
export enum ErrorCode {
  /** Dados de entrada invalidos (400) */
  VALIDATION_ERROR = "VALIDATION_ERROR",

  /** Recurso nao encontrado (404) */
  NOT_FOUND = "NOT_FOUND",

  /** Nao autorizado (401) */
  UNAUTHORIZED = "UNAUTHORIZED",

  /** Sem permissao (403) */
  FORBIDDEN = "FORBIDDEN",

  /** Erro de banco de dados (500) */
  DATABASE_ERROR = "DATABASE_ERROR",

  /** Erro de plataforma externa - WhatsApp, etc (502) */
  PLATFORM_ERROR = "PLATFORM_ERROR",

  /** Erro de processamento interno (500) */
  PROCESSING_ERROR = "PROCESSING_ERROR",

  /** Erro de API externa (502) */
  EXTERNAL_API_ERROR = "EXTERNAL_API_ERROR",

  /** Timeout de operacao (504) */
  TIMEOUT = "TIMEOUT",

  /** Rate limit excedido (429) */
  RATE_LIMITED = "RATE_LIMITED",

  /** Conflito de dados (409) */
  CONFLICT = "CONFLICT",

  /** Payload muito grande (413) */
  PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE",
}

/**
 * Mapeamento de ErrorCode para HTTP status code padrao
 */
export const errorStatusMap: Record<ErrorCode, number> = {
  [ErrorCode.VALIDATION_ERROR]: 400,
  [ErrorCode.NOT_FOUND]: 404,
  [ErrorCode.UNAUTHORIZED]: 401,
  [ErrorCode.FORBIDDEN]: 403,
  [ErrorCode.DATABASE_ERROR]: 500,
  [ErrorCode.PLATFORM_ERROR]: 502,
  [ErrorCode.PROCESSING_ERROR]: 500,
  [ErrorCode.EXTERNAL_API_ERROR]: 502,
  [ErrorCode.TIMEOUT]: 504,
  [ErrorCode.RATE_LIMITED]: 429,
  [ErrorCode.CONFLICT]: 409,
  [ErrorCode.PAYLOAD_TOO_LARGE]: 413,
};

/**
 * Erro tipado da aplicacao
 *
 * @example
 * throw new AppError(
 *   ErrorCode.NOT_FOUND,
 *   "Contact not found",
 *   404,
 *   { contactId: "123" }
 * );
 */
export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly context?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode?: number,
    context?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode ?? errorStatusMap[code] ?? 500;
    this.context = context;

    // Manter stack trace correto
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AppError);
    }
  }

  /**
   * Converte para objeto serializavel
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      context: this.context,
    };
  }
}

/**
 * Cria AppError de forma conveniente
 *
 * @example
 * throw createAppError(ErrorCode.VALIDATION_ERROR, "Invalid email");
 */
export function createAppError(
  code: ErrorCode,
  message: string,
  statusCode?: number,
  context?: Record<string, unknown>,
): AppError {
  return new AppError(code, message, statusCode, context);
}

/**
 * Verifica se um erro e do tipo AppError
 */
export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/**
 * Extrai mensagem de erro de forma segura
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return String(error);
}

/**
 * Wraps um erro generico em AppError
 */
export function wrapError(
  error: unknown,
  code: ErrorCode = ErrorCode.PROCESSING_ERROR,
  context?: Record<string, unknown>,
): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const message = getErrorMessage(error);
  return new AppError(code, message, undefined, context);
}
