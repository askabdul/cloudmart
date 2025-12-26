import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import Joi from "joi";
import config from "../config/config";
import logger, { notificationLogger } from "../utils/logger";
import NotificationService from "../services/notificationService";
import {
  NotificationMessage,
  NotificationType,
  Priority,
  EmailNotification,
  SMSNotification,
  PushNotification,
  WebhookNotification,
  AuthenticatedRequest,
} from "../types";

const router = Router();

// Inject notification service instance
let notificationService: NotificationService | null = null;

export const setNotificationService = (service: NotificationService): void => {
  notificationService = service;
};

// Validation schemas
const notificationBaseSchema = Joi.object({
  type: Joi.string()
    .valid(...Object.values(NotificationType))
    .required(),
  priority: Joi.string()
    .valid(...Object.values(Priority))
    .default(Priority.NORMAL),
  subject: Joi.string().max(200),
  content: Joi.string().max(10000),
  templateId: Joi.string().max(50),
  templateData: Joi.object(),
  scheduledAt: Joi.date().iso().min("now"),
  expiresAt: Joi.date().iso().min("now"),
  metadata: Joi.object(),
  maxRetries: Joi.number().integer().min(0).max(10).default(3),
});

const emailNotificationSchema = notificationBaseSchema.keys({
  type: Joi.string().valid(NotificationType.EMAIL).required(),
  recipient: Joi.object({
    email: Joi.string().email().required(),
    name: Joi.string().max(100),
  }).required(),
  subject: Joi.string().max(200).required(),
  html: Joi.string().max(50000),
  text: Joi.string().max(50000),
  replyTo: Joi.string().email(),
  cc: Joi.array().items(Joi.string().email()).max(10),
  bcc: Joi.array().items(Joi.string().email()).max(10),
  attachments: Joi.array()
    .items(
      Joi.object({
        filename: Joi.string().required(),
        content: Joi.string().required(),
        contentType: Joi.string(),
        encoding: Joi.string(),
        cid: Joi.string(),
      }),
    )
    .max(5),
});

const smsNotificationSchema = notificationBaseSchema.keys({
  type: Joi.string().valid(NotificationType.SMS).required(),
  recipient: Joi.object({
    phone: Joi.string()
      .pattern(/^\+[1-9]\d{1,14}$/)
      .required(),
    name: Joi.string().max(100),
  }).required(),
  content: Joi.string().max(1600).required(),
  mediaUrl: Joi.array().items(Joi.string().uri()).max(3),
});

const pushNotificationSchema = notificationBaseSchema.keys({
  type: Joi.string().valid(NotificationType.PUSH).required(),
  recipient: Joi.object({
    deviceToken: Joi.string().required(),
    platform: Joi.string().valid("ios", "android", "web"),
  }).required(),
  title: Joi.string().max(100).required(),
  body: Joi.string().max(500).required(),
  icon: Joi.string().uri(),
  image: Joi.string().uri(),
  badge: Joi.number().integer().min(0),
  sound: Joi.string().max(50),
  clickAction: Joi.string().uri(),
  data: Joi.object(),
});

const webhookNotificationSchema = notificationBaseSchema.keys({
  type: Joi.string().valid(NotificationType.WEBHOOK).required(),
  recipient: Joi.object({
    webhookUrl: Joi.string().uri().required(),
  }).required(),
  method: Joi.string().valid("POST", "PUT", "PATCH").default("POST"),
  headers: Joi.object().pattern(Joi.string(), Joi.string()),
  payload: Joi.object().required(),
  signature: Joi.string(),
});

const batchNotificationSchema = Joi.object({
  notifications: Joi.array()
    .items(
      Joi.alternatives().try(
        emailNotificationSchema,
        smsNotificationSchema,
        pushNotificationSchema,
        webhookNotificationSchema,
      ),
    )
    .min(1)
    .max(100)
    .required(),
});

// Validation middleware
const validateNotification = (schema: Joi.ObjectSchema) => {
  return (req: Request, res: Response, next: Function) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const errors = error.details.map((detail) => ({
        field: detail.path.join("."),
        message: detail.message,
        value: detail.context?.value,
      }));

      return res.status(400).json({
        error: "Validation failed",
        details: errors,
      });
    }

    req.body = value;
    next();
  };
};

// Authentication middleware (placeholder)
const authenticate = (
  req: AuthenticatedRequest,
  res: Response,
  next: Function,
) => {
  // In a real implementation, this would validate JWT or API key
  const apiKey = req.headers["x-api-key"] as string;
  const authHeader = req.headers.authorization as string;

  if (!apiKey && !authHeader) {
    return res.status(401).json({
      error: "Authentication required",
      message:
        "Provide API key in X-API-Key header or Bearer token in Authorization header",
    });
  }

  // Mock authentication - in production, validate the key/token
  req.user = {
    id: "user123",
    email: "user@example.com",
    role: "user",
  };

  req.apiKey = apiKey;
  next();
};

// Rate limiting middleware
const rateLimit = (req: Request, res: Response, next: Function) => {
  // Simple in-memory rate limiting (in production, use Redis)
  const key = req.ip;
  const now = Date.now();
  const window = config.security.rateLimitWindow; // 15 minutes
  const limit = config.security.rateLimitMax; // 100 requests

  // This is a simplified implementation
  // In production, use a proper rate limiting library
  next();
};

// Apply middleware to all routes
router.use(authenticate as any);
router.use(rateLimit);

// Send single notification
router.post("/send", async (req: any, res: Response) => {
  try {
    if (!notificationService) {
      return res.status(503).json({
        error: "Notification service not available",
      });
    }

    // Validate based on notification type
    let schema;
    switch ((req as any).body.type) {
      case NotificationType.EMAIL:
        schema = emailNotificationSchema;
        break;
      case NotificationType.SMS:
        schema = smsNotificationSchema;
        break;
      case NotificationType.PUSH:
        schema = pushNotificationSchema;
        break;
      case NotificationType.WEBHOOK:
        schema = webhookNotificationSchema;
        break;
      default:
        return res.status(400).json({
          error: "Invalid notification type",
        });
    }

    const { error, value } = schema.validate((req as any).body, {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const errors = error.details.map((detail) => ({
        field: detail.path.join("."),
        message: detail.message,
        value: detail.context?.value,
      }));

      return res.status(400).json({
        error: "Validation failed",
        details: errors,
      });
    }

    // Add metadata
    const notification: NotificationMessage = {
      ...value,
      id: uuidv4(),
      createdAt: new Date(),
      metadata: {
        ...value.metadata,
        userId: req.user?.id,
        apiKey: req.apiKey,
        source: "api",
      },
    };

    // Send notification
    const result = await notificationService.send(notification);

    logger.info("Notification sent via API", {
      notificationId: notification.id,
      type: notification.type,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(201).json({
      success: true,
      notificationId: notification.id,
      status: result.status,
      message: "Notification queued for delivery",
    });
  } catch (error) {
    logger.error("Failed to send notification", {
      error: error instanceof Error ? error.message : error,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(500).json({
      error: "Failed to send notification",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Send notification immediately (bypass queue)
router.post("/send/immediate", async (req: any, res: Response) => {
  try {
    if (!notificationService) {
      return res.status(503).json({
        error: "Notification service not available",
      });
    }

    // Validate based on notification type
    let schema;
    switch ((req as any).body.type) {
      case NotificationType.EMAIL:
        schema = emailNotificationSchema;
        break;
      case NotificationType.SMS:
        schema = smsNotificationSchema;
        break;
      case NotificationType.PUSH:
        schema = pushNotificationSchema;
        break;
      case NotificationType.WEBHOOK:
        schema = webhookNotificationSchema;
        break;
      default:
        return res.status(400).json({
          error: "Invalid notification type",
        });
    }

    const { error, value } = schema.validate((req as any).body, {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const errors = error.details.map((detail) => ({
        field: detail.path.join("."),
        message: detail.message,
        value: detail.context?.value,
      }));

      return res.status(400).json({
        error: "Validation failed",
        details: errors,
      });
    }

    // Add metadata
    const notification: NotificationMessage = {
      ...value,
      id: uuidv4(),
      createdAt: new Date(),
      metadata: {
        ...value.metadata,
        userId: req.user?.id,
        apiKey: req.apiKey,
        source: "api-immediate",
      },
    };

    // Send notification immediately
    const result = await notificationService.sendImmediate(notification);

    logger.info("Immediate notification sent via API", {
      notificationId: notification.id,
      type: notification.type,
      status: result.status,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(201).json({
      success: true,
      notificationId: notification.id,
      status: result.status,
      sentAt: result.sentAt,
      error: result.error,
      message:
        result.status === "sent"
          ? "Notification sent successfully"
          : "Notification failed to send",
    });
  } catch (error) {
    logger.error("Failed to send immediate notification", {
      error: error instanceof Error ? error.message : error,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(500).json({
      error: "Failed to send notification",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Send batch notifications
router.post(
  "/send/batch",
  validateNotification(batchNotificationSchema),
  async (req: any, res: Response) => {
    try {
      if (!notificationService) {
        return res.status(503).json({
          error: "Notification service not available",
        });
      }

      const { notifications } = (req as any).body;

      // Add IDs and metadata to all notifications
      const processedNotifications = notifications.map((notification: any) => ({
        ...notification,
        id: uuidv4(),
        createdAt: new Date(),
        metadata: {
          ...notification.metadata,
          userId: req.user?.id,
          apiKey: req.apiKey,
          source: "api-batch",
        },
      }));

      // Send batch
      const result = await notificationService.sendBatch(
        processedNotifications,
      );

      logger.info("Batch notifications sent via API", {
        batchId: result.batchId,
        totalCount: result.totalCount,
        successCount: result.successCount,
        failureCount: result.failureCount,
        userId: req.user?.id,
        requestId: req.headers["x-request-id"],
      });

      res.status(201).json({
        success: true,
        batchId: result.batchId,
        totalCount: result.totalCount,
        successCount: result.successCount,
        failureCount: result.failureCount,
        message: "Batch notifications queued for delivery",
      });
    } catch (error) {
      logger.error("Failed to send batch notifications", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        requestId: req.headers["x-request-id"],
      });

      res.status(500).json({
        error: "Failed to send batch notifications",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  },
);

// Get notification status
router.get("/status/:notificationId", async (req: any, res: Response) => {
  try {
    if (!notificationService) {
      return res.status(503).json({
        error: "Notification service not available",
      });
    }

    const { notificationId } = (req as any).params;

    if (!notificationId || typeof notificationId !== "string") {
      return res.status(400).json({
        error: "Invalid notification ID",
      });
    }

    const status = await notificationService.getStatus(notificationId);

    if (!status) {
      return res.status(404).json({
        error: "Notification not found",
      });
    }

    res.status(200).json({
      notificationId,
      status: status.status,
      sentAt: status.sentAt,
      deliveredAt: status.deliveredAt,
      error: status.error,
      attempts: status.attempts,
    });
  } catch (error) {
    logger.error("Failed to get notification status", {
      notificationId: (req as any).params.notificationId,
      error: error instanceof Error ? error.message : error,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(500).json({
      error: "Failed to get notification status",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Cancel notification
router.delete("/cancel/:notificationId", async (req: any, res: Response) => {
  try {
    if (!notificationService) {
      return res.status(503).json({
        error: "Notification service not available",
      });
    }

    const { notificationId } = (req as any).params;

    if (!notificationId || typeof notificationId !== "string") {
      return res.status(400).json({
        error: "Invalid notification ID",
      });
    }

    const cancelled = await notificationService.cancel(notificationId);

    if (!cancelled) {
      return res.status(404).json({
        error: "Notification not found or cannot be cancelled",
      });
    }

    logger.info("Notification cancelled via API", {
      notificationId,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(200).json({
      success: true,
      notificationId,
      message: "Notification cancelled successfully",
    });
  } catch (error) {
    logger.error("Failed to cancel notification", {
      notificationId: (req as any).params.notificationId,
      error: error instanceof Error ? error.message : error,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(500).json({
      error: "Failed to cancel notification",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Retry failed notification
router.post("/retry/:notificationId", async (req: any, res: Response) => {
  try {
    if (!notificationService) {
      return res.status(503).json({
        error: "Notification service not available",
      });
    }

    const { notificationId } = (req as any).params;

    if (!notificationId || typeof notificationId !== "string") {
      return res.status(400).json({
        error: "Invalid notification ID",
      });
    }

    const result = await notificationService.retry(notificationId);

    logger.info("Notification retry requested via API", {
      notificationId,
      status: result.status,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(200).json({
      success: true,
      notificationId,
      status: result.status,
      attempts: result.attempts,
      message: "Notification retry initiated",
    });
  } catch (error) {
    logger.error("Failed to retry notification", {
      notificationId: (req as any).params.notificationId,
      error: error instanceof Error ? error.message : error,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(500).json({
      error: "Failed to retry notification",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Get service statistics
router.get("/stats", async (req: any, res: Response) => {
  try {
    if (!notificationService) {
      return res.status(503).json({
        error: "Notification service not available",
      });
    }

    const stats = notificationService.getStats();

    res.status(200).json({
      timestamp: new Date().toISOString(),
      statistics: stats,
    });
  } catch (error) {
    logger.error("Failed to get service statistics", {
      error: error instanceof Error ? error.message : error,
      userId: req.user?.id,
      requestId: req.headers["x-request-id"],
    });

    res.status(500).json({
      error: "Failed to get service statistics",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// Test notification endpoints for different types
router.post("/test/email", async (req: any, res: Response) => {
  try {
    if (!config.features.emailEnabled) {
      return res.status(503).json({
        error: "Email notifications are disabled",
      });
    }

    const testNotification: EmailNotification = {
      id: uuidv4(),
      type: NotificationType.EMAIL,
      recipient: {
        email:
          (req as any).body.email ||
          (req as any).user?.email ||
          "test@example.com",
        name: "Test User",
      },
      subject: "Test Email from CloudMart Notification Service",
      content:
        "This is a test email to verify the notification service is working correctly.",
      html: "<h1>Test Email</h1><p>This is a test email to verify the notification service is working correctly.</p>",
      priority: Priority.NORMAL,
      createdAt: new Date(),
      metadata: {
        test: true,
        userId: req.user?.id,
      },
    };

    if (notificationService) {
      const result = await notificationService.sendImmediate(testNotification);

      res.status(200).json({
        success: true,
        notificationId: testNotification.id,
        status: result.status,
        message: "Test email sent",
      });
    } else {
      res.status(503).json({
        error: "Notification service not available",
      });
    }
  } catch (error) {
    logger.error("Failed to send test email", {
      error: error instanceof Error ? error.message : error,
      userId: req.user?.id,
    });

    res.status(500).json({
      error: "Failed to send test email",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

router.post("/test/sms", async (req: any, res: Response) => {
  try {
    if (!config.features.smsEnabled) {
      return res.status(503).json({
        error: "SMS notifications are disabled",
      });
    }

    const phone = (req as any).body.phone;
    if (!phone) {
      return res.status(400).json({
        error: "Phone number is required for SMS test",
      });
    }

    const testNotification: SMSNotification = {
      id: uuidv4(),
      type: NotificationType.SMS,
      recipient: {
        phone: phone,
        name: "Test User",
      },
      content:
        "Test SMS from CloudMart Notification Service. This verifies SMS functionality is working.",
      priority: Priority.NORMAL,
      createdAt: new Date(),
      metadata: {
        test: true,
        userId: req.user?.id,
      },
    };

    if (notificationService) {
      const result = await notificationService.sendImmediate(testNotification);

      res.status(200).json({
        success: true,
        notificationId: testNotification.id,
        status: result.status,
        message: "Test SMS sent",
      });
    } else {
      res.status(503).json({
        error: "Notification service not available",
      });
    }
  } catch (error) {
    logger.error("Failed to send test SMS", {
      error: error instanceof Error ? error.message : error,
      userId: req.user?.id,
    });

    res.status(500).json({
      error: "Failed to send test SMS",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

export default router;
