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
    const cached = await redis.get<string>(key);
    if (!cached) return null;

    log.info("Cache hit", { key });
    return JSON.parse(cached);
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
    await redis.set(key, JSON.stringify(value), { ex: ttl });
    log.info("Result cached", { key, ttl });
  } catch (error) {
    log.error("Cache set failed", {
      error: (error as Error).message,
      key,
    });
  }
}

export default redis;
