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

// Validation
export {
  normalizePhone,
  sanitizeString,
  validateEmail,
  validateEnum,
  validateNumberRange,
  validatePhone,
  validateRequired,
  validateStringLength,
  validateURL,
  validateUUID,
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

// Types
export type { ErrorResponse, SuccessResponse } from "./response.ts";
