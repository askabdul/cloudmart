import { Request, Response, NextFunction } from 'express';
import promClient from 'prom-client';
import { logger } from '../utils/logger';
import { config } from '../config/config';

// Create metrics registry
const register = promClient.register;

// Define custom metrics
const httpRequestsTotal = new promClient.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code', 'service'],
});

const httpRequestDuration = new promClient.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status_code', 'service'],
  buckets: [0.1, 0.5, 1, 2, 5, 10, 30],
});

const activeConnections = new promClient.Gauge({
  name: 'active_connections',
  help: 'Number of active connections',
  labelNames: ['service'],
});

const databaseOperationsTotal = new promClient.Counter({
  name: 'database_operations_total',
  help: 'Total number of database operations',
  labelNames: ['operation', 'table', 'status', 'service'],
});

const databaseOperationDuration = new promClient.Histogram({
  name: 'database_operation_duration_seconds',
  help: 'Database operation duration in seconds',
  labelNames: ['operation', 'table', 'service'],
  buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5],
});

const redisOperationsTotal = new promClient.Counter({
  name: 'redis_operations_total',
  help: 'Total number of Redis operations',
  labelNames: ['operation', 'status', 'service'],
});

const redisOperationDuration = new promClient.Histogram({
  name: 'redis_operation_duration_seconds',
  help: 'Redis operation duration in seconds',
  labelNames: ['operation', 'service'],
  buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1],
});

const authenticationAttemptsTotal = new promClient.Counter({
  name: 'authentication_attempts_total',
  help: 'Total number of authentication attempts',
  labelNames: ['method', 'status', 'service'],
});

const userRegistrationsTotal = new promClient.Counter({
  name: 'user_registrations_total',
  help: 'Total number of user registrations',
  labelNames: ['method', 'service'],
});

const passwordResetAttemptsTotal = new promClient.Counter({
  name: 'password_reset_attempts_total',
  help: 'Total number of password reset attempts',
  labelNames: ['status', 'service'],
});

const emailVerificationAttemptsTotal = new promClient.Counter({
  name: 'email_verification_attempts_total',
  help: 'Total number of email verification attempts',
  labelNames: ['status', 'service'],
});

const twoFactorAttemptsTotal = new promClient.Counter({
  name: 'two_factor_attempts_total',
  help: 'Total number of two-factor authentication attempts',
  labelNames: ['status', 'service'],
});

// Register metrics
register.registerMetric(httpRequestsTotal);
register.registerMetric(httpRequestDuration);
register.registerMetric(activeConnections);
register.registerMetric(databaseOperationsTotal);
register.registerMetric(databaseOperationDuration);
register.registerMetric(redisOperationsTotal);
register.registerMetric(redisOperationDuration);
register.registerMetric(authenticationAttemptsTotal);
register.registerMetric(userRegistrationsTotal);
register.registerMetric(passwordResetAttemptsTotal);
register.registerMetric(emailVerificationAttemptsTotal);
register.registerMetric(twoFactorAttemptsTotal);

/**
 * Metrics middleware to track HTTP requests
 */
export const metricsMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const startTime = Date.now();

  // Increment active connections
  activeConnections.inc({ service: config.serviceName });

  // Track request completion
  const originalEnd = res.end;
  res.end = function(this: Response, ...args: any[]) {
    const duration = (Date.now() - startTime) / 1000;
    const route = req.route?.path || req.path;
    const statusCode = res.statusCode.toString();

    // Record metrics
    httpRequestsTotal.inc({
      method: req.method,
      route,
      status_code: statusCode,
      service: config.serviceName,
    });

    httpRequestDuration.observe(
      {
        method: req.method,
        route,
        status_code: statusCode,
        service: config.serviceName,
      },
      duration
    );

    // Decrement active connections
    activeConnections.dec({ service: config.serviceName });

    originalEnd.apply(this, args);
  };

  next();
};

/**
 * Database metrics helpers
 */
export const databaseMetrics = {
  recordOperation: (operation: string, table: string, duration: number, success: boolean = true) => {
    databaseOperationsTotal.inc({
      operation,
      table,
      status: success ? 'success' : 'error',
      service: config.serviceName,
    });

    databaseOperationDuration.observe(
      {
        operation,
        table,
        service: config.serviceName,
      },
      duration / 1000 // Convert to seconds
    );
  },

  recordQuery: (table: string, duration: number, success: boolean = true) => {
    databaseMetrics.recordOperation('query', table, duration, success);
  },

  recordInsert: (table: string, duration: number, success: boolean = true) => {
    databaseMetrics.recordOperation('insert', table, duration, success);
  },

  recordUpdate: (table: string, duration: number, success: boolean = true) => {
    databaseMetrics.recordOperation('update', table, duration, success);
  },

  recordDelete: (table: string, duration: number, success: boolean = true) => {
    databaseMetrics.recordOperation('delete', table, duration, success);
  },
};

/**
 * Redis metrics helpers
 */
export const redisMetrics = {
  recordOperation: (operation: string, duration: number, success: boolean = true) => {
    redisOperationsTotal.inc({
      operation,
      status: success ? 'success' : 'error',
      service: config.serviceName,
    });

    redisOperationDuration.observe(
      {
        operation,
        service: config.serviceName,
      },
      duration / 1000 // Convert to seconds
    );
  },

  recordGet: (duration: number, success: boolean = true) => {
    redisMetrics.recordOperation('get', duration, success);
  },

  recordSet: (duration: number, success: boolean = true) => {
    redisMetrics.recordOperation('set', duration, success);
  },

  recordDelete: (duration: number, success: boolean = true) => {
    redisMetrics.recordOperation('delete', duration, success);
  },
};

/**
 * Authentication metrics helpers
 */
export const authMetrics = {
  recordLoginAttempt: (method: string, success: boolean) => {
    authenticationAttemptsTotal.inc({
      method,
      status: success ? 'success' : 'failure',
      service: config.serviceName,
    });
  },

  recordRegistration: (method: string = 'email') => {
    userRegistrationsTotal.inc({
      method,
      service: config.serviceName,
    });
  },

  recordPasswordReset: (success: boolean) => {
    passwordResetAttemptsTotal.inc({
      status: success ? 'success' : 'failure',
      service: config.serviceName,
    });
  },

  recordEmailVerification: (success: boolean) => {
    emailVerificationAttemptsTotal.inc({
      status: success ? 'success' : 'failure',
      service: config.serviceName,
    });
  },

  recordTwoFactorAttempt: (success: boolean) => {
    twoFactorAttemptsTotal.inc({
      status: success ? 'success' : 'failure',
      service: config.serviceName,
    });
  },
};

/**
 * Custom gauge metrics for business insights
 */
export const businessMetrics = {
  activeUsers: new promClient.Gauge({
    name: 'active_users_total',
    help: 'Total number of active users',
    labelNames: ['service'],
  }),

  registeredUsers: new promClient.Gauge({
    name: 'registered_users_total',
    help: 'Total number of registered users',
    labelNames: ['service'],
  }),

  verifiedUsers: new promClient.Gauge({
    name: 'verified_users_total',
    help: 'Total number of verified users',
    labelNames: ['service'],
  }),

  twoFactorEnabledUsers: new promClient.Gauge({
    name: 'two_factor_enabled_users_total',
    help: 'Total number of users with 2FA enabled',
    labelNames: ['service'],
  }),
};

// Register business metrics
register.registerMetric(businessMetrics.activeUsers);
register.registerMetric(businessMetrics.registeredUsers);
register.registerMetric(businessMetrics.verifiedUsers);
register.registerMetric(businessMetrics.twoFactorEnabledUsers);

/**
 * Update business metrics (called periodically)
 */
export const updateBusinessMetrics = async () => {
  try {
    // TODO: Implement actual database queries when database service is available
    // For now, these are placeholder values

    businessMetrics.activeUsers.set({ service: config.serviceName }, 0);
    businessMetrics.registeredUsers.set({ service: config.serviceName }, 0);
    businessMetrics.verifiedUsers.set({ service: config.serviceName }, 0);
    businessMetrics.twoFactorEnabledUsers.set({ service: config.serviceName }, 0);

    logger.debug('Business metrics updated');
  } catch (error) {
    logger.error('Failed to update business metrics', {
      error: error instanceof Error ? error.message : error,
    });
  }
};

/**
 * Performance monitoring wrapper
 */
export const monitorPerformance = <T extends any[], R>(
  fn: (...args: T) => Promise<R>,
  operation: string,
  category: 'database' | 'redis' | 'external'
): ((...args: T) => Promise<R>) => {
  return async (...args: T): Promise<R> => {
    const startTime = Date.now();
    let success = true;

    try {
      const result = await fn(...args);
      return result;
    } catch (error) {
      success = false;
      throw error;
    } finally {
      const duration = Date.now() - startTime;

      switch (category) {
        case 'database':
          databaseMetrics.recordOperation(operation, 'unknown', duration, success);
          break;
        case 'redis':
          redisMetrics.recordOperation(operation, duration, success);
          break;
      }
    }
  };
};

// Start business metrics update interval
if (config.monitoring.metrics.enabled) {
  setInterval(updateBusinessMetrics, 60000); // Update every minute
}

export { register };
