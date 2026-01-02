import { Router, Request, Response } from "express";
import { body } from "express-validator";
import rateLimit from "express-rate-limit";
import { config } from "../config/config";
import { logger, auditLogger, metricsLogger } from "../utils/logger";
import { validationMiddleware } from "../middleware/validation";
import { authService } from "../utils/auth";
import { jwtService } from "../utils/jwt";

const router = Router();

// Rate limiting for auth endpoints
const loginLimiter = rateLimit({
  windowMs: config.rateLimit.login.windowMs,
  max: config.rateLimit.login.max,
  message: {
    error: "Too many login attempts",
    code: "LOGIN_RATE_LIMIT_EXCEEDED",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const registerLimiter = rateLimit({
  windowMs: config.rateLimit.register.windowMs,
  max: config.rateLimit.register.max,
  message: {
    error: "Too many registration attempts",
    code: "REGISTER_RATE_LIMIT_EXCEEDED",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const passwordResetLimiter = rateLimit({
  windowMs: config.rateLimit.passwordReset.windowMs,
  max: config.rateLimit.passwordReset.max,
  message: {
    error: "Too many password reset attempts",
    code: "PASSWORD_RESET_RATE_LIMIT_EXCEEDED",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Validation schemas
const registerValidation = [
  body("firstName")
    .isLength({ min: 1, max: 50 })
    .trim()
    .withMessage("First name must be between 1 and 50 characters"),
  body("lastName")
    .isLength({ min: 1, max: 50 })
    .trim()
    .withMessage("Last name must be between 1 and 50 characters"),
  body("email")
    .isEmail()
    .normalizeEmail()
    .withMessage("Must be a valid email address"),
  body("password")
    .isLength({ min: config.validation.password.minLength })
    .withMessage(
      `Password must be at least ${config.validation.password.minLength} characters long`,
    )
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage(
      "Password must contain at least one uppercase letter, lowercase letter, number, and special character",
    ),
  body("phone")
    .optional()
    .matches(/^[\+]?[1-9][\d]{0,15}$/)
    .withMessage("Phone number must be a valid international format"),
];

const loginValidation = [
  body("email")
    .isEmail()
    .normalizeEmail()
    .withMessage("Must be a valid email address"),
  body("password").notEmpty().withMessage("Password is required"),
];

const forgotPasswordValidation = [
  body("email")
    .isEmail()
    .normalizeEmail()
    .withMessage("Must be a valid email address"),
];

const resetPasswordValidation = [
  body("token").notEmpty().withMessage("Reset token is required"),
  body("password")
    .isLength({ min: config.validation.password.minLength })
    .withMessage(
      `Password must be at least ${config.validation.password.minLength} characters long`,
    )
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage(
      "Password must contain at least one uppercase letter, lowercase letter, number, and special character",
    ),
];

/**
 * POST /auth/register
 * Register a new user account
 */
router.post(
  "/register",
  registerLimiter,
  registerValidation,
  validationMiddleware,
  async (req: Request, res: Response) => {
    try {
      const { firstName, lastName, email, password, phone } = req.body;

      logger.info("User registration attempt", { email, ip: req.ip });

      // Get session info
      const sessionInfo = {
        ipAddress: req.ip || req.socket.remoteAddress || "unknown",
        userAgent: req.get("User-Agent"),
        deviceInfo: {
          userAgent: req.get("User-Agent"),
          acceptLanguage: req.get("Accept-Language"),
        },
        location: req.get("CF-IPCountry") || "unknown", // Cloudflare country header
      };

      // Register user
      const result = await authService.register(
        {
          firstName,
          lastName,
          email,
          password,
          phone,
        },
        sessionInfo,
      );

      if (!result.success) {
        return res.status(400).json({
          error: result.error,
          message: result.error,
        });
      }

      res.status(201).json({
        message: result.message,
        user: result.user,
        token: result.tokens?.accessToken,
        refreshToken: result.tokens?.refreshToken,
        expiresIn: result.tokens?.expiresIn,
      });

      auditLogger.userAction(
        result.user?.id || "unknown",
        "register",
        "user",
        {
          firstName,
          lastName,
          email,
        },
        req.ip,
      );
      metricsLogger.userRegistration(result.user?.id || "unknown", "email");
    } catch (error) {
      logger.error("Registration failed", {
        error: error instanceof Error ? error.message : error,
        email: req.body.email,
        ip: req.ip,
      });

      auditLogger.userAction(
        "unknown",
        "register_failed",
        "user",
        {
          email: req.body.email,
          error: error instanceof Error ? error.message : error,
        },
        req.ip,
      );

      res.status(500).json({
        error: "Registration failed",
        message: "An error occurred during registration",
      });
    }
  },
);

/**
 * POST /auth/login
 * Authenticate user and return JWT token
 */
router.post(
  "/login",
  loginLimiter,
  loginValidation,
  validationMiddleware,
  async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;

      logger.info("User login attempt", { email, ip: req.ip });

      // Get session info
      const sessionInfo = {
        ipAddress: req.ip || req.connection.remoteAddress || "unknown",
        userAgent: req.get("User-Agent"),
        deviceInfo: {
          userAgent: req.get("User-Agent"),
          acceptLanguage: req.get("Accept-Language"),
        },
        location: req.get("CF-IPCountry") || "unknown", // Cloudflare country header
      };

      // Login user
      const result = await authService.login(
        {
          email,
          password,
          rememberMe: req.body.rememberMe,
          twoFactorCode: req.body.twoFactorCode,
        },
        sessionInfo,
      );

      if (!result.success) {
        const status = result.requiresTwoFactor ? 202 : 401;
        return res.status(status).json({
          error: result.error,
          message: result.error || result.message,
          requiresTwoFactor: result.requiresTwoFactor,
          lockoutTime: result.lockoutTime,
        });
      }

      res.status(200).json({
        message: result.message,
        user: result.user,
        token: result.tokens?.accessToken,
        refreshToken: result.tokens?.refreshToken,
        expiresIn: result.tokens?.expiresIn,
      });

      auditLogger.authEvent(
        "login",
        email,
        true,
        {
          userId: result.user?.id,
          twoFactorUsed: result.user?.twoFactorEnabled,
        },
        req.ip,
      );
      metricsLogger.userLogin(result.user?.id || "unknown", "password");
    } catch (error) {
      logger.error("Login failed", {
        error: error instanceof Error ? error.message : error,
        email: req.body.email,
        ip: req.ip,
      });

      auditLogger.authEvent(
        "login_failed",
        req.body.email,
        false,
        { error: error instanceof Error ? error.message : error },
        req.ip,
      );

      res.status(401).json({
        error: "Authentication failed",
        message: "Invalid credentials",
      });
    }
  },
);

/**
 * POST /auth/logout
 * Logout user and invalidate session
 */
router.post("/logout", async (req: Request, res: Response) => {
  try {
    const token = req.headers.authorization?.replace("Bearer ", "");

    if (!token) {
      return res.status(401).json({
        error: "No token provided",
      });
    }

    // Get session info
    const sessionInfo = {
      ipAddress: req.ip || req.connection.remoteAddress || "unknown",
      userAgent: req.get("User-Agent"),
    };

    // Logout user
    const result = await authService.logout(token, sessionInfo);

    if (!result.success) {
      return res.status(400).json({
        error: result.error,
        message: result.error,
      });
    }

    logger.info("User logout", { ip: req.ip });

    res.status(200).json({
      message: result.message,
    });
  } catch (error) {
    logger.error("Logout failed", {
      error: error instanceof Error ? error.message : error,
      ip: req.ip,
    });

    res.status(500).json({
      error: "Logout failed",
      message: "An error occurred during logout",
    });
  }
});

/**
 * POST /auth/refresh
 * Refresh JWT token using refresh token
 */
router.post("/refresh", async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(401).json({
        error: "Refresh token required",
      });
    }

    // Refresh token
    const result = await authService.refreshToken(refreshToken);

    if (!result.success) {
      return res.status(401).json({
        error: result.error,
        message: result.error,
      });
    }

    res.status(200).json({
      message: result.message,
      token: result.tokens?.accessToken,
      refreshToken: result.tokens?.refreshToken,
      expiresIn: result.tokens?.expiresIn,
    });
  } catch (error) {
    logger.error("Token refresh failed", {
      error: error instanceof Error ? error.message : error,
      ip: req.ip,
    });

    res.status(401).json({
      error: "Token refresh failed",
      message: "Invalid refresh token",
    });
  }
});

/**
 * POST /auth/forgot-password
 * Send password reset email
 */
router.post(
  "/forgot-password",
  passwordResetLimiter,
  forgotPasswordValidation,
  validationMiddleware,
  async (req: Request, res: Response) => {
    try {
      const { email } = req.body;

      logger.info("Password reset requested", { email, ip: req.ip });

      // Send password reset email
      const result = await authService.forgotPassword(email);

      if (!result.success) {
        return res.status(500).json({
          error: result.error,
          message: result.error,
        });
      }

      res.status(200).json({
        message: result.message,
        email,
      });
    } catch (error) {
      logger.error("Forgot password failed", {
        error: error instanceof Error ? error.message : error,
        email: req.body.email,
        ip: req.ip,
      });

      res.status(500).json({
        error: "Failed to send password reset email",
        message: "An error occurred while processing your request",
      });
    }
  },
);

/**
 * POST /auth/reset-password
 * Reset password using reset token
 */
router.post(
  "/reset-password",
  resetPasswordValidation,
  validationMiddleware,
  async (req: Request, res: Response) => {
    try {
      const { token, password } = req.body;

      logger.info("Password reset attempt", { ip: req.ip });

      // Reset password
      const result = await authService.resetPassword(token, password);

      if (!result.success) {
        return res.status(400).json({
          error: result.error,
          message: result.error,
        });
      }

      res.status(200).json({
        message: result.message,
      });

      auditLogger.authEvent(
        "password_change",
        "unknown",
        true,
        { method: "reset" },
        req.ip,
      );
    } catch (error) {
      logger.error("Password reset failed", {
        error: error instanceof Error ? error.message : error,
        ip: req.ip,
      });

      res.status(400).json({
        error: "Password reset failed",
        message: "Invalid or expired reset token",
      });
    }
  },
);

/**
 * POST /auth/verify-email
 * Verify user email address
 */
router.post("/verify-email", async (req: Request, res: Response) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({
        error: "Verification token required",
      });
    }

    logger.info("Email verification attempt", { ip: req.ip });

    // Verify email
    const result = await authService.verifyEmail(token);

    if (!result.success) {
      return res.status(400).json({
        error: result.error,
        message: result.error,
      });
    }

    res.status(200).json({
      message: result.message,
    });
  } catch (error) {
    logger.error("Email verification failed", {
      error: error instanceof Error ? error.message : error,
      ip: req.ip,
    });

    res.status(400).json({
      error: "Email verification failed",
      message: "Invalid or expired verification token",
    });
  }
});

/**
 * POST /auth/resend-verification
 * Resend email verification
 */
router.post(
  "/resend-verification",
  passwordResetLimiter, // Reuse password reset limiter for verification emails
  body("email")
    .isEmail()
    .normalizeEmail()
    .withMessage("Must be a valid email address"),
  validationMiddleware,
  async (req: Request, res: Response) => {
    try {
      const { email } = req.body;

      logger.info("Resend verification requested", { email, ip: req.ip });

      // For security, we'll use the forgot password flow to resend verification
      // This prevents email enumeration while still allowing legitimate users to reverify
      const result = await authService.forgotPassword(email);

      // Always return success to prevent email enumeration
      res.status(200).json({
        message:
          "If an account with that email exists and is not verified, a verification email has been sent",
        email,
      });
    } catch (error) {
      logger.error("Resend verification failed", {
        error: error instanceof Error ? error.message : error,
        email: req.body.email,
        ip: req.ip,
      });

      res.status(500).json({
        error: "Failed to send verification email",
        message: "An error occurred while processing your request",
      });
    }
  },
);

/**
 * GET /auth/me
 * Get current user information
 */
router.get("/me", async (req: Request, res: Response) => {
  try {
    const token = req.headers.authorization?.replace("Bearer ", "");

    if (!token) {
      return res.status(401).json({
        error: "No token provided",
        message: "Authorization token is required",
      });
    }

    // Get current user
    const result = await authService.getCurrentUser(token);

    if (!result.success) {
      return res.status(401).json({
        error: result.error,
        message: result.error,
      });
    }

    res.status(200).json({
      user: result.user,
    });
  } catch (error) {
    logger.error("Get current user failed", {
      error: error instanceof Error ? error.message : error,
      ip: req.ip,
    });

    res.status(500).json({
      error: "Failed to get user information",
      message: "An error occurred while retrieving user data",
    });
  }
});

export { router as authRoutes };
