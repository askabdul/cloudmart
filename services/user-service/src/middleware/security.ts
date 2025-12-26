import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

/**
 * Security middleware for additional security checks
 */
export const securityMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  // Add security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Remove potentially sensitive headers
  res.removeHeader('X-Powered-By');
  res.removeHeader('Server');

  // Log suspicious requests
  const suspiciousPatterns = [
    /\.\./,  // Directory traversal
    /<script/i,  // XSS attempts
    /union.*select/i,  // SQL injection attempts
    /javascript:/i,  // Javascript protocol
  ];

  const url = req.originalUrl;
  const isSuspicious = suspiciousPatterns.some(pattern => pattern.test(url));

  if (isSuspicious) {
    logger.warn('Suspicious request detected', {
      url,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      method: req.method,
    });
  }

  next();
};
