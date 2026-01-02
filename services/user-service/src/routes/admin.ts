import { Router } from "express";
import { body, query, param } from "express-validator";
import { validationMiddleware, sanitizeInput } from "../middleware/validation";
import {
  requireAuth,
  requireAdmin,
  requireRole,
  auditAction,
  userRateLimit,
} from "../middleware/auth";
import { prisma } from "../utils/prisma";
import { logger } from "../utils/logger";
import { emailService } from "../utils/email";
import { passwordService } from "../utils/password";

const router = Router();

// Apply sanitization to all routes
router.use(sanitizeInput);

/**
 * GET /admin/dashboard - Get admin dashboard statistics
 */
router.get(
  "/dashboard",
  requireAdmin,
  auditAction("VIEW", "admin_dashboard"),
  async (req, res) => {
    try {
      const [
        totalUsers,
        activeUsers,
        newUsersToday,
        verifiedUsers,
        adminUsers,
        recentLogins,
        topCountries,
      ] = await Promise.all([
        // Total users count
        prisma.user.count(),

        // Active users (logged in within last 30 days)
        prisma.user.count({
          where: {
            isActive: true,
            lastLoginAt: {
              gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
            },
          },
        }),

        // New users today
        prisma.user.count({
          where: {
            createdAt: {
              gte: new Date(new Date().setHours(0, 0, 0, 0)),
            },
          },
        }),

        // Verified users
        prisma.user.count({
          where: { emailVerified: true },
        }),

        // Admin users
        prisma.user.count({
          where: {
            role: {
              in: ["ADMIN", "SUPER_ADMIN", "MODERATOR"],
            },
          },
        }),

        // Recent login attempts
        prisma.loginAttempt.findMany({
          take: 10,
          orderBy: { createdAt: "desc" },
          include: {
            _count: {
              select: { id: true },
            },
          },
        }),

        // Top countries by user count
        prisma.userProfile.groupBy({
          by: ["location"],
          _count: {
            location: true,
          },
          where: {
            location: {
              not: null,
            },
          },
          orderBy: {
            _count: {
              location: "desc",
            },
          },
          take: 5,
        }),
      ]);

      // Get user growth over last 7 days
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const dailyGrowth = await prisma.$queryRaw`
        SELECT
          DATE(created_at) as date,
          COUNT(*) as count
        FROM users
        WHERE created_at >= ${weekAgo}
        GROUP BY DATE(created_at)
        ORDER BY date ASC
      `;

      res.json({
        data: {
          stats: {
            totalUsers,
            activeUsers,
            newUsersToday,
            verifiedUsers,
            adminUsers,
            verificationRate:
              totalUsers > 0
                ? ((verifiedUsers / totalUsers) * 100).toFixed(2)
                : 0,
          },
          charts: {
            dailyGrowth,
            topCountries,
          },
          recentActivity: {
            logins: recentLogins,
          },
        },
      });
    } catch (error) {
      logger.error("Failed to get admin dashboard", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve dashboard data",
      });
    }
  },
);

/**
 * GET /admin/users/analytics - Get detailed user analytics
 */
router.get(
  "/users/analytics",
  requireAdmin,
  [
    query("period")
      .optional()
      .isIn(["7d", "30d", "90d", "1y"])
      .withMessage("Invalid period"),
    query("groupBy")
      .optional()
      .isIn(["day", "week", "month"])
      .withMessage("Invalid groupBy"),
  ],
  validationMiddleware,
  auditAction("VIEW", "user_analytics"),
  async (req, res) => {
    try {
      const period = (req.query.period as string) || "30d";
      const groupBy = (req.query.groupBy as string) || "day";

      // Calculate date range
      const periodMap = {
        "7d": 7,
        "30d": 30,
        "90d": 90,
        "1y": 365,
      };

      const days = periodMap[period as keyof typeof periodMap];
      const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      // User registrations over time
      const registrations = await prisma.user.groupBy({
        by: ["createdAt"],
        _count: {
          id: true,
        },
        where: {
          createdAt: {
            gte: startDate,
          },
        },
      });

      // User roles distribution
      const roleDistribution = await prisma.user.groupBy({
        by: ["role"],
        _count: {
          role: true,
        },
      });

      // Email verification stats
      const verificationStats = await prisma.user.groupBy({
        by: ["emailVerified"],
        _count: {
          emailVerified: true,
        },
      });

      // Login attempts by success/failure
      const loginStats = await prisma.loginAttempt.groupBy({
        by: ["success"],
        _count: {
          success: true,
        },
        where: {
          createdAt: {
            gte: startDate,
          },
        },
      });

      res.json({
        data: {
          period,
          groupBy,
          registrations,
          roleDistribution,
          verificationStats,
          loginStats,
        },
      });
    } catch (error) {
      logger.error("Failed to get user analytics", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve analytics",
      });
    }
  },
);

/**
 * POST /admin/users - Create user (Admin only)
 */
router.post(
  "/users",
  requireAdmin,
  userRateLimit(20, 60 * 1000), // 20 users per minute
  [
    body("email")
      .isEmail()
      .normalizeEmail()
      .withMessage("Valid email is required"),
    body("firstName")
      .isString()
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage("First name is required and must be 1-50 characters"),
    body("lastName")
      .isString()
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage("Last name is required and must be 1-50 characters"),
    body("password")
      .isString()
      .isLength({ min: 8, max: 128 })
      .withMessage("Password must be 8-128 characters"),
    body("role")
      .optional()
      .isIn(["USER", "ADMIN", "MODERATOR", "STAFF"])
      .withMessage("Invalid role"),
    body("permissions")
      .optional()
      .isArray()
      .withMessage("Permissions must be an array"),
    body("emailVerified")
      .optional()
      .isBoolean()
      .withMessage("Email verified must be boolean"),
    body("sendWelcomeEmail")
      .optional()
      .isBoolean()
      .withMessage("Send welcome email must be boolean"),
  ],
  validationMiddleware,
  auditAction("CREATE", "user"),
  async (req, res) => {
    try {
      const {
        email,
        firstName,
        lastName,
        password,
        role = "USER",
        permissions = [],
        emailVerified = false,
        sendWelcomeEmail = true,
      } = req.body;

      // Check if user already exists
      const existingUser = await prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });

      if (existingUser) {
        return res.status(409).json({
          error: "User already exists",
          message: "A user with this email already exists",
        });
      }

      // Hash password
      const hashedPassword = await passwordService.hashPassword(password);

      // Create user
      const user = await prisma.user.create({
        data: {
          email,
          firstName,
          lastName,
          password: hashedPassword,
          role,
          permissions,
          emailVerified,
          createdBy: req.user?.id,
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          permissions: true,
          emailVerified: true,
          isActive: true,
          createdAt: true,
        },
      });

      // Send welcome email if requested
      if (sendWelcomeEmail) {
        await emailService.sendWelcomeEmail(email, {
          firstName,
          tempPassword: password,
        });
      }

      logger.info("User created by admin", {
        adminId: req.user?.id,
        createdUserId: user.id,
        email,
        role,
      });

      res.status(201).json({
        message: "User created successfully",
        data: user,
      });
    } catch (error) {
      logger.error("Failed to create user", {
        error: error instanceof Error ? error.message : error,
        adminId: req.user?.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to create user",
      });
    }
  },
);

/**
 * POST /admin/users/bulk-actions - Perform bulk actions on users
 */
router.post(
  "/users/bulk-actions",
  requireAdmin,
  [
    body("action")
      .isIn(["activate", "deactivate", "delete", "verify-email", "send-email"])
      .withMessage("Invalid bulk action"),
    body("userIds")
      .isArray({ min: 1, max: 100 })
      .withMessage("User IDs array is required (max 100)"),
    body("userIds.*").isUUID().withMessage("Each user ID must be a valid UUID"),
    body("reason")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 500 })
      .withMessage("Reason too long"),
    body("emailTemplate")
      .optional()
      .isString()
      .withMessage("Email template must be a string"),
  ],
  validationMiddleware,
  auditAction("BULK_ACTION", "users"),
  async (req, res) => {
    try {
      const { action, userIds, reason, emailTemplate } = req.body;

      // Prevent admin from performing bulk actions on themselves
      if (userIds.includes(req.user?.id)) {
        return res.status(400).json({
          error: "Bad request",
          message: "You cannot perform bulk actions on your own account",
        });
      }

      let result;
      const processed = [];
      const failed = [];

      switch (action) {
        case "activate":
          result = await prisma.user.updateMany({
            where: {
              id: { in: userIds },
              id: { not: req.user?.id }, // Extra safety
            },
            data: {
              isActive: true,
              updatedBy: req.user?.id,
            },
          });
          break;

        case "deactivate":
          result = await prisma.user.updateMany({
            where: {
              id: { in: userIds },
              id: { not: req.user?.id },
            },
            data: {
              isActive: false,
              updatedBy: req.user?.id,
            },
          });
          // Revoke sessions for deactivated users
          await prisma.userSession.updateMany({
            where: { userId: { in: userIds } },
            data: { isActive: false },
          });
          break;

        case "verify-email":
          result = await prisma.user.updateMany({
            where: { id: { in: userIds } },
            data: {
              emailVerified: true,
              emailVerificationToken: null,
              emailVerificationExpires: null,
              updatedBy: req.user?.id,
            },
          });
          break;

        case "send-email":
          // Send custom email to selected users
          const users = await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, email: true, firstName: true },
          });

          for (const user of users) {
            try {
              await emailService.sendCustomEmail(user.email, {
                firstName: user.firstName,
                template: emailTemplate,
              });
              processed.push(user.id);
            } catch (error) {
              failed.push({
                userId: user.id,
                error: error instanceof Error ? error.message : "Unknown error",
              });
            }
          }
          break;

        case "delete":
          // Soft delete by anonymizing
          for (const userId of userIds) {
            try {
              await prisma.user.update({
                where: { id: userId },
                data: {
                  isActive: false,
                  email: `deleted_${userId}@example.com`,
                  firstName: "Deleted",
                  lastName: "User",
                  phone: null,
                  avatar: null,
                  updatedBy: req.user?.id,
                },
              });
              processed.push(userId);
            } catch (error) {
              failed.push({
                userId,
                error: error instanceof Error ? error.message : "Unknown error",
              });
            }
          }
          break;

        default:
          return res.status(400).json({
            error: "Invalid action",
            message: "Unsupported bulk action",
          });
      }

      logger.info("Bulk action performed", {
        adminId: req.user?.id,
        action,
        userCount: userIds.length,
        processed: processed.length,
        failed: failed.length,
        reason,
      });

      res.json({
        message: `Bulk ${action} completed`,
        data: {
          action,
          totalRequested: userIds.length,
          processed: processed.length,
          failed: failed.length,
          failures: failed,
          affectedRows: result?.count || processed.length,
        },
      });
    } catch (error) {
      logger.error("Failed to perform bulk action", {
        error: error instanceof Error ? error.message : error,
        adminId: req.user?.id,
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
 * GET /admin/audit-logs - Get audit logs
 */
router.get(
  "/audit-logs",
  requireAdmin,
  [
    query("page")
      .optional()
      .isInt({ min: 1 })
      .withMessage("Page must be a positive integer"),
    query("limit")
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage("Limit must be between 1 and 100"),
    query("userId")
      .optional()
      .isUUID()
      .withMessage("User ID must be a valid UUID"),
    query("action")
      .optional()
      .isString()
      .withMessage("Action must be a string"),
    query("resource")
      .optional()
      .isString()
      .withMessage("Resource must be a string"),
    query("severity")
      .optional()
      .isIn(["DEBUG", "INFO", "WARN", "ERROR", "CRITICAL"])
      .withMessage("Invalid severity level"),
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
  auditAction("VIEW", "audit_logs"),
  async (req, res) => {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;
      const { userId, action, resource, severity, startDate, endDate } =
        req.query;

      const skip = (page - 1) * limit;
      const where: any = {};

      if (userId) where.userId = userId;
      if (action)
        where.action = { contains: action as string, mode: "insensitive" };
      if (resource)
        where.resource = { contains: resource as string, mode: "insensitive" };
      if (severity) where.severity = severity;

      if (startDate || endDate) {
        where.createdAt = {};
        if (startDate) where.createdAt.gte = new Date(startDate as string);
        if (endDate) where.createdAt.lte = new Date(endDate as string);
      }

      const [logs, total] = await Promise.all([
        prisma.auditLog.findMany({
          where,
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
              },
            },
          },
          skip,
          take: limit,
          orderBy: { createdAt: "desc" },
        }),
        prisma.auditLog.count({ where }),
      ]);

      const totalPages = Math.ceil(total / limit);

      res.json({
        data: logs,
        meta: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
      });
    } catch (error) {
      logger.error("Failed to get audit logs", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve audit logs",
      });
    }
  },
);

/**
 * GET /admin/system-health - Get system health metrics
 */
router.get(
  "/system-health",
  requireRole("SUPER_ADMIN"),
  auditAction("VIEW", "system_health"),
  async (req, res) => {
    try {
      const [dbHealth, activeConnections, recentErrors, performanceMetrics] =
        await Promise.all([
          // Database health check
          prisma.$executeRaw`SELECT 1 as health`,

          // Active user sessions
          prisma.userSession.count({
            where: { isActive: true },
          }),

          // Recent error logs
          prisma.auditLog.count({
            where: {
              severity: { in: ["ERROR", "CRITICAL"] },
              createdAt: {
                gte: new Date(Date.now() - 24 * 60 * 60 * 1000), // Last 24 hours
              },
            },
          }),

          // Performance metrics (simplified)
          prisma.user.aggregate({
            _avg: {
              loginAttempts: true,
            },
            _max: {
              lastLoginAt: true,
            },
          }),
        ]);

      const health = {
        database: {
          status: dbHealth ? "healthy" : "unhealthy",
          connectionPool: "active",
        },
        application: {
          activeConnections,
          recentErrors,
          uptime: process.uptime(),
          memoryUsage: process.memoryUsage(),
        },
        performance: performanceMetrics,
        timestamp: new Date().toISOString(),
      };

      res.json({
        data: health,
      });
    } catch (error) {
      logger.error("Failed to get system health", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve system health",
        data: {
          database: { status: "unhealthy" },
          application: { status: "degraded" },
          timestamp: new Date().toISOString(),
        },
      });
    }
  },
);

/**
 * POST /admin/maintenance-mode - Toggle maintenance mode
 */
router.post(
  "/maintenance-mode",
  requireRole("SUPER_ADMIN"),
  [
    body("enabled").isBoolean().withMessage("Enabled must be boolean"),
    body("message")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 500 })
      .withMessage("Message must be less than 500 characters"),
    body("estimatedDuration")
      .optional()
      .isInt({ min: 1 })
      .withMessage("Estimated duration must be positive integer (minutes)"),
  ],
  validationMiddleware,
  auditAction("MAINTENANCE_MODE", "system"),
  async (req, res) => {
    try {
      const { enabled, message, estimatedDuration } = req.body;

      // In a real application, you would store this in Redis or a config table
      // For now, we'll just log it and return success
      logger.info("Maintenance mode toggled", {
        adminId: req.user?.id,
        enabled,
        message,
        estimatedDuration,
      });

      res.json({
        message: `Maintenance mode ${enabled ? "enabled" : "disabled"}`,
        data: {
          enabled,
          message,
          estimatedDuration,
          setAt: new Date().toISOString(),
          setBy: req.user?.id,
        },
      });
    } catch (error) {
      logger.error("Failed to toggle maintenance mode", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to toggle maintenance mode",
      });
    }
  },
);

/**
 * GET /admin/reports/users - Generate user reports
 */
router.get(
  "/reports/users",
  requireAdmin,
  [
    query("format")
      .optional()
      .isIn(["json", "csv"])
      .withMessage("Format must be json or csv"),
    query("period")
      .optional()
      .isIn(["7d", "30d", "90d", "1y", "all"])
      .withMessage("Invalid period"),
    query("includeInactive")
      .optional()
      .isBoolean()
      .withMessage("Include inactive must be boolean"),
  ],
  validationMiddleware,
  auditAction("GENERATE_REPORT", "users"),
  async (req, res) => {
    try {
      const format = (req.query.format as string) || "json";
      const period = (req.query.period as string) || "30d";
      const includeInactive = req.query.includeInactive === "true";

      let startDate: Date | undefined;
      if (period !== "all") {
        const periodMap = { "7d": 7, "30d": 30, "90d": 90, "1y": 365 };
        const days = periodMap[period as keyof typeof periodMap];
        startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      }

      const where: any = {};
      if (startDate) where.createdAt = { gte: startDate };
      if (!includeInactive) where.isActive = true;

      const users = await prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true,
          emailVerified: true,
          lastLoginAt: true,
          createdAt: true,
          profile: {
            select: {
              location: true,
              company: true,
            },
          },
          _count: {
            select: {
              addresses: true,
              sessions: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      if (format === "csv") {
        // Generate CSV format
        const csvHeader =
          "ID,Email,First Name,Last Name,Role,Active,Verified,Last Login,Created At,Location,Company,Addresses,Sessions\n";
        const csvRows = users
          .map((user) =>
            [
              user.id,
              user.email,
              user.firstName,
              user.lastName,
              user.role,
              user.isActive,
              user.emailVerified,
              user.lastLoginAt?.toISOString() || "",
              user.createdAt.toISOString(),
              user.profile?.location || "",
              user.profile?.company || "",
              user._count.addresses,
              user._count.sessions,
            ].join(","),
          )
          .join("\n");

        res.setHeader("Content-Type", "text/csv");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="users-report-${new Date().toISOString().split("T")[0]}.csv"`,
        );
        res.send(csvHeader + csvRows);
      } else {
        res.json({
          data: users,
          meta: {
            period,
            includeInactive,
            count: users.length,
            generatedAt: new Date().toISOString(),
            generatedBy: req.user?.id,
          },
        });
      }

      logger.info("User report generated", {
        adminId: req.user?.id,
        format,
        period,
        includeInactive,
        userCount: users.length,
      });
    } catch (error) {
      logger.error("Failed to generate user report", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to generate user report",
      });
    }
  },
);

export { router as adminRoutes };
