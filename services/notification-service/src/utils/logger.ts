import * as winston from 'winston';
import config from '../config/config';

// Define log levels
const logLevels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4,
};

// Define log colors
const logColors = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'white',
};

// Tell winston about our colors
winston.addColors(logColors);

// Create the logger
const logger = winston.createLogger({
  level: config.server.logLevel,
  levels: logLevels,
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss:ms' }),
    winston.format.errors({ stack: true }),
    winston.format.colorize({ all: true }),
    winston.format.printf((info) => {
      const { timestamp, level, message, ...meta } = info;

      let logMessage = `${timestamp} [${level}]: ${message}`;

      // Add metadata if present
      if (Object.keys(meta).length > 0) {
        logMessage += ` ${JSON.stringify(meta, null, 2)}`;
      }

      return logMessage;
    })
  ),
  defaultMeta: {
    service: 'notification-service',
    version: process.env.npm_package_version || '1.0.0'
  },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    }),
  ],
});

// Add file transport for production
if (config.server.environment === 'production') {
  logger.add(new winston.transports.File({
    filename: 'logs/error.log',
    level: 'error',
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.json()
    )
  }));

  logger.add(new winston.transports.File({
    filename: 'logs/combined.log',
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.json()
    )
  }));
}

// Create specialized loggers for different contexts
export const notificationLogger = {
  sent: (notificationId: string, type: string, recipient: string, metadata?: any) => {
    logger.info('Notification sent', {
      notificationId,
      type,
      recipient,
      event: 'notification_sent',
      ...metadata
    });
  },

  failed: (notificationId: string, type: string, recipient: string, error: string, metadata?: any) => {
    logger.error('Notification failed', {
      notificationId,
      type,
      recipient,
      error,
      event: 'notification_failed',
      ...metadata
    });
  },

  queued: (notificationId: string, type: string, queue: string, metadata?: any) => {
    logger.info('Notification queued', {
      notificationId,
      type,
      queue,
      event: 'notification_queued',
      ...metadata
    });
  },

  processed: (notificationId: string, type: string, processingTime: number, metadata?: any) => {
    logger.info('Notification processed', {
      notificationId,
      type,
      processingTime,
      event: 'notification_processed',
      ...metadata
    });
  },

  retry: (notificationId: string, type: string, attempt: number, maxRetries: number) => {
    logger.warn('Notification retry', {
      notificationId,
      type,
      attempt,
      maxRetries,
      event: 'notification_retry'
    });
  },

  delivered: (notificationId: string, type: string, deliveryTime: number, metadata?: any) => {
    logger.info('Notification delivered', {
      notificationId,
      type,
      deliveryTime,
      event: 'notification_delivered',
      ...metadata
    });
  }
};

export const queueLogger = {
  connected: (queueName: string) => {
    logger.info('Queue connected', {
      queue: queueName,
      event: 'queue_connected'
    });
  },

  disconnected: (queueName: string, reason?: string) => {
    logger.warn('Queue disconnected', {
      queue: queueName,
      reason,
      event: 'queue_disconnected'
    });
  },

  error: (queueName: string, error: string) => {
    logger.error('Queue error', {
      queue: queueName,
      error,
      event: 'queue_error'
    });
  },

  messageReceived: (queueName: string, messageId: string, messageSize: number) => {
    logger.debug('Queue message received', {
      queue: queueName,
      messageId,
      messageSize,
      event: 'queue_message_received'
    });
  },

  messageProcessed: (queueName: string, messageId: string, processingTime: number, success: boolean) => {
    logger.info('Queue message processed', {
      queue: queueName,
      messageId,
      processingTime,
      success,
      event: 'queue_message_processed'
    });
  }
};

export const providerLogger = {
  request: (provider: string, type: string, endpoint: string, metadata?: any) => {
    logger.debug('Provider request', {
      provider,
      type,
      endpoint,
      event: 'provider_request',
      ...metadata
    });
  },

  response: (provider: string, type: string, statusCode: number, responseTime: number, metadata?: any) => {
    logger.debug('Provider response', {
      provider,
      type,
      statusCode,
      responseTime,
      event: 'provider_response',
      ...metadata
    });
  },

  error: (provider: string, type: string, error: string, retryable: boolean, metadata?: any) => {
    logger.error('Provider error', {
      provider,
      type,
      error,
      retryable,
      event: 'provider_error',
      ...metadata
    });
  },

  rateLimit: (provider: string, type: string, resetTime?: Date) => {
    logger.warn('Provider rate limit', {
      provider,
      type,
      resetTime,
      event: 'provider_rate_limit'
    });
  }
};

export const securityLogger = {
  authSuccess: (userId: string, method: string, ip: string) => {
    logger.info('Authentication successful', {
      userId,
      method,
      ip,
      event: 'auth_success'
    });
  },

  authFailure: (identifier: string, method: string, ip: string, reason: string) => {
    logger.warn('Authentication failed', {
      identifier,
      method,
      ip,
      reason,
      event: 'auth_failure'
    });
  },

  rateLimitExceeded: (ip: string, endpoint: string, limit: number) => {
    logger.warn('Rate limit exceeded', {
      ip,
      endpoint,
      limit,
      event: 'rate_limit_exceeded'
    });
  },

  suspiciousActivity: (ip: string, activity: string, metadata?: any) => {
    logger.error('Suspicious activity detected', {
      ip,
      activity,
      event: 'suspicious_activity',
      ...metadata
    });
  }
};

// Performance logger
export const performanceLogger = {
  requestStart: (requestId: string, method: string, url: string, ip: string) => {
    logger.http('Request started', {
      requestId,
      method,
      url,
      ip,
      event: 'request_start'
    });
  },

  requestEnd: (requestId: string, statusCode: number, responseTime: number, size?: number) => {
    logger.http('Request completed', {
      requestId,
      statusCode,
      responseTime,
      size,
      event: 'request_end'
    });
  },

  slowQuery: (query: string, executionTime: number, threshold: number) => {
    logger.warn('Slow query detected', {
      query,
      executionTime,
      threshold,
      event: 'slow_query'
    });
  },

  memoryUsage: (heapUsed: number, heapTotal: number, external: number) => {
    logger.debug('Memory usage', {
      heapUsed: `${Math.round(heapUsed / 1024 / 1024)} MB`,
      heapTotal: `${Math.round(heapTotal / 1024 / 1024)} MB`,
      external: `${Math.round(external / 1024 / 1024)} MB`,
      event: 'memory_usage'
    });
  }
};

// Helper function to create contextual logger
export function createContextLogger(context: Record<string, any>) {
  return {
    info: (message: string, meta?: any) => logger.info(message, { ...context, ...meta }),
    warn: (message: string, meta?: any) => logger.warn(message, { ...context, ...meta }),
    error: (message: string, meta?: any) => logger.error(message, { ...context, ...meta }),
    debug: (message: string, meta?: any) => logger.debug(message, { ...context, ...meta })
  };
}

// Request logger middleware helper
export function createRequestLogger(requestId?: string, userId?: string) {
  const context: any = {};

  if (requestId) {
    context.requestId = typeof requestId === 'string' ? requestId.substring(0, 8) : '';
  }

  if (userId) {
    context.userId = typeof userId === 'string' ? userId.substring(0, 8) : '';
  }

  return createContextLogger(context);
}

export default logger;
