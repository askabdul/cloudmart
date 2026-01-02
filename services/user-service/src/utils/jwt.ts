import jwt from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";
import { config } from "../config/config";
import { logger } from "./logger";
import { redisService } from "./redis";

export interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  sessionId?: string;
  type?: "access" | "refresh" | "email_verification" | "password_reset";
  permissions?: string[];
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresIn: number;
}

export interface VerificationTokenPayload {
  userId?: string;
  email: string;
  type: "email_verification" | "password_reset";
  sessionId: string;
}

class JWTService {
  private readonly accessTokenSecret: string;
  private readonly refreshTokenSecret: string;
  private readonly accessTokenExpiry: string;
  private readonly refreshTokenExpiry: string;
  private readonly issuer: string;
  private readonly audience: string;

  constructor() {
    this.accessTokenSecret = config.jwt.secret;
    this.refreshTokenSecret = config.jwt.refreshSecret;
    this.accessTokenExpiry = config.jwt.expiresIn;
    this.refreshTokenExpiry = config.jwt.refreshExpiresIn;
    this.issuer = config.jwt.issuer;
    this.audience = config.jwt.audience;
  }

  /**
   * Generate access token
   */
  public generateAccessToken(payload: JWTPayload): string {
    try {
      const sessionId = payload.sessionId || uuidv4();

      const tokenPayload = {
        ...payload,
        sessionId,
        type: "access" as const,
        iat: Math.floor(Date.now() / 1000),
        jti: uuidv4(), // JWT ID for token tracking
      };

      const token = jwt.sign(tokenPayload, this.accessTokenSecret, {
        expiresIn: this.accessTokenExpiry,
        issuer: this.issuer,
        audience: this.audience,
        algorithm: "HS256",
      });

      logger.debug("Access token generated", {
        userId: payload.userId,
        sessionId,
        expiresIn: this.accessTokenExpiry,
      });

      return token;
    } catch (error) {
      logger.error("Failed to generate access token", {
        userId: payload.userId,
        error: error instanceof Error ? error.message : error,
      });
      throw new Error("Token generation failed");
    }
  }

  /**
   * Generate refresh token
   */
  public generateRefreshToken(payload: JWTPayload): string {
    try {
      const sessionId = payload.sessionId || uuidv4();

      const tokenPayload = {
        userId: payload.userId,
        email: payload.email,
        sessionId,
        type: "refresh" as const,
        iat: Math.floor(Date.now() / 1000),
        jti: uuidv4(),
      };

      const token = jwt.sign(tokenPayload, this.refreshTokenSecret, {
        expiresIn: this.refreshTokenExpiry,
        issuer: this.issuer,
        audience: this.audience,
        algorithm: "HS256",
      });

      logger.debug("Refresh token generated", {
        userId: payload.userId,
        sessionId,
        expiresIn: this.refreshTokenExpiry,
      });

      return token;
    } catch (error) {
      logger.error("Failed to generate refresh token", {
        userId: payload.userId,
        error: error instanceof Error ? error.message : error,
      });
      throw new Error("Refresh token generation failed");
    }
  }

  /**
   * Generate token pair (access + refresh)
   */
  public generateTokenPair(payload: JWTPayload): TokenPair {
    const sessionId = uuidv4();
    const payloadWithSession = { ...payload, sessionId };

    const accessToken = this.generateAccessToken(payloadWithSession);
    const refreshToken = this.generateRefreshToken(payloadWithSession);

    // Calculate expiry times in seconds
    const expiresIn = this.parseExpiryTime(this.accessTokenExpiry);
    const refreshExpiresIn = this.parseExpiryTime(this.refreshTokenExpiry);

    return {
      accessToken,
      refreshToken,
      expiresIn,
      refreshExpiresIn,
    };
  }

  /**
   * Generate verification token (for email verification, password reset)
   */
  public generateVerificationToken(payload: VerificationTokenPayload): string {
    try {
      const tokenPayload = {
        ...payload,
        iat: Math.floor(Date.now() / 1000),
        jti: uuidv4(),
      };

      // Use shorter expiry for verification tokens
      const expiresIn = payload.type === "email_verification" ? "1h" : "30m";

      const token = jwt.sign(tokenPayload, this.accessTokenSecret, {
        expiresIn,
        issuer: this.issuer,
        audience: this.audience,
        algorithm: "HS256",
      });

      logger.debug("Verification token generated", {
        email: payload.email,
        type: payload.type,
        expiresIn,
      });

      return token;
    } catch (error) {
      logger.error("Failed to generate verification token", {
        email: payload.email,
        type: payload.type,
        error: error instanceof Error ? error.message : error,
      });
      throw new Error("Verification token generation failed");
    }
  }

  /**
   * Verify access token
   */
  public async verifyAccessToken(token: string): Promise<JWTPayload> {
    try {
      // Check if token is blacklisted
      const isBlacklisted = await this.isTokenBlacklisted(token);
      if (isBlacklisted) {
        throw new Error("Token has been revoked");
      }

      const decoded = jwt.verify(token, this.accessTokenSecret, {
        issuer: this.issuer,
        audience: this.audience,
        algorithms: ["HS256"],
      }) as JWTPayload & { jti: string; iat: number; exp: number };

      // Verify token type
      if (decoded.type !== "access") {
        throw new Error("Invalid token type");
      }

      logger.debug("Access token verified", {
        userId: decoded.userId,
        sessionId: decoded.sessionId,
      });

      return decoded;
    } catch (error) {
      logger.warn("Access token verification failed", {
        error: error instanceof Error ? error.message : error,
      });

      if (error instanceof jwt.JsonWebTokenError) {
        throw new Error("Invalid token");
      }
      if (error instanceof jwt.TokenExpiredError) {
        throw new Error("Token expired");
      }

      throw error;
    }
  }

  /**
   * Verify refresh token
   */
  public async verifyRefreshToken(token: string): Promise<JWTPayload> {
    try {
      // Check if token is blacklisted
      const isBlacklisted = await this.isTokenBlacklisted(token);
      if (isBlacklisted) {
        throw new Error("Refresh token has been revoked");
      }

      const decoded = jwt.verify(token, this.refreshTokenSecret, {
        issuer: this.issuer,
        audience: this.audience,
        algorithms: ["HS256"],
      }) as JWTPayload & { jti: string; iat: number; exp: number };

      // Verify token type
      if (decoded.type !== "refresh") {
        throw new Error("Invalid token type");
      }

      logger.debug("Refresh token verified", {
        userId: decoded.userId,
        sessionId: decoded.sessionId,
      });

      return decoded;
    } catch (error) {
      logger.warn("Refresh token verification failed", {
        error: error instanceof Error ? error.message : error,
      });

      if (error instanceof jwt.JsonWebTokenError) {
        throw new Error("Invalid refresh token");
      }
      if (error instanceof jwt.TokenExpiredError) {
        throw new Error("Refresh token expired");
      }

      throw error;
    }
  }

  /**
   * Verify verification token (email verification, password reset)
   */
  public verifyVerificationToken(token: string): VerificationTokenPayload {
    try {
      const decoded = jwt.verify(token, this.accessTokenSecret, {
        issuer: this.issuer,
        audience: this.audience,
        algorithms: ["HS256"],
      }) as VerificationTokenPayload & {
        jti: string;
        iat: number;
        exp: number;
      };

      // Verify token type
      if (!["email_verification", "password_reset"].includes(decoded.type)) {
        throw new Error("Invalid token type");
      }

      logger.debug("Verification token verified", {
        email: decoded.email,
        type: decoded.type,
      });

      return decoded;
    } catch (error) {
      logger.warn("Verification token verification failed", {
        error: error instanceof Error ? error.message : error,
      });

      if (error instanceof jwt.JsonWebTokenError) {
        throw new Error("Invalid verification token");
      }
      if (error instanceof jwt.TokenExpiredError) {
        throw new Error("Verification token expired");
      }

      throw error;
    }
  }

  /**
   * Blacklist a token
   */
  public async blacklistToken(token: string): Promise<void> {
    try {
      const decoded = jwt.decode(token) as any;
      if (!decoded || !decoded.exp) {
        throw new Error("Invalid token format");
      }

      // Calculate TTL based on token expiry
      const now = Math.floor(Date.now() / 1000);
      const ttl = decoded.exp - now;

      if (ttl > 0) {
        const redis = redisService.getClient();
        const key = `${config.redis.keyPrefix}blacklist:${this.getTokenHash(token)}`;

        await redis.setEx(key, ttl, "true");

        logger.info("Token blacklisted", {
          tokenHash: this.getTokenHash(token),
          ttl,
        });
      }
    } catch (error) {
      logger.error("Failed to blacklist token", {
        error: error instanceof Error ? error.message : error,
      });
      throw new Error("Token blacklisting failed");
    }
  }

  /**
   * Check if token is blacklisted
   */
  public async isTokenBlacklisted(token: string): Promise<boolean> {
    try {
      const redis = redisService.getClient();
      const key = `${config.redis.keyPrefix}blacklist:${this.getTokenHash(token)}`;

      const result = await redis.get(key);
      return result === "true";
    } catch (error) {
      logger.error("Failed to check token blacklist", {
        error: error instanceof Error ? error.message : error,
      });
      // In case of Redis error, don't block the verification
      return false;
    }
  }

  /**
   * Invalidate all user sessions
   */
  public async invalidateUserSessions(userId: string): Promise<void> {
    try {
      const redis = redisService.getClient();
      const pattern = `${config.redis.keyPrefix}session:${userId}:*`;

      const keys = await redis.keys(pattern);
      if (keys.length > 0) {
        await redis.del(...keys);
      }

      logger.info("User sessions invalidated", {
        userId,
        sessionsCount: keys.length,
      });
    } catch (error) {
      logger.error("Failed to invalidate user sessions", {
        userId,
        error: error instanceof Error ? error.message : error,
      });
      throw new Error("Session invalidation failed");
    }
  }

  /**
   * Store session data in Redis
   */
  public async storeSession(
    sessionId: string,
    userId: string,
    data: any,
  ): Promise<void> {
    try {
      const redis = redisService.getClient();
      const key = `${config.redis.keyPrefix}session:${userId}:${sessionId}`;

      await redis.setEx(key, config.redis.ttl.session, JSON.stringify(data));

      logger.debug("Session stored", {
        sessionId,
        userId,
      });
    } catch (error) {
      logger.error("Failed to store session", {
        sessionId,
        userId,
        error: error instanceof Error ? error.message : error,
      });
      throw new Error("Session storage failed");
    }
  }

  /**
   * Get session data from Redis
   */
  public async getSession(
    sessionId: string,
    userId: string,
  ): Promise<any | null> {
    try {
      const redis = redisService.getClient();
      const key = `${config.redis.keyPrefix}session:${userId}:${sessionId}`;

      const data = await redis.get(key);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      logger.error("Failed to get session", {
        sessionId,
        userId,
        error: error instanceof Error ? error.message : error,
      });
      return null;
    }
  }

  /**
   * Remove session from Redis
   */
  public async removeSession(sessionId: string, userId: string): Promise<void> {
    try {
      const redis = redisService.getClient();
      const key = `${config.redis.keyPrefix}session:${userId}:${sessionId}`;

      await redis.del(key);

      logger.debug("Session removed", {
        sessionId,
        userId,
      });
    } catch (error) {
      logger.error("Failed to remove session", {
        sessionId,
        userId,
        error: error instanceof Error ? error.message : error,
      });
      // Don't throw error for cleanup operations
    }
  }

  /**
   * Get token hash for blacklisting
   */
  private getTokenHash(token: string): string {
    const crypto = require("crypto");
    return crypto
      .createHash("sha256")
      .update(token)
      .digest("hex")
      .substring(0, 32);
  }

  /**
   * Parse expiry time string to seconds
   */
  private parseExpiryTime(expiryStr: string): number {
    const match = expiryStr.match(/^(\d+)([smhd])$/);
    if (!match) {
      return 3600; // Default 1 hour
    }

    const [, value, unit] = match;
    const num = parseInt(value, 10);

    switch (unit) {
      case "s":
        return num;
      case "m":
        return num * 60;
      case "h":
        return num * 3600;
      case "d":
        return num * 86400;
      default:
        return 3600;
    }
  }

  /**
   * Get token expiry date
   */
  public getTokenExpiryDate(token: string): Date | null {
    try {
      const decoded = jwt.decode(token) as any;
      if (decoded && decoded.exp) {
        return new Date(decoded.exp * 1000);
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Check if token will expire soon (within specified minutes)
   */
  public isTokenExpiringSoon(
    token: string,
    thresholdMinutes: number = 5,
  ): boolean {
    const expiryDate = this.getTokenExpiryDate(token);
    if (!expiryDate) return true;

    const now = new Date();
    const threshold = new Date(now.getTime() + thresholdMinutes * 60 * 1000);

    return expiryDate <= threshold;
  }
}

// Export singleton instance
export const jwtService = new JWTService();
export default jwtService;
