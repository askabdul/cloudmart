import { Request, Response, NextFunction } from 'express';
import { jwtService } from '../utils/jwt';
import { prisma } from '../utils/prisma';
import { logger } from '../utils/logger';

// Extend Request interface to include user data
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: string;
        permissions: string[];
        sessionId?: string;
      };
    }
  }
}

export interface AuthOptions {
  required?: boolean;
  roles?: string[];
  permissions?: string[];
}

/**
 * JWT Authentication middleware
 */
export const authenticateToken = (options: AuthOptions = {}) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null;

      if (!token) {
        if (options.required !== false) {
          return res.status(401).json({
            error: 'Access denied',
            message: 'No token provided',
          });
        }
        return next();
      }

      // Verify token
      const decoded = await jwtService.verifyAccessToken(token);

      // Get user from database to ensure it's still active
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: {
          id: true,
          email: true,
          role: true,
          permissions: true,
          isActive: true,
          emailVerified: true,
        },
      });

      if (!user) {
        return res.status(401).json({
          error: 'Access denied',
          message: 'User not found',
        });
      }

      if (!user.isActive) {
        return res.status(401).json({
          error: 'Access denied',
          message: 'Account is disabled',
        });
      }

      // Check role requirements
      if (options.roles && options.roles.length > 0) {
        if (!options.roles.includes(user.role)) {
          return res.status(403).json({
            error: 'Access forbidden',
            message: 'Insufficient role privileges',
          });
        }
      }

      // Check permission requirements
      if (options.permissions && options.permissions.length > 0) {
        const hasPermission = options.permissions.some(permission =>
          user.permissions.includes(permission)
        );

        if (!hasPermission) {
          return res.status(403).json({
            error: 'Access forbidden',
            message: 'Insufficient permissions',
          });
        }
      }

      // Attach user to request
      req.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
        sessionId: decoded.sessionId,
      };

      logger.debug('User authenticated successfully', {
        userId: user.id,
        email: user.email,
        sessionId: decoded.sessionId,
      });

      next();
    } catch (error) {
      logger.warn('Token authentication failed', {
        error: error instanceof Error ? error.message : error,
        ip: req.ip,
      });

      return res.status(401).json({
        error: 'Access denied',
        message: 'Invalid or expired token',
      });
    }
  };
};

/**
 * Require authentication (shorthand for authenticateToken with required: true)
 */
export const requireAuth = authenticateToken({ required: true });

/**
 * Optional authentication (user data will be attached if token is valid)
 */
export const optionalAuth = authenticateToken({ required: false });

/**
 * Require specific role
 */
export const requireRole = (...roles: string[]) => {
  return authenticateToken({ required: true, roles });
};

/**
 * Require specific permission
 */
export const requirePermission = (...permissions: string[]) => {
  return authenticateToken({ required: true, permissions });
};

/**
 * Require admin role
 */
export const requireAdmin = requireRole('ADMIN', 'SUPER_ADMIN');

/**
 * Require staff role or higher
 */
export const requireStaff = requireRole('STAFF', 'ADMIN', 'SUPER_ADMIN');

/**
 * Check if user owns resource (for user-specific operations)
 */
export const requireOwnership = (userIdParam: string = 'userId') => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        message: 'User must be authenticated',
      });
    }

    const resourceUserId = req.params[userIdParam] || req.body[userIdParam];

    // Allow if user is admin or owns the resource
    if (req.user.role === 'ADMIN' ||
        req.user.role === 'SUPER_ADMIN' ||
        req.user.id === resourceUserId) {
      return next();
    }

    return res.status(403).json({
      error: 'Access forbidden',
      message: 'You can only access your own resources',
    });
  };
};

/**
 * Check if email is verified
 */
export const requireEmailVerification = (req: Request, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({
      error: 'Authentication required',
      message: 'User must be authenticated',
    });
  }

  // Get full user data to check email verification
  prisma.user.findUnique({
    where: { id: req.user.id },
    select: { emailVerified: true },
  }).then(user => {
    if (!user || !user.emailVerified) {
      return res.status(403).json({
        error: 'Email verification required',
        message: 'Please verify your email address to access this resource',
      });
    }
    next();
  }).catch(error => {
    logger.error('Error checking email verification', {
      userId: req.user!.id,
      error: error instanceof Error ? error.message : error,
    });
    return res.status(500).json({
      error: 'Internal server error',
      message: 'Failed to verify email status',
    });
  });
};

/**
 * Rate limiting per user
 */
export const userRateLimit = (maxRequests: number, windowMs: number) => {
  const requests = new Map<string, { count: number; resetTime: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        message: 'User must be authenticated for rate limiting',
      });
    }

    const userId = req.user.id;
    const now = Date.now();
    const userRequests = requests.get(userId);

    if (!userRequests) {
      requests.set(userId, { count: 1, resetTime: now + windowMs });
      return next();
    }

    if (now > userRequests.resetTime) {
      requests.set(userId, { count: 1, resetTime: now + windowMs });
      return next();
    }

    if (userRequests.count >= maxRequests) {
      const resetIn = Math.ceil((userRequests.resetTime - now) / 1000);
      return res.status(429).json({
        error: 'Rate limit exceeded',
        message: `Too many requests. Try again in ${resetIn} seconds`,
        resetIn,
      });
    }

    userRequests.count++;
    next();
  };
};

/**
 * Check if user has any of the specified roles
 */
export const hasAnyRole = (...roles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        message: 'User must be authenticated',
      });
    }

    if (roles.includes(req.user.role)) {
      return next();
    }

    return res.status(403).json({
      error: 'Access forbidden',
      message: 'Insufficient role privileges',
    });
  };
};

/**
 * Check if user has any of the specified permissions
 */
export const hasAnyPermission = (...permissions: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        message: 'User must be authenticated',
      });
    }

    const hasPermission = permissions.some(permission =>
      req.user!.permissions.includes(permission)
    );

    if (hasPermission) {
      return next();
    }

    return res.status(403).json({
      error: 'Access forbidden',
      message: 'Insufficient permissions',
    });
  };
};

/**
 * Audit middleware to log user actions
 */
export const auditAction = (action: string, resource: string) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.user) {
      try {
        await prisma.auditLog.create({
          data: {
            userId: req.user.id,
            action,
            resource,
            resourceId: req.params.id || req.body.id,
            ipAddress: req.ip || 'unknown',
            userAgent: req.get('User-Agent'),
            metadata: {
              method: req.method,
              url: req.originalUrl,
              body: req.body,
              params: req.params,
              query: req.query,
            },
          },
        });
      } catch (error) {
        logger.error('Failed to create audit log', {
          userId: req.user.id,
          action,
          resource,
          error: error instanceof Error ? error.message : error,
        });
      }
    }
    next();
  };
};

export default {
  authenticateToken,
  requireAuth,
  optionalAuth,
  requireRole,
  requirePermission,
  requireAdmin,
  requireStaff,
  requireOwnership,
  requireEmailVerification,
  userRateLimit,
  hasAnyRole,
  hasAnyPermission,
  auditAction,
};
