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
 * GET /addresses/:userId - Get user addresses
 */
router.get(
  "/:userId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    query("type")
      .optional()
      .isIn(["SHIPPING", "BILLING", "BOTH"])
      .withMessage("Invalid address type"),
    query("isDefault")
      .optional()
      .isBoolean()
      .withMessage("isDefault must be boolean"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("VIEW", "addresses"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const { type, isDefault } = req.query;

      const where: any = { userId };

      if (type) {
        where.type = type;
      }

      if (isDefault !== undefined) {
        where.isDefault = isDefault === "true";
      }

      const addresses = await prisma.address.findMany({
        where,
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      });

      res.json({
        data: addresses,
        meta: {
          count: addresses.length,
        },
      });
    } catch (error) {
      logger.error("Failed to get addresses", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve addresses",
      });
    }
  },
);

/**
 * GET /addresses/:userId/:addressId - Get specific address
 */
router.get(
  "/:userId/:addressId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    param("addressId").isUUID().withMessage("Invalid address ID format"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("VIEW", "address"),
  async (req, res) => {
    try {
      const { userId, addressId } = req.params;

      const address = await prisma.address.findFirst({
        where: {
          id: addressId,
          userId,
        },
      });

      if (!address) {
        return res.status(404).json({
          error: "Address not found",
          message: "The requested address does not exist",
        });
      }

      res.json({
        data: address,
      });
    } catch (error) {
      logger.error("Failed to get address", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
        addressId: req.params.addressId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to retrieve address",
      });
    }
  },
);

/**
 * POST /addresses/:userId - Create new address
 */
router.post(
  "/:userId",
  requireAuth,
  userRateLimit(10, 60 * 1000), // 10 addresses per minute
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    body("type")
      .optional()
      .isIn(["SHIPPING", "BILLING", "BOTH"])
      .withMessage("Address type must be SHIPPING, BILLING, or BOTH"),
    body("label")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 50 })
      .withMessage("Label must be less than 50 characters"),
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
    body("company")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 100 })
      .withMessage("Company name must be less than 100 characters"),
    body("street")
      .isString()
      .trim()
      .isLength({ min: 1, max: 200 })
      .withMessage("Street address is required and must be 1-200 characters"),
    body("street2")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 200 })
      .withMessage("Street address line 2 must be less than 200 characters"),
    body("city")
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage("City is required and must be 1-100 characters"),
    body("state")
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage("State is required and must be 1-100 characters"),
    body("postalCode")
      .isString()
      .trim()
      .matches(/^[A-Za-z0-9\s\-]{3,20}$/)
      .withMessage("Invalid postal code format"),
    body("country")
      .optional()
      .isString()
      .isLength({ min: 2, max: 2 })
      .withMessage("Country must be a valid 2-letter country code"),
    body("phone")
      .optional()
      .isMobilePhone("any")
      .withMessage("Invalid phone number"),
    body("isDefault")
      .optional()
      .isBoolean()
      .withMessage("isDefault must be boolean"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("CREATE", "address"),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const {
        type = "SHIPPING",
        label,
        firstName,
        lastName,
        company,
        street,
        street2,
        city,
        state,
        postalCode,
        country = "US",
        phone,
        isDefault = false,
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

      // Check address limit (max 10 addresses per user)
      const addressCount = await prisma.address.count({
        where: { userId },
      });

      if (addressCount >= 10) {
        return res.status(400).json({
          error: "Address limit exceeded",
          message: "Maximum 10 addresses allowed per user",
        });
      }

      // If setting as default, unset other defaults of the same type
      if (isDefault) {
        await prisma.address.updateMany({
          where: {
            userId,
            type: {
              in: type === "BOTH" ? ["SHIPPING", "BILLING", "BOTH"] : [type],
            },
          },
          data: { isDefault: false },
        });
      }

      const address = await prisma.address.create({
        data: {
          userId,
          type,
          label,
          firstName,
          lastName,
          company,
          street,
          street2,
          city,
          state,
          postalCode,
          country,
          phone,
          isDefault,
        },
      });

      logger.info("Address created successfully", {
        userId: req.user?.id,
        targetUserId: userId,
        addressId: address.id,
      });

      res.status(201).json({
        message: "Address created successfully",
        data: address,
      });
    } catch (error) {
      logger.error("Failed to create address", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to create address",
      });
    }
  },
);

/**
 * PUT /addresses/:userId/:addressId - Update address
 */
router.put(
  "/:userId/:addressId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    param("addressId").isUUID().withMessage("Invalid address ID format"),
    body("type")
      .optional()
      .isIn(["SHIPPING", "BILLING", "BOTH"])
      .withMessage("Address type must be SHIPPING, BILLING, or BOTH"),
    body("label")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 50 })
      .withMessage("Label must be less than 50 characters"),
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
    body("company")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 100 })
      .withMessage("Company name must be less than 100 characters"),
    body("street")
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 200 })
      .withMessage("Street address must be 1-200 characters"),
    body("street2")
      .optional()
      .isString()
      .trim()
      .isLength({ max: 200 })
      .withMessage("Street address line 2 must be less than 200 characters"),
    body("city")
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage("City must be 1-100 characters"),
    body("state")
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage("State must be 1-100 characters"),
    body("postalCode")
      .optional()
      .isString()
      .trim()
      .matches(/^[A-Za-z0-9\s\-]{3,20}$/)
      .withMessage("Invalid postal code format"),
    body("country")
      .optional()
      .isString()
      .isLength({ min: 2, max: 2 })
      .withMessage("Country must be a valid 2-letter country code"),
    body("phone")
      .optional()
      .custom((value) => {
        if (value === null || value === "") return true;
        if (typeof value === "string" && value.match(/^\+?[1-9]\d{1,14}$/)) {
          return true;
        }
        throw new Error("Invalid phone number");
      }),
    body("isDefault")
      .optional()
      .isBoolean()
      .withMessage("isDefault must be boolean"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("UPDATE", "address"),
  async (req, res) => {
    try {
      const { userId, addressId } = req.params;
      const updateData = req.body;

      // Check if address exists and belongs to user
      const existingAddress = await prisma.address.findFirst({
        where: {
          id: addressId,
          userId,
        },
      });

      if (!existingAddress) {
        return res.status(404).json({
          error: "Address not found",
          message: "The requested address does not exist",
        });
      }

      // If setting as default, unset other defaults of the same type
      if (updateData.isDefault) {
        const addressType = updateData.type || existingAddress.type;
        await prisma.address.updateMany({
          where: {
            userId,
            id: { not: addressId },
            type: {
              in:
                addressType === "BOTH"
                  ? ["SHIPPING", "BILLING", "BOTH"]
                  : [addressType],
            },
          },
          data: { isDefault: false },
        });
      }

      const address = await prisma.address.update({
        where: { id: addressId },
        data: updateData,
      });

      logger.info("Address updated successfully", {
        userId: req.user?.id,
        targetUserId: userId,
        addressId,
      });

      res.json({
        message: "Address updated successfully",
        data: address,
      });
    } catch (error) {
      logger.error("Failed to update address", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
        addressId: req.params.addressId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to update address",
      });
    }
  },
);

/**
 * PATCH /addresses/:userId/:addressId/default - Set address as default
 */
router.patch(
  "/:userId/:addressId/default",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    param("addressId").isUUID().withMessage("Invalid address ID format"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("SET_DEFAULT", "address"),
  async (req, res) => {
    try {
      const { userId, addressId } = req.params;

      // Check if address exists and belongs to user
      const address = await prisma.address.findFirst({
        where: {
          id: addressId,
          userId,
        },
        select: {
          id: true,
          type: true,
          isDefault: true,
        },
      });

      if (!address) {
        return res.status(404).json({
          error: "Address not found",
          message: "The requested address does not exist",
        });
      }

      if (address.isDefault) {
        return res.json({
          message: "Address is already set as default",
          data: address,
        });
      }

      // Unset other defaults of the same type
      await prisma.address.updateMany({
        where: {
          userId,
          id: { not: addressId },
          type: {
            in:
              address.type === "BOTH"
                ? ["SHIPPING", "BILLING", "BOTH"]
                : [address.type],
          },
        },
        data: { isDefault: false },
      });

      // Set current address as default
      const updatedAddress = await prisma.address.update({
        where: { id: addressId },
        data: { isDefault: true },
      });

      logger.info("Default address set", {
        userId: req.user?.id,
        targetUserId: userId,
        addressId,
      });

      res.json({
        message: "Address set as default successfully",
        data: updatedAddress,
      });
    } catch (error) {
      logger.error("Failed to set default address", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
        addressId: req.params.addressId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to set default address",
      });
    }
  },
);

/**
 * PATCH /addresses/:userId/:addressId/validate - Validate address
 */
router.patch(
  "/:userId/:addressId/validate",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    param("addressId").isUUID().withMessage("Invalid address ID format"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("VALIDATE", "address"),
  async (req, res) => {
    try {
      const { userId, addressId } = req.params;

      // Check if address exists and belongs to user
      const address = await prisma.address.findFirst({
        where: {
          id: addressId,
          userId,
        },
      });

      if (!address) {
        return res.status(404).json({
          error: "Address not found",
          message: "The requested address does not exist",
        });
      }

      // Here you would integrate with an address validation service
      // For now, we'll mark it as validated
      const validatedAddress = await prisma.address.update({
        where: { id: addressId },
        data: {
          isValidated: true,
          validatedAt: new Date(),
        },
      });

      logger.info("Address validated", {
        userId: req.user?.id,
        targetUserId: userId,
        addressId,
      });

      res.json({
        message: "Address validated successfully",
        data: validatedAddress,
      });
    } catch (error) {
      logger.error("Failed to validate address", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
        addressId: req.params.addressId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to validate address",
      });
    }
  },
);

/**
 * DELETE /addresses/:userId/:addressId - Delete address
 */
router.delete(
  "/:userId/:addressId",
  requireAuth,
  [
    param("userId").isUUID().withMessage("Invalid user ID format"),
    param("addressId").isUUID().withMessage("Invalid address ID format"),
  ],
  validationMiddleware,
  requireOwnership("userId"),
  auditAction("DELETE", "address"),
  async (req, res) => {
    try {
      const { userId, addressId } = req.params;

      // Check if address exists and belongs to user
      const address = await prisma.address.findFirst({
        where: {
          id: addressId,
          userId,
        },
        select: {
          id: true,
          type: true,
          isDefault: true,
        },
      });

      if (!address) {
        return res.status(404).json({
          error: "Address not found",
          message: "The requested address does not exist",
        });
      }

      // Delete the address
      await prisma.address.delete({
        where: { id: addressId },
      });

      // If this was the default address, set another address as default
      if (address.isDefault) {
        const nextAddress = await prisma.address.findFirst({
          where: {
            userId,
            type: {
              in:
                address.type === "BOTH"
                  ? ["SHIPPING", "BILLING", "BOTH"]
                  : [address.type],
            },
          },
          orderBy: { createdAt: "desc" },
        });

        if (nextAddress) {
          await prisma.address.update({
            where: { id: nextAddress.id },
            data: { isDefault: true },
          });
        }
      }

      logger.info("Address deleted successfully", {
        userId: req.user?.id,
        targetUserId: userId,
        addressId,
      });

      res.json({
        message: "Address deleted successfully",
        data: {
          addressId,
          deletedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error("Failed to delete address", {
        error: error instanceof Error ? error.message : error,
        userId: req.user?.id,
        targetUserId: req.params.userId,
        addressId: req.params.addressId,
      });
      res.status(500).json({
        error: "Internal server error",
        message: "Failed to delete address",
      });
    }
  },
);

export { router as addressRoutes };
