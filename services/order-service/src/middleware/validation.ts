import { Request, Response, NextFunction } from "express";
import Joi from "joi";
import { ValidationError } from "./errorHandler";

export interface RequestValidation {
  body?: Joi.Schema;
  query?: Joi.Schema;
  params?: Joi.Schema;
}

export const validateRequest = (schema: RequestValidation) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      // Validate request body
      if (schema.body) {
        const { error, value } = schema.body.validate(req.body, {
          abortEarly: false,
          stripUnknown: true,
        });

        if (error) {
          const messages = error.details.map((detail) => detail.message);
          throw new ValidationError(
            `Body validation failed: ${messages.join(", ")}`,
          );
        }

        req.body = value;
      }

      // Validate query parameters
      if (schema.query) {
        const { error, value } = schema.query.validate(req.query, {
          abortEarly: false,
          stripUnknown: true,
        });

        if (error) {
          const messages = error.details.map((detail) => detail.message);
          throw new ValidationError(
            `Query validation failed: ${messages.join(", ")}`,
          );
        }

        req.query = value;
      }

      // Validate URL parameters
      if (schema.params) {
        const { error, value } = schema.params.validate(req.params, {
          abortEarly: false,
          stripUnknown: true,
        });

        if (error) {
          const messages = error.details.map((detail) => detail.message);
          throw new ValidationError(
            `Parameters validation failed: ${messages.join(", ")}`,
          );
        }

        req.params = value;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

// Common validation schemas
export const commonSchemas = {
  id: Joi.string().uuid().required(),
  pagination: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
  }),
  dateRange: Joi.object({
    startDate: Joi.date().iso(),
    endDate: Joi.date().iso().min(Joi.ref("startDate")),
  }),
};

// Order-specific validation schemas
export const orderSchemas = {
  createOrder: Joi.object({
    userId: Joi.string().uuid().required(),
    items: Joi.array()
      .items(
        Joi.object({
          productId: Joi.string().required(),
          quantity: Joi.number().integer().min(1).required(),
          price: Joi.number().positive().required(),
          productName: Joi.string().required(),
          productSku: Joi.string().required(),
        }),
      )
      .min(1)
      .required(),
    shippingAddress: Joi.object({
      firstName: Joi.string().min(1).max(50).required(),
      lastName: Joi.string().min(1).max(50).required(),
      company: Joi.string().max(100).allow(""),
      street: Joi.string().min(1).max(200).required(),
      city: Joi.string().min(1).max(100).required(),
      state: Joi.string().min(1).max(100).required(),
      postalCode: Joi.string().min(1).max(20).required(),
      country: Joi.string().min(2).max(2).required(),
      phone: Joi.string().max(20).allow(""),
    }).required(),
    billingAddress: Joi.object({
      firstName: Joi.string().min(1).max(50).required(),
      lastName: Joi.string().min(1).max(50).required(),
      company: Joi.string().max(100).allow(""),
      street: Joi.string().min(1).max(200).required(),
      city: Joi.string().min(1).max(100).required(),
      state: Joi.string().min(1).max(100).required(),
      postalCode: Joi.string().min(1).max(20).required(),
      country: Joi.string().min(2).max(2).required(),
      phone: Joi.string().max(20).allow(""),
    }),
    notes: Joi.string().max(500).allow(""),
    couponCode: Joi.string().max(50).allow(""),
  }),

  updateOrderStatus: Joi.object({
    status: Joi.string()
      .valid(
        "pending",
        "confirmed",
        "processing",
        "shipped",
        "delivered",
        "cancelled",
        "refunded",
      )
      .required(),
    notes: Joi.string().max(500).allow(""),
  }),

  getOrders: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    status: Joi.string().valid(
      "pending",
      "confirmed",
      "processing",
      "shipped",
      "delivered",
      "cancelled",
      "refunded",
    ),
    userId: Joi.string().uuid(),
    startDate: Joi.date().iso(),
    endDate: Joi.date().iso().min(Joi.ref("startDate")),
    minTotal: Joi.number().positive(),
    maxTotal: Joi.number().positive().min(Joi.ref("minTotal")),
  }),

  orderParams: Joi.object({
    id: Joi.string().uuid().required(),
  }),

  userOrdersParams: Joi.object({
    userId: Joi.string().uuid().required(),
  }),

  updateTracking: Joi.object({
    trackingNumber: Joi.string().min(1).max(100).required(),
    carrier: Joi.string().min(1).max(50).required(),
    estimatedDelivery: Joi.date().iso().min("now"),
  }),
};

// Validation helpers
export const validateUUID = (value: string): boolean => {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
};

export const validateEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

export const validatePhone = (phone: string): boolean => {
  const phoneRegex = /^\+?[\d\s\-\(\)]{10,}$/;
  return phoneRegex.test(phone);
};

export const validatePostalCode = (
  postalCode: string,
  country: string,
): boolean => {
  const patterns: { [key: string]: RegExp } = {
    US: /^\d{5}(-\d{4})?$/,
    CA: /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/,
    GB: /^[A-Za-z]{1,2}\d[A-Za-z\d]?\s?\d[A-Za-z]{2}$/,
    DE: /^\d{5}$/,
    FR: /^\d{5}$/,
  };

  const pattern = patterns[country.toUpperCase()];
  return pattern ? pattern.test(postalCode) : true; // Default to true for unknown countries
};

// Custom validation middleware for specific use cases
export const validateOrderOwnership = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const { userId } = req.params;
  const requestUserId = (req as any).user?.id;

  if (!requestUserId) {
    throw new ValidationError("User not authenticated");
  }

  if (userId !== requestUserId) {
    throw new ValidationError(
      "Access denied: Cannot access other user's orders",
    );
  }

  next();
};

export const validateOrderItems = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const { items } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    throw new ValidationError("Order must contain at least one item");
  }

  // Validate each item
  for (const item of items) {
    if (!item.productId || !item.quantity || !item.price) {
      throw new ValidationError(
        "Each order item must have productId, quantity, and price",
      );
    }

    if (item.quantity <= 0) {
      throw new ValidationError("Item quantity must be greater than 0");
    }

    if (item.price <= 0) {
      throw new ValidationError("Item price must be greater than 0");
    }
  }

  next();
};

export const validateAddress = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const { shippingAddress, billingAddress } = req.body;

  const validateAddressObject = (address: any, type: string): void => {
    if (!address) {
      throw new ValidationError(`${type} address is required`);
    }

    const required = [
      "firstName",
      "lastName",
      "street",
      "city",
      "state",
      "postalCode",
      "country",
    ];

    for (const field of required) {
      if (!address[field] || address[field].trim() === "") {
        throw new ValidationError(`${type} address ${field} is required`);
      }
    }

    // Validate postal code format if country is recognized
    if (address.country && address.postalCode) {
      if (!validatePostalCode(address.postalCode, address.country)) {
        throw new ValidationError(
          `Invalid postal code format for ${address.country}`,
        );
      }
    }
  };

  validateAddressObject(shippingAddress, "Shipping");

  // Billing address is optional, but if provided, must be valid
  if (billingAddress) {
    validateAddressObject(billingAddress, "Billing");
  }

  next();
};
