import { Redis } from "@upstash/redis";
import { log } from "../utils/logger.js";

const redisUrl = process.env.UPSTASH_REDIS_URL || process.env.REDIS_URL;
const redisToken = process.env.UPSTASH_REDIS_TOKEN || process.env.REDIS_TOKEN;

if (!redisUrl || !redisToken) {
  log.error("Missing Redis credentials", {
    hasUrl: !!redisUrl,
    hasToken: !!redisToken,
  });
  throw new Error("UPSTASH_REDIS_URL and UPSTASH_REDIS_TOKEN are required");
}

const redis = new Redis({
  url: redisUrl,
  token: redisToken,
});

log.success("Redis client initialized", { url: redisUrl.substring(0, 30) + "..." });

export async function getCachedResult(
  key: string
): Promise<Record<string, unknown> | null> {
  try {
    const cached = await redis.get<Record<string, unknown>>(key);
    if (!cached) return null;

    log.info("Cache hit", { key });
    return cached;
  } catch (error) {
    log.error("Cache get failed", {
      error: (error as Error).message,
      key,
    });
    return null;
  }
}

export async function setCachedResult(
  key: string,
  value: Record<string, unknown>,
  ttl: number
): Promise<void> {
  try {
    await redis.set(key, value, { ex: ttl });
    log.info("Result cached", { key, ttl });
  } catch (error) {
    log.error("Cache set failed", {
      error: (error as Error).message,
      key,
    });
  }
}

export async function clearAllCache(): Promise<number> {
  try {
    const keys = await redis.keys("scraping:*");
    if (keys.length === 0) {
      log.info("No cache keys to clear");
      return 0;
    }

    await redis.del(...keys);
    log.success("Cache cleared", { keysDeleted: keys.length });
    return keys.length;
  } catch (error) {
    log.error("Cache clear failed", {
      error: (error as Error).message,
    });
    throw error;
  }
}

export function getRedisClient(): Redis {
  return redis;
}

export default redis;
