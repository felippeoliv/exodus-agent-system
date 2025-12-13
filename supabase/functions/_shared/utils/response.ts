// =============================================================================
// RESPONSE - Helpers para criar responses padronizadas
// =============================================================================

import { JSON_HEADERS } from "./cors.ts";
import type { ErrorCode } from "./error-handler.ts";

/**
 * Estrutura de response de sucesso
 */
export interface SuccessResponse<T = unknown> {
  success: true;
  data: T;
  elapsed_ms?: number;
}

/**
 * Estrutura de response de erro
 */
export interface ErrorResponse {
  success: false;
  error: string;
  message?: string;
  context?: Record<string, unknown>;
}

/**
 * Cria response de sucesso padronizada
 *
 * @example
 * return createSuccessResponse({ id: "123", status: "created" });
 *
 * // Com elapsed time
 * const elapsed = Math.round(performance.now() - start);
 * return createSuccessResponse(result, elapsed);
 *
 * // Output:
 * // { "success": true, "data": { "id": "123" }, "elapsed_ms": 42 }
 */
export function createSuccessResponse<T>(
  data: T,
  elapsedMs?: number,
): Response {
  const body: SuccessResponse<T> = {
    success: true,
    data,
    ...(elapsedMs !== undefined && { elapsed_ms: elapsedMs }),
  };

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: JSON_HEADERS,
  });
}

/**
 * Cria response de erro padronizada
 *
 * @example
 * // Simples
 * return createErrorResponse(ErrorCode.NOT_FOUND, 404, "Contact not found");
 *
 * // Com context
 * return createErrorResponse(
 *   ErrorCode.VALIDATION_ERROR,
 *   400,
 *   "Invalid email",
 *   { field: "email" }
 * );
 *
 * // Output:
 * // { "success": false, "error": "NOT_FOUND", "message": "Contact not found" }
 */
export function createErrorResponse(
  error: ErrorCode | string,
  status = 500,
  message?: string,
  context?: Record<string, unknown>,
): Response {
  const body: ErrorResponse = {
    success: false,
    error: String(error),
    ...(message && { message }),
    ...(context && { context }),
  };

  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

/**
 * Cria response de redirect
 *
 * @example
 * return createRedirectResponse("https://example.com/callback");
 */
export function createRedirectResponse(
  url: string,
  status: 301 | 302 | 303 | 307 | 308 = 302,
): Response {
  return new Response(null, {
    status,
    headers: {
      Location: url,
    },
  });
}

/**
 * Cria response vazia (204 No Content)
 *
 * @example
 * return createNoContentResponse();
 */
export function createNoContentResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: JSON_HEADERS,
  });
}

/**
 * Cria response para stream de dados
 *
 * @example
 * const stream = new ReadableStream({ ... });
 * return createStreamResponse(stream, "text/event-stream");
 */
export function createStreamResponse(
  stream: ReadableStream,
  contentType = "text/event-stream",
): Response {
  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

/**
 * Cria response de arquivo
 *
 * @example
 * return createFileResponse(fileBuffer, "report.pdf", "application/pdf");
 */
export function createFileResponse(
  data: ArrayBuffer | string | Blob,
  filename: string,
  contentType: string,
): Response {
  return new Response(data, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Access-Control-Allow-Origin": "*",
    },
  });
}
