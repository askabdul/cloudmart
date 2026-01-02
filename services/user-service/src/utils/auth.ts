import { User, UserSession, LoginAttempt, PasswordHistory } from '@prisma/client';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from './prisma';
import { jwtService, JWTPayload, TokenPair } from './jwt';
import { passwordService } from './password';
import { emailService } from './email';
import { redisService } from './redis';
import { config } from '../config/config';
import { logger, auditLogger } from './logger';

export interface AuthResult {
  success: boolean;
  user?: Partial<User>;
  tokens?: TokenPair;
  message?: string;
  error?: string;
  requiresTwoFactor?: boolean;
  lockoutTime?: Date;
}

export interface RegisterData {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  phone?: string;
}

export interface LoginData {
  email: string;
  password: string;
  rememberMe?: boolean;
  twoFactorCode?: string;
}

export interface SessionInfo {
  deviceInfo?: any;
  ipAddress: string;
  userAgent?: string;
  location?: string;
}

class AuthService {
  /**
   * Register a new user
   */
  public async register(data: RegisterData, sessionInfo: SessionInfo): Promise<AuthResult> {
    try {
      const { firstName, lastName, email, password, phone } = data;

      // Check if user already exists
      const existingUser = await prisma.user.findUnique({
        where: { email: email.toLowerCase() },
      });

      if (existingUser) {
        logger.warn('Registration attempt with existing email', { email });
        return {
          success: false,
          error: 'User with this email already exists',
        };
      }

      // Validate password
      const passwordValidation = passwordService.validatePassword(password, {
        email,
        firstName,
        lastName,
      });

      if (!passwordValidation.isValid) {
        return {
          success: false,
          error: passwordValidation.errors.join('. '),
        };
      }

      // Hash password
      const hashedPassword = await passwordService.hashPassword(password);

      // Generate verification token
      const verificationToken = jwtService.generateVerificationToken({
        email: email.toLowerCase(),
        type: 'email_verification',
        sessionId: uuidv4(),
      });

      // Create user in transaction
      const user = await prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            firstName,
            lastName,
            email: email.toLowerCase(),
            password: hashedPassword,
            phone,
            emailVerificationToken: verificationToken,
            emailVerificationExpires: new Date(Date.now() + 3600000), // 1 hour
          },
        });

        // Create user profile
        await tx.userProfile.create({
          data: {
            userId: newUser.id,
          },
        });

        // Store password in history
        await tx.passwordHistory.create({
          data: {
            userId: newUser.id,
            passwordHash: hashedPassword,
          },
        });

        return newUser;
      });

      // Send verification email
      const verificationUrl = `${process.env.FRONTEND_URL}/auth/verify-email?token=${verificationToken}`;
      await emailService.sendEmailVerification(email, {
        firstName,
        verificationUrl,
        expiresIn: '1 hour',
      });

      // Generate tokens
      const tokens = jwtService.generateTokenPair({
        userId: user.id,
        email: user.email,
        role: user.role,
      });

      // Create session
      await this.createSession(user.id, tokens, sessionInfo);

      logger.info('User registered successfully', {
        userId: user.id,
        email: user.email,
      });

      auditLogger.authEvent('register', user.email, true, {
        userId: user.id,
        firstName,
        lastName,
      }, sessionInfo.ipAddress);

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          emailVerified: user.emailVerified,
          role: user.role,
        },
        tokens,
        message: 'Registration successful. Please check your email to verify your account.',
      };
    } catch (error) {
      logger.error('Registration failed', {
        email: data.email,
        error: error instanceof Error ? error.message : error,
      });

      auditLogger.authEvent('register', data.email, false, {
        error: error instanceof Error ? error.message : error,
      }, sessionInfo.ipAddress);

      return {
        success: false,
        error: 'Registration failed. Please try again.',
      };
    }
  }

  /**
   * Authenticate user login
   */
  public async login(data: LoginData, sessionInfo: SessionInfo): Promise<AuthResult> {
    try {
      const { email, password, rememberMe = false, twoFactorCode } = data;

      // Record login attempt
      await this.recordLoginAttempt(email, sessionInfo, false);

      // Find user
      const user = await prisma.user.findUnique({
        where: { email: email.toLowerCase() },
        include: {
          profile: true,
        },
      });

      if (!user) {
        logger.warn('Login attempt with non-existent email', { email });
        return {
          success: false,
          error: 'Invalid credentials',
        };
      }

      // Check if account is locked
      if (user.lockoutUntil && user.lockoutUntil > new Date()) {
        logger.warn('Login attempt on locked account', {
          userId: user.id,
          lockoutUntil: user.lockoutUntil,
        });

        auditLogger.authEvent('login_locked', user.email, false, {
          lockoutUntil: user.lockoutUntil,
        }, sessionInfo.ipAddress);

        return {
          success: false,
          error: 'Account is temporarily locked due to too many failed login attempts',
          lockoutTime: user.lockoutUntil,
        };
      }

      // Check if account is active
      if (!user.isActive) {
        logger.warn('Login attempt on inactive account', { userId: user.id });
        return {
          success: false,
          error: 'Account is disabled. Please contact support.',
        };
      }

      // Verify password
      const isPasswordValid = await passwordService.comparePassword(password, user.password);

      if (!isPasswordValid) {
        // Increment login attempts
        const updatedUser = await this.handleFailedLogin(user);

        logger.warn('Invalid password attempt', {
          userId: user.id,
          loginAttempts: updatedUser.loginAttempts,
        });

        auditLogger.authEvent('login_failed', user.email, false, {
          reason: 'invalid_password',
          attempts: updatedUser.loginAttempts,
        }, sessionInfo.ipAddress);

        return {
          success: false,
          error: 'Invalid credentials',
          lockoutTime: updatedUser.lockoutUntil || undefined,
        };
      }

      // Check if 2FA is enabled and required
      if (user.twoFactorEnabled && !twoFactorCode) {
        return {
          success: false,
          requiresTwoFactor: true,
          message: 'Two-factor authentication required',
        };
      }

      // Verify 2FA code if provided
      if (user.twoFactorEnabled && twoFactorCode) {
        const is2FAValid = await this.verifyTwoFactorCode(user.id, twoFactorCode);
        if (!is2FAValid) {
          logger.warn('Invalid 2FA code', { userId: user.id });
          return {
            success: false,
            error: 'Invalid two-factor authentication code',
          };
        }
      }

      // Reset login attempts on successful login
      await prisma.user.update({
        where: { id: user.id },
        data: {
          loginAttempts: 0,
          lockoutUntil: null,
          lastLoginAt: new Date(),
          lastLoginIp: sessionInfo.ipAddress,
        },
      });

      // Record successful login attempt
      await this.recordLoginAttempt(email, sessionInfo, true);

      // Generate tokens
      const tokens = jwtService.generateTokenPair({
        userId: user.id,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
      });

      // Create session
      await this.createSession(user.id, tokens, sessionInfo, rememberMe);

      // Send login alert for new device/location
      await this.checkAndSendLoginAlert(user, sessionInfo);

      logger.info('User logged in successfully', {
        userId: user.id,
        email: user.email,
      });

      auditLogger.authEvent('login', user.email, true, {
        userId: user.id,
        twoFactorUsed: user.twoFactorEnabled,
        rememberMe,
      }, sessionInfo.ipAddress);

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          emailVerified: user.emailVerified,
          role: user.role,
          twoFactorEnabled: user.twoFactorEnabled,
        },
        tokens,
        message: 'Login successful',
      };
    } catch (error) {
      logger.error('Login failed', {
        email: data.email,
        error: error instanceof Error ? error.message : error,
      });

      auditLogger.authEvent('login_error', data.email, false, {
        error: error instanceof Error ? error.message : error,
      }, sessionInfo.ipAddress);

      return {
        success: false,
        error: 'Login failed. Please try again.',
      };
    }
  }

  /**
   * Logout user
   */
  public async logout(token: string, sessionInfo: SessionInfo): Promise<AuthResult> {
    try {
      // Verify and decode token
      const decoded = await jwtService.verifyAccessToken(token);

      // Blacklist the token
      await jwtService.blacklistToken(token);

      // Remove session from database and Redis
      await this.removeSession(decoded.sessionId!, decoded.userId);

      logger.info('User logged out successfully', {
        userId: decoded.userId,
        sessionId: decoded.sessionId,
      });

      auditLogger.authEvent('logout', decoded.email, true, {
        userId: decoded.userId,
        sessionId: decoded.sessionId,
      }, sessionInfo.ipAddress);

      return {
        success: true,
        message: 'Logout successful',
      };
    } catch (error) {
      logger.error('Logout failed', {
        error: error instanceof Error ? error.message : error,
      });

      return {
        success: false,
        error: 'Logout failed',
      };
    }
  }

  /**
   * Refresh access token
   */
  public async refreshToken(refreshToken: string): Promise<AuthResult> {
    try {
      // Verify refresh token
      const decoded = await jwtService.verifyRefreshToken(refreshToken);

      // Find user and session
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
      });

      if (!user || !user.isActive) {
        throw new Error('User not found or inactive');
      }

      const session = await prisma.userSession.findFirst({
        where: {
          userId: user.id,
          refreshToken,
          isActive: true,
          expiresAt: { gt: new Date() },
        },
      });

      if (!session) {
        throw new Error('Invalid or expired refresh token');
      }

      // Generate new token pair
      const tokens = jwtService.generateTokenPair({
        userId: user.id,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
        sessionId: decoded.sessionId,
      });

      // Update session with new tokens
      await prisma.userSession.update({
        where: { id: session.id },
        data: {
          token: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresAt: new Date(Date.now() + tokens.refreshExpiresIn * 1000),
          lastActivityAt: new Date(),
        },
      });

      // Update Redis session
      await jwtService.storeSession(decoded.sessionId!, user.id, {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        userId: user.id,
      });

      logger.info('Token refreshed successfully', {
        userId: user.id,
        sessionId: decoded.sessionId,
      });

      return {
        success: true,
        tokens,
        message: 'Token refreshed successfully',
      };
    } catch (error) {
      logger.error('Token refresh failed', {
        error: error instanceof Error ? error.message : error,
      });

      return {
        success: false,
        error: 'Token refresh failed',
      };
    }
  }

  /**
   * Verify email address
   */
  public async verifyEmail(token: string): Promise<AuthResult> {
    try {
      // Verify token
      const decoded = jwtService.verifyVerificationToken(token);

      if (decoded.type !== 'email_verification') {
        throw new Error('Invalid token type');
      }

      // Find user
      const user = await prisma.user.findUnique({
        where: { email: decoded.email },
      });

      if (!user) {
        throw new Error('User not found');
      }

      if (user.emailVerified) {
        return {
          success: true,
          message: 'Email already verified',
        };
      }

      // Update user
      await prisma.user.update({
        where: { id: user.id },
        data: {
          emailVerified: true,
          emailVerificationToken: null,
          emailVerificationExpires: null,
        },
      });

      // Send welcome email
      await emailService.sendWelcomeEmail(user.email, {
        firstName: user.firstName,
        lastName: user.lastName,
        loginUrl: `${process.env.FRONTEND_URL}/auth/login`,
      });

      logger.info('Email verified successfully', {
        userId: user.id,
        email: user.email,
      });

      auditLogger.authEvent('email_verified', user.email, true, {
        userId: user.id,
      }, '');

      return {
        success: true,
        message: 'Email verified successfully',
      };
    } catch (error) {
      logger.error('Email verification failed', {
        error: error instanceof Error ? error.message : error,
      });

      return {
        success: false,
        error: 'Email verification failed or token expired',
      };
    }
  }

  /**
   * Send password reset email
   */
  public async forgotPassword(email: string): Promise<AuthResult> {
    try {
      const user = await prisma.user.findUnique({
        where: { email: email.toLowerCase() },
      });

      // Always return success to prevent email enumeration
      const successResponse = {
        success: true,
        message: 'If an account with that email exists, a password reset email has been sent',
      };

      if (!user) {
        logger.warn('Password reset requested for non-existent email', { email });
        return successResponse;
      }

      // Generate reset token
      const resetToken = jwtService.generateVerificationToken({
        userId: user.id,
        email: user.email,
        type: 'password_reset',
        sessionId: uuidv4(),
      });

      // Store reset token
      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetToken: resetToken,
          passwordResetExpires: new Date(Date.now() + 1800000), // 30 minutes
        },
      });

      // Send reset email
      const resetUrl = `${process.env.FRONTEND_URL}/auth/reset-password?token=${resetToken}`;
      await emailService.sendPasswordReset(user.email, {
        firstName: user.firstName,
        resetUrl,
        expiresIn: '30 minutes',
      });

      logger.info('Password reset email sent', {
        userId: user.id,
        email: user.email,
      });

      return successResponse;
    } catch (error) {
      logger.error('Forgot password failed', {
        email,
        error: error instanceof Error ? error.message : error,
      });

      return {
        success: false,
        error: 'Failed to process password reset request',
      };
    }
  }

  /**
   * Reset password using reset token
   */
  public async resetPassword(token: string, newPassword: string): Promise<AuthResult> {
    try {
      // Verify token
      const decoded = jwtService.verifyVerificationToken(token);

      if (decoded.type !== 'password_reset') {
        throw new Error('Invalid token type');
      }

      // Find user
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        include: {
          passwordHistory: {
            orderBy: { createdAt: 'desc' },
            take: config.security.passwordHistory,
          },
        },
      });

      if (!user || user.passwordResetToken !== token) {
        throw new Error('Invalid or expired reset token');
      }

      if (user.passwordResetExpires && user.passwordResetExpires < new Date()) {
        throw new Error('Reset token expired');
      }

      // Validate new password
      const passwordValidation = passwordService.validatePassword(newPassword, {
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      });

      if (!passwordValidation.isValid) {
        return {
          success: false,
          error: passwordValidation.errors.join('. '),
        };
      }

      // Check password history
      for (const oldPassword of user.passwordHistory) {
        const isSamePassword = await passwordService.comparePassword(
          newPassword,
          oldPassword.passwordHash
        );
        if (isSamePassword) {
          return {
            success: false,
            error: 'Cannot reuse a recent password',
          };
        }
      }

      // Hash new password
      const hashedPassword = await passwordService.hashPassword(newPassword);

      // Update user and password history in transaction
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: {
            password: hashedPassword,
            passwordResetToken: null,
            passwordResetExpires: null,
            loginAttempts: 0,
            lockoutUntil: null,
          },
        });

        await tx.passwordHistory.create({
          data: {
            userId: user.id,
            passwordHash: hashedPassword,
          },
        });

        // Clean up old password history
        const oldPasswords = await tx.passwordHistory.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: 'desc' },
          skip: config.security.passwordHistory,
        });

        if (oldPasswords.length > 0) {
          await tx.passwordHistory.deleteMany({
            where: {
              id: { in: oldPasswords.map(p => p.id) },
            },
          });
        }
      });

      // Invalidate all user sessions
      await this.invalidateAllUserSessions(user.id);

      logger.info('Password reset successfully', {
        userId: user.id,
        email: user.email,
      });

      auditLogger.authEvent('password_reset', user.email, true, {
        userId: user.id,
      }, '');

      return {
        success: true,
        message: 'Password reset successfully. Please log in with your new password.',
      };
    } catch (error) {
      logger.error('Password reset failed', {
        error: error instanceof Error ? error.message : error,
      });

      return {
        success: false,
        error: 'Password reset failed or token expired',
      };
    }
  }

  /**
   * Get current user information
   */
  public async getCurrentUser(token: string): Promise<AuthResult> {
    try {
      // Verify token
      const decoded = await jwtService.verifyAccessToken(token);

      // Find user with profile
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        include: {
          profile: true,
        },
      });

      if (!user || !user.isActive) {
        throw new Error('User not found or inactive');
      }

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phone,
          avatar: user.avatar,
          emailVerified: user.emailVerified,
          phoneVerified: user.phoneVerified,
          role: user.role,
          permissions: user.permissions,
          twoFactorEnabled: user.twoFactorEnabled,
          lastLoginAt: user.lastLoginAt,
          profile: user.profile,
        },
      };
    } catch (error) {
      logger.error('Get current user failed', {
        error: error instanceof Error ? error.message : error,
      });

      return {
        success: false,
        error: 'Failed to get user information',
      };
    }
  }

  /**
   * Create user session
   */
  private async createSession(
    userId: string,
    tokens: TokenPair,
    sessionInfo: SessionInfo,
    rememberMe: boolean = false
  ): Promise<UserSession> {
    const sessionId = uuidv4();
    const expiresAt = new Date(Date.now() + (rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000));

    // Create session in database
    const session = await prisma.userSession.create({
      data: {
        id: sessionId,
        userId,
        token: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        deviceInfo: sessionInfo.deviceInfo,
        ipAddress: sessionInfo.ipAddress,
        userAgent: sessionInfo.userAgent,
        location: sessionInfo.location,
        expiresAt,
      },
    });

    // Store session in Redis
    await jwtService.storeSession(sessionId, userId, {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      userId,
      deviceInfo: sessionInfo.deviceInfo,
      ipAddress: sessionInfo.ipAddress,
    });

    return session;
  }

  /**
   * Remove user session
   */
  private async removeSession(sessionId: string, userId: string): Promise<void> {
    try {
      // Remove from database
      await prisma.userSession.updateMany({
        where: {
          id: sessionId,
          userId,
        },
        data: {
          isActive: false,
        },
      });

      // Remove from Redis
      await jwtService.removeSession(sessionId, userId);
    } catch (error) {
      logger.error('Failed to remove session', {
        sessionId,
        userId,
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  /**
   * Handle failed login attempt
   */
  private async handleFailedLogin(user: User): Promise<User> {
    const newAttempts = user.loginAttempts + 1;
    let lockoutUntil: Date | null = null;

    if (newAttempts >= config.security.maxLoginAttempts) {
      lockoutUntil = new Date(Date.now() + config.security.lockoutDuration);
    }

    return await prisma.user.update({
      where: { id: user.id },
      data: {
        loginAttempts: newAttempts,
        lockoutUntil,
      },
    });
  }

  /**
   * Record login attempt
   */
  private async recordLoginAttempt(
    email: string,
    sessionInfo: SessionInfo,
    success: boolean,
    failureReason?: string
  ): Promise<void> {
    try {
      await prisma.loginAttempt.create({
        data: {
          email: email.toLowerCase(),
          ipAddress: sessionInfo.ipAddress,
          userAgent: sessionInfo.userAgent,
          success,
          failureReason,
          location: sessionInfo.location,
        },
      });
    } catch (error) {
      logger.error('Failed to record login attempt', {
        email,
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  /**
   * Verify two-factor authentication code
   */
  private async verifyTwoFactorCode(userId: string, code: string): Promise<boolean> {
    // This would integrate with a 2FA library like speakeasy
    // For now, return a placeholder implementation
    return true;
  }

  /**
   * Check and send login alert for new devices/locations
   */
  private async checkAndSendLoginAlert(user: User, sessionInfo: SessionInfo): Promise<void> {
    try {
      // Check if this is a new device/location
      const recentSessions = await prisma.userSession.findMany({
        where: {
          userId: user.id,
          createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }, // Last 7 days
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      });

      const isNewDevice = !recentSessions.some(session =>
        session.ipAddress === sessionInfo.ipAddress ||
        session.userAgent === sessionInfo.userAgent
      );

      if (isNewDevice && recentSessions.length > 0) {
        await emailService.sendLoginAlert(user.email, {
          loginTime: new Date().toLocaleString(),
          location: sessionInfo.location || 'Unknown',
          device: sessionInfo.userAgent || 'Unknown device',
          ipAddress: sessionInfo.ipAddress,
        });
      }
    } catch (error) {
      logger.error('Failed to send login alert', {
        userId: user.id,
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  /**
   * Invalidate all user sessions
   */
  private async invalidateAllUserSessions(userId: string): Promise<void> {
    try {
      // Update database sessions
      await prisma.userSession.updateMany({
        where: { userId },
        data: { isActive: false },
      });

      // Invalidate Redis sessions
      await jwtService.invalidateUserSessions(userId);
    } catch (error) {
      logger.error('Failed to invalidate user sessions', {
        userId,
        error: error instanceof Error ? error.message : error,
      });
    }
  }
}

// Export singleton instance
export const authService = new AuthService();
export default authService;
