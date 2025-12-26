import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { logger, createContextLogger } from '../utils/logger';

/**
 * Request logging middleware
 * Adds request ID, user context, and timing information
 */
export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const startTime = Date.now();

  // Generate or use existing request ID
  const requestId = (req.headers['x-request-id'] as string) || uuidv4();
  req.headers['x-request-id'] = requestId;

  // Add request ID to response headers
  res.setHeader('x-request-id', requestId);

  // Get user ID if authenticated
  const userId = (req as any).user?.id;

  // Create context logger for this request
  (req as any).logger = createContextLogger({ requestId, userId });

  // Log request start
  logger.info('Request started', {
    requestId,
    userId,
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    contentType: req.get('Content-Type'),
    contentLength: req.get('Content-Length'),
  });

  // Override res.end to log response
  const originalEnd = res.end;
  res.end = function(this: Response, ...args: any[]) {
    const duration = Date.now() - startTime;

    logger.info('Request completed', {
      requestId,
      userId,
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      duration,
      contentLength: res.get('Content-Length'),
    });

    originalEnd.apply(this, args);
  };

  next();
};
