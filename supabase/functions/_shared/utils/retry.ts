// =============================================================================
// RETRY - Generic retry utility with exponential backoff
// =============================================================================

/** Options for withRetry */
export interface RetryOptions {
  /** Maximum number of attempts (default: 3) */
  maxAttempts?: number;
  /** Initial delay between retries in ms (default: 1000) */
  delayMs?: number;
  /** Backoff multiplier (default: 2 for exponential) */
  backoff?: number;
  /** Optional predicate to decide if error is retryable (default: always retry) */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
}

/**
 * Executes a function with automatic retry on failure.
 *
 * @example
 * const result = await withRetry(() => fetch(url), {
 *   maxAttempts: 3,
 *   delayMs: 1000,
 *   backoff: 2,
 * });
 *
 * @example
 * // Only retry on 5xx errors
 * const result = await withRetry(() => callApi(), {
 *   shouldRetry: (err) => err instanceof HttpError && err.status >= 500,
 * });
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const {
    maxAttempts = 3,
    delayMs = 1000,
    backoff = 2,
    shouldRetry = () => true,
  } = options;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      if (attempt >= maxAttempts || !shouldRetry(error, attempt)) {
        throw error;
      }

      const delay = delayMs * Math.pow(backoff, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}
