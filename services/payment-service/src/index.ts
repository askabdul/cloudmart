import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import Stripe from "stripe";
import winston from "winston";
import { v4 as uuidv4 } from "uuid";
import { PaymentStatus, RefundReason } from "@prisma/client";

// Helper functions to map Stripe types to Prisma enums
function mapStripeStatusToPaymentStatus(stripeStatus: string): PaymentStatus {
  const statusMap: Record<string, PaymentStatus> = {
    requires_payment_method: "REQUIRES_PAYMENT_METHOD",
    requires_confirmation: "REQUIRES_CONFIRMATION",
    requires_action: "REQUIRES_ACTION",
    processing: "PROCESSING",
    succeeded: "SUCCEEDED",
    canceled: "CANCELED",
    failed: "FAILED",
    pending: "PENDING",
  };
  return statusMap[stripeStatus] || "PENDING";
}

function mapStringToRefundReason(reasonString: string): RefundReason {
  const reasonMap: Record<string, RefundReason> = {
    duplicate: "DUPLICATE",
    fraudulent: "FRAUDULENT",
    requested_by_customer: "REQUESTED_BY_CUSTOMER",
    expired_uncaptured_charge: "EXPIRED_UNCAPTURED_CHARGE",
  };
  return reasonMap[reasonString] || "REQUESTED_BY_CUSTOMER";
}

function mapRefundReasonToStripe(
  refundReason: string,
): Stripe.RefundCreateParams.Reason {
  const reasonMap: Record<string, Stripe.RefundCreateParams.Reason> = {
    duplicate: "duplicate",
    fraudulent: "fraudulent",
    requested_by_customer: "requested_by_customer",
  };
  return reasonMap[refundReason] || "requested_by_customer";
}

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
  defaultMeta: { service: "payment-service" },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
      ),
    }),
  ],
});

// Initialize Stripe
const stripe = new Stripe(
  process.env.STRIPE_SECRET_KEY || "sk_test_dummy_key",
  {
    apiVersion: "2023-10-16",
  },
);

// Database interfaces
interface PaymentIntent {
  id: string;
  orderId: string;
  userId: string;
  amount: number;
  currency: string;
  status: string;
  stripePaymentIntentId?: string;
  metadata?: any;
  createdAt: Date;
  updatedAt: Date;
}

interface CreatePaymentRequest {
  orderId: string;
  userId: string;
  amount: number;
  currency?: string;
  metadata?: any;
}

interface ConfirmPaymentRequest {
  paymentMethodId: string;
  returnUrl?: string;
}

interface RefundRequest {
  amount?: number;
  reason?: string;
}

class PaymentService {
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
      max: 100, // limit each IP to 100 requests per windowMs
      message: {
        error:
          "Too many payment requests from this IP, please try again later.",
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
        message: "CloudMart Payment Service",
        version: process.env.npm_package_version || "1.0.0",
        service: "payment-service",
        environment: process.env.NODE_ENV || "development",
        endpoints: {
          health: "/health",
          "create-payment-intent": "POST /api/v1/payments/intent",
          "confirm-payment": "POST /api/v1/payments/:id/confirm",
          "get-payment": "GET /api/v1/payments/:id",
          "refund-payment": "POST /api/v1/payments/:id/refund",
          webhook: "POST /api/v1/payments/webhook",
        },
        timestamp: new Date().toISOString(),
      });
    });

    // Health check
    this.app.get("/health", async (req, res) => {
      try {
        const health = {
          status: "healthy",
          service: "payment-service",
          timestamp: new Date().toISOString(),
          version: process.env.npm_package_version || "1.0.0",
          database: "disconnected",
          stripe: "disconnected",
        };

        // Check database connection
        if (this.prisma) {
          try {
            await this.prisma.$queryRaw`SELECT 1`;
            health.database = "connected";
          } catch (dbError) {
            health.database = "error";
          }
        }

        // Check Stripe connection
        try {
          await stripe.accounts.retrieve();
          health.stripe = "connected";
        } catch (stripeError) {
          health.stripe = "error";
        }

        res.json(health);
      } catch (error) {
        res.status(500).json({
          status: "unhealthy",
          error: error instanceof Error ? error.message : "Unknown error",
          timestamp: new Date().toISOString(),
        });
      }
    });

    // Create payment intent
    this.app.post("/api/v1/payments/intent", async (req, res, next) => {
      try {
        const {
          orderId,
          userId,
          amount,
          currency = "usd",
          metadata = {},
        }: CreatePaymentRequest = req.body;
        const requestId = req.headers["x-request-id"] as string;

        logger.info("Creating payment intent", {
          requestId,
          orderId,
          userId,
          amount,
          currency,
        });

        // Validate required fields
        if (!orderId || !userId || !amount || amount <= 0) {
          return res.status(400).json({
            error: "Bad Request",
            message: "orderId, userId, and amount (> 0) are required",
            timestamp: new Date().toISOString(),
          });
        }

        // Create Stripe payment intent
        const stripePaymentIntent = await stripe.paymentIntents.create({
          amount: Math.round(amount * 100), // Convert to cents
          currency: currency.toLowerCase(),
          metadata: {
            orderId,
            userId,
            ...metadata,
          },
          automatic_payment_methods: {
            enabled: true,
          },
        });

        // Store payment intent in database (if available)
        let paymentRecord = null;
        if (this.prisma) {
          try {
            paymentRecord = await this.prisma.paymentIntent.create({
              data: {
                id: uuidv4(),
                orderId,
                userId,
                amount,
                currency,
                status: mapStripeStatusToPaymentStatus(
                  stripePaymentIntent.status,
                ),
                stripePaymentIntentId: stripePaymentIntent.id,
                metadata,
              },
            });
          } catch (dbError) {
            logger.warn("Failed to store payment intent in database", {
              requestId,
              error:
                dbError instanceof Error ? dbError.message : "Unknown error",
            });
          }
        }

        logger.info("Payment intent created successfully", {
          requestId,
          paymentIntentId: stripePaymentIntent.id,
          amount,
        });

        res.status(201).json({
          success: true,
          data: {
            paymentIntentId: stripePaymentIntent.id,
            clientSecret: stripePaymentIntent.client_secret,
            amount: stripePaymentIntent.amount / 100,
            currency: stripePaymentIntent.currency,
            status: stripePaymentIntent.status,
            orderId,
            userId,
            metadata,
          },
          message: "Payment intent created successfully",
        });
      } catch (error) {
        logger.error("Failed to create payment intent", {
          requestId: req.headers["x-request-id"],
          error: error instanceof Error ? error.message : "Unknown error",
        });
        next(error);
      }
    });

    // Confirm payment
    this.app.post("/api/v1/payments/:id/confirm", async (req, res, next) => {
      try {
        const { id } = req.params;
        const { paymentMethodId, returnUrl }: ConfirmPaymentRequest = req.body;
        const requestId = req.headers["x-request-id"] as string;

        logger.info("Confirming payment", { requestId, paymentIntentId: id });

        if (!paymentMethodId) {
          return res.status(400).json({
            error: "Bad Request",
            message: "paymentMethodId is required",
            timestamp: new Date().toISOString(),
          });
        }

        // Confirm payment with Stripe
        const confirmedPayment = await stripe.paymentIntents.confirm(id, {
          payment_method: paymentMethodId,
          return_url:
            returnUrl ||
            `${process.env.FRONTEND_URL || "http://localhost:3000"}/payment/return`,
        });

        // Update database record (if available)
        if (this.prisma) {
          try {
            await this.prisma.paymentIntent.updateMany({
              where: { stripePaymentIntentId: id },
              data: {
                status: mapStripeStatusToPaymentStatus(confirmedPayment.status),
                updatedAt: new Date(),
              },
            });
          } catch (dbError) {
            logger.warn("Failed to update payment status in database", {
              requestId,
              error:
                dbError instanceof Error ? dbError.message : "Unknown error",
            });
          }
        }

        logger.info("Payment confirmed successfully", {
          requestId,
          paymentIntentId: id,
          status: confirmedPayment.status,
        });

        res.json({
          success: true,
          data: {
            paymentIntentId: confirmedPayment.id,
            status: confirmedPayment.status,
            amount: confirmedPayment.amount / 100,
            currency: confirmedPayment.currency,
            clientSecret: confirmedPayment.client_secret,
          },
          message: "Payment confirmed successfully",
        });
      } catch (error) {
        logger.error("Failed to confirm payment", {
          requestId: req.headers["x-request-id"],
          error: error instanceof Error ? error.message : "Unknown error",
          paymentIntentId: req.params.id,
        });
        next(error);
      }
    });

    // Get payment details
    this.app.get("/api/v1/payments/:id", async (req, res, next) => {
      try {
        const { id } = req.params;
        const requestId = req.headers["x-request-id"] as string;

        logger.info("Fetching payment details", {
          requestId,
          paymentIntentId: id,
        });

        // Get payment from Stripe
        const stripePayment = await stripe.paymentIntents.retrieve(id);

        // Get payment from database (if available)
        let dbPayment = null;
        if (this.prisma) {
          try {
            dbPayment = await this.prisma.paymentIntent.findFirst({
              where: { stripePaymentIntentId: id },
            });
          } catch (dbError) {
            logger.warn("Failed to fetch payment from database", {
              requestId,
              error:
                dbError instanceof Error ? dbError.message : "Unknown error",
            });
          }
        }

        res.json({
          success: true,
          data: {
            paymentIntentId: stripePayment.id,
            status: stripePayment.status,
            amount: stripePayment.amount / 100,
            currency: stripePayment.currency,
            metadata: stripePayment.metadata,
            created: new Date(stripePayment.created * 1000),
            orderId: dbPayment?.orderId || stripePayment.metadata.orderId,
            userId: dbPayment?.userId || stripePayment.metadata.userId,
          },
        });
      } catch (error) {
        if (
          error instanceof Stripe.errors.StripeError &&
          error.code === "resource_missing"
        ) {
          return res.status(404).json({
            error: "Not Found",
            message: "Payment intent not found",
            timestamp: new Date().toISOString(),
          });
        }

        logger.error("Failed to fetch payment details", {
          requestId: req.headers["x-request-id"],
          error: error instanceof Error ? error.message : "Unknown error",
          paymentIntentId: req.params.id,
        });
        next(error);
      }
    });

    // Refund payment
    this.app.post("/api/v1/payments/:id/refund", async (req, res, next) => {
      try {
        const { id } = req.params;
        const { amount, reason = "requested_by_customer" }: RefundRequest =
          req.body;
        const requestId = req.headers["x-request-id"] as string;

        logger.info("Processing refund", {
          requestId,
          paymentIntentId: id,
          amount,
          reason: mapStringToRefundReason(reason),
        });

        // Create refund with Stripe
        const refundData: Stripe.RefundCreateParams = {
          payment_intent: id,
          reason: mapRefundReasonToStripe(reason),
        };

        if (amount) {
          refundData.amount = Math.round(amount * 100); // Convert to cents
        }

        const refund = await stripe.refunds.create(refundData);

        logger.info("Refund processed successfully", {
          requestId,
          refundId: refund.id,
          amount: refund.amount / 100,
          status: refund.status,
        });

        res.json({
          success: true,
          data: {
            refundId: refund.id,
            paymentIntentId: id,
            amount: refund.amount / 100,
            currency: refund.currency,
            status: refund.status,
            reason: refund.reason,
          },
          message: "Refund processed successfully",
        });
      } catch (error) {
        logger.error("Failed to process refund", {
          requestId: req.headers["x-request-id"],
          error: error instanceof Error ? error.message : "Unknown error",
          paymentIntentId: req.params.id,
        });
        next(error);
      }
    });

    // Stripe webhook endpoint
    this.app.post(
      "/api/v1/payments/webhook",
      express.raw({ type: "application/json" }),
      async (req, res, next) => {
        try {
          const sig = req.headers["stripe-signature"] as string;
          const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;

          if (!endpointSecret) {
            logger.warn("Stripe webhook secret not configured");
            return res.status(400).send("Webhook secret not configured");
          }

          // Verify webhook signature
          let event: Stripe.Event;
          try {
            event = stripe.webhooks.constructEvent(
              req.body,
              sig,
              endpointSecret,
            );
          } catch (err) {
            logger.error("Webhook signature verification failed", {
              error: err instanceof Error ? err.message : "Unknown error",
            });
            return res
              .status(400)
              .send(
                `Webhook Error: ${err instanceof Error ? err.message : "Unknown error"}`,
              );
          }

          logger.info("Received Stripe webhook", {
            eventType: event.type,
            eventId: event.id,
          });

          // Handle the event
          switch (event.type) {
            case "payment_intent.succeeded":
              const paymentIntent = event.data.object as Stripe.PaymentIntent;
              logger.info("Payment succeeded", {
                paymentIntentId: paymentIntent.id,
                amount: paymentIntent.amount / 100,
              });

              // Update database (if available)
              if (this.prisma) {
                try {
                  await this.prisma.paymentIntent.updateMany({
                    where: { stripePaymentIntentId: paymentIntent.id },
                    data: {
                      status: mapStripeStatusToPaymentStatus(
                        paymentIntent.status,
                      ),
                      updatedAt: new Date(),
                    },
                  });
                } catch (dbError) {
                  logger.warn("Failed to update payment status in database", {
                    error:
                      dbError instanceof Error
                        ? dbError.message
                        : "Unknown error",
                  });
                }
              }

              // TODO: Publish event to RabbitMQ for order processing
              // await publishEvent('payment.succeeded', paymentIntent);
              break;

            case "payment_intent.payment_failed":
              const failedPayment = event.data.object as Stripe.PaymentIntent;
              logger.info("Payment failed", {
                paymentIntentId: failedPayment.id,
                lastPaymentError: failedPayment.last_payment_error?.message,
              });

              // Update database (if available)
              if (this.prisma) {
                try {
                  await this.prisma.paymentIntent.updateMany({
                    where: { stripePaymentIntentId: failedPayment.id },
                    data: {
                      status: mapStripeStatusToPaymentStatus(
                        failedPayment.status,
                      ),
                      updatedAt: new Date(),
                    },
                  });
                } catch (dbError) {
                  logger.warn("Failed to update payment status in database", {
                    error:
                      dbError instanceof Error
                        ? dbError.message
                        : "Unknown error",
                  });
                }
              }

              // TODO: Publish event to RabbitMQ for order failure handling
              // await publishEvent('payment.failed', failedPayment);
              break;

            default:
              logger.info("Unhandled webhook event type", {
                eventType: event.type,
              });
          }

          res.json({ received: true });
        } catch (error) {
          logger.error("Webhook processing failed", {
            error: error instanceof Error ? error.message : "Unknown error",
          });
          next(error);
        }
      },
    );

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

        // Handle Stripe errors specifically
        if (error instanceof Stripe.errors.StripeError) {
          const statusCode = error.statusCode || 400;
          return res.status(statusCode).json({
            error: "Payment Error",
            message: error.message,
            type: error.type,
            code: error.code,
            requestId: req.headers["x-request-id"],
            timestamp: new Date().toISOString(),
          });
        }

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

      // Test Stripe connection
      try {
        await stripe.accounts.retrieve();
        logger.info("Stripe connection verified");
      } catch (stripeError) {
        logger.warn("Stripe connection failed:", stripeError);
      }

      const port = parseInt(process.env.PORT || "3005", 10);

      this.app.listen(port, () => {
        logger.info("🚀 Payment Service started successfully");
        logger.info(`📍 Server running on port ${port}`);
        logger.info(`🌍 Environment: ${process.env.NODE_ENV || "development"}`);
        logger.info(`🔗 Health Check: http://localhost:${port}/health`);
        logger.info(`📋 API Info: http://localhost:${port}/`);
        logger.info(`⏰ Started at: ${new Date().toISOString()}`);
        logger.info(
          `💾 Database: ${this.prisma ? "Connected" : "Not available"}`,
        );
        logger.info(
          `💳 Stripe: ${process.env.STRIPE_SECRET_KEY ? "Configured" : "Not configured"}`,
        );
      });
    } catch (error) {
      logger.error("❌ Failed to start Payment Service:", error);
      process.exit(1);
    }
  }

  public async shutdown(): Promise<void> {
    logger.info("🛑 Payment Service shutting down...");

    try {
      if (this.prisma) {
        await this.prisma.$disconnect();
        logger.info("✅ Database connection closed");
      }
      logger.info("✅ Payment Service shut down successfully");
    } catch (error) {
      logger.error("❌ Error during shutdown:", error);
    }
  }
}

// Handle graceful shutdown
const paymentService = new PaymentService();

process.on("SIGTERM", async () => {
  logger.info("SIGTERM received");
  await paymentService.shutdown();
  process.exit(0);
});

process.on("SIGINT", async () => {
  logger.info("SIGINT received");
  await paymentService.shutdown();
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
paymentService.start().catch((error) => {
  logger.error("Failed to start Payment Service:", error);
  process.exit(1);
});

export { PaymentService };
