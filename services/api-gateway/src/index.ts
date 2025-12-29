import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import rateLimit from "express-rate-limit";
import { createProxyMiddleware } from "http-proxy-middleware";
import swaggerUi from "swagger-ui-express";
import YAML from "yamljs";
import path from "path";
import dotenv from "dotenv";

// Load environment variables
dotenv.config();

class ApiGateway {
  private app: express.Application;

  constructor() {
    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  private setupMiddleware(): void {
    // Security middleware
    this.app.use(helmet());

    // CORS configuration
    this.app.use(
      cors({
        origin: process.env.CORS_ORIGIN || [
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

    // Logging
    this.app.use(morgan("combined"));

    // Rate limiting
    const limiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 1000, // limit each IP to 1000 requests per windowMs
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
  }

  private setupRoutes(): void {
    // Health check
    this.app.get("/health", (req, res) => {
      res.json({
        status: "healthy",
        timestamp: new Date().toISOString(),
        service: "api-gateway",
        version: process.env.npm_package_version || "1.0.0",
        uptime: process.uptime(),
      });
    });

    // API Documentation
    if (process.env.NODE_ENV !== "production") {
      try {
        const swaggerDocument = YAML.load(
          path.join(__dirname, "../docs/api.yaml"),
        );
        this.app.use(
          "/api-docs",
          swaggerUi.serve,
          swaggerUi.setup(swaggerDocument, {
            customSiteTitle: "CloudMart API Gateway Documentation",
            customCss: `
              .swagger-ui .topbar { display: none }
              .swagger-ui .info .title { color: #2c3e50; }
            `,
            swaggerOptions: {
              docExpansion: "none",
              defaultModelsExpandDepth: -1,
              displayRequestDuration: true,
              filter: true,
              showExtensions: true,
              showCommonExtensions: true,
            },
          }),
        );

        // Proxy to individual service documentation
        this.app.use(
          "/docs/users",
          createProxyMiddleware({
            target: process.env.USER_SERVICE_URL || "http://localhost:3001",
            changeOrigin: true,
            pathRewrite: {
              "^/docs/users": "/api-docs",
            },
          }),
        );

        this.app.use(
          "/docs/payments",
          createProxyMiddleware({
            target: process.env.PAYMENT_SERVICE_URL || "http://localhost:3004",
            changeOrigin: true,
            pathRewrite: {
              "^/docs/payments": "/api-docs",
            },
          }),
        );

        this.app.use(
          "/docs/notifications",
          createProxyMiddleware({
            target:
              process.env.NOTIFICATION_SERVICE_URL || "http://localhost:3007",
            changeOrigin: true,
            pathRewrite: {
              "^/docs/notifications": "/api-docs",
            },
          }),
        );
      } catch (error) {
        console.warn("Could not load API documentation:", error.message);
      }
    }

    // Root endpoint
    this.app.get("/", (req, res) => {
      res.json({
        message: "CloudMart API Gateway",
        version: process.env.npm_package_version || "1.0.0",
        environment: process.env.NODE_ENV || "development",
        health: "/health",
        documentation:
          process.env.NODE_ENV !== "production" ? "/api-docs" : undefined,
        timestamp: new Date().toISOString(),
        endpoints: {
          auth: "/api/auth",
          users: "/api/users",
          profile: "/api/profile",
          products: "/api/products",
          orders: "/api/orders",
          payments: "/api/payments",
          inventory: "/api/inventory",
          notifications: "/api/notifications",
        },
        serviceDocumentation:
          process.env.NODE_ENV !== "production"
            ? {
                gateway: "/api-docs",
                userService: "/docs/users",
                paymentService: "/docs/payments",
                notificationService: "/docs/notifications",
              }
            : undefined,
      });
    });

    // User Service routes
    this.app.use(
      "/api/auth",
      createProxyMiddleware({
        target: process.env.USER_SERVICE_URL || "http://localhost:3003",
        changeOrigin: true,
        pathRewrite: {
          "^/api/auth": "/api/v1/auth",
        },
        onProxyReq: (proxyReq, req) => {
          proxyReq.setHeader(
            "x-request-id",
            req.headers["x-request-id"] as string,
          );
          proxyReq.setHeader("x-forwarded-for", req.ip);
          proxyReq.setHeader("x-forwarded-proto", req.protocol);
        },
        onError: (err, req, res) => {
          console.error("Proxy error for auth service:", err.message);
          res.status(503).json({
            error: "Service temporarily unavailable",
            service: "user-service",
            timestamp: new Date().toISOString(),
          });
        },
        timeout: 30000,
      }),
    );

    this.app.use(
      "/api/users",
      createProxyMiddleware({
        target: process.env.USER_SERVICE_URL || "http://localhost:3003",
        changeOrigin: true,
        pathRewrite: {
          "^/api/users": "/api/v1/users",
        },
        onProxyReq: (proxyReq, req) => {
          proxyReq.setHeader(
            "x-request-id",
            req.headers["x-request-id"] as string,
          );
          proxyReq.setHeader("x-forwarded-for", req.ip);
          proxyReq.setHeader("x-forwarded-proto", req.protocol);
        },
        onError: (err, req, res) => {
          console.error("Proxy error for user service:", err.message);
          res.status(503).json({
            error: "Service temporarily unavailable",
            service: "user-service",
            timestamp: new Date().toISOString(),
          });
        },
        timeout: 30000,
      }),
    );

    this.app.use(
      "/api/profile",
      createProxyMiddleware({
        target: process.env.USER_SERVICE_URL || "http://localhost:3003",
        changeOrigin: true,
        pathRewrite: {
          "^/api/profile": "/api/v1/profile",
        },
        onProxyReq: (proxyReq, req) => {
          proxyReq.setHeader(
            "x-request-id",
            req.headers["x-request-id"] as string,
          );
          proxyReq.setHeader("x-forwarded-for", req.ip);
          proxyReq.setHeader("x-forwarded-proto", req.protocol);
        },
        onError: (err, req, res) => {
          console.error("Proxy error for profile service:", err.message);
          res.status(503).json({
            error: "Service temporarily unavailable",
            service: "user-service",
            timestamp: new Date().toISOString(),
          });
        },
        timeout: 30000,
      }),
    );

    // Product Service routes
    this.app.use(
      "/api/products",
      createProxyMiddleware({
        target: process.env.PRODUCT_SERVICE_URL || "http://localhost:3002",
        changeOrigin: true,
        pathRewrite: {
          "^/api/products": "/api/v1/products",
        },
        onProxyReq: (proxyReq, req) => {
          proxyReq.setHeader(
            "x-request-id",
            req.headers["x-request-id"] as string,
          );
          proxyReq.setHeader("x-forwarded-for", req.ip);
          proxyReq.setHeader("x-forwarded-proto", req.protocol);
        },
        onError: (err, req, res) => {
          console.error("Proxy error for product service:", err.message);
          res.status(503).json({
            error: "Service temporarily unavailable",
            service: "product-service",
            timestamp: new Date().toISOString(),
          });
        },
        timeout: 30000,
      }),
    );

    // Order Service routes
    this.app.use(
      "/api/orders",
      createProxyMiddleware({
        target: process.env.ORDER_SERVICE_URL || "http://localhost:3004",
        changeOrigin: true,
        pathRewrite: {
          "^/api/orders": "/api/v1/orders",
        },
        onProxyReq: (proxyReq, req) => {
          proxyReq.setHeader(
            "x-request-id",
            req.headers["x-request-id"] as string,
          );
          proxyReq.setHeader("x-forwarded-for", req.ip);
          proxyReq.setHeader("x-forwarded-proto", req.protocol);
        },
        onError: (err, req, res) => {
          console.error("Proxy error for order service:", err.message);
          res.status(503).json({
            error: "Service temporarily unavailable",
            service: "order-service",
            timestamp: new Date().toISOString(),
          });
        },
        timeout: 30000,
      }),
    );

    // Payment Service routes
    this.app.use(
      "/api/payments",
      createProxyMiddleware({
        target: process.env.PAYMENT_SERVICE_URL || "http://localhost:3005",
        changeOrigin: true,
        pathRewrite: {
          "^/api/payments": "/api/v1/payments",
        },
        onProxyReq: (proxyReq, req) => {
          proxyReq.setHeader(
            "x-request-id",
            req.headers["x-request-id"] as string,
          );
          proxyReq.setHeader("x-forwarded-for", req.ip);
          proxyReq.setHeader("x-forwarded-proto", req.protocol);
        },
        onError: (err, req, res) => {
          console.error("Proxy error for payment service:", err.message);
          res.status(503).json({
            error: "Service temporarily unavailable",
            service: "payment-service",
            timestamp: new Date().toISOString(),
          });
        },
        timeout: 30000,
      }),
    );

    // Inventory Service routes
    this.app.use(
      "/api/inventory",
      createProxyMiddleware({
        target: process.env.INVENTORY_SERVICE_URL || "http://localhost:3006",
        changeOrigin: true,
        pathRewrite: {
          "^/api/inventory": "/api/v1/inventory",
        },
        onProxyReq: (proxyReq, req) => {
          proxyReq.setHeader(
            "x-request-id",
            req.headers["x-request-id"] as string,
          );
          proxyReq.setHeader("x-forwarded-for", req.ip);
          proxyReq.setHeader("x-forwarded-proto", req.protocol);
        },
        onError: (err, req, res) => {
          console.error("Proxy error for inventory service:", err.message);
          res.status(503).json({
            error: "Service temporarily unavailable",
            service: "inventory-service",
            timestamp: new Date().toISOString(),
          });
        },
        timeout: 30000,
      }),
    );

    // Notification Service routes
    this.app.use(
      "/api/notifications",
      createProxyMiddleware({
        target: process.env.NOTIFICATION_SERVICE_URL || "http://localhost:3007",
        changeOrigin: true,
        pathRewrite: {
          "^/api/notifications": "/api/v1/notifications",
        },
        onProxyReq: (proxyReq, req) => {
          proxyReq.setHeader(
            "x-request-id",
            req.headers["x-request-id"] as string,
          );
          proxyReq.setHeader("x-forwarded-for", req.ip);
          proxyReq.setHeader("x-forwarded-proto", req.protocol);
        },
        onError: (err, req, res) => {
          console.error("Proxy error for notification service:", err.message);
          res.status(503).json({
            error: "Service temporarily unavailable",
            service: "notification-service",
            timestamp: new Date().toISOString(),
          });
        },
        timeout: 30000,
      }),
    );
  }

  private setupErrorHandling(): void {
    // 404 handler
    this.app.use("*", (req, res) => {
      res.status(404).json({
        error: "Not Found",
        message: `The requested endpoint ${req.originalUrl} was not found.`,
        timestamp: new Date().toISOString(),
        requestId: req.headers["x-request-id"],
      });
    });

    // Global error handler
    this.app.use(
      (
        error: any,
        req: express.Request,
        res: express.Response,
        next: express.NextFunction,
      ) => {
        console.error("Error:", {
          message: error.message,
          stack: error.stack,
          requestId: req.headers["x-request-id"],
          url: req.originalUrl,
          method: req.method,
        });

        res.status(error.status || 500).json({
          error: "Internal Server Error",
          message:
            process.env.NODE_ENV === "development"
              ? error.message
              : "An unexpected error occurred",
          timestamp: new Date().toISOString(),
          requestId: req.headers["x-request-id"],
        });
      },
    );
  }

  public async start(): Promise<void> {
    try {
      const port = parseInt(process.env.PORT || "3000", 10);

      this.app.listen(port, () => {
        console.log(`🚀 API Gateway started successfully`);
        console.log(`📍 Server running on port ${port}`);
        console.log(`🌍 Environment: ${process.env.NODE_ENV || "development"}`);
        console.log(`🔗 Health Check: http://localhost:${port}/health`);
        console.log(`📋 API Info: http://localhost:${port}/`);
        if (process.env.NODE_ENV !== "production") {
          console.log(
            `📚 API Documentation: http://localhost:${port}/api-docs`,
          );
          console.log(`📖 Service Docs:`);
          console.log(`   - Gateway: http://localhost:${port}/api-docs`);
          console.log(`   - User Service: http://localhost:${port}/docs/users`);
          console.log(
            `   - Payment Service: http://localhost:${port}/docs/payments`,
          );
          console.log(
            `   - Notification Service: http://localhost:${port}/docs/notifications`,
          );
        }
        console.log(`⏰ Started at: ${new Date().toISOString()}`);

        // Log proxy configurations
        console.log("\n🔄 Proxy Routes:");
        console.log(
          `   /api/auth/* → ${process.env.USER_SERVICE_URL || "http://localhost:3003"}/api/v1/auth/*`,
        );
        console.log(
          `   /api/users/* → ${process.env.USER_SERVICE_URL || "http://localhost:3003"}/api/v1/users/*`,
        );
        console.log(
          `   /api/profile/* → ${process.env.USER_SERVICE_URL || "http://localhost:3003"}/api/v1/profile/*`,
        );
        console.log(
          `   /api/products/* → ${process.env.PRODUCT_SERVICE_URL || "http://localhost:3002"}/api/v1/products/*`,
        );
        console.log(
          `   /api/orders/* → ${process.env.ORDER_SERVICE_URL || "http://localhost:3004"}/api/v1/orders/*`,
        );
        console.log(
          `   /api/payments/* → ${process.env.PAYMENT_SERVICE_URL || "http://localhost:3005"}/api/v1/payments/*`,
        );
        console.log(
          `   /api/inventory/* → ${process.env.INVENTORY_SERVICE_URL || "http://localhost:3006"}/api/v1/inventory/*`,
        );
        console.log(
          `   /api/notifications/* → ${process.env.NOTIFICATION_SERVICE_URL || "http://localhost:3007"}/api/v1/notifications/*`,
        );
      });
    } catch (error) {
      console.error("❌ Failed to start API Gateway:", error);
      process.exit(1);
    }
  }

  public async shutdown(): Promise<void> {
    console.log("🛑 API Gateway shutting down...");
    console.log("✅ API Gateway shut down successfully");
  }
}

// Handle graceful shutdown
const apiGateway = new ApiGateway();

process.on("SIGTERM", async () => {
  console.log("SIGTERM received");
  await apiGateway.shutdown();
  process.exit(0);
});

process.on("SIGINT", async () => {
  console.log("SIGINT received");
  await apiGateway.shutdown();
  process.exit(0);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
  process.exit(1);
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Promise Rejection:", reason);
  process.exit(1);
});

// Start the application
apiGateway.start().catch((error) => {
  console.error("Failed to start API Gateway:", error);
  process.exit(1);
});

export { ApiGateway };
