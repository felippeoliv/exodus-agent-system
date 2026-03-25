// =============================================================================
// UTILS - Export central de utilitarios
// =============================================================================

// Error handling
export {
  AppError,
  createAppError,
  ErrorCode,
  errorStatusMap,
  getErrorMessage,
  isAppError,
  wrapError,
} from "./error-handler.ts";

// CORS
export {
  addCORSHeaders,
  CORS_HEADERS,
  handleCORS,
  JSON_HEADERS,
} from "./cors.ts";

// Validation - Funcoes
export {
  safeValidate,
  sanitizeString,
  validate,
  validateEmail,
  validateEnum,
  validateNumberRange,
  validatePhone,
  validateRequired,
  validateStringLength,
  validateURL,
  validateUUID,
} from "./validation.ts";

// Phone utils
export { normalizePhone, stripPhonePrefix } from "./phone.ts";

// Hash utils
export { createHash } from "./hash.ts";

// Validation - Zod Schemas
export {
  // Base schemas
  agentIdSchema,
  audioMessageSchema,
  baseContactRequestSchema,
  baseSessionRequestSchema,
  businessIdSchema,
  contactIdSchema,
  dealIdSchema,
  documentMessageSchema,
  emailSchema,
  imageMessageSchema,
  messagePayloadSchema,
  phoneSchema,
  sessionIdSchema,
  textMessageSchema,
  timestampSchema,
  urlSchema,
  uuidSchema,
  videoMessageSchema,
  // Zod re-export
  z,
} from "./validation.ts";

// Response
export {
  createErrorResponse,
  createFileResponse,
  createNoContentResponse,
  createRedirectResponse,
  createStreamResponse,
  createSuccessResponse,
} from "./response.ts";

// Retry
export { withRetry } from "./retry.ts";
export type { RetryOptions } from "./retry.ts";

// Constants
export {
  DEFAULT_MAX_RETRIES,
  DEFAULT_MEMORY_WINDOW,
  DEFAULT_MESSAGE_DELAY_SECONDS,
  DEFAULT_RETRY_DELAY_MS,
  DEFAULT_SESSION_TIMEOUT_MINUTES,
  MAX_INLINE_SIZE_BYTES,
  MAX_MESSAGES_PER_TURN,
  MAX_POLL_WAIT_MS,
  SESSION_LOCK_EXPIRY_SECONDS,
} from "./constants.ts";

// Rate limiting
export { checkRateLimit } from "./rate-limiter.ts";
export type { RateLimitResult } from "./rate-limiter.ts";

export { withRateLimit } from "./with-rate-limit.ts";
export type { RateLimitOptions } from "./with-rate-limit.ts";

// Types
export type { ErrorResponse, SuccessResponse } from "./response.ts";
export type { ZodError, ZodSchema } from "./validation.ts";

// SSRF prevention
export { isAllowedMediaDomain, validateMediaUrl } from "./url-validator.ts";
export type { UrlValidationResult } from "./url-validator.ts";
export { safeFetch } from "./safe-fetch.ts";
export type { SafeFetchOptions } from "./safe-fetch.ts";
