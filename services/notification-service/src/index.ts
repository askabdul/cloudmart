import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import { v4 as uuidv4 } from "uuid";

import config, { validateConfig } from "./config/config";
import logger, { performanceLogger } from "./utils/logger";
import NotificationService from "./services/notificationService";
import healthRoutes, {
  setNotificationService as setHealthNotificationService,
} from "./routes/health";
import notificationRoutes, {
  setNotificationService as setNotificationNotificationService,
} from "./routes/notifications";

// Express app
const app = express();

// Global notification service instance
let notificationService: NotificationService | null = null;

// Request ID middleware
app.use((req, res, next) => {
  const requestId = (req.headers["x-request-id"] as string) || uuidv4();
  req.headers["x-request-id"] = requestId;
  res.setHeader("X-Request-ID", requestId);

  performanceLogger.requestStart(requestId, req.method, req.url, req.ip);

  // Track response time
  const startTime = Date.now();

  res.on("finish", () => {
    const responseTime = Date.now() - startTime;
    performanceLogger.requestEnd(requestId, res.statusCode, responseTime);
  });

  next();
});

// Security middleware
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https:"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  }),
);

// CORS configuration
app.use(
  cors({
    origin: config.security.allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-API-Key",
      "X-Request-ID",
    ],
  }),
);

// Compression
app.use(compression());

// Rate limiting
const limiter = rateLimit({
  windowMs: config.security.rateLimitWindow,
  max: config.security.rateLimitMax,
  message: {
    error: "Too many requests",
    message: "Rate limit exceeded. Please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Use API key if available, otherwise fall back to IP
    return (req.headers["x-api-key"] as string) || req.ip;
  },
});

app.use("/api/", limiter);

// Request logging
app.use(
  morgan("combined", {
    stream: {
      write: (message: string) => {
        logger.http(message.trim());
      },
    },
    skip: (req) => {
      // Skip logging for health checks in production
      return (
        config.server.environment === "production" &&
        req.url.includes("/health")
      );
    },
  }),
);

// Body parsing middleware
app.use(
  express.json({
    limit: "10mb",
    verify: (req, res, buf) => {
      // Store raw body for webhook signature verification
      (req as any).rawBody = buf;
    },
  }),
);

app.use(
  express.urlencoded({
    extended: true,
    limit: "10mb",
  }),
);

// API Routes
app.use("/health", healthRoutes);
app.use("/api/v1/notifications", notificationRoutes);

// Root endpoint
app.get("/", (req, res) => {
  res.json({
    service: "CloudMart Notification Service",
    version: process.env.npm_package_version || "1.0.0",
    environment: config.server.environment,
    status: "running",
    timestamp: new Date().toISOString(),
    endpoints: {
      health: "/health",
      detailed_health: "/health/detailed",
      readiness: "/health/ready",
      liveness: "/health/live",
      statistics: "/health/stats",
      notifications: "/api/v1/notifications",
      send: "/api/v1/notifications/send",
      send_immediate: "/api/v1/notifications/send/immediate",
      send_batch: "/api/v1/notifications/send/batch",
      test_email: "/api/v1/notifications/test/email",
      test_sms: "/api/v1/notifications/test/sms",
    },
    features: config.features,
    documentation: {
      swagger: "/api/docs",
      postman: "/api/postman.json",
    },
  });
});

// API documentation endpoint (placeholder)
app.get("/api/docs", (req, res) => {
  res.json({
    message: "API documentation would be served here",
    suggestion: "Consider integrating Swagger/OpenAPI documentation",
    endpoints: {
      health_check: "GET /health",
      send_notification: "POST /api/v1/notifications/send",
      get_status: "GET /api/v1/notifications/status/:id",
      cancel_notification: "DELETE /api/v1/notifications/cancel/:id",
    },
  });
});

// 404 handler
app.use("*", (req, res) => {
  res.status(404).json({
    error: "Not Found",
    message: `Route ${req.method} ${req.originalUrl} not found`,
    timestamp: new Date().toISOString(),
  });
});

// Global error handler
app.use(
  (
    error: any,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    logger.error("Unhandled error", {
      error: error.message,
      stack: error.stack,
      url: req.url,
      method: req.method,
      requestId: req.headers["x-request-id"],
    });

    // Don't expose internal errors in production
    const message =
      config.server.environment === "production"
        ? "Internal server error"
        : error.message;

    res.status(error.status || 500).json({
      error: "Internal Server Error",
      message,
      requestId: req.headers["x-request-id"],
      timestamp: new Date().toISOString(),
    });
  },
);

// Graceful shutdown handler
async function gracefulShutdown(signal: string): Promise<void> {
  logger.info(`Received ${signal}, starting graceful shutdown...`);

  // Stop accepting new requests
  server.close(async (error) => {
    if (error) {
      logger.error("Error during server close", { error: error.message });
    }

    try {
      // Shutdown notification service
      if (notificationService) {
        await notificationService.shutdown();
        logger.info("Notification service shutdown complete");
      }

      // Additional cleanup can be added here
      logger.info("Graceful shutdown completed");
      process.exit(0);
    } catch (shutdownError) {
      logger.error("Error during graceful shutdown", {
        error:
          shutdownError instanceof Error
            ? shutdownError.message
            : shutdownError,
      });
      process.exit(1);
    }
  });

  // Force shutdown after timeout
  setTimeout(() => {
    logger.error("Graceful shutdown timeout, forcing exit");
    process.exit(1);
  }, 30000); // 30 seconds timeout
}

// Process signal handlers
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// Unhandled rejection handler
process.on("unhandledRejection", (reason, promise) => {
  logger.error("Unhandled Promise Rejection", {
    reason: reason instanceof Error ? reason.message : reason,
    stack: reason instanceof Error ? reason.stack : undefined,
    promise: promise.toString(),
  });

  // In production, you might want to exit the process
  if (config.server.environment === "production") {
    process.exit(1);
  }
});

// Uncaught exception handler
process.on("uncaughtException", (error) => {
  logger.error("Uncaught Exception", {
    error: error.message,
    stack: error.stack,
  });

  // Always exit on uncaught exceptions
  process.exit(1);
});

// Memory usage monitoring
setInterval(() => {
  const memUsage = process.memoryUsage();
  performanceLogger.memoryUsage(
    memUsage.heapUsed,
    memUsage.heapTotal,
    memUsage.external,
  );

  // Warn if memory usage is high
  const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
  if (heapUsedMB > 1000) {
    // Warn if over 1GB
    logger.warn("High memory usage detected", {
      heapUsed: `${heapUsedMB} MB`,
      heapTotal: `${Math.round(memUsage.heapTotal / 1024 / 1024)} MB`,
      external: `${Math.round(memUsage.external / 1024 / 1024)} MB`,
    });
  }
}, 60000); // Check every minute

// Initialize and start the server
async function startServer(): Promise<void> {
  try {
    // Validate configuration
    logger.info("Validating configuration...");
    validateConfig();

    // Initialize notification service
    logger.info("Initializing notification service...");
    notificationService = new NotificationService();
    await notificationService.initialize();

    // Inject notification service into route handlers
    setHealthNotificationService(notificationService);
    setNotificationNotificationService(notificationService);

    logger.info("Notification service initialized successfully");

    // Store server reference for graceful shutdown
    return new Promise<any>((resolve) => {
      const server = app.listen(config.server.port, config.server.host, () => {
        logger.info("CloudMart Notification Service started", {
          port: config.server.port,
          host: config.server.host,
          environment: config.server.environment,
          version: process.env.npm_package_version || "1.0.0",
          features: config.features,
          nodeVersion: process.version,
          pid: process.pid,
        });

        // Log feature status
        logger.info("Feature configuration", {
          email: config.features.emailEnabled,
          sms: config.features.smsEnabled,
          push: config.features.pushEnabled,
          webhook: config.features.webhookEnabled,
          batchProcessing: config.features.batchProcessing,
          priorityQueue: config.features.priorityQueue,
        });
      });

      // Configure server timeouts
      server.timeout = 120000; // 2 minutes
      server.keepAliveTimeout = 65000; // 65 seconds
      server.headersTimeout = 66000; // 66 seconds

      resolve(server);
    });
  } catch (error) {
    logger.error("Failed to start notification service", {
      error: error instanceof Error ? error.message : error,
      stack: error instanceof Error ? error.stack : undefined,
    });

    process.exit(1);
  }
}

// Export for testing
export { app, startServer };

// Keep reference to server for graceful shutdown
let server: any = null;

// Start server if this is the main module
if (require.main === module) {
  startServer()
    .then((s) => {
      server = s;
    })
    .catch((error) => {
      logger.error("Failed to start server", {
        error: error instanceof Error ? error.message : error,
      });
      process.exit(1);
    });
}
