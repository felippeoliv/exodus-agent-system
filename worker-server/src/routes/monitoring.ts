import { Router } from "express";
import { tokenRateLimiter } from "../services/token-rate-limiter.js";
import { log } from "../utils/logger.js";

export const monitoringRouter = Router();

/**
 * GET /monitoring/tokens
 * Returns current token usage stats
 */
monitoringRouter.get("/tokens", (req, res) => {
  const stats = tokenRateLimiter.getStats();

  log.info("Token stats requested", stats);

  res.json({
    success: true,
    stats: {
      ...stats,
      status: stats.percent_used > 85 ? "critical" : stats.percent_used > 70 ? "warning" : "healthy",
      can_accept_request: stats.available > 4000, // Can we handle a typical request?
    },
  });
});

/**
 * GET /monitoring/health
 * Enhanced health check with token info
 */
monitoringRouter.get("/health", (req, res) => {
  const stats = tokenRateLimiter.getStats();

  res.json({
    success: true,
    status: "ok",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    tokens: {
      current_usage: stats.current_usage,
      limit: stats.limit,
      percent_used: stats.percent_used.toFixed(1),
      status: stats.percent_used > 85 ? "critical" : stats.percent_used > 70 ? "warning" : "healthy",
    },
  });
});
