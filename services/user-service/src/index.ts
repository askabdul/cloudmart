import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import rateLimit from "express-rate-limit";
import slowDown from "express-slow-down";
import swaggerUi from "swagger-ui-express";
import YAML from "yamljs";
import promClient from "prom-client";
import { initTracer } from "jaeger-client";
import opentracing from "opentracing";
import path from "path";

import { config, validateConfig } from "./config/config";
import { logger } from "./utils/logger";
import { prisma } from "./utils/prisma";
import { redisClient } from "./utils/redis";
import { rabbitmqClient } from "./utils/rabbitmq";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { requestLogger } from "./middleware/requestLogger";
import { securityMiddleware } from "./middleware/security";
import { validationMiddleware } from "./middleware/validation";
import { metricsMiddleware, register } from "./middleware/metrics";

// Routes
import { healthRoutes } from "./routes/health";
import { authRoutes } from "./routes/auth";
import { userRoutes } from "./routes/users";
import { profileRoutes } from "./routes/profile";
import { addressRoutes } from "./routes/address";
import { notificationRoutes } from "./routes/notifications";
import { adminRoutes } from "./routes/admin";

// Initialize OpenTracing
const tracer = initTracer(
  {
    serviceName: config.monitoring.tracing.serviceName,
    sampler: {
      type: "const",
      param: config.monitoring.tracing.sampleRate,
    },
    reporter: {
      logSpans: config.env === "development",
      agentHost: process.env.JAEGER_AGENT_HOST || "localhost",
      agentPort: parseInt(process.env.JAEGER_AGENT_PORT || "6832", 10),
    },
  },
  {},
);

if (config.monitoring.tracing.enabled) {
  opentracing.initGlobalTracer(tracer);
}

class UserService {
  private app: express.Application;
  private server: any;

  constructor() {
    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  private setupMiddleware(): void {
    // Security middleware
    this.app.use(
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
    this.app.use(
      cors({
        origin: config.security.cors.origin,
        credentials: config.security.cors.credentials,
        methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
        allowedHeaders: [
          "Content-Type",
          "Authorization",
          "X-Requested-With",
          "X-Request-ID",
          "X-User-ID",
          "X-User-Role",
        ],
      }),
    );

    // Compression and parsing
    this.app.use(compression());
    this.app.use(
      express.json({
        limit: "10mb",
        verify: (req, res, buf, encoding) => {
          // Store raw body for webhook verification if needed
          (req as any).rawBody = buf;
        },
      }),
    );
    this.app.use(express.urlencoded({ extended: true, limit: "10mb" }));

    // Trust proxy for accurate IP addresses
    this.app.set("trust proxy", true);

    // Request logging
    this.app.use(
      morgan("combined", {
        stream: { write: (message) => logger.info(message.trim()) },
        skip: (req) => req.url === "/health" || req.url === "/metrics",
      }),
    );

    // Custom request logger with correlation ID
    this.app.use(requestLogger);

    // Security middleware
    this.app.use(securityMiddleware);

    // Rate limiting
    const generalLimiter = rateLimit({
      windowMs: config.rateLimit.general.windowMs,
      max: config.rateLimit.general.max,
      message: {
        error: "Too many requests from this IP",
        code: "RATE_LIMIT_EXCEEDED",
        retryAfter: Math.ceil(config.rateLimit.general.windowMs / 1000),
      },
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => {
        // Use user ID if authenticated, otherwise IP
        return (req as any).user?.id || req.ip;
      },
    });
    this.app.use(generalLimiter);

    // Slow down repeated requests
    const speedLimiter = slowDown({
      windowMs: 15 * 60 * 1000, // 15 minutes
      delayAfter: 100, // allow 100 requests per 15 minutes at full speed
      delayMs: () => 200, // add 200ms delay per request after delayAfter
      maxDelayMs: 20000, // maximum delay of 20 seconds
    });
    this.app.use(speedLimiter);

    // Metrics collection
    if (config.monitoring.metrics.enabled) {
      // Collect default metrics
      promClient.collectDefaultMetrics();
    }

    // Custom metrics middleware
    this.app.use(metricsMiddleware);

    // Tracing middleware
    if (config.monitoring.tracing.enabled) {
      this.app.use((req, res, next) => {
        const span = tracer.startSpan(`${req.method} ${req.path}`);
        span.setTag("http.method", req.method);
        span.setTag("http.url", req.originalUrl);
        span.setTag("user.ip", req.ip);

        if ((req as any).user) {
          span.setTag("user.id", (req as any).user.id);
          span.setTag("user.role", (req as any).user.role);
        }

        res.on("finish", () => {
          span.setTag("http.status_code", res.statusCode);
          span.finish();
        });

        (req as any).span = span;
        next();
      });
    }

    // Input validation middleware
    this.app.use(validationMiddleware);
  }

  private setupRoutes(): void {
    // Health check and monitoring
    this.app.use("/health", healthRoutes);

    // Metrics endpoint
    if (config.monitoring.metrics.enabled) {
      this.app.get(config.monitoring.metrics.path, async (req, res) => {
        try {
          res.set("Content-Type", register.contentType);
          res.end(await register.metrics());
        } catch (error) {
          res.status(500).end(error);
        }
      });
    }

    // API documentation
    if (config.env !== "production") {
      try {
        const swaggerDocument = YAML.load(
          path.join(__dirname, "../docs/api.yaml"),
        );
        this.app.use(
          "/api-docs",
          swaggerUi.serve,
          swaggerUi.setup(swaggerDocument),
        );
      } catch (error) {
        logger.warn("Could not load API documentation", {
          error: error.message,
        });
      }
    }

    // Service info endpoint
    this.app.get("/", (req, res) => {
      res.json({
        service: config.serviceName,
        version: config.version,
        environment: config.env,
        documentation: config.env !== "production" ? "/api-docs" : undefined,
        health: "/health",
        metrics: config.monitoring.metrics.enabled
          ? config.monitoring.metrics.path
          : undefined,
        timestamp: new Date().toISOString(),
      });
    });

    // API routes with versioning
    const apiV1 = "/api/v1";

    // Authentication routes (public)
    this.app.use(`${apiV1}/auth`, authRoutes);

    // User management routes (protected)
    this.app.use(`${apiV1}/users`, userRoutes);

    // Profile management routes (protected)
    this.app.use(`${apiV1}/profile`, profileRoutes);

    // Address management routes (protected)
    this.app.use(`${apiV1}/addresses`, addressRoutes);

    // Notification routes (protected)
    this.app.use(`${apiV1}/notifications`, notificationRoutes);

    // Admin routes (admin only)
    this.app.use(`${apiV1}/admin`, adminRoutes);
  }

  private setupErrorHandling(): void {
    // 404 handler for unmatched routes
    this.app.use("*", notFoundHandler);

    // Global error handler
    this.app.use(errorHandler);
  }

  public async start(): Promise<void> {
    try {
      // Validate configuration
      validateConfig();
      logger.info("Configuration validated successfully");

      // Connect to database
      await this.connectToDatabase();
      logger.info("Connected to PostgreSQL database");

      // Connect to Redis
      await redisClient.connect();
      logger.info("Connected to Redis");

      // Connect to RabbitMQ (graceful failure)
      try {
        await rabbitmqClient.connect();
        logger.info("Connected to RabbitMQ");

        // Setup RabbitMQ exchanges and queues
        await rabbitmqClient.setupExchangesAndQueues();
        logger.info("RabbitMQ exchanges and queues configured");
      } catch (error) {
        logger.warn(
          "Failed to connect to RabbitMQ - continuing without message queue",
          {
            error: error instanceof Error ? error.message : error,
          },
        );
        logger.info("User service will operate without RabbitMQ functionality");
      }

      // Start HTTP server
      this.server = this.app.listen(config.port, "0.0.0.0", () => {
        logger.info(`User Service started successfully`, {
          port: config.port,
          environment: config.env,
          version: config.version,
          processId: process.pid,
          nodeVersion: process.version,
        });

        if (config.env !== "production") {
          logger.info(
            `API Documentation available at: http://localhost:${config.port}/api-docs`,
          );
        }

        logger.info(
          `Health check available at: http://localhost:${config.port}/health`,
        );

        if (config.monitoring.metrics.enabled) {
          logger.info(
            `Metrics available at: http://localhost:${config.port}${config.monitoring.metrics.path}`,
          );
        }
      });

      // Handle server errors
      this.server.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code === "EADDRINUSE") {
          logger.error(`Port ${config.port} is already in use`);
          process.exit(1);
        } else {
          logger.error("Server error", {
            error: error.message,
            code: error.code,
          });
          process.exit(1);
        }
      });
    } catch (error) {
      logger.error("Failed to start User Service", {
        error: error instanceof Error ? error.message : error,
      });
      process.exit(1);
    }
  }

  private async connectToDatabase(): Promise<void> {
    try {
      await prisma.$connect();

      // Test the connection
      await prisma.$queryRaw`SELECT 1`;

      logger.info("Database connection verified");
    } catch (error) {
      logger.error("Failed to connect to database", {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async shutdown(): Promise<void> {
    logger.info("Shutting down User Service...");

    try {
      // Stop accepting new requests
      if (this.server) {
        await new Promise<void>((resolve, reject) => {
          this.server.close((error: Error | undefined) => {
            if (error) reject(error);
            else resolve();
          });
        });
        logger.info("HTTP server closed");
      }

      // Close database connections
      await prisma.$disconnect();
      logger.info("Database disconnected");

      // Close Redis connection
      await redisClient.disconnect();
      logger.info("Redis disconnected");

      // Close RabbitMQ connection
      await rabbitmqClient.disconnect();
      logger.info("RabbitMQ disconnected");

      // Close tracer
      if (config.monitoring.tracing.enabled) {
        await new Promise<void>((resolve) => {
          tracer.close(resolve);
        });
        logger.info("Tracer closed");
      }

      logger.info("User Service shut down successfully");
    } catch (error) {
      logger.error("Error during shutdown", {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }
}

// Global error handlers
process.on("unhandledRejection", (reason, promise) => {
  logger.error("Unhandled Promise Rejection", {
    reason:
      reason instanceof Error
        ? {
            name: reason.name,
            message: reason.message,
            stack: reason.stack,
          }
        : reason,
    promise: promise.toString(),
  });

  // In production, gracefully shut down
  if (config.env === "production") {
    process.exit(1);
  }
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught Exception", {
    name: error.name,
    message: error.message,
    stack: error.stack,
  });

  // Always exit on uncaught exceptions
  process.exit(1);
});

// Graceful shutdown handlers
const userService = new UserService();

const gracefulShutdown = async (signal: string) => {
  logger.info(`Received ${signal}, initiating graceful shutdown`);

  try {
    await userService.shutdown();
    process.exit(0);
  } catch (error) {
    logger.error("Error during graceful shutdown", {
      error: error instanceof Error ? error.message : error,
    });
    process.exit(1);
  }
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// Start the service
if (require.main === module) {
  userService.start().catch((error) => {
    logger.error("Failed to start User Service", {
      error: error instanceof Error ? error.message : error,
    });
    process.exit(1);
  });
}

export { UserService };
export default userService;
