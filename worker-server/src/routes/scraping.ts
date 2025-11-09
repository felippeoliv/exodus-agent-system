import { Router } from "express";
import { executeScraping } from "../services/scraping-agent.js";
import { getCachedResult, setCachedResult } from "../services/cache.js";
import { log } from "../utils/logger.js";
import { createError } from "../utils/error-handler.js";
import { tokenRateLimiter } from "../services/token-rate-limiter.js";

export const scrapingRouter = Router();

interface ScrapingRequestBody {
  task: string;
  url?: string;
  timeout?: number;
  cache_ttl?: number;
  bypass_cache?: boolean; // Add this to skip cache for testing
}

scrapingRouter.post("/", async (req, res, next) => {
  const startTime = Date.now();

  try {
    const { task, url, timeout = 600000, cache_ttl = 3600, bypass_cache = false }: ScrapingRequestBody = req.body;

    // Validação
    if (!task) {
      return next(createError("Missing required field: task", 400));
    }

    if (task.length < 10) {
      return next(createError("Task description too short (min 10 characters)", 400));
    }

    if (task.length > 500) {
      return next(createError("Task description too long (max 500 characters)", 400));
    }

    log.info("Scraping request received", {
      task: task.substring(0, 100),
      url,
      timeout,
      bypass_cache,
    });

    // Check if we're critically low on tokens (>90% used)
    // In this case, prioritize completing ongoing tasks over starting new ones
    const tokenStats = tokenRateLimiter.getStats();
    if (tokenStats.percent_used > 90) {
      log.warn("Rejecting new request - token rate limit critical", {
        percent_used: tokenStats.percent_used.toFixed(1),
        available: tokenStats.available,
      });
      return next(
        createError(
          "Service temporarily unavailable - API rate limit reached. Please retry in 1 minute.",
          503
        )
      );
    }

    // Gerar cache key
    const cachePayload = { task, url };
    const cacheKey = `scraping:${Buffer.from(JSON.stringify(cachePayload)).toString("base64")}`;

    // Verificar cache (skip if bypass_cache is true)
    const cached = !bypass_cache ? await getCachedResult(cacheKey) : null;
    if (cached) {
      log.info("Returning cached result", {
        cacheKey: cacheKey.substring(0, 50),
        age_ms: Date.now() - ((cached.metadata as any)?.cached_at || 0),
      });

      return res.json({
        success: true,
        data: cached,
        cached: true,
        execution_time_ms: Date.now() - startTime,
      });
    }

    // Executar scraping com timeout
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Scraping timeout")), timeout)
    );

    const result = (await Promise.race([
      executeScraping({ task, url, timeout }),
      timeoutPromise,
    ])) as Record<string, unknown>;

    // Adicionar timestamp ao cache
    result.metadata = {
      ...((result.metadata as object) || {}),
      cached_at: Date.now(),
    };

    // Salvar em cache
    await setCachedResult(cacheKey, result, cache_ttl);

    log.success("Scraping completed", {
      execution_time_ms: Date.now() - startTime,
      cached: false,
    });

    res.json({
      success: true,
      data: result,
      cached: false,
      execution_time_ms: Date.now() - startTime,
    });
  } catch (error) {
    const errorMessage = (error as Error).message;

    if (errorMessage.includes("timeout")) {
      log.error("Scraping timeout", {
        execution_time_ms: Date.now() - startTime,
      });
      return next(createError("Scraping timeout exceeded", 408));
    }

    log.error("Scraping failed", {
      error: errorMessage,
      execution_time_ms: Date.now() - startTime,
    });

    next(error);
  }
});
