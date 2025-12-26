import { Router, Request, Response } from 'express';
import { prismaService } from '../utils/prisma';
import { redisClient } from '../utils/redis';
import { rabbitmqClient } from '../utils/rabbitmq';
import { config } from '../config/config';
import { logger } from '../utils/logger';

const router = Router();

interface HealthStatus {
  status: 'healthy' | 'unhealthy' | 'degraded';
  timestamp: string;
  version: string;
  service: string;
  environment: string;
  uptime: number;
  checks: {
    database: {
      status: 'healthy' | 'unhealthy';
      responseTime?: number;
      error?: string;
    };
    redis: {
      status: 'healthy' | 'unhealthy';
      responseTime?: number;
      error?: string;
    };
    rabbitmq: {
      status: 'healthy' | 'unhealthy';
      responseTime?: number;
      error?: string;
    };
    memory: {
      status: 'healthy' | 'unhealthy';
      usage: {
        rss: number;
        heapUsed: number;
        heapTotal: number;
        external: number;
      };
      percentage: number;
    };
    disk: {
      status: 'healthy' | 'unhealthy';
      available?: number;
      error?: string;
    };
  };
}

/**
 * Basic health check endpoint
 * Returns 200 OK if service is running
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const healthStatus: HealthStatus = await performHealthChecks();

    const httpStatus = healthStatus.status === 'healthy' ? 200 :
                      healthStatus.status === 'degraded' ? 200 : 503;

    res.status(httpStatus).json(healthStatus);
  } catch (error) {
    logger.error('Health check failed', {
      error: error instanceof Error ? error.message : error,
    });

    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Health check failed',
    });
  }
});

/**
 * Liveness probe endpoint
 * Returns 200 OK if service is alive (basic check)
 */
router.get('/live', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    service: config.serviceName,
    version: config.version,
  });
});

/**
 * Readiness probe endpoint
 * Returns 200 OK if service is ready to accept traffic
 */
router.get('/ready', async (req: Request, res: Response) => {
  try {
    // Check critical dependencies
    const dbHealthy = await checkDatabase();
    const redisHealthy = await checkRedis();

    const ready = dbHealthy && redisHealthy;

    if (ready) {
      res.status(200).json({
        status: 'ready',
        timestamp: new Date().toISOString(),
        service: config.serviceName,
        version: config.version,
      });
    } else {
      res.status(503).json({
        status: 'not_ready',
        timestamp: new Date().toISOString(),
        service: config.serviceName,
        version: config.version,
        message: 'Service dependencies not available',
      });
    }
  } catch (error) {
    logger.error('Readiness check failed', {
      error: error instanceof Error ? error.message : error,
    });

    res.status(503).json({
      status: 'not_ready',
      timestamp: new Date().toISOString(),
      error: 'Readiness check failed',
    });
  }
});

/**
 * Detailed health check endpoint
 */
router.get('/detailed', async (req: Request, res: Response) => {
  try {
    const healthStatus = await performDetailedHealthChecks();

    const httpStatus = healthStatus.status === 'healthy' ? 200 :
                      healthStatus.status === 'degraded' ? 200 : 503;

    res.status(httpStatus).json(healthStatus);
  } catch (error) {
    logger.error('Detailed health check failed', {
      error: error instanceof Error ? error.message : error,
    });

    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Detailed health check failed',
    });
  }
});

/**
 * Service statistics endpoint
 */
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const stats = await getServiceStats();
    res.status(200).json(stats);
  } catch (error) {
    logger.error('Failed to get service stats', {
      error: error instanceof Error ? error.message : error,
    });

    res.status(500).json({
      error: 'Failed to get service stats',
      timestamp: new Date().toISOString(),
    });
  }
});

// Helper functions

async function performHealthChecks(): Promise<HealthStatus> {
  const startTime = Date.now();

  const [dbCheck, redisCheck, rabbitCheck] = await Promise.allSettled([
    checkDatabaseWithTiming(),
    checkRedisWithTiming(),
    checkRabbitMQWithTiming(),
  ]);

  const memoryCheck = checkMemory();
  const diskCheck = await checkDisk();

  const dbResult = dbCheck.status === 'fulfilled' ? dbCheck.value : { status: 'unhealthy' as const, error: 'Check failed' };
  const redisResult = redisCheck.status === 'fulfilled' ? redisCheck.value : { status: 'unhealthy' as const, error: 'Check failed' };
  const rabbitResult = rabbitCheck.status === 'fulfilled' ? rabbitCheck.value : { status: 'unhealthy' as const, error: 'Check failed' };

  const allHealthy = dbResult.status === 'healthy' &&
                    redisResult.status === 'healthy' &&
                    rabbitResult.status === 'healthy' &&
                    memoryCheck.status === 'healthy' &&
                    diskCheck.status === 'healthy';

  const criticalUnhealthy = dbResult.status === 'unhealthy' || redisResult.status === 'unhealthy';

  const overallStatus = allHealthy ? 'healthy' : criticalUnhealthy ? 'unhealthy' : 'degraded';

  return {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    version: config.version,
    service: config.serviceName,
    environment: config.env,
    uptime: process.uptime(),
    checks: {
      database: dbResult,
      redis: redisResult,
      rabbitmq: rabbitResult,
      memory: memoryCheck,
      disk: diskCheck,
    },
  };
}

async function performDetailedHealthChecks(): Promise<any> {
  const basicHealth = await performHealthChecks();

  // Add additional detailed checks
  const [dbStats, redisStats] = await Promise.allSettled([
    getDetailedDatabaseStats(),
    getDetailedRedisStats(),
  ]);

  return {
    ...basicHealth,
    detailed: {
      database: dbStats.status === 'fulfilled' ? dbStats.value : { error: 'Stats unavailable' },
      redis: redisStats.status === 'fulfilled' ? redisStats.value : { error: 'Stats unavailable' },
      process: {
        pid: process.pid,
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        memory: process.memoryUsage(),
        cpuUsage: process.cpuUsage(),
      },
    },
  };
}

async function checkDatabase(): Promise<boolean> {
  try {
    return await prismaService.healthCheck();
  } catch {
    return false;
  }
}

async function checkDatabaseWithTiming(): Promise<{ status: 'healthy' | 'unhealthy'; responseTime?: number; error?: string }> {
  const startTime = Date.now();

  try {
    const healthy = await prismaService.healthCheck();
    const responseTime = Date.now() - startTime;

    return {
      status: healthy ? 'healthy' : 'unhealthy',
      responseTime,
      ...(healthy ? {} : { error: 'Database connection failed' }),
    };
  } catch (error) {
    const responseTime = Date.now() - startTime;

    return {
      status: 'unhealthy',
      responseTime,
      error: error instanceof Error ? error.message : 'Database check failed',
    };
  }
}

async function checkRedis(): Promise<boolean> {
  try {
    return await redisClient.healthCheck();
  } catch {
    return false;
  }
}

async function checkRedisWithTiming(): Promise<{ status: 'healthy' | 'unhealthy'; responseTime?: number; error?: string }> {
  const startTime = Date.now();

  try {
    const healthy = await redisClient.healthCheck();
    const responseTime = Date.now() - startTime;

    return {
      status: healthy ? 'healthy' : 'unhealthy',
      responseTime,
      ...(healthy ? {} : { error: 'Redis connection failed' }),
    };
  } catch (error) {
    const responseTime = Date.now() - startTime;

    return {
      status: 'unhealthy',
      responseTime,
      error: error instanceof Error ? error.message : 'Redis check failed',
    };
  }
}

async function checkRabbitMQWithTiming(): Promise<{ status: 'healthy' | 'unhealthy'; responseTime?: number; error?: string }> {
  const startTime = Date.now();

  try {
    const healthy = await rabbitmqClient.healthCheck();
    const responseTime = Date.now() - startTime;

    return {
      status: healthy ? 'healthy' : 'unhealthy',
      responseTime,
      ...(healthy ? {} : { error: 'RabbitMQ connection failed' }),
    };
  } catch (error) {
    const responseTime = Date.now() - startTime;

    return {
      status: 'unhealthy',
      responseTime,
      error: error instanceof Error ? error.message : 'RabbitMQ check failed',
    };
  }
}

function checkMemory(): { status: 'healthy' | 'unhealthy'; usage: any; percentage: number } {
  const memUsage = process.memoryUsage();
  const totalMemory = require('os').totalmem();
  const percentage = (memUsage.rss / totalMemory) * 100;

  // Consider unhealthy if using more than 90% of available memory
  const status = percentage > 90 ? 'unhealthy' : 'healthy';

  return {
    status,
    usage: memUsage,
    percentage,
  };
}

async function checkDisk(): Promise<{ status: 'healthy' | 'unhealthy'; available?: number; error?: string }> {
  try {
    const fs = require('fs');
    const stats = await fs.promises.statvfs?.(process.cwd());

    if (stats) {
      const available = stats.bavail * stats.frsize;
      const minRequired = 100 * 1024 * 1024; // 100MB

      return {
        status: available > minRequired ? 'healthy' : 'unhealthy',
        available,
      };
    }

    return { status: 'healthy' }; // Cannot check, assume healthy
  } catch (error) {
    return {
      status: 'unhealthy',
      error: error instanceof Error ? error.message : 'Disk check failed',
    };
  }
}

async function getDetailedDatabaseStats(): Promise<any> {
  try {
    return await prismaService.getStats();
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Database stats unavailable' };
  }
}

async function getDetailedRedisStats(): Promise<any> {
  try {
    return await redisClient.getStats();
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Redis stats unavailable' };
  }
}

async function getServiceStats(): Promise<any> {
  const [dbStats, redisStats] = await Promise.allSettled([
    prismaService.getStats(),
    redisClient.getStats(),
  ]);

  return {
    service: config.serviceName,
    version: config.version,
    environment: config.env,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    process: {
      pid: process.pid,
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      memory: process.memoryUsage(),
      cpuUsage: process.cpuUsage(),
    },
    database: dbStats.status === 'fulfilled' ? dbStats.value : { error: 'Stats unavailable' },
    redis: redisStats.status === 'fulfilled' ? redisStats.value : { error: 'Stats unavailable' },
  };
}

export { router as healthRoutes };
