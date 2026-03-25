// =============================================================================
// RATE LIMITER - Rate limiting via Upstash Redis (INCR + EXPIRE pattern)
// =============================================================================

import { Redis } from "@upstash/redis";
import { logger } from "../core/logger.ts";

/**
 * Result of a rate limit check.
 */
export interface RateLimitResult {
  /** Whether the request is allowed */
  allowed: boolean;
  /** Remaining requests in the current window */
  remaining: number;
  /** Seconds until the window resets */
  resetIn: number;
}

/**
 * Checks rate limit for a given key using Redis INCR + EXPIRE pattern.
 *
 * Uses a fixed window counter: increments a key on every call and sets
 * an expiry if the key is new. Fail-open: if Redis is unavailable, the
 * request is allowed.
 *
 * @param redis - Upstash Redis client
 * @param key   - Unique rate limit key (e.g. "rl:ip:1.2.3.4")
 * @param limit - Maximum requests allowed within the window
 * @param windowSeconds - Duration of the window in seconds
 *
 * @example
 * const redis = new Redis({ url, token });
 * const result = await checkRateLimit(redis, "rl:ip:1.2.3.4", 100, 60);
 * if (!result.allowed) {
 *   return new Response("Too Many Requests", { status: 429 });
 * }
 */
export async function checkRateLimit(
  redis: Redis,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  try {
    // INCR atomically increments the counter (creates key at 1 if absent)
    const count = await redis.incr(key);

    // On the first increment, set the expiry for the window
    if (count === 1) {
      await redis.expire(key, windowSeconds);
    }

    // Fetch remaining TTL to calculate resetIn accurately
    const ttl = await redis.ttl(key);
    // ttl can be -1 (no expiry) or -2 (key gone) if something went wrong
    const resetIn = ttl > 0 ? ttl : windowSeconds;
    const remaining = Math.max(0, limit - count);

    return {
      allowed: count <= limit,
      remaining,
      resetIn,
    };
  } catch (error) {
    // Fail-open: Redis unavailable must not block requests
    logger.warn("Rate limiter Redis error — failing open", {
      error: error instanceof Error ? error.message : String(error),
      data: { key },
    });

    return {
      allowed: true,
      remaining: limit,
      resetIn: windowSeconds,
    };
  }
}
