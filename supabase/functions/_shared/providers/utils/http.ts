// =============================================================================
// HTTP UTILS - Request helper para providers
// =============================================================================

import type { HttpRequestOptions, HttpResponse } from "../types.ts";

/** Timeout padrão em ms */
const DEFAULT_TIMEOUT = 30000;

/**
 * Executa HTTP request com timeout e tratamento de erro.
 * Usado internamente pelos adapters.
 *
 * @example
 * const response = await httpRequest('https://api.example.com/send', {
 *   method: 'POST',
 *   headers: { token: 'xxx' },
 *   body: { number: '5511999999999', text: 'Hello' },
 * });
 */
export async function httpRequest<T = unknown>(
  url: string,
  options: HttpRequestOptions,
): Promise<HttpResponse<T>> {
  const { method, headers = {}, body, timeout = DEFAULT_TIMEOUT } = options;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    // Tenta parsear resposta como JSON
    let data: T;
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      data = (await response.json()) as T;
    } else {
      const text = await response.text();
      data = text as unknown as T;
    }

    return {
      ok: response.ok,
      status: response.status,
      data,
      error: response.ok ? undefined : `HTTP ${response.status}`,
    };
  } catch (error) {
    clearTimeout(timeoutId);

    // Timeout
    if (error instanceof Error && error.name === "AbortError") {
      return {
        ok: false,
        status: 0,
        data: null as T,
        error: `Request timeout after ${timeout}ms`,
      };
    }

    // Network error
    return {
      ok: false,
      status: 0,
      data: null as T,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Executa HTTP request com retry.
 * Útil para operações críticas como envio de mensagens.
 *
 * @example
 * const response = await httpRequestWithRetry(url, options, {
 *   maxRetries: 3,
 *   retryDelay: 1000,
 * });
 */
export async function httpRequestWithRetry<T = unknown>(
  url: string,
  options: HttpRequestOptions,
  retryOptions: { maxRetries?: number; retryDelay?: number } = {},
): Promise<HttpResponse<T>> {
  const { maxRetries = 3, retryDelay = 1000 } = retryOptions;

  let lastResponse: HttpResponse<T> | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    lastResponse = await httpRequest<T>(url, options);

    // Sucesso ou erro que não deve ser retried
    if (
      lastResponse.ok || lastResponse.status >= 400 && lastResponse.status < 500
    ) {
      return lastResponse;
    }

    // Aguarda antes do próximo retry
    if (attempt < maxRetries) {
      await new Promise((resolve) => setTimeout(resolve, retryDelay));
    }
  }

  return lastResponse!;
}
