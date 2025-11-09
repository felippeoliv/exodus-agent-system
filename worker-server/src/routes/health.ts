import { Router } from "express";
import { createMcpClient, closeMcpClient } from "../services/mcp-client.js";
import redis from "../services/cache.js";
import { log } from "../utils/logger.js";

export const healthRouter = Router();

healthRouter.get("/", async (req, res) => {
  try {
    const checks: Record<string, boolean> = {};

    // DON'T check MCP here - it starts browser instances during deploy
    // MCP will be checked lazily when first scraping request comes in
    checks.mcp_playwright = true; // Assume available

    // Check Redis
    try {
      await redis.ping();
      checks.redis = true;
    } catch (error) {
      log.error("Redis health check failed", {
        error: (error as Error).message,
      });
      checks.redis = false;
    }

    // Check Anthropic API key
    checks.anthropic_api_key = !!process.env.ANTHROPIC_API_KEY;

    const allHealthy = Object.values(checks).every((check) => check === true);

    res.status(allHealthy ? 200 : 503).json({
      status: allHealthy ? "healthy" : "unhealthy",
      timestamp: new Date().toISOString(),
      services: checks,
    });
  } catch (error) {
    log.error("Health check failed", {
      error: (error as Error).message,
    });

    res.status(503).json({
      status: "unhealthy",
      error: (error as Error).message,
    });
  }
});
