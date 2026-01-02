import { createClient, RedisClientType } from "redis";
import { config } from "../config/config";
import { logger } from "./logger";

class RedisService {
  private static instance: RedisService;
  private client: RedisClientType;
  private isConnected: boolean = false;

  private constructor() {
    this.client = createClient({
      url: config.redis.url,
      password: config.redis.password,
      database: config.redis.db,
      socket: {
        connectTimeout: 10000,
        lazyConnect: true,
        reconnectStrategy: (retries) => {
          if (retries > 10) {
            logger.error("Redis reconnection failed after 10 attempts");
            return new Error("Redis connection failed");
          }
          return Math.min(retries * 100, 3000);
        },
      },
    });

    this.setupEventListeners();
  }

  public static getInstance(): RedisService {
    if (!RedisService.instance) {
      RedisService.instance = new RedisService();
    }
    return RedisService.instance;
  }

  public get redis(): RedisClientType {
    return this.client;
  }

  public getClient(): RedisClientType {
    return this.client;
  }

  public get connected(): boolean {
    return this.isConnected;
  }

  private setupEventListeners(): void {
    this.client.on("connect", () => {
      logger.info("Redis client connected");
      this.isConnected = true;
    });

    this.client.on("ready", () => {
      logger.info("Redis client ready");
    });

    this.client.on("error", (error) => {
      logger.error("Redis client error", { error: error.message });
      this.isConnected = false;
    });

    this.client.on("end", () => {
      logger.info("Redis client disconnected");
      this.isConnected = false;
    });

    this.client.on("reconnecting", () => {
      logger.info("Redis client reconnecting");
    });
  }

  public async connect(): Promise<void> {
    try {
      if (!this.isConnected) {
        await this.client.connect();
        logger.info("Connected to Redis successfully");
      }
    } catch (error) {
      logger.error("Failed to connect to Redis", {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async disconnect(): Promise<void> {
    try {
      if (this.isConnected) {
        await this.client.quit();
        logger.info("Disconnected from Redis successfully");
      }
    } catch (error) {
      logger.error("Failed to disconnect from Redis", {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async healthCheck(): Promise<boolean> {
    try {
      const result = await this.client.ping();
      return result === "PONG";
    } catch (error) {
      logger.error("Redis health check failed", {
        error: error instanceof Error ? error.message : error,
      });
      return false;
    }
  }

  // Key management with prefix
  private getKey(key: string): string {
    return `${config.redis.keyPrefix}${key}`;
  }

  // Session management
  public async setSession(
    sessionId: string,
    sessionData: any,
    ttl: number = config.redis.ttl.session,
  ): Promise<void> {
    try {
      const key = this.getKey(`session:${sessionId}`);
      await this.client.setEx(key, ttl, JSON.stringify(sessionData));

      logger.debug("Session stored in Redis", { sessionId, ttl });
    } catch (error) {
      logger.error("Failed to store session in Redis", {
        sessionId,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async getSession(sessionId: string): Promise<any | null> {
    try {
      const key = this.getKey(`session:${sessionId}`);
      const sessionData = await this.client.get(key);

      if (sessionData) {
        logger.debug("Session retrieved from Redis", { sessionId });
        return JSON.parse(sessionData);
      }

      return null;
    } catch (error) {
      logger.error("Failed to retrieve session from Redis", {
        sessionId,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async deleteSession(sessionId: string): Promise<void> {
    try {
      const key = this.getKey(`session:${sessionId}`);
      await this.client.del(key);

      logger.debug("Session deleted from Redis", { sessionId });
    } catch (error) {
      logger.error("Failed to delete session from Redis", {
        sessionId,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Rate limiting
  public async incrementRateLimit(
    identifier: string,
    window: number = config.redis.ttl.rateLimiting,
    limit: number = 100,
  ): Promise<{ count: number; ttl: number; blocked: boolean }> {
    try {
      const key = this.getKey(`rate_limit:${identifier}`);
      const pipeline = this.client.multi();

      pipeline.incr(key);
      pipeline.expire(key, window);
      pipeline.ttl(key);

      const results = await pipeline.exec();
      const count = results[0] as number;
      const ttl = results[2] as number;

      const blocked = count > limit;

      logger.debug("Rate limit checked", {
        identifier,
        count,
        limit,
        blocked,
        ttl,
      });

      return { count, ttl, blocked };
    } catch (error) {
      logger.error("Failed to check rate limit", {
        identifier,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async resetRateLimit(identifier: string): Promise<void> {
    try {
      const key = this.getKey(`rate_limit:${identifier}`);
      await this.client.del(key);

      logger.debug("Rate limit reset", { identifier });
    } catch (error) {
      logger.error("Failed to reset rate limit", {
        identifier,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Caching
  public async set(key: string, value: any, ttl?: number): Promise<void> {
    try {
      const redisKey = this.getKey(key);
      const serializedValue = JSON.stringify(value);

      if (ttl) {
        await this.client.setEx(redisKey, ttl, serializedValue);
      } else {
        await this.client.set(redisKey, serializedValue);
      }

      logger.debug("Value stored in Redis", { key, ttl });
    } catch (error) {
      logger.error("Failed to store value in Redis", {
        key,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async get(key: string): Promise<any | null> {
    try {
      const redisKey = this.getKey(key);
      const value = await this.client.get(redisKey);

      if (value) {
        logger.debug("Value retrieved from Redis", { key });
        return JSON.parse(value);
      }

      return null;
    } catch (error) {
      logger.error("Failed to retrieve value from Redis", {
        key,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async delete(key: string): Promise<void> {
    try {
      const redisKey = this.getKey(key);
      await this.client.del(redisKey);

      logger.debug("Value deleted from Redis", { key });
    } catch (error) {
      logger.error("Failed to delete value from Redis", {
        key,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async exists(key: string): Promise<boolean> {
    try {
      const redisKey = this.getKey(key);
      const exists = await this.client.exists(redisKey);
      return exists === 1;
    } catch (error) {
      logger.error("Failed to check key existence in Redis", {
        key,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Email verification tokens
  public async setEmailVerificationToken(
    email: string,
    token: string,
    ttl: number = config.redis.ttl.emailVerification,
  ): Promise<void> {
    try {
      const key = this.getKey(`email_verification:${email}`);
      await this.client.setEx(key, ttl, token);

      logger.debug("Email verification token stored", { email, ttl });
    } catch (error) {
      logger.error("Failed to store email verification token", {
        email,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async getEmailVerificationToken(
    email: string,
  ): Promise<string | null> {
    try {
      const key = this.getKey(`email_verification:${email}`);
      const token = await this.client.get(key);

      if (token) {
        logger.debug("Email verification token retrieved", { email });
      }

      return token;
    } catch (error) {
      logger.error("Failed to retrieve email verification token", {
        email,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async deleteEmailVerificationToken(email: string): Promise<void> {
    try {
      const key = this.getKey(`email_verification:${email}`);
      await this.client.del(key);

      logger.debug("Email verification token deleted", { email });
    } catch (error) {
      logger.error("Failed to delete email verification token", {
        email,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Password reset tokens
  public async setPasswordResetToken(
    email: string,
    token: string,
    ttl: number = config.redis.ttl.passwordReset,
  ): Promise<void> {
    try {
      const key = this.getKey(`password_reset:${email}`);
      await this.client.setEx(key, ttl, token);

      logger.debug("Password reset token stored", { email, ttl });
    } catch (error) {
      logger.error("Failed to store password reset token", {
        email,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async getPasswordResetToken(email: string): Promise<string | null> {
    try {
      const key = this.getKey(`password_reset:${email}`);
      const token = await this.client.get(key);

      if (token) {
        logger.debug("Password reset token retrieved", { email });
      }

      return token;
    } catch (error) {
      logger.error("Failed to retrieve password reset token", {
        email,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async deletePasswordResetToken(email: string): Promise<void> {
    try {
      const key = this.getKey(`password_reset:${email}`);
      await this.client.del(key);

      logger.debug("Password reset token deleted", { email });
    } catch (error) {
      logger.error("Failed to delete password reset token", {
        email,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Two-factor authentication
  public async setTwoFactorToken(
    userId: string,
    token: string,
    ttl: number = config.redis.ttl.twoFactor,
  ): Promise<void> {
    try {
      const key = this.getKey(`2fa:${userId}`);
      await this.client.setEx(key, ttl, token);

      logger.debug("Two-factor token stored", { userId, ttl });
    } catch (error) {
      logger.error("Failed to store two-factor token", {
        userId,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async getTwoFactorToken(userId: string): Promise<string | null> {
    try {
      const key = this.getKey(`2fa:${userId}`);
      const token = await this.client.get(key);

      if (token) {
        logger.debug("Two-factor token retrieved", { userId });
      }

      return token;
    } catch (error) {
      logger.error("Failed to retrieve two-factor token", {
        userId,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async deleteTwoFactorToken(userId: string): Promise<void> {
    try {
      const key = this.getKey(`2fa:${userId}`);
      await this.client.del(key);

      logger.debug("Two-factor token deleted", { userId });
    } catch (error) {
      logger.error("Failed to delete two-factor token", {
        userId,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Lock management for preventing concurrent operations
  public async acquireLock(
    lockKey: string,
    ttl: number = 30,
    retries: number = 3,
  ): Promise<boolean> {
    try {
      const key = this.getKey(`lock:${lockKey}`);
      const lockValue = Date.now().toString();

      for (let i = 0; i < retries; i++) {
        const result = await this.client.setNX(key, lockValue);

        if (result) {
          await this.client.expire(key, ttl);
          logger.debug("Lock acquired", { lockKey, ttl });
          return true;
        }

        // Wait before retrying
        await new Promise((resolve) => setTimeout(resolve, 100 * (i + 1)));
      }

      logger.debug("Failed to acquire lock after retries", {
        lockKey,
        retries,
      });
      return false;
    } catch (error) {
      logger.error("Failed to acquire lock", {
        lockKey,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async releaseLock(lockKey: string): Promise<void> {
    try {
      const key = this.getKey(`lock:${lockKey}`);
      await this.client.del(key);

      logger.debug("Lock released", { lockKey });
    } catch (error) {
      logger.error("Failed to release lock", {
        lockKey,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Cleanup expired keys
  public async cleanup(): Promise<void> {
    try {
      // This is handled automatically by Redis TTL
      // But we can implement custom cleanup logic here if needed
      logger.info("Redis cleanup completed");
    } catch (error) {
      logger.error("Redis cleanup failed", {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Get Redis statistics
  public async getStats(): Promise<any> {
    try {
      const info = await this.client.info();
      const memory = await this.client.info("memory");
      const keyspace = await this.client.info("keyspace");

      return {
        connected: this.isConnected,
        info,
        memory,
        keyspace,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      logger.error("Failed to get Redis stats", {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }
}

// Export singleton instance
const redisService = RedisService.getInstance();
export const redisClient = redisService;
export { redisService };
export default redisService;
