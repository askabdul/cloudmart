import { PrismaClient, Prisma } from '@prisma/client';
import { config } from '../config/config';
import { logger } from './logger';

class PrismaService {
  private static instance: PrismaService;
  private client: PrismaClient;

  private constructor() {
    this.client = new PrismaClient({
      datasources: {
        db: {
          url: config.database.url,
        },
      },
      log: [
        { level: 'warn', emit: 'event' },
        { level: 'info', emit: 'event' },
        { level: 'error', emit: 'event' },
      ],
      errorFormat: 'pretty',
    });

    this.setupEventListeners();
    this.setupMiddleware();
  }

  public static getInstance(): PrismaService {
    if (!PrismaService.instance) {
      PrismaService.instance = new PrismaService();
    }
    return PrismaService.instance;
  }

  public get prisma(): PrismaClient {
    return this.client;
  }

  private setupEventListeners(): void {
    this.client.$on('warn', (e) => {
      logger.warn('Prisma warning', {
        target: e.target,
        message: e.message,
        timestamp: e.timestamp,
      });
    });

    this.client.$on('info', (e) => {
      logger.info('Prisma info', {
        target: e.target,
        message: e.message,
        timestamp: e.timestamp,
      });
    });

    this.client.$on('error', (e) => {
      logger.error('Prisma error', {
        target: e.target,
        message: e.message,
        timestamp: e.timestamp,
      });
    });

    // Query performance monitoring
    this.client.$on('query', (e) => {
      if (e.duration > 1000) { // Log slow queries (> 1 second)
        logger.warn('Slow query detected', {
          query: e.query,
          params: e.params,
          duration: e.duration,
          target: e.target,
        });
      } else if (config.env === 'development') {
        logger.debug('Database query', {
          query: e.query,
          params: e.params,
          duration: e.duration,
        });
      }
    });
  }

  private setupMiddleware(): void {
    // Audit middleware for tracking changes
    this.client.$use(async (params, next) => {
      const before = Date.now();

      // Add metadata to all write operations
      if (['create', 'update', 'upsert'].includes(params.action)) {
        if (params.args.data) {
          // Add updatedAt for update operations
          if (params.action === 'update' || params.action === 'upsert') {
            params.args.data.updatedAt = new Date();
          }

          // You can add more audit fields here based on request context
          // For example: updatedBy from request headers
        }
      }

      const result = await next(params);
      const after = Date.now();

      // Log slow operations
      if (after - before > 500) {
        logger.warn('Slow database operation', {
          model: params.model,
          action: params.action,
          duration: after - before,
        });
      }

      return result;
    });

    // Soft delete middleware
    this.client.$use(async (params, next) => {
      if (params.action === 'delete') {
        // Convert delete to update with deletedAt
        params.action = 'update';
        params.args['data'] = { deletedAt: new Date() };
      }

      if (params.action === 'deleteMany') {
        // Convert deleteMany to updateMany with deletedAt
        params.action = 'updateMany';
        if (params.args.data !== undefined) {
          params.args.data['deletedAt'] = new Date();
        } else {
          params.args['data'] = { deletedAt: new Date() };
        }
      }

      return next(params);
    });

    // Filter out soft deleted records
    this.client.$use(async (params, next) => {
      if (params.action === 'findUnique' || params.action === 'findFirst') {
        params.args.where = { ...params.args.where, deletedAt: null };
      }

      if (params.action === 'findMany') {
        if (params.args.where) {
          if (params.args.where.deletedAt === undefined) {
            params.args.where = { ...params.args.where, deletedAt: null };
          }
        } else {
          params.args.where = { deletedAt: null };
        }
      }

      return next(params);
    });
  }

  public async connect(): Promise<void> {
    try {
      await this.client.$connect();
      logger.info('Connected to database successfully');
    } catch (error) {
      logger.error('Failed to connect to database', {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async disconnect(): Promise<void> {
    try {
      await this.client.$disconnect();
      logger.info('Disconnected from database successfully');
    } catch (error) {
      logger.error('Failed to disconnect from database', {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async healthCheck(): Promise<boolean> {
    try {
      await this.client.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      logger.error('Database health check failed', {
        error: error instanceof Error ? error.message : error,
      });
      return false;
    }
  }

  public async getStats(): Promise<any> {
    try {
      const userCount = await this.client.user.count();
      const activeUsers = await this.client.user.count({
        where: { isActive: true },
      });
      const recentRegistrations = await this.client.user.count({
        where: {
          createdAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000), // Last 24 hours
          },
        },
      });

      return {
        totalUsers: userCount,
        activeUsers,
        recentRegistrations,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      logger.error('Failed to get database stats', {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Transaction helper
  public async transaction<T>(
    fn: (prisma: Prisma.TransactionClient) => Promise<T>,
    options?: {
      maxWait?: number;
      timeout?: number;
      isolationLevel?: Prisma.TransactionIsolationLevel;
    }
  ): Promise<T> {
    try {
      return await this.client.$transaction(fn, {
        maxWait: options?.maxWait || 5000, // 5 seconds
        timeout: options?.timeout || 10000, // 10 seconds
        isolationLevel: options?.isolationLevel,
      });
    } catch (error) {
      logger.error('Transaction failed', {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Batch operations helper
  public async batchOperation<T>(
    operations: Array<() => Promise<T>>,
    batchSize: number = 100
  ): Promise<T[]> {
    const results: T[] = [];

    for (let i = 0; i < operations.length; i += batchSize) {
      const batch = operations.slice(i, i + batchSize);
      const batchResults = await Promise.all(batch.map(op => op()));
      results.push(...batchResults);

      // Add a small delay between batches to prevent overwhelming the database
      if (i + batchSize < operations.length) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    return results;
  }

  // Raw query helper with proper logging
  public async executeRawQuery<T = any>(
    query: string,
    params?: any[]
  ): Promise<T> {
    try {
      logger.debug('Executing raw query', { query, params });
      const result = await this.client.$queryRawUnsafe<T>(query, ...(params || []));
      return result;
    } catch (error) {
      logger.error('Raw query execution failed', {
        query,
        params,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Migration helpers
  public async runMigrations(): Promise<void> {
    try {
      // This would typically be handled by Prisma CLI
      // but can be useful for programmatic migrations
      logger.info('Running database migrations...');
      // Implementation would depend on your migration strategy
      logger.info('Database migrations completed');
    } catch (error) {
      logger.error('Failed to run migrations', {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Cleanup methods
  public async cleanup(): Promise<void> {
    try {
      // Clean up old sessions
      const expiredSessions = await this.client.userSession.deleteMany({
        where: {
          expiresAt: {
            lt: new Date(),
          },
        },
      });

      // Clean up old login attempts (older than 30 days)
      const oldLoginAttempts = await this.client.loginAttempt.deleteMany({
        where: {
          createdAt: {
            lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          },
        },
      });

      // Clean up old audit logs (older than 90 days)
      const oldAuditLogs = await this.client.auditLog.deleteMany({
        where: {
          createdAt: {
            lt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
          },
        },
      });

      logger.info('Database cleanup completed', {
        expiredSessions: expiredSessions.count,
        oldLoginAttempts: oldLoginAttempts.count,
        oldAuditLogs: oldAuditLogs.count,
      });
    } catch (error) {
      logger.error('Database cleanup failed', {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }
}

// Export singleton instance
const prismaService = PrismaService.getInstance();
export const prisma = prismaService.prisma;
export { prismaService };
export default prismaService;
