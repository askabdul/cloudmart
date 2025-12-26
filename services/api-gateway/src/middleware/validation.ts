import { Request, Response, NextFunction } from 'express';
import { body, param, query, validationResult, ValidationChain } from 'express-validator';
import { logger } from '../utils/logger';

/**
 * Validation middleware that checks for validation errors
 * and returns them in a consistent format
 */
export const validationMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    logger.warn('Validation failed', {
      errors: errors.array(),
      path: req.path,
      method: req.method,
      requestId: req.headers['x-request-id'],
    });

    res.status(400).json({
      error: 'Validation failed',
      message: 'The request contains invalid data',
      code: 'VALIDATION_ERROR',
      details: errors.array().map(error => ({
        field: error.param,
        message: error.msg,
        value: error.value,
        location: error.location,
      })),
      timestamp: new Date().toISOString(),
    });
    return;
  }

  next();
};

/**
 * Common validation chains for reuse across services
 */
export const commonValidations = {
  // User ID validation
  userId: param('userId')
    .isUUID(4)
    .withMessage('User ID must be a valid UUID'),

  // Email validation
  email: body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Must be a valid email address'),

  // Password validation
  password: body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage('Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'),

  // Product ID validation
  productId: param('productId')
    .isMongoId()
    .withMessage('Product ID must be a valid MongoDB ObjectId'),

  // Order ID validation
  orderId: param('orderId')
    .isUUID(4)
    .withMessage('Order ID must be a valid UUID'),

  // Payment ID validation
  paymentId: param('paymentId')
    .isUUID(4)
    .withMessage('Payment ID must be a valid UUID'),

  // Pagination validation
  page: query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),

  limit: query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),

  // Sort validation
  sort: query('sort')
    .optional()
    .matches(/^[a-zA-Z_]+:(asc|desc)$/)
    .withMessage('Sort must be in format "field:asc" or "field:desc"'),

  // Search query validation
  search: query('search')
    .optional()
    .isLength({ min: 1, max: 100 })
    .trim()
    .withMessage('Search query must be between 1 and 100 characters'),

  // Price validation
  price: body('price')
    .isFloat({ min: 0 })
    .withMessage('Price must be a positive number'),

  // Quantity validation
  quantity: body('quantity')
    .isInt({ min: 1 })
    .withMessage('Quantity must be a positive integer'),

  // Category validation
  category: body('category')
    .optional()
    .isLength({ min: 1, max: 50 })
    .trim()
    .withMessage('Category must be between 1 and 50 characters'),

  // Status validation for orders
  orderStatus: body('status')
    .optional()
    .isIn(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'])
    .withMessage('Invalid order status'),

  // Phone number validation
  phone: body('phone')
    .optional()
    .matches(/^[\+]?[1-9][\d]{0,15}$/)
    .withMessage('Phone number must be a valid international format'),

  // Address validation
  address: body('address')
    .optional()
    .isObject()
    .withMessage('Address must be an object'),

  'address.street': body('address.street')
    .optional()
    .isLength({ min: 1, max: 100 })
    .trim()
    .withMessage('Street address must be between 1 and 100 characters'),

  'address.city': body('address.city')
    .optional()
    .isLength({ min: 1, max: 50 })
    .trim()
    .withMessage('City must be between 1 and 50 characters'),

  'address.state': body('address.state')
    .optional()
    .isLength({ min: 1, max: 50 })
    .trim()
    .withMessage('State must be between 1 and 50 characters'),

  'address.postalCode': body('address.postalCode')
    .optional()
    .matches(/^[A-Za-z0-9\s-]{3,10}$/)
    .withMessage('Postal code must be between 3 and 10 characters'),

  'address.country': body('address.country')
    .optional()
    .isLength({ min: 2, max: 2 })
    .isAlpha()
    .withMessage('Country must be a valid 2-letter country code'),
};

/**
 * Validation chains for specific endpoints
 */
export const validationChains = {
  // Authentication endpoints
  register: [
    body('firstName')
      .isLength({ min: 1, max: 50 })
      .trim()
      .withMessage('First name must be between 1 and 50 characters'),
    body('lastName')
      .isLength({ min: 1, max: 50 })
      .trim()
      .withMessage('Last name must be between 1 and 50 characters'),
    commonValidations.email,
    commonValidations.password,
    commonValidations.phone,
  ],

  login: [
    commonValidations.email,
    body('password')
      .notEmpty()
      .withMessage('Password is required'),
  ],

  // User profile endpoints
  updateProfile: [
    body('firstName')
      .optional()
      .isLength({ min: 1, max: 50 })
      .trim()
      .withMessage('First name must be between 1 and 50 characters'),
    body('lastName')
      .optional()
      .isLength({ min: 1, max: 50 })
      .trim()
      .withMessage('Last name must be between 1 and 50 characters'),
    commonValidations.phone,
    commonValidations.address,
    commonValidations['address.street'],
    commonValidations['address.city'],
    commonValidations['address.state'],
    commonValidations['address.postalCode'],
    commonValidations['address.country'],
  ],

  // Product endpoints
  createProduct: [
    body('name')
      .isLength({ min: 1, max: 100 })
      .trim()
      .withMessage('Product name must be between 1 and 100 characters'),
    body('description')
      .optional()
      .isLength({ min: 1, max: 1000 })
      .trim()
      .withMessage('Description must be between 1 and 1000 characters'),
    commonValidations.price,
    commonValidations.category,
    body('images')
      .optional()
      .isArray({ max: 10 })
      .withMessage('Images must be an array with maximum 10 items'),
    body('tags')
      .optional()
      .isArray()
      .withMessage('Tags must be an array'),
  ],

  updateProduct: [
    commonValidations.productId,
    body('name')
      .optional()
      .isLength({ min: 1, max: 100 })
      .trim()
      .withMessage('Product name must be between 1 and 100 characters'),
    body('description')
      .optional()
      .isLength({ min: 1, max: 1000 })
      .trim()
      .withMessage('Description must be between 1 and 1000 characters'),
    body('price')
      .optional()
      .isFloat({ min: 0 })
      .withMessage('Price must be a positive number'),
  ],

  // Order endpoints
  createOrder: [
    body('items')
      .isArray({ min: 1 })
      .withMessage('Order must contain at least one item'),
    body('items.*.productId')
      .isMongoId()
      .withMessage('Product ID must be valid'),
    body('items.*.quantity')
      .isInt({ min: 1 })
      .withMessage('Quantity must be a positive integer'),
    body('shippingAddress')
      .isObject()
      .withMessage('Shipping address is required'),
    body('shippingAddress.street')
      .isLength({ min: 1, max: 100 })
      .trim()
      .withMessage('Street address is required'),
    body('shippingAddress.city')
      .isLength({ min: 1, max: 50 })
      .trim()
      .withMessage('City is required'),
    body('shippingAddress.postalCode')
      .matches(/^[A-Za-z0-9\s-]{3,10}$/)
      .withMessage('Valid postal code is required'),
    body('shippingAddress.country')
      .isLength({ min: 2, max: 2 })
      .isAlpha()
      .withMessage('Country must be a valid 2-letter code'),
  ],

  updateOrderStatus: [
    commonValidations.orderId,
    commonValidations.orderStatus,
    body('trackingNumber')
      .optional()
      .isLength({ min: 1, max: 50 })
      .withMessage('Tracking number must be between 1 and 50 characters'),
  ],

  // Payment endpoints
  processPayment: [
    body('orderId')
      .isUUID(4)
      .withMessage('Order ID must be a valid UUID'),
    body('amount')
      .isFloat({ min: 0.01 })
      .withMessage('Amount must be greater than 0'),
    body('currency')
      .isLength({ min: 3, max: 3 })
      .isAlpha()
      .withMessage('Currency must be a valid 3-letter code'),
    body('paymentMethod')
      .isIn(['card', 'paypal', 'bank_transfer', 'crypto'])
      .withMessage('Invalid payment method'),
    body('paymentDetails')
      .isObject()
      .withMessage('Payment details are required'),
  ],

  // Inventory endpoints
  updateInventory: [
    commonValidations.productId,
    body('quantity')
      .isInt()
      .withMessage('Quantity must be an integer'),
    body('operation')
      .isIn(['add', 'subtract', 'set'])
      .withMessage('Operation must be add, subtract, or set'),
    body('reason')
      .optional()
      .isLength({ min: 1, max: 200 })
      .trim()
      .withMessage('Reason must be between 1 and 200 characters'),
  ],

  // Search and filter validations
  searchProducts: [
    commonValidations.search,
    commonValidations.page,
    commonValidations.limit,
    commonValidations.sort,
    query('category')
      .optional()
      .isLength({ min: 1, max: 50 })
      .trim()
      .withMessage('Category filter must be between 1 and 50 characters'),
    query('minPrice')
      .optional()
      .isFloat({ min: 0 })
      .withMessage('Minimum price must be a positive number'),
    query('maxPrice')
      .optional()
      .isFloat({ min: 0 })
      .withMessage('Maximum price must be a positive number'),
    query('inStock')
      .optional()
      .isBoolean()
      .withMessage('inStock must be a boolean value'),
  ],

  // Notification endpoints
  sendNotification: [
    body('userId')
      .optional()
      .isUUID(4)
      .withMessage('User ID must be a valid UUID'),
    body('type')
      .isIn(['email', 'sms', 'push', 'in_app'])
      .withMessage('Invalid notification type'),
    body('subject')
      .isLength({ min: 1, max: 100 })
      .trim()
      .withMessage('Subject must be between 1 and 100 characters'),
    body('message')
      .isLength({ min: 1, max: 1000 })
      .trim()
      .withMessage('Message must be between 1 and 1000 characters'),
    body('priority')
      .optional()
      .isIn(['low', 'normal', 'high', 'urgent'])
      .withMessage('Invalid priority level'),
  ],
};

/**
 * Create a validation middleware that combines validation chains with error handling
 */
export const createValidation = (chains: ValidationChain[]) => {
  return [...chains, validationMiddleware];
};

/**
 * Sanitize input data by removing potentially dangerous characters
 */
export const sanitizeInput = (req: Request, res: Response, next: NextFunction): void => {
  const sanitizeObject = (obj: any): any => {
    if (typeof obj === 'string') {
      return obj.trim();
    }

    if (Array.isArray(obj)) {
      return obj.map(sanitizeObject);
    }

    if (obj && typeof obj === 'object') {
      const sanitized: any = {};
      for (const [key, value] of Object.entries(obj)) {
        // Skip prototype pollution attempts
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
          continue;
        }
        sanitized[key] = sanitizeObject(value);
      }
      return sanitized;
    }

    return obj;
  };

  if (req.body) {
    req.body = sanitizeObject(req.body);
  }

  if (req.query) {
    req.query = sanitizeObject(req.query);
  }

  next();
};

/**
 * File upload validation middleware
 */
export const validateFileUpload = (
  allowedMimeTypes: string[] = ['image/jpeg', 'image/png', 'image/gif'],
  maxSize: number = 5 * 1024 * 1024 // 5MB
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.files || (Array.isArray(req.files) && req.files.length === 0)) {
      next();
      return;
    }

    const files = Array.isArray(req.files) ? req.files : [req.files];

    for (const file of files) {
      if (!allowedMimeTypes.includes(file.mimetype)) {
        res.status(400).json({
          error: 'Invalid file type',
          message: `File type ${file.mimetype} is not allowed`,
          allowedTypes: allowedMimeTypes,
          code: 'INVALID_FILE_TYPE',
        });
        return;
      }

      if (file.size > maxSize) {
        res.status(400).json({
          error: 'File too large',
          message: `File size exceeds maximum allowed size of ${maxSize} bytes`,
          code: 'FILE_TOO_LARGE',
        });
        return;
      }
    }

    next();
  };
};
