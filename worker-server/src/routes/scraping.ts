import { Router } from "express";
import { createJob, getJobStatus } from "../services/job-queue.js";
import { getCachedResult } from "../services/cache.js";
import { log } from "../utils/logger.js";
import { createError } from "../utils/error-handler.js";
import { tokenRateLimiter } from "../services/token-rate-limiter.js";

export const scrapingRouter = Router();

interface ScrapingRequestBody {
  task: string;
  url?: string;
  timeout?: number;
  cache_ttl?: number;
  bypass_cache?: boolean;
  callback_url?: string; // Optional webhook callback
}

scrapingRouter.post("/", async (req, res, next) => {
  const startTime = Date.now();

  try {
    const { task, url, timeout = 600000, cache_ttl = 3600, bypass_cache = false, callback_url }: ScrapingRequestBody = req.body;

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
      callback_url: callback_url ? "provided" : "none",
    });

    // Check if we're critically low on tokens (>90% used)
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

    // Criar job e adicionar à fila
    const jobId = await createJob(task, url, timeout, callback_url);

    log.success("Job created", {
      jobId,
      execution_time_ms: Date.now() - startTime,
    });

    // Retornar job_id imediatamente
    res.json({
      success: true,
      job_id: jobId,
      status: "pending",
      message: "Scraping job queued. Use GET /scrape/:job_id to check status.",
      execution_time_ms: Date.now() - startTime,
    });
  } catch (error) {
    const errorMessage = (error as Error).message;

    log.error("Failed to create job", {
      error: errorMessage,
      execution_time_ms: Date.now() - startTime,
    });

    next(error);
  }
});

// GET /scrape/:job_id - Check job status
scrapingRouter.get("/:job_id", async (req, res, next) => {
  const startTime = Date.now();

  try {
    const { job_id } = req.params;

    const job = await getJobStatus(job_id);

    if (!job) {
      return next(createError("Job not found", 404));
    }

    log.info("Job status checked", {
      job_id,
      status: job.status,
      execution_time_ms: Date.now() - startTime,
    });

    res.json({
      success: true,
      job_id: job.id,
      status: job.status,
      result: job.result,
      error: job.error,
      created_at: job.created_at,
      started_at: job.started_at,
      completed_at: job.completed_at,
      execution_time_ms: Date.now() - startTime,
    });
  } catch (error) {
    const errorMessage = (error as Error).message;

    log.error("Failed to get job status", {
      error: errorMessage,
      execution_time_ms: Date.now() - startTime,
    });

    next(error);
  }
});
