import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import Redis from "ioredis";
import winston from "winston";
import { v4 as uuidv4 } from "uuid";
import swaggerUi from "swagger-ui-express";
import * as fs from "fs";
import * as path from "path";
import YAML from "yaml";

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
  defaultMeta: { service: "inventory-service" },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
      ),
    }),
  ],
});

// Interfaces
interface InventoryItem {
  productId: string;
  sku: string;
  quantity: number;
  reserved: number;
  available: number;
  reorderPoint: number;
  maxStock: number;
  location?: string;
  lastUpdated: string;
}

interface StockReservation {
  id: string;
  productId: string;
  quantity: number;
  userId?: string;
  orderId?: string;
  expiresAt: string;
  createdAt: string;
}

interface StockMovement {
  id: string;
  productId: string;
  type: "IN" | "OUT" | "RESERVED" | "RELEASED" | "ADJUSTMENT";
  quantity: number;
  reason: string;
  reference?: string;
  userId?: string;
  timestamp: string;
}

interface UpdateStockRequest {
  quantity: number;
  type?: "SET" | "ADD" | "SUBTRACT";
  reason?: string;
  reference?: string;
  userId?: string;
}

interface ReserveStockRequest {
  quantity: number;
  userId?: string;
  orderId?: string;
  expirationMinutes?: number;
}

// Redis Service Class
class RedisService {
  private client: Redis;
  private connected: boolean = false;

  constructor() {
    const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";

    this.client = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
      connectTimeout: 10000,
      commandTimeout: 5000,
    });

    this.client.on("connect", () => {
      this.connected = true;
      logger.info("Connected to Redis");
    });

    this.client.on("error", (error) => {
      this.connected = false;
      logger.error("Redis connection error:", error);
    });

    this.client.on("close", () => {
      this.connected = false;
      logger.warn("Redis connection closed");
    });
  }

  async connect(): Promise<void> {
    try {
      await this.client.connect();
      logger.info("Redis client connected successfully");
    } catch (error) {
      logger.error("Failed to connect to Redis:", error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    try {
      await this.client.disconnect();
      logger.info("Redis client disconnected");
    } catch (error) {
      logger.error("Error disconnecting from Redis:", error);
    }
  }

  isConnected(): boolean {
    return this.connected;
  }

  // Inventory operations
  async getStock(productId: string): Promise<InventoryItem | null> {
    try {
      const data = await this.client.hgetall(`inventory:${productId}`);

      if (!data || Object.keys(data).length === 0) {
        return null;
      }

      return {
        productId: data.productId || productId,
        sku: data.sku || "",
        quantity: parseInt(data.quantity) || 0,
        reserved: parseInt(data.reserved) || 0,
        available: parseInt(data.available) || 0,
        reorderPoint: parseInt(data.reorderPoint) || 0,
        maxStock: parseInt(data.maxStock) || 1000,
        location: data.location || undefined,
        lastUpdated: data.lastUpdated || new Date().toISOString(),
      };
    } catch (error) {
      logger.error("Failed to get stock from Redis:", error);
      throw error;
    }
  }

  async setStock(
    productId: string,
    inventory: Partial<InventoryItem>,
  ): Promise<void> {
    try {
      const data: Record<string, string> = {
        productId,
        quantity: String(inventory.quantity || 0),
        reserved: String(inventory.reserved || 0),
        available: String(
          (inventory.quantity || 0) - (inventory.reserved || 0),
        ),
        reorderPoint: String(inventory.reorderPoint || 0),
        maxStock: String(inventory.maxStock || 1000),
        lastUpdated: new Date().toISOString(),
      };

      if (inventory.sku) data.sku = inventory.sku;
      if (inventory.location) data.location = inventory.location;

      await this.client.hset(`inventory:${productId}`, data);
    } catch (error) {
      logger.error("Failed to set stock in Redis:", error);
      throw error;
    }
  }

  async updateStock(
    productId: string,
    quantity: number,
    type: "SET" | "ADD" | "SUBTRACT" = "SET",
  ): Promise<InventoryItem> {
    try {
      const current = await this.getStock(productId);
      let newQuantity: number;

      if (!current) {
        // Create new inventory item
        newQuantity = type === "SET" ? quantity : Math.max(0, quantity);
      } else {
        switch (type) {
          case "SET":
            newQuantity = quantity;
            break;
          case "ADD":
            newQuantity = current.quantity + quantity;
            break;
          case "SUBTRACT":
            newQuantity = Math.max(0, current.quantity - quantity);
            break;
          default:
            newQuantity = current.quantity;
        }
      }

      const reserved = current?.reserved || 0;
      const updated: InventoryItem = {
        productId,
        sku: current?.sku || `SKU-${productId}`,
        quantity: newQuantity,
        reserved,
        available: Math.max(0, newQuantity - reserved),
        reorderPoint: current?.reorderPoint || 10,
        maxStock: current?.maxStock || 1000,
        location: current?.location,
        lastUpdated: new Date().toISOString(),
      };

      await this.setStock(productId, updated);
      return updated;
    } catch (error) {
      logger.error("Failed to update stock:", error);
      throw error;
    }
  }

  async reserveStock(
    productId: string,
    quantity: number,
    reservationData: Omit<
      StockReservation,
      "id" | "productId" | "quantity" | "createdAt"
    >,
  ): Promise<StockReservation | null> {
    try {
      const current = await this.getStock(productId);

      if (!current || current.available < quantity) {
        return null; // Not enough stock available
      }

      const reservationId = uuidv4();
      const expirationMinutes = 30; // Default 30 minutes
      const expiresAt = new Date(
        Date.now() + expirationMinutes * 60 * 1000,
      ).toISOString();

      const reservation: StockReservation = {
        id: reservationId,
        productId,
        quantity,
        userId: reservationData.userId,
        orderId: reservationData.orderId,
        expiresAt: reservationData.expiresAt || expiresAt,
        createdAt: new Date().toISOString(),
      };

      // Update inventory with reservation
      const updatedInventory: InventoryItem = {
        ...current,
        reserved: current.reserved + quantity,
        available: current.available - quantity,
        lastUpdated: new Date().toISOString(),
      };

      // Use Redis transaction to ensure atomicity
      const pipeline = this.client.pipeline();
      pipeline.hset(`inventory:${productId}`, {
        reserved: String(updatedInventory.reserved),
        available: String(updatedInventory.available),
        lastUpdated: updatedInventory.lastUpdated,
      });
      pipeline.hset(`reservation:${reservationId}`, reservation);
      pipeline.sadd(`reservations:${productId}`, reservationId);
      pipeline.expire(`reservation:${reservationId}`, expirationMinutes * 60);

      await pipeline.exec();

      return reservation;
    } catch (error) {
      logger.error("Failed to reserve stock:", error);
      throw error;
    }
  }

  async releaseReservation(reservationId: string): Promise<boolean> {
    try {
      const reservationData = await this.client.hgetall(
        `reservation:${reservationId}`,
      );

      if (!reservationData || Object.keys(reservationData).length === 0) {
        return false; // Reservation not found
      }

      const reservation: StockReservation = {
        id: reservationData.id,
        productId: reservationData.productId,
        quantity: parseInt(reservationData.quantity),
        userId: reservationData.userId,
        orderId: reservationData.orderId,
        expiresAt: reservationData.expiresAt,
        createdAt: reservationData.createdAt,
      };

      const current = await this.getStock(reservation.productId);

      if (!current) {
        return false;
      }

      // Update inventory to release reservation
      const updatedInventory: InventoryItem = {
        ...current,
        reserved: Math.max(0, current.reserved - reservation.quantity),
        available: current.available + reservation.quantity,
        lastUpdated: new Date().toISOString(),
      };

      // Use Redis transaction
      const pipeline = this.client.pipeline();
      pipeline.hset(`inventory:${reservation.productId}`, {
        reserved: String(updatedInventory.reserved),
        available: String(updatedInventory.available),
        lastUpdated: updatedInventory.lastUpdated,
      });
      pipeline.del(`reservation:${reservationId}`);
      pipeline.srem(`reservations:${reservation.productId}`, reservationId);

      await pipeline.exec();

      return true;
    } catch (error) {
      logger.error("Failed to release reservation:", error);
      throw error;
    }
  }

  async getReservations(productId: string): Promise<StockReservation[]> {
    try {
      const reservationIds = await this.client.smembers(
        `reservations:${productId}`,
      );
      const reservations: StockReservation[] = [];

      for (const id of reservationIds) {
        const data = await this.client.hgetall(`reservation:${id}`);
        if (data && Object.keys(data).length > 0) {
          reservations.push({
            id: data.id,
            productId: data.productId,
            quantity: parseInt(data.quantity),
            userId: data.userId,
            orderId: data.orderId,
            expiresAt: data.expiresAt,
            createdAt: data.createdAt,
          });
        }
      }

      return reservations;
    } catch (error) {
      logger.error("Failed to get reservations:", error);
      throw error;
    }
  }

  async logStockMovement(
    movement: Omit<StockMovement, "id" | "timestamp">,
  ): Promise<void> {
    try {
      const movementId = uuidv4();
      const stockMovement: StockMovement = {
        id: movementId,
        ...movement,
        timestamp: new Date().toISOString(),
      };

      await this.client.lpush(
        `movements:${movement.productId}`,
        JSON.stringify(stockMovement),
      );

      // Keep only last 100 movements per product
      await this.client.ltrim(`movements:${movement.productId}`, 0, 99);
    } catch (error) {
      logger.error("Failed to log stock movement:", error);
    }
  }

  async getStockMovements(
    productId: string,
    limit: number = 50,
  ): Promise<StockMovement[]> {
    try {
      const movements = await this.client.lrange(
        `movements:${productId}`,
        0,
        limit - 1,
      );
      return movements.map((movement) => JSON.parse(movement));
    } catch (error) {
      logger.error("Failed to get stock movements:", error);
      return [];
    }
  }
}

class InventoryService {
  private app: express.Application;
  private redis: RedisService;

  constructor() {
    this.app = express();
    this.redis = new RedisService();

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
          customSiteTitle: "CloudMart Inventory API Documentation",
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

    // Redis service middleware
    this.app.use((req, res, next) => {
      (req as any).redis = this.redis;
      next();
    });
  }

  private setupRoutes(): void {
    // Root endpoint
    this.app.get("/", (req, res) => {
      res.json({
        message: "CloudMart Inventory Service",
        version: process.env.npm_package_version || "1.0.0",
        service: "inventory-service",
        environment: process.env.NODE_ENV || "development",
        endpoints: {
          health: "/health",
          "get-stock": "GET /api/v1/inventory/:productId",
          "update-stock": "PUT /api/v1/inventory/:productId",
          "reserve-stock": "POST /api/v1/inventory/:productId/reserve",
          "release-reservation": "DELETE /api/v1/inventory/reservations/:id",
          "get-reservations": "GET /api/v1/inventory/:productId/reservations",
          "stock-movements": "GET /api/v1/inventory/:productId/movements",
          "bulk-update": "POST /api/v1/inventory/bulk",
        },
        timestamp: new Date().toISOString(),
      });
    });

    // Health check
    this.app.get("/health", async (req, res) => {
      try {
        const health = {
          status: "healthy",
          service: "inventory-service",
          timestamp: new Date().toISOString(),
          version: process.env.npm_package_version || "1.0.0",
          redis: this.redis.isConnected() ? "connected" : "disconnected",
        };

        res.json(health);
      } catch (error) {
        res.status(500).json({
          status: "unhealthy",
          error: error instanceof Error ? error.message : "Unknown error",
          timestamp: new Date().toISOString(),
        });
      }
    });

    // Get stock for a product
    this.app.get("/api/v1/inventory/:productId", async (req, res, next) => {
      try {
        const { productId } = req.params;
        const requestId = req.headers["x-request-id"] as string;

        logger.info("Getting stock for product", { requestId, productId });

        const stock = await this.redis.getStock(productId);

        if (!stock) {
          return res.status(404).json({
            error: "Not Found",
            message: `Stock not found for product ${productId}`,
            timestamp: new Date().toISOString(),
          });
        }

        res.json({
          success: true,
          data: stock,
        });
      } catch (error) {
        logger.error("Failed to get stock", {
          requestId: req.headers["x-request-id"],
          error: error instanceof Error ? error.message : "Unknown error",
          productId: req.params.productId,
        });
        next(error);
      }
    });

    // Update stock for a product
    this.app.put("/api/v1/inventory/:productId", async (req, res, next) => {
      try {
        const { productId } = req.params;
        const {
          quantity,
          type = "SET",
          reason,
          reference,
          userId,
        }: UpdateStockRequest = req.body;
        const requestId = req.headers["x-request-id"] as string;

        logger.info("Updating stock", {
          requestId,
          productId,
          quantity,
          type,
          reason,
        });

        if (quantity === undefined || quantity < 0) {
          return res.status(400).json({
            error: "Bad Request",
            message: "quantity must be a non-negative number",
            timestamp: new Date().toISOString(),
          });
        }

        const updatedStock = await this.redis.updateStock(
          productId,
          quantity,
          type,
        );

        // Log stock movement
        await this.redis.logStockMovement({
          productId,
          type:
            type === "ADD" ? "IN" : type === "SUBTRACT" ? "OUT" : "ADJUSTMENT",
          quantity: type === "SUBTRACT" ? -quantity : quantity,
          reason: reason || `Stock ${type.toLowerCase()} operation`,
          reference,
          userId,
        });

        logger.info("Stock updated successfully", {
          requestId,
          productId,
          newQuantity: updatedStock.quantity,
          available: updatedStock.available,
        });

        res.json({
          success: true,
          data: updatedStock,
          message: "Stock updated successfully",
        });
      } catch (error) {
        logger.error("Failed to update stock", {
          requestId: req.headers["x-request-id"],
          error: error instanceof Error ? error.message : "Unknown error",
          productId: req.params.productId,
        });
        next(error);
      }
    });

    // Reserve stock for a product
    this.app.post(
      "/api/v1/inventory/:productId/reserve",
      async (req, res, next) => {
        try {
          const { productId } = req.params;
          const {
            quantity,
            userId,
            orderId,
            expirationMinutes = 30,
          }: ReserveStockRequest = req.body;
          const requestId = req.headers["x-request-id"] as string;

          logger.info("Reserving stock", {
            requestId,
            productId,
            quantity,
            userId,
            orderId,
          });

          if (!quantity || quantity <= 0) {
            return res.status(400).json({
              error: "Bad Request",
              message: "quantity must be a positive number",
              timestamp: new Date().toISOString(),
            });
          }

          const expiresAt = new Date(
            Date.now() + expirationMinutes * 60 * 1000,
          ).toISOString();

          const reservation = await this.redis.reserveStock(
            productId,
            quantity,
            {
              userId,
              orderId,
              expiresAt,
            },
          );

          if (!reservation) {
            return res.status(409).json({
              error: "Insufficient Stock",
              message: `Not enough stock available for product ${productId}`,
              requestedQuantity: quantity,
              timestamp: new Date().toISOString(),
            });
          }

          // Log stock movement
          await this.redis.logStockMovement({
            productId,
            type: "RESERVED",
            quantity,
            reason: "Stock reserved for order",
            reference: orderId,
            userId,
          });

          logger.info("Stock reserved successfully", {
            requestId,
            reservationId: reservation.id,
            productId,
            quantity,
            expiresAt: reservation.expiresAt,
          });

          res.status(201).json({
            success: true,
            data: reservation,
            message: "Stock reserved successfully",
          });
        } catch (error) {
          logger.error("Failed to reserve stock", {
            requestId: req.headers["x-request-id"],
            error: error instanceof Error ? error.message : "Unknown error",
            productId: req.params.productId,
          });
          next(error);
        }
      },
    );

    // Release a stock reservation
    this.app.delete(
      "/api/v1/inventory/reservations/:id",
      async (req, res, next) => {
        try {
          const { id } = req.params;
          const requestId = req.headers["x-request-id"] as string;

          logger.info("Releasing reservation", {
            requestId,
            reservationId: id,
          });

          const released = await this.redis.releaseReservation(id);

          if (!released) {
            return res.status(404).json({
              error: "Not Found",
              message: `Reservation ${id} not found`,
              timestamp: new Date().toISOString(),
            });
          }

          logger.info("Reservation released successfully", {
            requestId,
            reservationId: id,
          });

          res.json({
            success: true,
            message: "Reservation released successfully",
          });
        } catch (error) {
          logger.error("Failed to release reservation", {
            requestId: req.headers["x-request-id"],
            error: error instanceof Error ? error.message : "Unknown error",
            reservationId: req.params.id,
          });
          next(error);
        }
      },
    );

    // Get reservations for a product
    this.app.get(
      "/api/v1/inventory/:productId/reservations",
      async (req, res, next) => {
        try {
          const { productId } = req.params;
          const requestId = req.headers["x-request-id"] as string;

          logger.info("Getting reservations", { requestId, productId });

          const reservations = await this.redis.getReservations(productId);

          res.json({
            success: true,
            data: reservations,
          });
        } catch (error) {
          logger.error("Failed to get reservations", {
            requestId: req.headers["x-request-id"],
            error: error instanceof Error ? error.message : "Unknown error",
            productId: req.params.productId,
          });
          next(error);
        }
      },
    );

    // Get stock movements for a product
    this.app.get(
      "/api/v1/inventory/:productId/movements",
      async (req, res, next) => {
        try {
          const { productId } = req.params;
          const { limit = "50" } = req.query;
          const requestId = req.headers["x-request-id"] as string;

          logger.info("Getting stock movements", {
            requestId,
            productId,
            limit,
          });

          const movements = await this.redis.getStockMovements(
            productId,
            parseInt(limit as string),
          );

          res.json({
            success: true,
            data: movements,
          });
        } catch (error) {
          logger.error("Failed to get stock movements", {
            requestId: req.headers["x-request-id"],
            error: error instanceof Error ? error.message : "Unknown error",
            productId: req.params.productId,
          });
          next(error);
        }
      },
    );

    // Bulk stock update
    this.app.post("/api/v1/inventory/bulk", async (req, res, next) => {
      try {
        const {
          items,
        }: {
          items: Array<{
            productId: string;
            quantity: number;
            type?: "SET" | "ADD" | "SUBTRACT";
          }>;
        } = req.body;
        const requestId = req.headers["x-request-id"] as string;

        logger.info("Bulk updating stock", {
          requestId,
          itemCount: items.length,
        });

        if (!Array.isArray(items) || items.length === 0) {
          return res.status(400).json({
            error: "Bad Request",
            message: "items array is required and must not be empty",
            timestamp: new Date().toISOString(),
          });
        }

        const results = [];

        for (const item of items) {
          try {
            const updated = await this.redis.updateStock(
              item.productId,
              item.quantity,
              item.type || "SET",
            );
            results.push({
              productId: item.productId,
              success: true,
              data: updated,
            });

            // Log movement
            await this.redis.logStockMovement({
              productId: item.productId,
              type: "ADJUSTMENT",
              quantity: item.quantity,
              reason: "Bulk update operation",
            });
          } catch (error) {
            results.push({
              productId: item.productId,
              success: false,
              error: error instanceof Error ? error.message : "Unknown error",
            });
          }
        }

        logger.info("Bulk update completed", {
          requestId,
          totalItems: items.length,
          successful: results.filter((r) => r.success).length,
          failed: results.filter((r) => !r.success).length,
        });

        res.json({
          success: true,
          data: results,
          message: "Bulk update completed",
        });
      } catch (error) {
        logger.error("Failed to perform bulk update", {
          requestId: req.headers["x-request-id"],
          error: error instanceof Error ? error.message : "Unknown error",
        });
        next(error);
      }
    });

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
    this.app.use(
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
          process.env.NODE_ENV === "production"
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
  }

  public async start(): Promise<void> {
    try {
      // Setup Swagger documentation
      this.setupSwaggerDocs();

      // Connect to Redis
      await this.redis.connect();

      const port = parseInt(process.env.PORT || "3003", 10);
      const host = process.env.HOST || "localhost";

      this.app.listen(port, () => {
        logger.info("🚀 Inventory Service started successfully");
        logger.info(`📍 Server running on port ${port}`);
        logger.info(`🌍 Environment: ${process.env.NODE_ENV || "development"}`);
        logger.info(`🔗 Health Check: http://${host}:${port}/health`);
        logger.info(`📋 API Info: http://${host}:${port}/`);
        logger.info(`📚 API Docs: http://${host}:${port}/docs`);
        logger.info(`⏰ Started at: ${new Date().toISOString()}`);
        logger.info(
          `💾 Redis: ${this.redis.isConnected() ? "Connected" : "Disconnected"}`,
        );
      });
    } catch (error) {
      logger.error("❌ Failed to start Inventory Service:", error);
      process.exit(1);
    }
  }

  public async shutdown(): Promise<void> {
    logger.info("🛑 Inventory Service shutting down...");

    try {
      await this.redis.disconnect();
      logger.info("✅ Redis connection closed");
      logger.info("✅ Inventory Service shut down successfully");
    } catch (error) {
      logger.error("❌ Error during shutdown:", error);
    }
  }
}

// Handle graceful shutdown
const inventoryService = new InventoryService();

process.on("SIGTERM", async () => {
  logger.info("SIGTERM received");
  await inventoryService.shutdown();
  process.exit(0);
});

process.on("SIGINT", async () => {
  logger.info("SIGINT received");
  await inventoryService.shutdown();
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
inventoryService.start().catch((error) => {
  logger.error("Failed to start Inventory Service:", error);
  process.exit(1);
});

export { InventoryService };
