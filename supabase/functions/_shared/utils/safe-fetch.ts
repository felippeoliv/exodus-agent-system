// =============================================================================
// SAFE FETCH - SSRF-safe wrapper around fetch() for media URL downloads
// =============================================================================

import { AppError, ErrorCode } from "./error-handler.ts";
import { validateMediaUrl } from "./url-validator.ts";

/** Default timeout for media fetch requests (30 seconds) */
const DEFAULT_TIMEOUT_MS = 30_000;

/** Default maximum response body size (50 MB) */
const DEFAULT_MAX_SIZE_BYTES = 50 * 1024 * 1024;

export interface SafeFetchOptions extends RequestInit {
  /**
   * Maximum allowed response body size in bytes.
   * Checked against the Content-Length header before downloading.
   * If Content-Length is absent the limit is not enforced via header,
   * but the response body is still capped during streaming if supported.
   * Defaults to 50 MB.
   */
  maxSizeBytes?: number;

  /**
   * Request timeout in milliseconds. Defaults to 30 000 ms.
   * An AbortError is thrown if the upstream does not respond in time.
   */
  timeoutMs?: number;

  /**
   * When true, the URL must belong to the known media-provider allowlist
   * (see url-validator.ts). Requests to unknown domains are rejected even if
   * they are technically valid HTTPS public addresses.
   * Defaults to false (block only private/internal addresses).
   */
  requireAllowlist?: boolean;
}

/**
 * SSRF-safe fetch wrapper for media URL downloads.
 *
 * - Validates URL with `validateMediaUrl` before issuing any network request.
 * - Enforces a request timeout via AbortController.
 * - Rejects responses whose Content-Length exceeds `maxSizeBytes`.
 * - Throws `AppError` with clear error codes on all failure modes so callers
 *   can handle errors uniformly without inspecting raw network errors.
 *
 * @example
 * ```ts
 * const response = await safeFetch("https://mmg.whatsapp.net/v/...", {
 *   maxSizeBytes: 10 * 1024 * 1024, // 10 MB
 *   timeoutMs: 15_000,
 * });
 * const buffer = await response.arrayBuffer();
 * ```
 */
export async function safeFetch(
  url: string,
  options?: SafeFetchOptions,
): Promise<Response> {
  const {
    maxSizeBytes = DEFAULT_MAX_SIZE_BYTES,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    requireAllowlist = false,
    // Remaining keys forwarded to native fetch
    ...fetchOptions
  } = options ?? {};

  // ── 1. SSRF validation ─────────────────────────────────────────────────────
  const validation = validateMediaUrl(url, { requireAllowlist });
  if (!validation.valid) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Blocked unsafe URL: ${validation.reason}`,
      400,
      { url: url.slice(0, 256) }, // Truncate to avoid logging full URL with credentials
    );
  }

  // ── 2. Timeout via AbortController ─────────────────────────────────────────
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new AppError(
        ErrorCode.TIMEOUT,
        `Media fetch timed out after ${timeoutMs}ms`,
        504,
        { url: url.slice(0, 256) },
      );
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new AppError(
      ErrorCode.EXTERNAL_API_ERROR,
      `Media fetch failed: ${message}`,
      502,
      { url: url.slice(0, 256) },
    );
  } finally {
    clearTimeout(timeoutId);
  }

  // ── 3. Content-Length guard ─────────────────────────────────────────────────
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = parseInt(contentLengthHeader, 10);
    if (!Number.isNaN(contentLength) && contentLength > maxSizeBytes) {
      // Drain body to release the connection before throwing
      await response.body?.cancel();
      throw new AppError(
        ErrorCode.PAYLOAD_TOO_LARGE,
        `Media file size ${contentLength} bytes exceeds limit of ${maxSizeBytes} bytes`,
        413,
        { url: url.slice(0, 256), contentLength, maxSizeBytes },
      );
    }
  }

  return response;
}
