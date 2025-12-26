import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/config';
import { logger, auditLogger } from '../utils/logger';

export interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  permissions: string[];
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: JWTPayload;
}

/**
 * JWT Authentication Middleware
 * Validates JWT tokens and adds user information to the request object
 */
export const authMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const token = extractToken(req);

    if (!token) {
      auditLogger.accessDenied('anonymous', req.originalUrl, req.method, req.ip);
      res.status(401).json({
        error: 'Authentication required',
        message: 'No authentication token provided',
        code: 'NO_TOKEN',
      });
      return;
    }

    try {
      const decoded = jwt.verify(token, config.security.jwtSecret) as JWTPayload;

      // Add user information to request
      req.user = decoded;

      // Add user context to logger
      if (req.logger) {
        req.logger = req.logger.bind({ userId: decoded.userId });
      }

      logger.debug('User authenticated successfully', {
        userId: decoded.userId,
        email: decoded.email,
        role: decoded.role,
        requestId: req.headers['x-request-id'],
      });

      next();
    } catch (jwtError) {
      const errorMessage = jwtError instanceof Error ? jwtError.message : 'Token validation failed';

      auditLogger.accessDenied('invalid_token', req.originalUrl, req.method, req.ip);

      logger.warn('JWT validation failed', {
        error: errorMessage,
        token: token.substring(0, 20) + '...',
        requestId: req.headers['x-request-id'],
      });

      if (jwtError instanceof jwt.TokenExpiredError) {
        res.status(401).json({
          error: 'Token expired',
          message: 'Authentication token has expired',
          code: 'TOKEN_EXPIRED',
        });
      } else if (jwtError instanceof jwt.JsonWebTokenError) {
        res.status(401).json({
          error: 'Invalid token',
          message: 'Authentication token is invalid',
          code: 'INVALID_TOKEN',
        });
      } else {
        res.status(401).json({
          error: 'Authentication failed',
          message: 'Token validation failed',
          code: 'AUTH_FAILED',
        });
      }
    }
  } catch (error) {
    logger.error('Authentication middleware error', error, {
      requestId: req.headers['x-request-id'],
    });

    res.status(500).json({
      error: 'Internal server error',
      message: 'An error occurred during authentication',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Optional Authentication Middleware
 * Adds user information if token is present, but doesn't fail if missing
 */
export const optionalAuthMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const token = extractToken(req);

    if (!token) {
      next();
      return;
    }

    try {
      const decoded = jwt.verify(token, config.security.jwtSecret) as JWTPayload;
      req.user = decoded;

      logger.debug('Optional authentication successful', {
        userId: decoded.userId,
        requestId: req.headers['x-request-id'],
      });
    } catch (jwtError) {
      // Log but don't fail for optional auth
      logger.debug('Optional authentication failed', {
        error: jwtError instanceof Error ? jwtError.message : 'Unknown error',
        requestId: req.headers['x-request-id'],
      });
    }

    next();
  } catch (error) {
    logger.error('Optional authentication middleware error', error);
    next(); // Continue without authentication
  }
};

/**
 * Role-based Authorization Middleware Factory
 * Creates middleware that checks if user has required role
 */
export const requireRole = (requiredRole: string) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      auditLogger.accessDenied('unauthenticated', req.originalUrl, req.method, req.ip);
      res.status(401).json({
        error: 'Authentication required',
        message: 'User must be authenticated to access this resource',
        code: 'NOT_AUTHENTICATED',
      });
      return;
    }

    if (req.user.role !== requiredRole && req.user.role !== 'admin') {
      auditLogger.accessDenied(req.user.userId, req.originalUrl, req.method, req.ip);
      res.status(403).json({
        error: 'Insufficient permissions',
        message: `Access denied. Required role: ${requiredRole}`,
        code: 'INSUFFICIENT_ROLE',
      });
      return;
    }

    next();
  };
};

/**
 * Permission-based Authorization Middleware Factory
 * Creates middleware that checks if user has required permission
 */
export const requirePermission = (requiredPermission: string) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      auditLogger.accessDenied('unauthenticated', req.originalUrl, req.method, req.ip);
      res.status(401).json({
        error: 'Authentication required',
        message: 'User must be authenticated to access this resource',
        code: 'NOT_AUTHENTICATED',
      });
      return;
    }

    const hasPermission = req.user.permissions.includes(requiredPermission) ||
                         req.user.permissions.includes('*') ||
                         req.user.role === 'admin';

    if (!hasPermission) {
      auditLogger.accessDenied(req.user.userId, req.originalUrl, req.method, req.ip);
      res.status(403).json({
        error: 'Insufficient permissions',
        message: `Access denied. Required permission: ${requiredPermission}`,
        code: 'INSUFFICIENT_PERMISSION',
      });
      return;
    }

    next();
  };
};

/**
 * Admin Authorization Middleware
 * Checks if user has admin role
 */
export const requireAdmin = requireRole('admin');

/**
 * User Self-Access Authorization Middleware
 * Allows users to access their own resources or admins to access any
 */
export const requireSelfOrAdmin = (userIdParam: string = 'userId') => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      auditLogger.accessDenied('unauthenticated', req.originalUrl, req.method, req.ip);
      res.status(401).json({
        error: 'Authentication required',
        code: 'NOT_AUTHENTICATED',
      });
      return;
    }

    const targetUserId = req.params[userIdParam];
    const isOwner = req.user.userId === targetUserId;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      auditLogger.accessDenied(req.user.userId, req.originalUrl, req.method, req.ip);
      res.status(403).json({
        error: 'Access denied',
        message: 'You can only access your own resources',
        code: 'ACCESS_DENIED',
      });
      return;
    }

    next();
  };
};

/**
 * Rate Limiting by User Middleware
 * Implements per-user rate limiting
 */
export const userRateLimit = (maxRequests: number, windowMs: number) => {
  const userRequests = new Map<string, { count: number; resetTime: number }>();

  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      next();
      return;
    }

    const userId = req.user.userId;
    const now = Date.now();
    const userLimit = userRequests.get(userId);

    if (!userLimit || now > userLimit.resetTime) {
      userRequests.set(userId, {
        count: 1,
        resetTime: now + windowMs,
      });
      next();
      return;
    }

    if (userLimit.count >= maxRequests) {
      logger.warn('User rate limit exceeded', {
        userId,
        count: userLimit.count,
        maxRequests,
        resetTime: userLimit.resetTime,
      });

      res.status(429).json({
        error: 'Rate limit exceeded',
        message: `Too many requests. Limit: ${maxRequests} requests per ${windowMs}ms`,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfter: Math.ceil((userLimit.resetTime - now) / 1000),
      });
      return;
    }

    userLimit.count++;
    next();
  };
};

/**
 * Extract JWT token from request headers or cookies
 */
function extractToken(req: Request): string | null {
  // Check Authorization header (Bearer token)
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }

  // Check cookies
  const cookieToken = req.cookies?.token;
  if (cookieToken) {
    return cookieToken;
  }

  // Check query parameter (less secure, for specific use cases)
  const queryToken = req.query.token as string;
  if (queryToken) {
    return queryToken;
  }

  return null;
}

/**
 * Generate JWT token utility function
 */
export const generateToken = (payload: Omit<JWTPayload, 'iat' | 'exp'>): string => {
  return jwt.sign(payload, config.security.jwtSecret, {
    expiresIn: config.security.jwtExpiresIn,
    issuer: 'cloudmart-api-gateway',
    audience: 'cloudmart-services',
  });
};

/**
 * Verify and decode JWT token utility function
 */
export const verifyToken = (token: string): JWTPayload => {
  return jwt.verify(token, config.security.jwtSecret) as JWTPayload;
};

/**
 * Refresh token validation (for future use)
 */
export const verifyRefreshToken = (token: string): JWTPayload => {
  // In a real implementation, you might use a different secret or validation logic
  return jwt.verify(token, config.security.jwtSecret) as JWTPayload;
};
