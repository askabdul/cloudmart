import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import winston from "winston";
import swaggerUi from "swagger-ui-express";
import * as fs from "fs";
import * as path from "path";
import YAML from "yaml";

// Import routes
import orderRoutes from "./routes/orders";
import healthRoutes from "./routes/health";

// Import middleware
import { errorHandler } from "./middleware/errorHandler";
import { requestLogger } from "./middleware/requestLogger";
import { validateRequest } from "./middleware/validation";

// Load environment variables
dotenv.config();

// Configure logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
  ),
  defaultMeta: { service: "order-service" },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
      ),
    }),
  ],
});

class OrderService {
  private app: express.Application;
  private prisma?: PrismaClient;

  constructor() {
    this.app = express();

    // Initialize Prisma client with error handling
    try {
      this.prisma = new PrismaClient({
        log: ["query", "info", "warn", "error"],
      });
    } catch (error) {
      logger.warn(
        "Failed to initialize Prisma client, service will run without database",
        error,
      );
    }

    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  private setupSwaggerDocs(): void {
    try {
      // Load OpenAPI specification
      const apiDocPath = path.join(__dirname, "../docs/api.yaml");

      if (fs.existsSync(apiDocPath)) {
        const apiDoc = fs.readFileSync(apiDocPath, "utf8");
        const swaggerDocument = YAML.parse(apiDoc);

        // Swagger UI options
        const options = {
          explorer: true,
          swaggerOptions: {
            persistAuthorization: true,
            displayRequestDuration: true,
            filter: true,
            tagsSorter: "alpha",
            operationsSorter: "alpha",
          },
          customCss: `
            .swagger-ui .topbar { display: none }
            .swagger-ui .scheme-container { background: #fafafa; padding: 15px 0; }
          `,
          customSiteTitle: "CloudMart Order API Documentation",
        };

        // Setup Swagger UI
        this.app.use(
          "/docs",
          swaggerUi.serve,
          swaggerUi.setup(swaggerDocument, options),
        );

        logger.info("✅ Swagger documentation available at /docs");
      } else {
        logger.warn("⚠️  API documentation file not found:", apiDocPath);
      }
    } catch (error) {
      logger.error("❌ Failed to setup Swagger documentation:", error);
    }
  }

  private setupMiddleware(): void {
    // Security middleware
    this.app.use(helmet());

    // CORS configuration
    this.app.use(
      cors({
        origin: process.env.CORS_ORIGIN?.split(",") || [
          "http://localhost:3000",
          "http://localhost:3001",
        ],
        credentials: true,
        methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
      }),
    );

    // Compression and parsing
    this.app.use(compression());
    this.app.use(express.json({ limit: "10mb" }));
    this.app.use(express.urlencoded({ extended: true, limit: "10mb" }));

    // Logging middleware
    this.app.use(morgan("combined"));
    this.app.use(requestLogger);

    // Rate limiting
    const limiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 500, // limit each IP to 500 requests per windowMs
      message: {
        error: "Too many requests from this IP, please try again later.",
      },
      standardHeaders: true,
      legacyHeaders: false,
    });
    this.app.use(limiter);

    // Request ID middleware
    this.app.use((req, res, next) => {
      req.headers["x-request-id"] =
        req.headers["x-request-id"] ||
        Math.random().toString(36).substring(2, 15);
      res.setHeader("x-request-id", req.headers["x-request-id"] as string);
      next();
    });

    // Prisma client middleware
    this.app.use((req, res, next) => {
      (req as any).prisma = this.prisma;
      next();
    });
  }

  private setupRoutes(): void {
    // Root endpoint
    this.app.get("/", (req, res) => {
      res.json({
        message: "CloudMart Order Service",
        version: process.env.npm_package_version || "1.0.0",
        service: "order-service",
        environment: process.env.NODE_ENV || "development",
        endpoints: {
          health: "/health",
          orders: "/api/v1/orders",
          "order-details": "/api/v1/orders/:id",
          "user-orders": "/api/v1/users/:userId/orders",
        },
        timestamp: new Date().toISOString(),
      });
    });

    // Health check routes
    this.app.use("/health", healthRoutes);

    // API routes
    this.app.use("/api/v1/orders", orderRoutes);

    // 404 handler
    this.app.use("*", (req, res) => {
      res.status(404).json({
        error: "Not Found",
        message: `The requested endpoint ${req.originalUrl} was not found.`,
        timestamp: new Date().toISOString(),
        requestId: req.headers["x-request-id"],
      });
    });
  }

  private setupErrorHandling(): void {
    // Global error handler
    this.app.use(errorHandler);
  }

  public async start(): Promise<void> {
    try {
      // Setup Swagger documentation
      this.setupSwaggerDocs();

      // Test database connection if Prisma is available
      if (this.prisma) {
        try {
          await this.prisma.$connect();
          logger.info("Connected to PostgreSQL database");
        } catch (dbError) {
          logger.warn(
            "Failed to connect to database, continuing without DB:",
            dbError,
          );
        }
      } else {
        logger.warn("Prisma client not initialized, running without database");
      }

      const port = parseInt(process.env.PORT || "3004", 10);
      const host = process.env.HOST || "localhost";

      this.app.listen(port, () => {
        logger.info("🚀 Order Service started successfully");
        logger.info(`📍 Server running on port ${port}`);
        logger.info(`🌍 Environment: ${process.env.NODE_ENV || "development"}`);
        logger.info(`🔗 Health Check: http://${host}:${port}/health`);
        logger.info(`📋 API Info: http://${host}:${port}/`);
        logger.info(`📚 API Docs: http://${host}:${port}/docs`);
        logger.info(`⏰ Started at: ${new Date().toISOString()}`);
        logger.info(
          `💾 Database: ${this.prisma ? "Connected" : "Not available"}`,
        );
      });
    } catch (error) {
      logger.error("❌ Failed to start Order Service:", error);
      process.exit(1);
    }
  }

  public async shutdown(): Promise<void> {
    logger.info("🛑 Order Service shutting down...");

    try {
      if (this.prisma) {
        await this.prisma.$disconnect();
        logger.info("✅ Database connection closed");
      }
      logger.info("✅ Order Service shut down successfully");
    } catch (error) {
      logger.error("❌ Error during shutdown:", error);
    }
  }
}

// Handle graceful shutdown
const orderService = new OrderService();

process.on("SIGTERM", async () => {
  logger.info("SIGTERM received");
  await orderService.shutdown();
  process.exit(0);
});

process.on("SIGINT", async () => {
  logger.info("SIGINT received");
  await orderService.shutdown();
  process.exit(0);
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught Exception:", error);
  process.exit(1);
});

process.on("unhandledRejection", (reason, promise) => {
  logger.error("Unhandled Promise Rejection:", reason);
  process.exit(1);
});

// Start the application
orderService.start().catch((error) => {
  logger.error("Failed to start Order Service:", error);
  process.exit(1);
});

export { OrderService };
