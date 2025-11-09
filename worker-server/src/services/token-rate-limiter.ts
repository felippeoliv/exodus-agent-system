import { log } from "../utils/logger.js";

/**
 * Token Rate Limiter for Anthropic API
 *
 * Anthropic API has rate limits:
 * - 30,000 tokens per minute (TPM)
 *
 * This service monitors token usage and prevents exceeding limits
 * by pausing requests when necessary.
 */
class TokenRateLimiter {
  private readonly TOKENS_PER_MINUTE = 30000;
  private readonly SAFETY_MARGIN = 0.85; // Use only 85% of limit to be safe
  private readonly WINDOW_MS = 60000; // 1 minute window

  private tokenBuckets: Array<{ timestamp: number; tokens: number }> = [];
  private currentMinuteUsage = 0;

  /**
   * Record tokens used in a request
   */
  recordTokenUsage(inputTokens: number, outputTokens: number): void {
    const totalTokens = inputTokens + outputTokens;
    const now = Date.now();

    // Add to buckets
    this.tokenBuckets.push({
      timestamp: now,
      tokens: totalTokens,
    });

    // Clean old entries outside the 1-minute window
    this.cleanOldEntries();

    // Recalculate current usage
    this.currentMinuteUsage = this.tokenBuckets.reduce(
      (sum, bucket) => sum + bucket.tokens,
      0
    );

    const percentUsed = (this.currentMinuteUsage / this.TOKENS_PER_MINUTE) * 100;

    log.info("Token usage recorded", {
      request_tokens: totalTokens,
      minute_total: this.currentMinuteUsage,
      limit: this.TOKENS_PER_MINUTE,
      percent_used: percentUsed.toFixed(1),
      buckets: this.tokenBuckets.length,
    });

    // Warn if approaching limit
    if (percentUsed > 70) {
      log.warn("Approaching token rate limit", {
        percent_used: percentUsed.toFixed(1),
        remaining: this.TOKENS_PER_MINUTE - this.currentMinuteUsage,
      });
    }
  }

  /**
   * Check if we can make a request with estimated tokens
   * Returns milliseconds to wait, or 0 if can proceed immediately
   */
  async checkAndWait(estimatedTokens: number = 4000): Promise<number> {
    this.cleanOldEntries();

    const available = this.TOKENS_PER_MINUTE * this.SAFETY_MARGIN - this.currentMinuteUsage;

    // If we have enough tokens, proceed
    if (available >= estimatedTokens) {
      return 0;
    }

    // Calculate how long to wait
    // Find the oldest bucket that would free up enough tokens
    let tokensToFree = estimatedTokens - available;
    let oldestRelevantBucket = this.tokenBuckets[0];

    for (const bucket of this.tokenBuckets) {
      if (tokensToFree <= 0) break;
      tokensToFree -= bucket.tokens;
      oldestRelevantBucket = bucket;
    }

    // Wait until that bucket expires (becomes older than 1 minute)
    const waitMs = Math.max(
      0,
      this.WINDOW_MS - (Date.now() - oldestRelevantBucket.timestamp)
    );

    if (waitMs > 0) {
      log.warn("Rate limit reached, pausing request", {
        wait_seconds: (waitMs / 1000).toFixed(1),
        current_usage: this.currentMinuteUsage,
        limit: this.TOKENS_PER_MINUTE,
        estimated_tokens: estimatedTokens,
      });

      // Wait for tokens to become available
      await new Promise((resolve) => setTimeout(resolve, waitMs));

      // Re-clean after waiting
      this.cleanOldEntries();
    }

    return waitMs;
  }

  /**
   * Get current token usage stats
   */
  getStats() {
    this.cleanOldEntries();

    return {
      current_usage: this.currentMinuteUsage,
      limit: this.TOKENS_PER_MINUTE,
      available: this.TOKENS_PER_MINUTE - this.currentMinuteUsage,
      percent_used: (this.currentMinuteUsage / this.TOKENS_PER_MINUTE) * 100,
      safety_margin: this.SAFETY_MARGIN,
      buckets: this.tokenBuckets.length,
    };
  }

  /**
   * Remove entries older than 1 minute
   */
  private cleanOldEntries(): void {
    const cutoff = Date.now() - this.WINDOW_MS;
    const before = this.tokenBuckets.length;

    this.tokenBuckets = this.tokenBuckets.filter(
      (bucket) => bucket.timestamp > cutoff
    );

    const removed = before - this.tokenBuckets.length;
    if (removed > 0) {
      // Token buckets cleaned - using info level since debug doesn't exist
      // log.info("Cleaned old token buckets", { removed, remaining: this.tokenBuckets.length });
    }
  }

  /**
   * Parse rate limit headers from Anthropic API response
   */
  parseRateLimitHeaders(headers: {
    "anthropic-ratelimit-tokens-limit"?: string;
    "anthropic-ratelimit-tokens-remaining"?: string;
    "anthropic-ratelimit-tokens-reset"?: string;
  }): void {
    // Use actual limits from API if available
    const limit = headers["anthropic-ratelimit-tokens-limit"];
    const remaining = headers["anthropic-ratelimit-tokens-remaining"];
    const reset = headers["anthropic-ratelimit-tokens-reset"];

    if (limit && remaining && reset) {
      // Rate limit headers received - using info level since debug doesn't exist
      // log.info("Rate limit headers received", { limit: parseInt(limit), remaining: parseInt(remaining) });
    }
  }
}

// Global singleton instance
export const tokenRateLimiter = new TokenRateLimiter();
