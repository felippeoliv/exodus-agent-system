// =============================================================================
// TOOL: http-request - Faz requisições HTTP para APIs externas
// =============================================================================
// Deploy: 2025-11-07

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/core/logger.ts";

interface HttpRequestPayload {
  url: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body?: Record<string, unknown> | string;
  timeout?: number; // ms, default 30000
}

serve(async (req) => {
  const start = performance.now();

  try {
    // CORS
    if (req.method === "OPTIONS") {
      return new Response("ok", {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers":
            "authorization, x-client-info, apikey, content-type",
        },
      });
    }

    const payload: HttpRequestPayload = await req.json();

    // Validações
    if (!payload.url) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Missing required field: url",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const method = payload.method || "POST";
    const timeout = payload.timeout || 30000;

    const logCtx = {
      data: {
        url: payload.url,
        method,
      },
    };

    logger.info("Making HTTP request", logCtx);

    // Preparar request
    const headers: HeadersInit = {
      "Content-Type": "application/json",
      ...payload.headers,
    };

    const requestOptions: RequestInit = {
      method,
      headers,
      signal: AbortSignal.timeout(timeout),
    };

    // Adicionar body se não for GET
    if (method !== "GET" && payload.body) {
      requestOptions.body = typeof payload.body === "string"
        ? payload.body
        : JSON.stringify(payload.body);
    }

    // Fazer requisição com timeout
    const response = await fetch(payload.url, requestOptions);

    // Parse response
    const responseText = await response.text();
    let responseData;
    try {
      responseData = JSON.parse(responseText);
    } catch {
      responseData = responseText;
    }

    const elapsed = Math.round(performance.now() - start);

    if (response.ok) {
      logger.success("HTTP request successful", {
        data: {
          ...logCtx.data,
          statusCode: response.status,
          elapsed,
        },
      });
    } else {
      logger.warn("HTTP request returned error status", {
        data: {
          ...logCtx.data,
          statusCode: response.status,
          elapsed,
        },
      });
    }

    return new Response(
      JSON.stringify({
        success: response.ok,
        status_code: response.status,
        response: responseData,
        message: response.ok
          ? "Request completed successfully"
          : `Request failed with status ${response.status}`,
        elapsed_ms: elapsed,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const elapsed = Math.round(performance.now() - start);
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorName = error instanceof Error ? error.name : "Unknown";
    const errorStack = error instanceof Error ? error.stack : undefined;

    // Timeout error
    if (errorName === "TimeoutError" || errorName === "AbortError") {
      logger.error("HTTP request timeout", {
        error: errorMessage,
        data: { elapsed },
      });
      return new Response(
        JSON.stringify({
          success: false,
          error: "Request timeout",
          message: `Request exceeded timeout limit`,
          elapsed_ms: elapsed,
        }),
        {
          status: 200, // 200 para journeys não retentarem timeout
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Outros erros
    logger.error("HTTP request failed", {
      error: errorMessage,
      data: { elapsed },
    });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
        stack: errorStack,
        elapsed_ms: elapsed,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
