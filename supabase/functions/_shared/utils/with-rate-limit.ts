// =============================================================================
// WITH-RATE-LIMIT - Middleware helper for Edge Function rate limiting
// =============================================================================

import { Redis } from "@upstash/redis";
import { logger } from "../core/logger.ts";
import { checkRateLimit } from "./rate-limiter.ts";
import { ErrorCode } from "./error-handler.ts";
import { JSON_HEADERS } from "./cors.ts";

/** Per-caller limits configuration. All fields are optional. */
export interface RateLimitOptions {
  /** Max requests per IP per window. Default: 100 */
  perIp?: number;
  /** Max requests per business_id per window. Default: 1000 */
  perBusiness?: number;
  /** Window duration in seconds. Default: 60 */
  windowSeconds?: number;
}

const DEFAULT_PER_IP = 100;
const DEFAULT_PER_BUSINESS = 1000;
const DEFAULT_WINDOW_SECONDS = 60;

/**
 * Middleware helper that applies IP-level and business-level rate limiting.
 *
 * Call this after the CORS check and before any processing. Returns a 429
 * Response when a limit is exceeded, or null when the request is allowed.
 *
 * Requires UPSTASH_REDIS_URL and UPSTASH_REDIS_TOKEN env vars. If they are
 * absent, the check is skipped (fail-open).
 *
 * business_id extraction is best-effort: if the body cannot be read or parsed
 * as JSON, only the IP limit is enforced.
 *
 * @example
 * const rateLimited = await withRateLimit(req, { perIp: 60, perBusiness: 500, windowSeconds: 60 });
 * if (rateLimited) return rateLimited;
 */
export async function withRateLimit(
  req: Request,
  limits: RateLimitOptions = {},
): Promise<Response | null> {
  const redisUrl = Deno.env.get("UPSTASH_REDIS_URL");
  const redisToken = Deno.env.get("UPSTASH_REDIS_TOKEN");

  if (!redisUrl || !redisToken) {
    logger.warn("Rate limiter skipped — UPSTASH_REDIS_URL/TOKEN not set");
    return null;
  }

  const perIp = limits.perIp ?? DEFAULT_PER_IP;
  const perBusiness = limits.perBusiness ?? DEFAULT_PER_BUSINESS;
  const windowSeconds = limits.windowSeconds ?? DEFAULT_WINDOW_SECONDS;

  const redis = new Redis({ url: redisUrl, token: redisToken });

  // --------------------------------------------------------------------------
  // 1. IP-level limit
  // --------------------------------------------------------------------------
  const ip = extractIp(req);

  if (ip) {
    const ipKey = `rl:ip:${ip}`;
    const ipResult = await checkRateLimit(redis, ipKey, perIp, windowSeconds);

    if (!ipResult.allowed) {
      logger.warn("Rate limit exceeded (IP)", {
        data: { ip, remaining: ipResult.remaining, resetIn: ipResult.resetIn },
      });

      return rateLimitedResponse(ipResult.resetIn);
    }
  }

  // --------------------------------------------------------------------------
  // 2. Business-level limit (best-effort — requires POST with JSON body)
  // --------------------------------------------------------------------------
  if (req.method === "POST") {
    const businessId = await extractBusinessId(req);

    if (businessId) {
      const bizKey = `rl:business:${businessId}`;
      const bizResult = await checkRateLimit(
        redis,
        bizKey,
        perBusiness,
        windowSeconds,
      );

      if (!bizResult.allowed) {
        logger.warn("Rate limit exceeded (business)", {
          data: {
            businessId,
            remaining: bizResult.remaining,
            resetIn: bizResult.resetIn,
          },
        });

        return rateLimitedResponse(bizResult.resetIn);
      }
    }
  }

  return null;
}

// =============================================================================
// INTERNAL HELPERS
// =============================================================================

/**
 * Extracts the client IP from standard proxy headers or the socket address.
 */
function extractIp(req: Request): string | null {
  // x-forwarded-for can be a comma-separated list; take the first (client) IP
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first;
  }

  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  return null;
}

/**
 * Attempts to parse the request body as JSON and extract business_id.
 * Returns null on any failure (body already consumed, not JSON, etc.).
 *
 * Note: This clones the request body so the original stream is not consumed.
 */
async function extractBusinessId(req: Request): Promise<string | null> {
  try {
    // Clone prevents consuming the original body stream
    const clone = req.clone();
    const text = await clone.text();
    if (!text) return null;

    const parsed: unknown = JSON.parse(text);

    if (
      parsed !== null &&
      typeof parsed === "object" &&
      "business_id" in parsed &&
      typeof (parsed as Record<string, unknown>).business_id === "string"
    ) {
      return (parsed as Record<string, unknown>).business_id as string;
    }
  } catch {
    // Best-effort — body may not be JSON or already consumed
  }

  return null;
}

/**
 * Builds a standardised 429 Too Many Requests response.
 */
function rateLimitedResponse(resetIn: number): Response {
  const body = JSON.stringify({
    success: false,
    error: ErrorCode.RATE_LIMITED,
    message: "Too many requests. Please slow down.",
  });

  return new Response(body, {
    status: 429,
    headers: {
      ...JSON_HEADERS,
      "Retry-After": String(resetIn),
      "X-RateLimit-Reset": String(Math.floor(Date.now() / 1000) + resetIn),
    },
  });
}
