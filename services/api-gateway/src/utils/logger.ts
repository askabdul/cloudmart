import winston from 'winston';
import { config } from '../config/config';

// Define log format
const logFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss',
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, service = 'api-gateway', requestId, userId, ...meta }) => {
    const logEntry = {
      timestamp,
      level,
      service,
      message,
      ...(requestId && { requestId }),
      ...(userId && { userId }),
      ...meta,
    };

    return JSON.stringify(logEntry);
  })
);

// Define console format for development
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({
    format: 'HH:mm:ss',
  }),
  winston.format.printf(({ timestamp, level, message, service = 'api-gateway', requestId, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    const reqId = requestId ? ` [${requestId.substring(0, 8)}]` : '';
    return `${timestamp} [${service}]${reqId} ${level}: ${message}${metaStr}`;
  })
);

// Create Winston logger instance
const logger = winston.createLogger({
  level: config.logging.level,
  format: config.env === 'development' ? consoleFormat : logFormat,
  defaultMeta: {
    service: 'api-gateway',
  },
  transports: [
    // Console transport
    new winston.transports.Console({
      format: config.env === 'development' ? consoleFormat : logFormat,
    }),
  ],
});

// Add file transport if filename is provided
if (config.logging.filename) {
  logger.add(new winston.transports.File({
    filename: config.logging.filename,
    format: logFormat,
  }));

  // Add error file transport
  logger.add(new winston.transports.File({
    filename: config.logging.filename.replace('.log', '-error.log'),
    level: 'error',
    format: logFormat,
  }));
}

// Add structured logging methods
const createStructuredLogger = (defaultMeta: Record<string, any> = {}) => {
  return {
    info: (message: string, meta: Record<string, any> = {}) => {
      logger.info(message, { ...defaultMeta, ...meta });
    },
    error: (message: string, error?: Error | Record<string, any>, meta: Record<string, any> = {}) => {
      if (error instanceof Error) {
        logger.error(message, {
          ...defaultMeta,
          ...meta,
          error: {
            name: error.name,
            message: error.message,
            stack: error.stack,
          },
        });
      } else {
        logger.error(message, { ...defaultMeta, ...meta, ...error });
      }
    },
    warn: (message: string, meta: Record<string, any> = {}) => {
      logger.warn(message, { ...defaultMeta, ...meta });
    },
    debug: (message: string, meta: Record<string, any> = {}) => {
      logger.debug(message, { ...defaultMeta, ...meta });
    },
  };
};

// Request logger middleware
const requestLogger = (req: any, res: any, next: any) => {
  const startTime = Date.now();
  const requestId = req.headers['x-request-id'];
  const userId = req.user?.userId;

  // Create request-specific logger
  req.logger = createStructuredLogger({ requestId, userId });

  // Log request start
  req.logger.info('Request started', {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
  });

  // Override res.end to log response
  const originalEnd = res.end;
  res.end = function(...args: any[]) {
    const duration = Date.now() - startTime;

    req.logger.info('Request completed', {
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      duration,
      contentLength: res.get('content-length'),
    });

    originalEnd.apply(this, args);
  };

  next();
};

// Performance logger
const performanceLogger = {
  time: (label: string, meta: Record<string, any> = {}) => {
    const startTime = process.hrtime();
    return {
      end: (message?: string) => {
        const [seconds, nanoseconds] = process.hrtime(startTime);
        const duration = seconds * 1000 + nanoseconds / 1000000; // Convert to milliseconds

        logger.info(message || `${label} completed`, {
          ...meta,
          performance: {
            label,
            duration,
          },
        });
      },
    };
  },
};

// Audit logger for security events
const auditLogger = {
  loginAttempt: (email: string, success: boolean, ip: string, userAgent: string) => {
    logger.info('Login attempt', {
      audit: true,
      event: 'login_attempt',
      email,
      success,
      ip,
      userAgent,
    });
  },

  loginSuccess: (userId: string, email: string, ip: string, userAgent: string) => {
    logger.info('Login successful', {
      audit: true,
      event: 'login_success',
      userId,
      email,
      ip,
      userAgent,
    });
  },

  loginFailure: (email: string, reason: string, ip: string, userAgent: string) => {
    logger.warn('Login failed', {
      audit: true,
      event: 'login_failure',
      email,
      reason,
      ip,
      userAgent,
    });
  },

  logout: (userId: string, ip: string) => {
    logger.info('User logout', {
      audit: true,
      event: 'logout',
      userId,
      ip,
    });
  },

  accessDenied: (userId: string, resource: string, action: string, ip: string) => {
    logger.warn('Access denied', {
      audit: true,
      event: 'access_denied',
      userId,
      resource,
      action,
      ip,
    });
  },

  sensitiveAction: (userId: string, action: string, resource: string, ip: string) => {
    logger.info('Sensitive action performed', {
      audit: true,
      event: 'sensitive_action',
      userId,
      action,
      resource,
      ip,
    });
  },
};

// Business metrics logger
const metricsLogger = {
  orderCreated: (orderId: string, userId: string, amount: number, items: number) => {
    logger.info('Order created', {
      metric: true,
      event: 'order_created',
      orderId,
      userId,
      amount,
      items,
    });
  },

  paymentProcessed: (paymentId: string, orderId: string, amount: number, method: string, success: boolean) => {
    logger.info('Payment processed', {
      metric: true,
      event: 'payment_processed',
      paymentId,
      orderId,
      amount,
      method,
      success,
    });
  },

  inventoryUpdated: (productId: string, change: number, newQuantity: number) => {
    logger.info('Inventory updated', {
      metric: true,
      event: 'inventory_updated',
      productId,
      change,
      newQuantity,
    });
  },

  userRegistered: (userId: string, email: string) => {
    logger.info('User registered', {
      metric: true,
      event: 'user_registered',
      userId,
      email,
    });
  },
};

export {
  logger,
  createStructuredLogger,
  requestLogger,
  performanceLogger,
  auditLogger,
  metricsLogger,
};
