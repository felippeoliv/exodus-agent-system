// =============================================================================
// CORS - Headers e handler para Edge Functions
// =============================================================================

/**
 * Headers CORS padrao para todas as Edge Functions
 */
export const CORS_HEADERS: HeadersInit = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS, PUT, DELETE",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
} as const;

/**
 * Headers para response JSON com CORS
 */
export const JSON_HEADERS: HeadersInit = {
  "Content-Type": "application/json",
  ...CORS_HEADERS,
} as const;

/**
 * Handler para requisicoes OPTIONS (preflight)
 *
 * @example
 * Deno.serve(async (req) => {
 *   const corsResponse = handleCORS(req);
 *   if (corsResponse) return corsResponse;
 *
 *   // ... resto da logica
 * });
 *
 * @param req - Request object
 * @returns Response para OPTIONS ou null para continuar
 */
export function handleCORS(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  return null;
}

/**
 * Adiciona headers CORS a uma Response existente
 *
 * @example
 * const response = new Response(body, { status: 200 });
 * return addCORSHeaders(response);
 */
export function addCORSHeaders(response: Response): Response {
  const newHeaders = new Headers(response.headers);

  Object.entries(CORS_HEADERS).forEach(([key, value]) => {
    newHeaders.set(key, value as string);
  });

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: newHeaders,
  });
}
