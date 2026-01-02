import { Router } from "express";
import { body, query, param } from "express-validator";
import { validationMiddleware, sanitizeInput } from "../middleware/validation";
import {
  requireAuth,
  requireAdmin,
  requireOwnership,
  auditAction,
  userRateLimit,
} from "../middleware/auth";
import { prisma } from "../utils/prisma";
import { logger } from "../utils/logger";

const router = Router();

// Apply sanitization to all routes
router.use(sanitizeInput);

/**
 * GET /notifications/:userId - Get user notifications
 */
router.get(
  "/:userId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    query("page")
      .optional()
      .isInt({ min: 1 })
      .withMessage("Page must be a positive integer"),
    query("limit")
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage("Limit must be between 1 and 100"),
    query("read")
      .optional()
      .isBoolean()
      .withMessage("Read filter must be boolean"),
    query("type")
      .optional()
      .isIn([
        "SYSTEM",
        "ORDER",
        "PAYMENT",
        "PROMOTION",
        "SECURITY",
        "NEWSLETTER",
        "PRODUCT_UPDATE",
        "ACCOUNT",
      ])
      .withMessage("Invalid notification type"),
    query("priority")
      .optional()
      .isIn(["LOW", "NORMAL", "HIGH", "URGENT"])
      .withMessage("Invalid priority level"),
    query("startDate")
      .optional()
      .isISO8601()
      .withMessage("Start date must be valid ISO date"),
    query("endDate")
      .optional()
      .isISO8601()
      .withMessage("End date must be valid ISO date"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("VIEW", "notifications"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const { read, type, priority, startDate, endDate } = req.query;

      const skip = (page - 1) * limit;
      const where: any = { userId };

      if (read !== undefined) {
        where.read = read === "true";
      }

      if (type) {
        where.type = type;
      }

      if (priority) {
        where.priority = priority;
      }

      if (startDate || endDate) {
        where.createdAt = {};
        if (startDate) where.createdAt.gte = new Date(startDate as string);
        if (endDate) where.createdAt.lte = new Date(endDate as string);
      }

      const [notifications, total, unreadCount] = await Promise.all([
        prisma.userNotification.findMany({
          where,
          skip,
          take: limit,
          orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
        }),
        prisma.userNotification.count({ where }),
        prisma.userNotification.count({
          where: { userId, read: false },
        }),
      ]);

      const totalPages = Math.ceil(total / limit);

      res.json({
        data: notifications,
        meta: {
          page,
          limit,
          total,
          totalPages,
          unreadCount,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
        filters: {
          read,
          type,
          priority,
          startDate,
          endDate,
        },
      });
    } catch (error) {
      logger.error("Failed to get notifications", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve notifications",
      });
    }
  },
);

/**
 * GET /notifications/:userId/:notificationId - Get specific notification
 */
router.get(
  "/:userId/:notificationId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    param("notificationId")
      .isUUID()
      .withMessage("Invalid notification ID format"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("VIEW", "notification"),
  async (req, res) => {
    try {
      const { userId, notificationId } = req.params;

      const notification = await prisma.userNotification.findFirst({
        where: {
          id: notificationId,
          userId,
        },
      });

      if (!notification) {
        return res.status(404).json({
          error: "Notification not found",
          message: "The requested notification does not exist",
        });
      }

      // Mark as read if not already read
      if (!notification.read) {
        await prisma.userNotification.update({
          where: { id: notificationId },
          data: {
            read: true,
            readAt: new Date(),
          },
        });
        notification.read = true;
        notification.readAt = new Date();
      }

      res.json({
        data: notification,
      });
    } catch (error) {
      logger.error("Failed to get notification", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
        notificationId: req.params.notificationId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve notification",
      });
    }
  },
);

/**
 * POST /notifications/:userId - Create notification (Admin only)
 */
router.post(
  "/:userId",
  requireAdmin,
  userRateLimit(50, 60 * 1000), // 50 notifications per minute
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    body("type")
      .isIn([
        "SYSTEM",
        "ORDER",
        "PAYMENT",
        "PROMOTION",
        "SECURITY",
        "NEWSLETTER",
        "PRODUCT_UPDATE",
        "ACCOUNT",
      ])
      .withMessage("Invalid notification type"),
    body("title")
      .isString()
      .trim()
      .isLength({ min: 1, max: 200 })
      .withMessage("Title is required and must be 1-200 characters"),
    body("message")
      .isString()
      .trim()
      .isLength({ min: 1, max: 1000 })
      .withMessage("Message is required and must be 1-1000 characters"),
    body("data")
      .optional()
      .isObject()
      .withMessage("Data must be a valid JSON object"),
    body("priority")
      .optional()
      .isIn(["LOW", "NORMAL", "HIGH", "URGENT"])
      .withMessage("Invalid priority level"),
    body("sendEmail")
      .optional()
      .isBoolean()
      .withMessage("Send email flag must be boolean"),
    body("sendPush")
      .optional()
      .isBoolean()
      .withMessage("Send push flag must be boolean"),
  ],
  validationMiddleware,
  auditAction("CREATE", "notification"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const {
        type,
        title,
        message,
        data,
        priority = "NORMAL",
        sendEmail = false,
        sendPush = false,
      } = req.body;

      // Check if user exists
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, firstName: true },
      });

      if (!user) {
        return res.status(404).json({
          error: "User not found",
          message: "The specified user does not exist",
        });
      }

      const notification = await prisma.userNotification.create({
        data: {
          userId,
          type,
          title,
          message,
          data,
          priority,
          emailSent: false,
          pushSent: false,
        },
      });

      // TODO: Implement email/push sending logic here
      // For now, we'll just mark the flags
      if (sendEmail || sendPush) {
        await prisma.userNotification.update({
          where: { id: notification.id },
          data: {
            ...(sendEmail && { emailSent: true, emailSentAt: new Date() }),
            ...(sendPush && { pushSent: true, pushSentAt: new Date() }),
          },
        });
      }

      logger.info("Notification created", {
        adminId: req.user?.id,
        targetUserId: userId,
        notificationId: notification.id,
        type,
        priority,
      });

      res.status(201).json({
        message: "Notification created successfully",
        data: notification,
      });
    } catch (error) {
      logger.error("Failed to create notification", {
        error: error instanceof Error ? error.message : error,
        adminId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to create notification",
      });
    }
  },
);

/**
 * PATCH /notifications/:userId/:notificationId/read - Mark notification as read
 */
router.patch(
  "/:userId/:notificationId/read",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    param("notificationId")
      .isUUID()
      .withMessage("Invalid notification ID format"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("MARK_READ", "notification"),
  async (req, res) => {
    try {
      const { userId, notificationId } = req.params;

      const notification = await prisma.userNotification.findFirst({
        where: {
          id: notificationId,
          userId,
        },
      });

      if (!notification) {
        return res.status(404).json({
          error: "Notification not found",
          message: "The requested notification does not exist",
        });
      }

      if (notification.read) {
        return res.json({
          message: "Notification is already marked as read",
          data: notification,
        });
      }

      const updatedNotification = await prisma.userNotification.update({
        where: { id: notificationId },
        data: {
          read: true,
          readAt: new Date(),
        },
      });

      res.json({
        message: "Notification marked as read",
        data: updatedNotification,
      });
    } catch (error) {
      logger.error("Failed to mark notification as read", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
        notificationId: req.params.notificationId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to mark notification as read",
      });
    }
  },
);

/**
 * PATCH /notifications/:userId/mark-all-read - Mark all notifications as read
 */
router.patch(
  "/:userId/mark-all-read",
  requireAuth,
  [param("userId").isUUID().withMessage("Invalid user ID format")],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("MARK_ALL_READ", "notifications"),
  async (req, res) => {
    try {
      const { userId } = req.params;

      const result = await prisma.userNotification.updateMany({
        where: {
          userId,
          read: false,
        },
        data: {
          read: true,
          readAt: new Date(),
        },
      });

      logger.info("All notifications marked as read", {
        userId: req.user?.id,
        targetUserId: userId,
        count: result.count,
      });

      res.json({
        message: `${result.count} notification(s) marked as read`,
        data: {
          updatedCount: result.count,
        },
      });
    } catch (error) {
      logger.error("Failed to mark all notifications as read", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to mark all notifications as read",
      });
    }
  },
);

/**
 * DELETE /notifications/:userId/:notificationId - Delete notification
 */
router.delete(
  "/:userId/:notificationId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    param("notificationId")
      .isUUID()
      .withMessage("Invalid notification ID format"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("DELETE", "notification"),
  async (req, res) => {
    try {
      const { userId, notificationId } = req.params;

      const notification = await prisma.userNotification.findFirst({
        where: {
          id: notificationId,
          userId,
        },
      });

      if (!notification) {
        return res.status(404).json({
          error: "Notification not found",
          message: "The requested notification does not exist",
        });
      }

      await prisma.userNotification.delete({
        where: { id: notificationId },
      });

      logger.info("Notification deleted", {
        userId: req.user?.id,
        targetUserId: userId,
        notificationId,
      });

      res.json({
        message: "Notification deleted successfully",
        data: {
          notificationId,
          deletedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error("Failed to delete notification", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
        notificationId: req.params.notificationId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to delete notification",
      });
    }
  },
);

/**
 * POST /notifications/bulk/:userId - Bulk actions on notifications
 */
router.post(
  "/bulk/:userId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    body("action")
      .isIn(["mark-read", "mark-unread", "delete"])
      .withMessage("Invalid bulk action"),
    body("notificationIds")
      .isArray({ min: 1, max: 100 })
      .withMessage("Notification IDs array is required (max 100)"),
    body("notificationIds.*")
      .isUUID()
      .withMessage("Each notification ID must be a valid UUID"),
    body("filter")
      .optional()
      .isObject()
      .withMessage("Filter must be an object"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("BULK_ACTION", "notifications"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const { action, notificationIds, filter } = req.body;

      let where: any = {
        userId,
        id: { in: notificationIds },
      };

      // Apply additional filters if provided
      if (filter) {
        if (filter.type) where.type = filter.type;
        if (filter.priority) where.priority = filter.priority;
        if (filter.read !== undefined) where.read = filter.read;
      }

      let result;
      switch (action) {
        case "mark-read":
          result = await prisma.userNotification.updateMany({
            where,
            data: {
              read: true,
              readAt: new Date(),
            },
          });
          break;

        case "mark-unread":
          result = await prisma.userNotification.updateMany({
            where,
            data: {
              read: false,
              readAt: null,
            },
          });
          break;

        case "delete":
          result = await prisma.userNotification.deleteMany({
            where,
          });
          break;

        default:
          return res.status(400).json({
            error: "Invalid action",
            message: "Unsupported bulk action",
          });
      }

      logger.info("Bulk notification action performed", {
        userId: req.user?.id,
        targetUserId: userId,
        action,
        count: result.count,
        notificationIds: notificationIds.length,
      });

      res.json({
        message: `Bulk ${action} completed successfully`,
        data: {
          action,
          affectedCount: result.count,
          requestedCount: notificationIds.length,
        },
      });
    } catch (error) {
      logger.error("Failed to perform bulk notification action", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
        action: req.body.action,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to perform bulk action",
      });
    }
  },
);

/**
 * GET /notifications/:userId/stats - Get notification statistics
 */
router.get(
  "/:userId/stats",
  requireAuth,
  [param("userId").isUUID().withMessage("Invalid user ID format")],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("VIEW", "notification_stats"),
  async (req, res) => {
    try {
      const { userId } = req.params;

      const [
        totalCount,
        unreadCount,
        typeDistribution,
        priorityDistribution,
        recentActivity,
      ] = await Promise.all([
        // Total notifications
        prisma.userNotification.count({
          where: { userId },
        }),

        // Unread notifications
        prisma.userNotification.count({
          where: { userId, read: false },
        }),

        // Distribution by type
        prisma.userNotification.groupBy({
          by: ["type"],
          where: { userId },
          _count: {
            type: true,
          },
        }),

        // Distribution by priority
        prisma.userNotification.groupBy({
          by: ["priority"],
          where: { userId },
          _count: {
            priority: true,
          },
        }),

        // Recent activity (last 7 days)
        prisma.userNotification.groupBy({
          by: ["createdAt"],
          where: {
            userId,
            createdAt: {
              gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
            },
          },
          _count: {
            createdAt: true,
          },
        }),
      ]);

      res.json({
        data: {
          summary: {
            total: totalCount,
            unread: unreadCount,
            read: totalCount - unreadCount,
            readPercentage:
              totalCount > 0
                ? (((totalCount - unreadCount) / totalCount) * 100).toFixed(2)
                : 0,
          },
          distribution: {
            byType: typeDistribution.map((item) => ({
              type: item.type,
              count: item._count.type,
            })),
            byPriority: priorityDistribution.map((item) => ({
              priority: item.priority,
              count: item._count.priority,
            })),
          },
          recentActivity: recentActivity.map((item) => ({
            date: item.createdAt,
            count: item._count.createdAt,
          })),
        },
      });
    } catch (error) {
      logger.error("Failed to get notification statistics", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve notification statistics",
      });
    }
  },
);

/**
 * DELETE /notifications/:userId/cleanup - Clean up old notifications
 */
router.delete(
  "/:userId/cleanup",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    query("olderThan")
      .optional()
      .isInt({ min: 1, max: 365 })
      .withMessage("olderThan must be between 1 and 365 days"),
    query("readOnly")
      .optional()
      .isBoolean()
      .withMessage("readOnly must be boolean"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("CLEANUP", "notifications"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const olderThan = parseInt(req.query.olderThan as string) || 30; // Default 30 days
      const readOnly = req.query.readOnly === "true";

      const cutoffDate = new Date(Date.now() - olderThan * 24 * 60 * 60 * 1000);

      const where: any = {
        userId,
        createdAt: {
          lt: cutoffDate,
        },
      };

      if (readOnly) {
        where.read = true;
      }

      const result = await prisma.userNotification.deleteMany({
        where,
      });

      logger.info("Notification cleanup performed", {
        userId: req.user?.id,
        targetUserId: userId,
        olderThan,
        readOnly,
        deletedCount: result.count,
      });

      res.json({
        message: `Cleanup completed: ${result.count} notification(s) deleted`,
        data: {
          deletedCount: result.count,
          olderThan,
          readOnly,
          cutoffDate: cutoffDate.toISOString(),
        },
      });
    } catch (error) {
      logger.error("Failed to cleanup notifications", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to cleanup notifications",
      });
    }
  },
);

export { router as notificationRoutes };
