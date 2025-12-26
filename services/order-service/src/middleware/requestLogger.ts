import { Request, Response, NextFunction } from 'express';
import winston from 'winston';

// Configure logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'order-service' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const startTime = Date.now();
  const requestId = req.headers['x-request-id'] as string;

  // Log incoming request
  logger.info('Incoming request', {
    method: req.method,
    url: req.originalUrl,
    requestId,
    userAgent: req.get('User-Agent'),
    ip: req.ip,
    contentType: req.get('Content-Type'),
    contentLength: req.get('Content-Length')
  });

  // Override res.json to log response
  const originalJson = res.json;
  res.json = function(body: any) {
    const responseTime = Date.now() - startTime;

    // Log response
    logger.info('Outgoing response', {
      method: req.method,
      url: req.originalUrl,
      requestId,
      statusCode: res.statusCode,
      responseTime: `${responseTime}ms`,
      contentType: res.get('Content-Type')
    });

    return originalJson.call(this, body);
  };

  // Override res.send to log response
  const originalSend = res.send;
  res.send = function(body: any) {
    const responseTime = Date.now() - startTime;

    // Log response if not already logged by res.json
    if (!res.headersSent) {
      logger.info('Outgoing response', {
        method: req.method,
        url: req.originalUrl,
        requestId,
        statusCode: res.statusCode,
        responseTime: `${responseTime}ms`,
        contentType: res.get('Content-Type')
      });
    }

    return originalSend.call(this, body);
  };

  next();
};

export const logRequest = (req: Request, additionalInfo?: object): void => {
  logger.info('Request logged', {
    method: req.method,
    url: req.originalUrl,
    requestId: req.headers['x-request-id'],
    ...additionalInfo
  });
};

export const logError = (req: Request, error: Error, additionalInfo?: object): void => {
  logger.error('Request error', {
    method: req.method,
    url: req.originalUrl,
    requestId: req.headers['x-request-id'],
    error: error.message,
    stack: error.stack,
    ...additionalInfo
  });
};

export const logPerformance = (req: Request, operation: string, duration: number): void => {
  logger.info('Performance metric', {
    method: req.method,
    url: req.originalUrl,
    requestId: req.headers['x-request-id'],
    operation,
    duration: `${duration}ms`
  });
};
