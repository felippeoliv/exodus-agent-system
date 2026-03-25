// =============================================================================
// TEST HELPERS - Shared config and utilities for all tests
// =============================================================================

import { assertEquals, assertExists } from "std-assert";

// Environment
export const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ||
  "https://your-project.supabase.co";
export const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "your-anon-key";
export const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
  "your-service-role-key";

// Test IDs (production)
export const TEST_BUSINESS_ID = Deno.env.get("TEST_BUSINESS_ID") ||
  "5c45ba67-7cad-4a18-b9f7-bfc0eb6c02a5";
export const TEST_AGENT_ID = Deno.env.get("TEST_AGENT_ID") ||
  "a5cdf906-5769-4a91-a9d1-98f5aaedf27d";
export const TEST_INTEGRATION_ID = Deno.env.get("TEST_INTEGRATION_ID") ||
  "ccb434eb-adf4-40cc-85b0-41b3754ca412";
export const TEST_CONTACT_ID = Deno.env.get("TEST_CONTACT_ID") ||
  "4b4791d1-fb1a-442f-ba9f-59d4a947c5c1";
export const TEST_CONTACT_PHONE = Deno.env.get("TEST_CONTACT_PHONE") ||
  "+5511994696920";

// Re-export assertions
export { assertEquals, assertExists };

/**
 * Call any Edge Function with service role auth
 */
export async function callFunction(
  name: string,
  payload: Record<string, unknown>,
  options?: {
    method?: string;
    headers?: Record<string, string>;
    useAnonKey?: boolean;
  },
): Promise<{ status: number; data: Record<string, unknown> }> {
  const method = options?.method ?? "POST";
  const key = options?.useAnonKey ? ANON_KEY : SERVICE_ROLE_KEY;

  const headers: Record<string, string> = {
    "Authorization": `Bearer ${key}`,
    "Content-Type": "application/json",
    ...options?.headers,
  };

  const fetchOptions: RequestInit = { method, headers };
  if (method !== "GET") {
    fetchOptions.body = JSON.stringify(payload);
  }

  const response = await fetch(
    `${SUPABASE_URL}/functions/v1/${name}`,
    fetchOptions,
  );

  let data: Record<string, unknown>;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  } else {
    data = { _raw: await response.text() };
  }

  return { status: response.status, data };
}

/**
 * Assert standard success response
 */
export function assertSuccess(
  result: { status: number; data: Record<string, unknown> },
  functionName: string,
) {
  assertEquals(
    result.status,
    200,
    `${functionName}: expected 200, got ${result.status} — ${
      JSON.stringify(result.data)
    }`,
  );
  assertEquals(
    result.data.success,
    true,
    `${functionName}: success should be true — ${JSON.stringify(result.data)}`,
  );
}

/**
 * Assert error response (4xx/5xx)
 */
export function assertError(
  result: { status: number; data: Record<string, unknown> },
  functionName: string,
  expectedStatus?: number,
) {
  if (expectedStatus) {
    assertEquals(
      result.status,
      expectedStatus,
      `${functionName}: expected ${expectedStatus}, got ${result.status}`,
    );
  } else {
    assertEquals(
      result.status >= 400,
      true,
      `${functionName}: expected error status, got ${result.status}`,
    );
  }
}

/**
 * Measure execution time
 */
export async function timed<T>(fn: () => Promise<T>): Promise<[T, number]> {
  const start = performance.now();
  const result = await fn();
  return [result, Math.round(performance.now() - start)];
}
