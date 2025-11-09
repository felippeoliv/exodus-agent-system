import "dotenv/config";
import express from "express";
import { scrapingRouter } from "./routes/scraping.js";
import { healthRouter } from "./routes/health.js";
import { monitoringRouter } from "./routes/monitoring.js";
import { authMiddleware } from "./middleware/auth.js";
import { errorHandler } from "./utils/error-handler.js";
import { log } from "./utils/logger.js";
import { clearAllCache } from "./services/cache.js";

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json({ limit: "1mb" }));

// Logging middleware
app.use((req, res, next) => {
  const start = Date.now();

  res.on("finish", () => {
    const duration = Date.now() - start;
    log.info(`${req.method} ${req.path}`, {
      status: res.statusCode,
      duration_ms: duration,
    });
  });

  next();
});

// Public routes
app.use("/health", healthRouter);

// Monitoring routes (protected)
app.use("/monitoring", authMiddleware, monitoringRouter);

// Protected routes
app.use("/scrape", authMiddleware, scrapingRouter);

// Cache management endpoint (protected)
app.post("/cache/clear", authMiddleware, async (req, res) => {
  try {
    const keysDeleted = await clearAllCache();
    res.json({
      success: true,
      message: "Cache cleared successfully",
      keysDeleted,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: (error as Error).message,
    });
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: "Route not found",
  });
});

// Error handling
app.use(errorHandler);

// Start server with extended timeout for long scraping tasks
const server = app.listen(PORT, () => {
  log.success(`Worker Server listening on port ${PORT}`, {
    env: process.env.NODE_ENV || "development",
  });
});

// Set timeout to 11 minutes (longer than scraping timeout)
// This ensures HTTP connection doesn't close before scraping completes
server.timeout = 660000; // 11 minutes
server.keepAliveTimeout = 665000; // 11 minutes 5 seconds
server.headersTimeout = 670000; // 11 minutes 10 seconds

// Graceful shutdown
process.on("SIGTERM", () => {
  log.info("SIGTERM received, shutting down gracefully");
  process.exit(0);
});

process.on("SIGINT", () => {
  log.info("SIGINT received, shutting down gracefully");
  process.exit(0);
});
