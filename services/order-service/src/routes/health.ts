import { Router, Request, Response } from "express";
import * as winston from "winston";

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

const router = Router();

interface HealthCheckResponse {
  status: "healthy" | "unhealthy";
  timestamp: string;
  service: string;
  version: string;
  uptime: number;
  database: {
    connected: boolean;
    responseTime?: number;
    error?: string;
  };
  memory: {
    used: string;
    total: string;
    percentage: string;
  };
  environment: string;
}

// Basic health check
router.get("/", async (req: Request, res: Response) => {
  const startTime = Date.now();

  try {
    // Test database connection if Prisma client is available
    let databaseStatus = {
      connected: false,
      responseTime: 0,
      error: undefined as string | undefined,
    };

    try {
      const prisma = (req as any).prisma;
      if (prisma && typeof prisma.$queryRaw === "function") {
        const dbStart = Date.now();
        await prisma.$queryRaw`SELECT 1`;
        databaseStatus = {
          connected: true,
          responseTime: Date.now() - dbStart,
          error: undefined,
        };
      } else {
        databaseStatus = {
          connected: false,
          responseTime: 0,
          error: "Database client not initialized",
        };
      }
    } catch (error) {
      databaseStatus = {
        connected: false,
        responseTime: 0,
        error:
          error instanceof Error ? error.message : "Unknown database error",
      };
    }

    // Get memory usage
    const memoryUsage = process.memoryUsage();
    const memoryInfo = {
      used: `${Math.round(memoryUsage.heapUsed / 1024 / 1024)} MB`,
      total: `${Math.round(memoryUsage.heapTotal / 1024 / 1024)} MB`,
      percentage: `${Math.round((memoryUsage.heapUsed / memoryUsage.heapTotal) * 100)}%`,
    };

    // Service is healthy if it can respond, database is optional for basic health
    const isHealthy = true;
    const responseTime = Date.now() - startTime;

    const healthResponse: HealthCheckResponse = {
      status: isHealthy ? "healthy" : "unhealthy",
      timestamp: new Date().toISOString(),
      service: "order-service",
      version: process.env.npm_package_version || "1.0.0",
      uptime: process.uptime(),
      database: databaseStatus,
      memory: memoryInfo,
      environment: process.env.NODE_ENV || "development",
    };

    // Log health check
    logger.info("Health check performed", {
      status: healthResponse.status,
      responseTime: `${responseTime}ms`,
      databaseConnected: databaseStatus.connected,
      requestId: req.headers["x-request-id"],
    });

    res.status(200).json(healthResponse);
  } catch (error) {
    logger.error("Health check failed", {
      error: error instanceof Error ? error.message : "Unknown error",
      requestId: req.headers["x-request-id"],
    });

    const errorResponse: HealthCheckResponse = {
      status: "unhealthy",
      timestamp: new Date().toISOString(),
      service: "order-service",
      version: process.env.npm_package_version || "1.0.0",
      uptime: process.uptime(),
      database: {
        connected: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      memory: {
        used: "N/A",
        total: "N/A",
        percentage: "N/A",
      },
      environment: process.env.NODE_ENV || "development",
    };

    res.status(503).json(errorResponse);
  }
});

// Detailed health check with additional metrics
router.get("/detailed", async (req: Request, res: Response) => {
  const startTime = Date.now();

  try {
    // Test database connection and get metrics
    let databaseMetrics = {
      connected: false,
      responseTime: 0,
      ordersCount: 0,
      error: undefined as string | undefined,
    };

    try {
      const prisma = (req as any).prisma;
      if (prisma && typeof prisma.$queryRaw === "function") {
        const dbStart = Date.now();
        await prisma.$queryRaw`SELECT 1`;

        let ordersCount = 0;
        try {
          ordersCount = await prisma.order.count();
        } catch {
          // Ignore count errors if table doesn't exist yet
        }

        databaseMetrics = {
          connected: true,
          responseTime: Date.now() - dbStart,
          ordersCount,
          error: undefined,
        };
      } else {
        databaseMetrics = {
          connected: false,
          responseTime: 0,
          ordersCount: 0,
          error: "Database client not initialized",
        };
      }
    } catch (error) {
      databaseMetrics = {
        connected: false,
        responseTime: 0,
        ordersCount: 0,
        error:
          error instanceof Error ? error.message : "Unknown database error",
      };
    }

    // Get system metrics
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();

    const systemMetrics = {
      memory: {
        used: Math.round(memoryUsage.heapUsed / 1024 / 1024),
        total: Math.round(memoryUsage.heapTotal / 1024 / 1024),
        external: Math.round(memoryUsage.external / 1024 / 1024),
        rss: Math.round(memoryUsage.rss / 1024 / 1024),
      },
      cpu: {
        user: cpuUsage.user,
        system: cpuUsage.system,
      },
      uptime: process.uptime(),
      pid: process.pid,
      nodeVersion: process.version,
    };

    // Check dependencies (external services)
    const dependencies = {
      userService: await checkExternalService(
        process.env.USER_SERVICE_URL || "http://localhost:3003",
      ),
      productService: await checkExternalService(
        process.env.PRODUCT_SERVICE_URL || "http://localhost:3002",
      ),
      paymentService: await checkExternalService(
        process.env.PAYMENT_SERVICE_URL || "http://localhost:3005",
      ),
    };

    const isHealthy = Object.values(dependencies).every((dep) => dep.available);

    const detailedResponse = {
      status: isHealthy ? "healthy" : "unhealthy",
      timestamp: new Date().toISOString(),
      service: "order-service",
      version: process.env.npm_package_version || "1.0.0",
      environment: process.env.NODE_ENV || "development",
      responseTime: `${Date.now() - startTime}ms`,
      database: databaseMetrics,
      system: systemMetrics,
      dependencies,
      checks: {
        database: databaseMetrics.connected ? "pass" : "fail",
        memory: systemMetrics.memory.used < 1000 ? "pass" : "warn", // Warn if over 1GB
        dependencies: Object.values(dependencies).every((dep) => dep.available)
          ? "pass"
          : "fail",
      },
    };

    const statusCode = isHealthy ? 200 : 503;
    res.status(statusCode).json(detailedResponse);
  } catch (error) {
    logger.error("Detailed health check failed", {
      error: error instanceof Error ? error.message : "Unknown error",
      requestId: req.headers["x-request-id"],
    });

    res.status(503).json({
      status: "unhealthy",
      timestamp: new Date().toISOString(),
      service: "order-service",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Readiness probe (Kubernetes-style)
router.get("/ready", async (req: Request, res: Response) => {
  try {
    const prisma = (req as any).prisma;

    if (prisma && typeof prisma.$queryRaw === "function") {
      // Test database connection
      await prisma.$queryRaw`SELECT 1`;

      res.status(200).json({
        status: "ready",
        timestamp: new Date().toISOString(),
        service: "order-service",
      });
    } else {
      res.status(503).json({
        status: "not ready",
        timestamp: new Date().toISOString(),
        service: "order-service",
        error: "Database not configured",
      });
    }
  } catch (error) {
    res.status(503).json({
      status: "not ready",
      timestamp: new Date().toISOString(),
      service: "order-service",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Liveness probe (Kubernetes-style)
router.get("/live", (req: Request, res: Response) => {
  res.status(200).json({
    status: "alive",
    timestamp: new Date().toISOString(),
    service: "order-service",
    uptime: process.uptime(),
  });
});

// Helper function to check external service availability
async function checkExternalService(
  url: string,
): Promise<{ available: boolean; responseTime?: number; error?: string }> {
  try {
    const startTime = Date.now();
    const response = await fetch(`${url}/health`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "order-service-health-check",
      },
      signal: AbortSignal.timeout(5000), // 5 second timeout
    });

    return {
      available: response.ok,
      responseTime: Date.now() - startTime,
    };
  } catch (error) {
    return {
      available: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export default router;
