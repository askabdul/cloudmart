import { Router } from "express";
import { body, query, param } from "express-validator";
import { validationMiddleware, sanitizeInput } from "../middleware/validation";
import {
  requireAuth,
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
 * GET /profile/:userId - Get user profile
 */
router.get(
  "/:userId",
  requireAuth,
  [param("userId").isUUID().withMessage("Invalid user ID format")],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("VIEW", "profile"),
  async (req, res) => {
    try {
      const { userId } = req.params;

      const profile = await prisma.userProfile.findUnique({
        where: { userId },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              avatar: true,
            },
          },
        },
      });

      if (!profile) {
        return res.status(404).json({
          error: "Profile not found",
          message: "User profile does not exist",
        });
      }

      res.json({
        data: profile,
      });
    } catch (error) {
      logger.error("Failed to get profile", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve profile",
      });
    }
  },
);

/**
 * POST /profile/:userId - Create user profile
 */
router.post(
  "/:userId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    body("dateOfBirth")
      .optional()
      .isISO8601()
      .withMessage("Date of birth must be a valid date")
      .custom((value) => {
        const date = new Date(value);
        const now = new Date();
        const age = now.getFullYear() - date.getFullYear();
        if (age < 13 || age > 120) {
          throw new Error("Age must be between 13 and 120 years");
        }
        return true;
      }),
    body("gender")
      .optional()
      .isIn(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"])
      .withMessage("Invalid gender value"),
    body("bio")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 500 })
      .withMessage("Bio must be less than 500 characters"),
    body("website")
      .optional()
      .isURL()
      .withMessage("Website must be a valid URL"),
    body("company")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 100 })
      .withMessage("Company name must be less than 100 characters"),
    body("location")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 100 })
      .withMessage("Location must be less than 100 characters"),
    body("timezone")
      .optional()
      .isString()
      .withMessage("Timezone must be a valid string"),
    body("language")
      .optional()
      .isString()
      .isLength({ min: 2, max: 5 })
      .withMessage("Language must be a valid language code"),
    body("currency")
      .optional()
      .isString()
      .isLength({ min: 3, max: 3 })
      .withMessage("Currency must be a valid 3-letter currency code"),
    body("socialLinks")
      .optional()
      .isObject()
      .withMessage("Social links must be an object"),
    body("socialLinks.twitter")
      .optional()
      .isURL()
      .withMessage("Twitter URL must be valid"),
    body("socialLinks.linkedin")
      .optional()
      .isURL()
      .withMessage("LinkedIn URL must be valid"),
    body("socialLinks.github")
      .optional()
      .isURL()
      .withMessage("GitHub URL must be valid"),
    body("marketingEmails")
      .optional()
      .isBoolean()
      .withMessage("Marketing emails preference must be boolean"),
    body("productUpdates")
      .optional()
      .isBoolean()
      .withMessage("Product updates preference must be boolean"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("CREATE", "profile"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const {
        dateOfBirth,
        gender,
        bio,
        website,
        company,
        location,
        timezone,
        language,
        currency,
        socialLinks,
        marketingEmails,
        productUpdates,
      } = req.body;

      // Check if user exists
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });

      if (!user) {
        return res.status(404).json({
          error: "User not found",
          message: "The specified user does not exist",
        });
      }

      // Check if profile already exists
      const existingProfile = await prisma.userProfile.findUnique({
        where: { userId },
      });

      if (existingProfile) {
        return res.status(409).json({
          error: "Profile already exists",
          message: "User profile already exists. Use PUT to update.",
        });
      }

      // Create profile
      const profile = await prisma.userProfile.create({
        data: {
          userId,
          ...(dateOfBirth && { dateOfBirth: new Date(dateOfBirth) }),
          ...(gender && { gender }),
          ...(bio && { bio }),
          ...(website && { website }),
          ...(company && { company }),
          ...(location && { location }),
          ...(timezone && { timezone }),
          ...(language && { language }),
          ...(currency && { currency }),
          ...(socialLinks && { socialLinks }),
          ...(marketingEmails !== undefined && { marketingEmails }),
          ...(productUpdates !== undefined && { productUpdates }),
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              avatar: true,
            },
          },
        },
      });

      logger.info("Profile created successfully", {
        userId: req.user?.id,
        targetUserId: userId,
      });

      res.status(201).json({
        message: "Profile created successfully",
        data: profile,
      });
    } catch (error) {
      logger.error("Failed to create profile", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to create profile",
      });
    }
  },
);

/**
 * PUT /profile/:userId - Update user profile
 */
router.put(
  "/:userId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    body("dateOfBirth")
      .optional()
      .isISO8601()
      .withMessage("Date of birth must be a valid date")
      .custom((value) => {
        if (value) {
          const date = new Date(value);
          const now = new Date();
          const age = now.getFullYear() - date.getFullYear();
          if (age < 13 || age > 120) {
            throw new Error("Age must be between 13 and 120 years");
          }
        }
        return true;
      }),
    body("gender")
      .optional()
      .isIn(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"])
      .withMessage("Invalid gender value"),
    body("bio")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 500 })
      .withMessage("Bio must be less than 500 characters"),
    body("website")
      .optional()
      .custom((value) => {
        if (value === null || value === "") return true;
        if (typeof value === "string") {
          const urlPattern = /^https?:\/\/.+/;
          if (!urlPattern.test(value)) {
            throw new Error("Website must be a valid URL");
          }
        }
        return true;
      }),
    body("company")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 100 })
      .withMessage("Company name must be less than 100 characters"),
    body("location")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 100 })
      .withMessage("Location must be less than 100 characters"),
    body("timezone")
      .optional()
      .isString()
      .withMessage("Timezone must be a valid string"),
    body("language")
      .optional()
      .isString()
      .isLength({ min: 2, max: 5 })
      .withMessage("Language must be a valid language code"),
    body("currency")
      .optional()
      .isString()
      .isLength({ min: 3, max: 3 })
      .withMessage("Currency must be a valid 3-letter currency code"),
    body("socialLinks")
      .optional()
      .isObject()
      .withMessage("Social links must be an object"),
    body("marketingEmails")
      .optional()
      .isBoolean()
      .withMessage("Marketing emails preference must be boolean"),
    body("productUpdates")
      .optional()
      .isBoolean()
      .withMessage("Product updates preference must be boolean"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("UPDATE", "profile"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const {
        dateOfBirth,
        gender,
        bio,
        website,
        company,
        location,
        timezone,
        language,
        currency,
        socialLinks,
        marketingEmails,
        productUpdates,
      } = req.body;

      // Check if profile exists
      const existingProfile = await prisma.userProfile.findUnique({
        where: { userId },
      });

      if (!existingProfile) {
        return res.status(404).json({
          error: "Profile not found",
          message: "User profile does not exist. Use POST to create.",
        });
      }

      // Update profile
      const profile = await prisma.userProfile.update({
        where: { userId },
        data: {
          ...(dateOfBirth !== undefined && {
            dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
          }),
          ...(gender !== undefined && { gender }),
          ...(bio !== undefined && { bio }),
          ...(website !== undefined && { website }),
          ...(company !== undefined && { company }),
          ...(location !== undefined && { location }),
          ...(timezone !== undefined && { timezone }),
          ...(language !== undefined && { language }),
          ...(currency !== undefined && { currency }),
          ...(socialLinks !== undefined && { socialLinks }),
          ...(marketingEmails !== undefined && { marketingEmails }),
          ...(productUpdates !== undefined && { productUpdates }),
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              avatar: true,
            },
          },
        },
      });

      logger.info("Profile updated successfully", {
        userId: req.user?.id,
        targetUserId: userId,
      });

      res.json({
        message: "Profile updated successfully",
        data: profile,
      });
    } catch (error) {
      logger.error("Failed to update profile", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to update profile",
      });
    }
  },
);

/**
 * PATCH /profile/:userId/preferences - Update user preferences
 */
router.patch(
  "/:userId/preferences",
  requireAuth,
  userRateLimit(10, 60 * 1000), // 10 requests per minute
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    body("notifications")
      .optional()
      .isObject()
      .withMessage("Notifications preferences must be an object"),
    body("privacy")
      .optional()
      .isObject()
      .withMessage("Privacy preferences must be an object"),
    body("theme")
      .optional()
      .isIn(["light", "dark", "auto"])
      .withMessage("Theme must be light, dark, or auto"),
    body("language")
      .optional()
      .isString()
      .isLength({ min: 2, max: 5 })
      .withMessage("Language must be a valid language code"),
    body("currency")
      .optional()
      .isString()
      .isLength({ min: 3, max: 3 })
      .withMessage("Currency must be a valid 3-letter currency code"),
    body("timezone")
      .optional()
      .isString()
      .withMessage("Timezone must be a valid string"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("UPDATE_PREFERENCES", "profile"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const { notifications, privacy, theme, language, currency, timezone } =
        req.body;

      // Check if profile exists, create if not
      let profile = await prisma.userProfile.findUnique({
        where: { userId },
      });

      if (!profile) {
        // Check if user exists
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true },
        });

        if (!user) {
          return res.status(404).json({
            error: "User not found",
            message: "The specified user does not exist",
          });
        }

        // Create basic profile
        profile = await prisma.userProfile.create({
          data: { userId },
        });
      }

      // Update preferences
      const updatedProfile = await prisma.userProfile.update({
        where: { userId },
        data: {
          ...(notifications !== undefined && { notifications }),
          ...(privacy !== undefined && { privacy }),
          ...(theme !== undefined && { theme }),
          ...(language !== undefined && { language }),
          ...(currency !== undefined && { currency }),
          ...(timezone !== undefined && { timezone }),
        },
        select: {
          notifications: true,
          privacy: true,
          theme: true,
          language: true,
          currency: true,
          timezone: true,
          updatedAt: true,
        },
      });

      logger.info("Profile preferences updated", {
        userId: req.user?.id,
        targetUserId: userId,
      });

      res.json({
        message: "Preferences updated successfully",
        data: updatedProfile,
      });
    } catch (error) {
      logger.error("Failed to update preferences", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to update preferences",
      });
    }
  },
);

/**
 * PATCH /profile/:userId/privacy - Update privacy settings
 */
router.patch(
  "/:userId/privacy",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    body("showEmail")
      .optional()
      .isBoolean()
      .withMessage("Show email must be boolean"),
    body("showPhone")
      .optional()
      .isBoolean()
      .withMessage("Show phone must be boolean"),
    body("showDateOfBirth")
      .optional()
      .isBoolean()
      .withMessage("Show date of birth must be boolean"),
    body("showLocation")
      .optional()
      .isBoolean()
      .withMessage("Show location must be boolean"),
    body("allowSearchByEmail")
      .optional()
      .isBoolean()
      .withMessage("Allow search by email must be boolean"),
    body("allowFriendRequests")
      .optional()
      .isBoolean()
      .withMessage("Allow friend requests must be boolean"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("UPDATE_PRIVACY", "profile"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const privacySettings = req.body;

      // Get existing profile or create if not exists
      let profile = await prisma.userProfile.findUnique({
        where: { userId },
        select: { privacy: true },
      });

      if (!profile) {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true },
        });

        if (!user) {
          return res.status(404).json({
            error: "User not found",
            message: "The specified user does not exist",
          });
        }

        profile = await prisma.userProfile.create({
          data: { userId },
          select: { privacy: true },
        });
      }

      // Merge with existing privacy settings
      const currentPrivacy = (profile.privacy as any) || {};
      const updatedPrivacy = { ...currentPrivacy, ...privacySettings };

      const updatedProfile = await prisma.userProfile.update({
        where: { userId },
        data: { privacy: updatedPrivacy },
        select: {
          privacy: true,
          updatedAt: true,
        },
      });

      logger.info("Privacy settings updated", {
        userId: req.user?.id,
        targetUserId: userId,
      });

      res.json({
        message: "Privacy settings updated successfully",
        data: updatedProfile,
      });
    } catch (error) {
      logger.error("Failed to update privacy settings", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to update privacy settings",
      });
    }
  },
);

/**
 * DELETE /profile/:userId - Delete user profile
 */
router.delete(
  "/:userId",
  requireAuth,
  [param("userId").isUUID().withMessage("Invalid user ID format")],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("DELETE", "profile"),
  async (req, res) => {
    try {
      const { userId } = req.params;

      const profile = await prisma.userProfile.findUnique({
        where: { userId },
        select: { id: true },
      });

      if (!profile) {
        return res.status(404).json({
          error: "Profile not found",
          message: "User profile does not exist",
        });
      }

      await prisma.userProfile.delete({
        where: { userId },
      });

      logger.info("Profile deleted successfully", {
        userId: req.user?.id,
        targetUserId: userId,
      });

      res.json({
        message: "Profile deleted successfully",
        data: {
          userId,
          deletedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error("Failed to delete profile", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to delete profile",
      });
    }
  },
);

export { router as profileRoutes };
