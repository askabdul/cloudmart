import winston from 'winston';
import { config } from '../config/config';

// Define custom log levels
const levels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4,
};

const colors = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'white',
};

winston.addColors(colors);

// Define log format
const logFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss:SSS',
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({
    timestamp,
    level,
    message,
    service = 'user-service',
    requestId,
    userId,
    correlationId,
    ...meta
  }) => {
    const logEntry = {
      timestamp,
      level,
      service,
      message,
      ...(requestId && { requestId }),
      ...(userId && { userId }),
      ...(correlationId && { correlationId }),
      ...meta,
    };

    return JSON.stringify(logEntry);
  })
);

// Define console format for development
const consoleFormat = winston.format.combine(
  winston.format.colorize({ all: true }),
  winston.format.timestamp({
    format: 'HH:mm:ss',
  }),
  winston.format.printf(({
    timestamp,
    level,
    message,
    service = 'user-service',
    requestId,
    userId,
    ...meta
  }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    const reqId = requestId ? ` [${requestId.substring(0, 8)}]` : '';
    const userStr = userId ? ` [user:${userId.substring(0, 8)}]` : '';

    return `${timestamp} [${service}]${reqId}${userStr} ${level}: ${message}${metaStr}`;
  })
);

// Create transports array
const transports: winston.transport[] = [];

// Console transport
if (config.logging.console.enabled) {
  transports.push(
    new winston.transports.Console({
      level: config.logging.level,
      format: config.env === 'development' ? consoleFormat : logFormat,
    })
  );
}

// File transport
if (config.logging.file?.enabled && config.logging.file?.filename) {
  transports.push(
    new winston.transports.File({
      filename: config.logging.file.filename,
      level: config.logging.level,
      format: logFormat,
      maxsize: config.logging.file.maxsize,
      maxFiles: config.logging.file.maxFiles,
      tailable: true,
    })
  );

  // Separate error log file
  transports.push(
    new winston.transports.File({
      filename: config.logging.file.filename.replace('.log', '-error.log'),
      level: 'error',
      format: logFormat,
      maxsize: config.logging.file.maxsize,
      maxFiles: config.logging.file.maxFiles,
      tailable: true,
    })
  );
}

// Create Winston logger instance
const logger = winston.createLogger({
  level: config.logging.level,
  levels,
  format: logFormat,
  defaultMeta: {
    service: config.serviceName,
    version: config.version,
    environment: config.env,
  },
  transports,
  exitOnError: false,
});

// Handle uncaught exceptions and unhandled rejections
if (config.env === 'production') {
  logger.exceptions.handle(
    new winston.transports.File({
      filename: 'exceptions.log',
      format: logFormat,
    })
  );

  logger.rejections.handle(
    new winston.transports.File({
      filename: 'rejections.log',
      format: logFormat,
    })
  );
}

// Create structured logger with context
const createContextLogger = (context: Record<string, any> = {}) => {
  return {
    error: (message: string, meta: Record<string, any> = {}) => {
      logger.error(message, { ...context, ...meta });
    },
    warn: (message: string, meta: Record<string, any> = {}) => {
      logger.warn(message, { ...context, ...meta });
    },
    info: (message: string, meta: Record<string, any> = {}) => {
      logger.info(message, { ...context, ...meta });
    },
    http: (message: string, meta: Record<string, any> = {}) => {
      logger.http(message, { ...context, ...meta });
    },
    debug: (message: string, meta: Record<string, any> = {}) => {
      logger.debug(message, { ...context, ...meta });
    },
  };
};

// Performance logger for timing operations
const performanceLogger = {
  time: (label: string, context: Record<string, any> = {}) => {
    const startTime = process.hrtime.bigint();
    const startMemory = process.memoryUsage();

    return {
      end: (message?: string, additionalMeta: Record<string, any> = {}) => {
        const endTime = process.hrtime.bigint();
        const endMemory = process.memoryUsage();
        const duration = Number(endTime - startTime) / 1000000; // Convert to milliseconds

        const memoryDiff = {
          rss: endMemory.rss - startMemory.rss,
          heapUsed: endMemory.heapUsed - startMemory.heapUsed,
          heapTotal: endMemory.heapTotal - startMemory.heapTotal,
          external: endMemory.external - startMemory.external,
        };

        logger.info(message || `${label} completed`, {
          ...context,
          ...additionalMeta,
          performance: {
            label,
            duration,
            memory: memoryDiff,
          },
        });

        return { duration, memory: memoryDiff };
      },
    };
  },
};

// Audit logger for security and compliance events
const auditLogger = {
  userAction: (
    userId: string,
    action: string,
    resource: string,
    details: Record<string, any> = {},
    ip?: string
  ) => {
    logger.info('User action audit', {
      audit: true,
      userId,
      action,
      resource,
      details,
      ip,
      category: 'user_action',
    });
  },

  securityEvent: (
    event: string,
    severity: 'low' | 'medium' | 'high' | 'critical',
    details: Record<string, any> = {},
    userId?: string,
    ip?: string
  ) => {
    const logLevel = severity === 'critical' ? 'error' : severity === 'high' ? 'warn' : 'info';

    logger[logLevel]('Security event', {
      audit: true,
      security: true,
      event,
      severity,
      details,
      userId,
      ip,
      category: 'security',
    });
  },

  dataAccess: (
    userId: string,
    resource: string,
    action: 'read' | 'write' | 'delete',
    recordCount?: number,
    ip?: string
  ) => {
    logger.info('Data access audit', {
      audit: true,
      userId,
      resource,
      action,
      recordCount,
      ip,
      category: 'data_access',
    });
  },

  authEvent: (
    event: 'login' | 'logout' | 'login_failed' | 'password_change' | 'account_locked',
    email: string,
    success: boolean,
    details: Record<string, any> = {},
    ip?: string
  ) => {
    const logLevel = success ? 'info' : 'warn';

    logger[logLevel]('Authentication event', {
      audit: true,
      auth: true,
      event,
      email,
      success,
      details,
      ip,
      category: 'authentication',
    });
  },

  systemEvent: (
    event: string,
    component: string,
    status: 'success' | 'failure' | 'warning',
    details: Record<string, any> = {}
  ) => {
    const logLevel = status === 'failure' ? 'error' : status === 'warning' ? 'warn' : 'info';

    logger[logLevel]('System event', {
      audit: true,
      system: true,
      event,
      component,
      status,
      details,
      category: 'system',
    });
  },
};

// Business metrics logger
const metricsLogger = {
  userRegistration: (userId: string, method: 'email' | 'social', provider?: string) => {
    logger.info('User registration metric', {
      metric: true,
      event: 'user_registered',
      userId,
      method,
      provider,
      category: 'business',
    });
  },

  userLogin: (userId: string, method: 'password' | 'social' | '2fa', provider?: string) => {
    logger.info('User login metric', {
      metric: true,
      event: 'user_login',
      userId,
      method,
      provider,
      category: 'business',
    });
  },

  profileUpdate: (userId: string, fields: string[]) => {
    logger.info('Profile update metric', {
      metric: true,
      event: 'profile_updated',
      userId,
      fields,
      category: 'business',
    });
  },

  passwordChange: (userId: string, forced: boolean = false) => {
    logger.info('Password change metric', {
      metric: true,
      event: 'password_changed',
      userId,
      forced,
      category: 'security',
    });
  },

  twoFactorEnabled: (userId: string) => {
    logger.info('Two-factor authentication enabled', {
      metric: true,
      event: '2fa_enabled',
      userId,
      category: 'security',
    });
  },

  accountDeactivated: (userId: string, reason: string) => {
    logger.info('Account deactivated metric', {
      metric: true,
      event: 'account_deactivated',
      userId,
      reason,
      category: 'business',
    });
  },
};

// Error logger with enhanced context
const errorLogger = {
  databaseError: (operation: string, error: Error, context: Record<string, any> = {}) => {
    logger.error('Database error', {
      error: {
        name: error.name,
        message: error.message,
        stack: error.stack,
      },
      operation,
      context,
      category: 'database',
    });
  },

  validationError: (field: string, value: any, rule: string, context: Record<string, any> = {}) => {
    logger.warn('Validation error', {
      field,
      value: typeof value === 'string' ? value.substring(0, 100) : value,
      rule,
      context,
      category: 'validation',
    });
  },

  externalServiceError: (service: string, error: Error, context: Record<string, any> = {}) => {
    logger.error('External service error', {
      error: {
        name: error.name,
        message: error.message,
        stack: error.stack,
      },
      service,
      context,
      category: 'external_service',
    });
  },

  businessRuleError: (rule: string, context: Record<string, any> = {}) => {
    logger.warn('Business rule violation', {
      rule,
      context,
      category: 'business_rule',
    });
  },
};

// HTTP request logger middleware
const httpLogger = (req: any, res: any, next: any) => {
  const start = Date.now();
  const requestId = req.headers['x-request-id'] || req.id;
  const userId = req.user?.id;

  // Log request start
  logger.http('HTTP request started', {
    requestId,
    userId,
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    contentLength: req.get('content-length'),
  });

  // Override res.end to log response
  const originalEnd = res.end;
  res.end = function(...args: any[]) {
    const duration = Date.now() - start;

    logger.http('HTTP request completed', {
      requestId,
      userId,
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

// Stream for Morgan HTTP logging
const morganStream = {
  write: (message: string) => {
    logger.http(message.trim());
  },
};

export {
  logger,
  createContextLogger,
  performanceLogger,
  auditLogger,
  metricsLogger,
  errorLogger,
  httpLogger,
  morganStream,
};

export default logger;
