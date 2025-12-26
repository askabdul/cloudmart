import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';
import { config } from '../config/config';

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
  details?: any;
  isOperational?: boolean;
}

/**
 * Custom error classes for different types of API errors
 */
export class ValidationError extends Error implements ApiError {
  statusCode = 400;
  code = 'VALIDATION_ERROR';
  isOperational = true;

  constructor(message: string, public details?: any) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class AuthenticationError extends Error implements ApiError {
  statusCode = 401;
  code = 'AUTHENTICATION_ERROR';
  isOperational = true;

  constructor(message: string = 'Authentication required') {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends Error implements ApiError {
  statusCode = 403;
  code = 'AUTHORIZATION_ERROR';
  isOperational = true;

  constructor(message: string = 'Insufficient permissions') {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export class NotFoundError extends Error implements ApiError {
  statusCode = 404;
  code = 'NOT_FOUND';
  isOperational = true;

  constructor(message: string = 'Resource not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends Error implements ApiError {
  statusCode = 409;
  code = 'CONFLICT';
  isOperational = true;

  constructor(message: string = 'Resource conflict') {
    super(message);
    this.name = 'ConflictError';
  }
}

export class RateLimitError extends Error implements ApiError {
  statusCode = 429;
  code = 'RATE_LIMIT_EXCEEDED';
  isOperational = true;

  constructor(message: string = 'Rate limit exceeded', public retryAfter?: number) {
    super(message);
    this.name = 'RateLimitError';
  }
}

export class ServiceUnavailableError extends Error implements ApiError {
  statusCode = 503;
  code = 'SERVICE_UNAVAILABLE';
  isOperational = true;

  constructor(message: string = 'Service temporarily unavailable') {
    super(message);
    this.name = 'ServiceUnavailableError';
  }
}

export class InternalServerError extends Error implements ApiError {
  statusCode = 500;
  code = 'INTERNAL_SERVER_ERROR';
  isOperational = false;

  constructor(message: string = 'Internal server error') {
    super(message);
    this.name = 'InternalServerError';
  }
}

/**
 * Check if error is operational (expected) or programming error
 */
const isOperationalError = (error: ApiError): boolean => {
  if (error.isOperational !== undefined) {
    return error.isOperational;
  }

  // List of operational error types
  const operationalErrors = [
    'ValidationError',
    'AuthenticationError',
    'AuthorizationError',
    'NotFoundError',
    'ConflictError',
    'RateLimitError',
    'ServiceUnavailableError',
  ];

  return operationalErrors.includes(error.name);
};

/**
 * Determine HTTP status code from error
 */
const getStatusCode = (error: ApiError): number => {
  if (error.statusCode) {
    return error.statusCode;
  }

  // Map common error names to status codes
  const statusMap: Record<string, number> = {
    ValidationError: 400,
    CastError: 400,
    JsonWebTokenError: 401,
    TokenExpiredError: 401,
    AuthenticationError: 401,
    AuthorizationError: 403,
    NotFoundError: 404,
    ConflictError: 409,
    RateLimitError: 429,
    ServiceUnavailableError: 503,
  };

  return statusMap[error.name] || 500;
};

/**
 * Get error code for consistent error identification
 */
const getErrorCode = (error: ApiError): string => {
  if (error.code) {
    return error.code;
  }

  // Map error names to codes
  const codeMap: Record<string, string> = {
    ValidationError: 'VALIDATION_ERROR',
    CastError: 'INVALID_ID',
    JsonWebTokenError: 'INVALID_TOKEN',
    TokenExpiredError: 'TOKEN_EXPIRED',
    AuthenticationError: 'AUTHENTICATION_ERROR',
    AuthorizationError: 'AUTHORIZATION_ERROR',
    NotFoundError: 'NOT_FOUND',
    ConflictError: 'CONFLICT',
    RateLimitError: 'RATE_LIMIT_EXCEEDED',
    ServiceUnavailableError: 'SERVICE_UNAVAILABLE',
  };

  return codeMap[error.name] || 'INTERNAL_SERVER_ERROR';
};

/**
 * Format error response
 */
const formatErrorResponse = (error: ApiError, req: Request) => {
  const statusCode = getStatusCode(error);
  const code = getErrorCode(error);
  const isProduction = config.env === 'production';

  const response: any = {
    error: error.message || 'An error occurred',
    code,
    timestamp: new Date().toISOString(),
    path: req.originalUrl,
    method: req.method,
  };

  // Add request ID if available
  if (req.headers['x-request-id']) {
    response.requestId = req.headers['x-request-id'];
  }

  // Add details for operational errors
  if (isOperationalError(error) && error.details) {
    response.details = error.details;
  }

  // Add retry-after header for rate limit errors
  if (error instanceof RateLimitError && error.retryAfter) {
    response.retryAfter = error.retryAfter;
  }

  // Include stack trace in development
  if (!isProduction && error.stack) {
    response.stack = error.stack;
  }

  return { statusCode, response };
};

/**
 * Log error with appropriate level and context
 */
const logError = (error: ApiError, req: Request): void => {
  const logContext = {
    error: {
      name: error.name,
      message: error.message,
      stack: error.stack,
      code: getErrorCode(error),
    },
    request: {
      method: req.method,
      url: req.originalUrl,
      headers: {
        'user-agent': req.get('User-Agent'),
        'x-request-id': req.headers['x-request-id'],
        'x-forwarded-for': req.get('X-Forwarded-For'),
      },
      ip: req.ip,
      userId: (req as any).user?.userId,
    },
  };

  if (isOperationalError(error)) {
    // Operational errors are expected and logged as warnings
    logger.warn('Operational error occurred', logContext);
  } else {
    // Programming errors are unexpected and logged as errors
    logger.error('Unexpected error occurred', logContext);
  }
};

/**
 * Main error handling middleware
 */
export const errorHandler = (
  error: ApiError,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // If response was already sent, delegate to default Express error handler
  if (res.headersSent) {
    return next(error);
  }

  // Log the error
  logError(error, req);

  // Format and send error response
  const { statusCode, response } = formatErrorResponse(error, req);

  // Set additional headers for specific error types
  if (error instanceof RateLimitError && error.retryAfter) {
    res.set('Retry-After', error.retryAfter.toString());
  }

  // Send error response
  res.status(statusCode).json(response);
};

/**
 * Async error wrapper to catch async errors in route handlers
 */
export const asyncErrorHandler = (
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

/**
 * 404 error handler for unmatched routes
 */
export const notFoundHandler = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const error = new NotFoundError(`Route ${req.originalUrl} not found`);
  next(error);
};

/**
 * Unhandled promise rejection handler
 */
export const handleUnhandledRejection = (reason: any, promise: Promise<any>): void => {
  logger.error('Unhandled Promise Rejection', {
    reason: reason instanceof Error ? {
      name: reason.name,
      message: reason.message,
      stack: reason.stack,
    } : reason,
    promise: promise.toString(),
  });

  // In production, you might want to gracefully shut down the process
  if (config.env === 'production') {
    process.exit(1);
  }
};

/**
 * Uncaught exception handler
 */
export const handleUncaughtException = (error: Error): void => {
  logger.error('Uncaught Exception', {
    name: error.name,
    message: error.message,
    stack: error.stack,
  });

  // Gracefully shut down the process
  process.exit(1);
};

/**
 * Graceful shutdown handler
 */
export const handleGracefulShutdown = (signal: string): void => {
  logger.info(`Received ${signal}, shutting down gracefully`);

  // Close server and database connections here
  // This would be implemented in the main application file

  process.exit(0);
};

// Set up global error handlers
process.on('unhandledRejection', handleUnhandledRejection);
process.on('uncaughtException', handleUncaughtException);
process.on('SIGTERM', () => handleGracefulShutdown('SIGTERM'));
process.on('SIGINT', () => handleGracefulShutdown('SIGINT'));

/**
 * Database connection error handler
 */
export const handleDatabaseError = (error: any): ApiError => {
  if (error.name === 'MongoError' || error.name === 'MongooseError') {
    if (error.code === 11000) {
      return new ConflictError('Resource already exists');
    }
    if (error.name === 'CastError') {
      return new ValidationError('Invalid ID format');
    }
  }

  if (error.code === 'ECONNREFUSED') {
    return new ServiceUnavailableError('Database connection failed');
  }

  return new InternalServerError('Database operation failed');
};

/**
 * External service error handler
 */
export const handleExternalServiceError = (error: any, serviceName: string): ApiError => {
  if (error.response) {
    // HTTP error from external service
    const status = error.response.status;
    if (status >= 400 && status < 500) {
      return new ValidationError(`${serviceName} service error: ${error.response.data?.message || error.message}`);
    }
    if (status >= 500) {
      return new ServiceUnavailableError(`${serviceName} service is temporarily unavailable`);
    }
  }

  if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
    return new ServiceUnavailableError(`${serviceName} service is not available`);
  }

  return new InternalServerError(`${serviceName} service error`);
};
