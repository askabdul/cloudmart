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
import { passwordService } from "../utils/password";
import { logger } from "../utils/logger";
import { emailService } from "../utils/email";

const router = Router();

// Apply sanitization to all routes
router.use(sanitizeInput);

/**
 * GET /users - List users (Admin only)
 */
router.get(
  "/",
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
    query("search")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 100 })
      .withMessage("Search term too long"),
    query("role")
      .optional()
      .isIn(["USER", "ADMIN", "MODERATOR", "STAFF", "SUPER_ADMIN"])
      .withMessage("Invalid role"),
    query("isActive")
      .optional()
      .isBoolean()
      .withMessage("isActive must be boolean"),
    query("emailVerified")
      .optional()
      .isBoolean()
      .withMessage("emailVerified must be boolean"),
    query("sortBy")
      .optional()
      .isIn(["createdAt", "updatedAt", "email", "firstName", "lastName"])
      .withMessage("Invalid sort field"),
    query("sortOrder")
      .optional()
      .isIn(["asc", "desc"])
      .withMessage("Sort order must be asc or desc"),
  ],
  validationMiddleware,
  auditAction("LIST", "users"),
  async (req, res) => {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const search = req.query.search as string;
      const role = req.query.role as string;
      const isActive = req.query.isActive
        ? req.query.isActive === "true"
        : undefined;
      const emailVerified = req.query.emailVerified
        ? req.query.emailVerified === "true"
        : undefined;
      const sortBy = (req.query.sortBy as string) || "createdAt";
      const sortOrder = (req.query.sortOrder as "asc" | "desc") || "desc";

      const skip = (page - 1) * limit;

      // Build where clause
      const where: any = {};

      if (search) {
        where.OR = [
          { email: { contains: search, mode: "insensitive" } },
          { firstName: { contains: search, mode: "insensitive" } },
          { lastName: { contains: search, mode: "insensitive" } },
        ];
      }

      if (role) {
        where.role = role;
      }

      if (isActive !== undefined) {
        where.isActive = isActive;
      }

      if (emailVerified !== undefined) {
        where.emailVerified = emailVerified;
      }

      // Get users and total count
      const [users, total] = await Promise.all([
        prisma.user.findMany({
          where,
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            avatar: true,
            role: true,
            isActive: true,
            emailVerified: true,
            phoneVerified: true,
            twoFactorEnabled: true,
            lastLoginAt: true,
            loginAttempts: true,
            lockoutUntil: true,
            createdAt: true,
            updatedAt: true,
            profile: {
              select: {
                dateOfBirth: true,
                gender: true,
                company: true,
                location: true,
              },
            },
            _count: {
              select: {
                addresses: true,
                sessions: true,
              },
            },
          },
          skip,
          take: limit,
          orderBy: { [sortBy]: sortOrder },
        }),
        prisma.user.count({ where }),
      ]);

      const totalPages = Math.ceil(total / limit);

      res.json({
        data: users,
        meta: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
        filters: {
          search,
          role,
          isActive,
          emailVerified,
          sortBy,
          sortOrder,
        },
      });
    } catch (error) {
      logger.error("Failed to list users", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve users",
      });
    }
  },
);

/**
 * GET /users/:id - Get user by ID
 */
router.get(
  "/:id",
  requireAuth,
  [param("id").isUUID().withMessage("Invalid user ID format")],
  validationMiddleware,
  requireOwnership(),
  auditAction("VIEW", "user"),
  async (req, res) => {
    try {
      const { id } = req.params;

      const user = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          avatar: true,
          role: true,
          permissions: true,
          isActive: true,
          emailVerified: true,
          phoneVerified: true,
          twoFactorEnabled: true,
          lastLoginAt: true,
          lastLoginIp: true,
          loginAttempts: true,
          lockoutUntil: true,
          createdAt: true,
          updatedAt: true,
          profile: true,
          addresses: {
            orderBy: { createdAt: "desc" },
          },
          sessions: {
            where: { isActive: true },
            select: {
              id: true,
              deviceInfo: true,
              ipAddress: true,
              location: true,
              lastActivityAt: true,
              createdAt: true,
            },
            orderBy: { lastActivityAt: "desc" },
          },
          _count: {
            select: {
              addresses: true,
              sessions: true,
              notifications: true,
            },
          },
        },
      });

      if (!user) {
        return res.status(404).json({
          error: "User not found",
          message: "The requested user does not exist",
        });
      }

      res.json({ data: user });
    } catch (error) {
      logger.error("Failed to get user", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve user",
      });
    }
  },
);

/**
 * PUT /users/:id - Update user
 */
router.put(
  "/:id",
  requireAuth,
  [
    param("id").isUUID().withMessage("Invalid user ID format"),
    body("firstName")
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage("First name must be 1-50 characters"),
    body("lastName")
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage("Last name must be 1-50 characters"),
    body("phone")
      .optional()
      .isMobilePhone("any")
      .withMessage("Invalid phone number"),
    body("avatar").optional().isURL().withMessage("Avatar must be a valid URL"),
  ],
  validationMiddleware,
  requireOwnership(),
  auditAction("UPDATE", "user"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { firstName, lastName, phone, avatar } = req.body;

      // Check if user exists
      const existingUser = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          avatar: true,
        },
      });

      if (!existingUser) {
        return res.status(404).json({
          error: "User not found",
          message: "The requested user does not exist",
        });
      }

      // Update user
      const updatedUser = await prisma.user.update({
        where: { id },
        data: {
          ...(firstName && { firstName }),
          ...(lastName && { lastName }),
          ...(phone && { phone }),
          ...(avatar && { avatar }),
          updatedBy: req.user?.id,
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          avatar: true,
          updatedAt: true,
        },
      });

      logger.info("User updated successfully", {
        userId: req.user?.id,
        targetUserId: id,
        changes: { firstName, lastName, phone, avatar },
      });

      res.json({
        message: "User updated successfully",
        data: updatedUser,
      });
    } catch (error) {
      logger.error("Failed to update user", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to update user",
      });
    }
  },
);

/**
 * PATCH /users/:id/status - Update user status (Admin only)
 */
router.patch(
  "/:id/status",
  requireAdmin,
  [
    param("id").isUUID().withMessage("Invalid user ID format"),
    body("isActive").isBoolean().withMessage("isActive must be boolean"),
    body("reason")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 500 })
      .withMessage("Reason too long"),
  ],
  validationMiddleware,
  auditAction("UPDATE_STATUS", "user"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { isActive, reason } = req.body;

      // Prevent admin from deactivating themselves
      if (req.user?.id === id && !isActive) {
        return res.status(400).json({
          error: "Bad request",
          message: "You cannot deactivate your own account",
        });
      }

      const user = await prisma.user.update({
        where: { id },
        data: {
          isActive,
          updatedBy: req.user?.id,
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          isActive: true,
        },
      });

      // If deactivating, revoke all sessions
      if (!isActive) {
        await prisma.userSession.updateMany({
          where: { userId: id, isActive: true },
          data: { isActive: false },
        });
      }

      // Send notification email
      if (!isActive) {
        await emailService.sendAccountSuspendedEmail(user.email, {
          firstName: user.firstName,
          reason: reason || "Administrative action",
        });
      }

      logger.info("User status updated", {
        adminId: req.user?.id,
        targetUserId: id,
        isActive,
        reason,
      });

      res.json({
        message: `User ${isActive ? "activated" : "deactivated"} successfully`,
        data: user,
      });
    } catch (error) {
      logger.error("Failed to update user status", {
        error: error instanceof Error ? error.message : error,
        adminId: req.user?.id,
        targetUserId: req.params.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to update user status",
      });
    }
  },
);

/**
 * PATCH /users/:id/role - Update user role (Admin only)
 */
router.patch(
  "/:id/role",
  requireAdmin,
  [
    param("id").isUUID().withMessage("Invalid user ID format"),
    body("role")
      .isIn(["USER", "ADMIN", "MODERATOR", "STAFF", "SUPER_ADMIN"])
      .withMessage("Invalid role"),
    body("permissions")
      .optional()
      .isArray()
      .withMessage("Permissions must be an array"),
    body("permissions.*")
      .optional()
      .isString()
      .withMessage("Each permission must be a string"),
  ],
  validationMiddleware,
  auditAction("UPDATE_ROLE", "user"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { role, permissions = [] } = req.body;

      // Prevent admin from changing their own role to non-admin
      if (req.user?.id === id && !["ADMIN", "SUPER_ADMIN"].includes(role)) {
        return res.status(400).json({
          error: "Bad request",
          message: "You cannot remove admin privileges from your own account",
        });
      }

      const user = await prisma.user.update({
        where: { id },
        data: {
          role,
          permissions,
          updatedBy: req.user?.id,
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          permissions: true,
        },
      });

      logger.info("User role updated", {
        adminId: req.user?.id,
        targetUserId: id,
        newRole: role,
        permissions,
      });

      res.json({
        message: "User role updated successfully",
        data: user,
      });
    } catch (error) {
      logger.error("Failed to update user role", {
        error: error instanceof Error ? error.message : error,
        adminId: req.user?.id,
        targetUserId: req.params.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to update user role",
      });
    }
  },
);

/**
 * POST /users/:id/change-password - Change user password
 */
router.post(
  "/:id/change-password",
  requireAuth,
  userRateLimit(5, 15 * 60 * 1000), // 5 attempts per 15 minutes
  [
    param("id").isUUID().withMessage("Invalid user ID format"),
    body("currentPassword")
      .isString()
      .isLength({ min: 1 })
      .withMessage("Current password is required"),
    body("newPassword")
      .isString()
      .isLength({ min: 8, max: 128 })
      .withMessage("New password must be 8-128 characters"),
    body("confirmPassword").custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error("Passwords do not match");
      }
      return true;
    }),
  ],
  validationMiddleware,
  requireOwnership(),
  auditAction("CHANGE_PASSWORD", "user"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { currentPassword, newPassword } = req.body;

      // Get user with password
      const user = await prisma.user.findUnique({
        where: { id },
        select: { id: true, email: true, firstName: true, password: true },
      });

      if (!user) {
        return res.status(404).json({
          error: "User not found",
          message: "The requested user does not exist",
        });
      }

      // Verify current password
      const isCurrentPasswordValid = await passwordService.comparePassword(
        currentPassword,
        user.password,
      );
      if (!isCurrentPasswordValid) {
        return res.status(400).json({
          error: "Invalid password",
          message: "Current password is incorrect",
        });
      }

      // Check if new password is different
      const isSamePassword = await passwordService.comparePassword(
        newPassword,
        user.password,
      );
      if (isSamePassword) {
        return res.status(400).json({
          error: "Invalid password",
          message: "New password must be different from current password",
        });
      }

      // Hash new password
      const hashedPassword = await passwordService.hashPassword(newPassword);

      // Update password and save old one to history
      await prisma.$transaction([
        prisma.user.update({
          where: { id },
          data: {
            password: hashedPassword,
            updatedBy: req.user?.id,
          },
        }),
        prisma.passwordHistory.create({
          data: {
            userId: id,
            passwordHash: user.password,
          },
        }),
      ]);

      // Revoke all sessions except current one
      await prisma.userSession.updateMany({
        where: {
          userId: id,
          isActive: true,
          id: { not: req.user?.sessionId },
        },
        data: { isActive: false },
      });

      // Send notification email
      await emailService.sendPasswordChangedEmail(user.email, {
        firstName: user.firstName,
      });

      logger.info("Password changed successfully", {
        userId: req.user?.id,
        targetUserId: id,
      });

      res.json({
        message: "Password changed successfully",
        data: {
          id: user.id,
          email: user.email,
          sessionRevoked: true,
        },
      });
    } catch (error) {
      logger.error("Failed to change password", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to change password",
      });
    }
  },
);

/**
 * DELETE /users/:id/sessions - Revoke all user sessions
 */
router.delete(
  "/:id/sessions",
  requireAuth,
  [
    param("id").isUUID().withMessage("Invalid user ID format"),
    query("excludeCurrent")
      .optional()
      .isBoolean()
      .withMessage("excludeCurrent must be boolean"),
  ],
  validationMiddleware,
  requireOwnership(),
  auditAction("REVOKE_SESSIONS", "user"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const excludeCurrent = req.query.excludeCurrent === "true";

      const whereClause: any = {
        userId: id,
        isActive: true,
      };

      // Exclude current session if requested
      if (excludeCurrent && req.user?.sessionId) {
        whereClause.id = { not: req.user.sessionId };
      }

      const result = await prisma.userSession.updateMany({
        where: whereClause,
        data: { isActive: false },
      });

      logger.info("User sessions revoked", {
        userId: req.user?.id,
        targetUserId: id,
        sessionCount: result.count,
        excludeCurrent,
      });

      res.json({
        message: `${result.count} session(s) revoked successfully`,
        data: {
          revokedCount: result.count,
          excludedCurrent: excludeCurrent,
        },
      });
    } catch (error) {
      logger.error("Failed to revoke sessions", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to revoke sessions",
      });
    }
  },
);

/**
 * DELETE /users/:id - Delete user account (Admin only)
 */
router.delete(
  "/:id",
  requireAdmin,
  [
    param("id").isUUID().withMessage("Invalid user ID format"),
    body("reason")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 500 })
      .withMessage("Reason too long"),
    body("confirmEmail")
      .isEmail()
      .withMessage("Confirmation email is required"),
  ],
  validationMiddleware,
  auditAction("DELETE", "user"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { reason, confirmEmail } = req.body;

      // Prevent admin from deleting themselves
      if (req.user?.id === id) {
        return res.status(400).json({
          error: "Bad request",
          message: "You cannot delete your own account",
        });
      }

      // Get user to verify email
      const user = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
        },
      });

      if (!user) {
        return res.status(404).json({
          error: "User not found",
          message: "The requested user does not exist",
        });
      }

      // Verify confirmation email matches
      if (user.email !== confirmEmail) {
        return res.status(400).json({
          error: "Email mismatch",
          message: "Confirmation email does not match user email",
        });
      }

      // Soft delete by deactivating and anonymizing
      await prisma.user.update({
        where: { id },
        data: {
          isActive: false,
          email: `deleted_${id}@example.com`,
          firstName: "Deleted",
          lastName: "User",
          phone: null,
          avatar: null,
          updatedBy: req.user?.id,
        },
      });

      // Revoke all sessions
      await prisma.userSession.updateMany({
        where: { userId: id },
        data: { isActive: false },
      });

      // Send notification email to original email
      await emailService.sendAccountDeletedEmail(confirmEmail, {
        firstName: user.firstName,
        reason: reason || "Administrative action",
      });

      logger.info("User account deleted", {
        adminId: req.user?.id,
        targetUserId: id,
        targetEmail: confirmEmail,
        reason,
      });

      res.json({
        message: "User account deleted successfully",
        data: {
          id,
          email: confirmEmail,
          deletedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error("Failed to delete user", {
        error: error instanceof Error ? error.message : error,
        adminId: req.user?.id,
        targetUserId: req.params.id,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to delete user account",
      });
    }
  },
);

export { router as userRoutes };
