import { Router, Request, Response } from 'express';
import * as winston from 'winston';
import config from '../config/config';
import NotificationService from '../services/notificationService';
import { HealthStatus, HealthCheck } from '../types';

// Configure logger
const logger = winston.createLogger({
  level: config.server.logLevel || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'notification-service' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

const router = Router();

// Inject notification service instance
let notificationService: NotificationService | null = null;

export const setNotificationService = (service: NotificationService): void => {
  notificationService = service;
};

// Basic health check
router.get('/', async (req: Request, res: Response) => {
  const startTime = Date.now();

  try {
    // Basic service health
    let overallStatus: 'healthy' | 'unhealthy' | 'degraded' = 'healthy';
    const checks: HealthStatus['checks'] = {
      rabbitmq: { status: 'pass', responseTime: 0, error: undefined },
      email: { status: 'pass', responseTime: 0, error: undefined },
      sms: { status: 'pass', responseTime: 0, error: undefined },
      storage: { status: 'pass', responseTime: 0, error: undefined }
    };

    // Check notification service health if available
    if (notificationService) {
      try {
        const serviceHealth = await notificationService.healthCheck();

        // Map service health to our health check format
        if (serviceHealth.services.queue.connected) {
          checks.rabbitmq = {
            status: 'pass',
            responseTime: 50, // Mock response time
            details: serviceHealth.services.queue
          };
        } else {
          checks.rabbitmq = {
            status: 'fail',
            error: 'RabbitMQ not connected'
          };
          overallStatus = 'degraded';
        }

        if (serviceHealth.services.email.connected) {
          checks.email = {
            status: 'pass',
            responseTime: 100,
            details: serviceHealth.services.email
          };
        } else {
          checks.email = {
            status: 'warn',
            error: 'Email service not connected'
          };
          if (overallStatus === 'healthy') overallStatus = 'degraded';
        }

        if (serviceHealth.services.sms.connected) {
          checks.sms = {
            status: 'pass',
            responseTime: 150,
            details: serviceHealth.services.sms
          };
        } else {
          checks.sms = {
            status: 'warn',
            error: 'SMS service not connected'
          };
          if (overallStatus === 'healthy') overallStatus = 'degraded';
        }

        // If all critical services are down, mark as unhealthy
        if (!serviceHealth.services.queue.connected) {
          overallStatus = 'unhealthy';
        }

      } catch (error) {
        logger.error('Health check failed', {
          error: error instanceof Error ? error.message : error
        });

        checks.rabbitmq.status = 'fail';
        checks.rabbitmq.error = 'Service check failed';
        checks.email.status = 'fail';
        checks.email.error = 'Service check failed';
        checks.sms.status = 'fail';
        checks.sms.error = 'Service check failed';
        overallStatus = 'unhealthy';
      }
    } else {
      // Service not initialized
      checks.rabbitmq.status = 'warn';
      checks.rabbitmq.error = 'Service not initialized';
      checks.email.status = 'warn';
      checks.email.error = 'Service not initialized';
      checks.sms.status = 'warn';
      checks.sms.error = 'Service not initialized';
      overallStatus = 'degraded';
    }

    // Storage check (placeholder)
    checks.storage = {
      status: 'pass',
      responseTime: 25,
      details: {
        type: config.storage?.type || 'memory',
        connected: true
      }
    };

    // Get system metrics
    const memoryUsage = process.memoryUsage();
    const metrics = {
      messagesProcessed: notificationService?.getStats().totalProcessed || 0,
      messagesInQueue: 0, // Would be fetched from queue service
      averageProcessingTime: 150, // Mock value
      errorRate: notificationService ?
        (notificationService.getStats().totalFailed / Math.max(notificationService.getStats().totalProcessed, 1)) * 100 : 0
    };

    const responseTime = Date.now() - startTime;

    const healthResponse: HealthStatus = {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      service: 'notification-service',
      version: process.env.npm_package_version || '1.0.0',
      uptime: process.uptime(),
      checks,
      metrics
    };

    // Log health check
    logger.info('Health check performed', {
      status: healthResponse.status,
      responseTime: `${responseTime}ms`,
      requestId: req.headers['x-request-id']
    });

    const statusCode = overallStatus === 'healthy' ? 200 :
                      overallStatus === 'degraded' ? 200 : 503;

    res.status(statusCode).json(healthResponse);

  } catch (error) {
    logger.error('Health check failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      requestId: req.headers['x-request-id']
    });

    const errorResponse: HealthStatus = {
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      service: 'notification-service',
      version: process.env.npm_package_version || '1.0.0',
      uptime: process.uptime(),
      checks: {
        rabbitmq: {
          status: 'fail',
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        email: {
          status: 'fail',
          error: 'Health check failed'
        },
        sms: {
          status: 'fail',
          error: 'Health check failed'
        },
        storage: {
          status: 'fail',
          error: 'Health check failed'
        }
      }
    };

    res.status(503).json(errorResponse);
  }
});

// Detailed health check with service statistics
router.get('/detailed', async (req: Request, res: Response) => {
  const startTime = Date.now();

  try {
    let serviceHealth;
    let serviceStats;

    if (notificationService) {
      [serviceHealth, serviceStats] = await Promise.all([
        notificationService.healthCheck(),
        Promise.resolve(notificationService.getStats())
      ]);
    }

    // Get system metrics
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();

    const systemMetrics = {
      memory: {
        used: Math.round(memoryUsage.heapUsed / 1024 / 1024),
        total: Math.round(memoryUsage.heapTotal / 1024 / 1024),
        external: Math.round(memoryUsage.external / 1024 / 1024),
        rss: Math.round(memoryUsage.rss / 1024 / 1024)
      },
      cpu: {
        user: cpuUsage.user,
        system: cpuUsage.system
      },
      uptime: process.uptime(),
      pid: process.pid,
      nodeVersion: process.version
    };

    // Service-specific metrics
    const notificationMetrics = {
      totalProcessed: serviceStats?.totalProcessed || 0,
      totalSent: serviceStats?.totalSent || 0,
      totalFailed: serviceStats?.totalFailed || 0,
      successRate: serviceStats ?
        ((serviceStats.totalSent / Math.max(serviceStats.totalProcessed, 1)) * 100).toFixed(2) + '%' : '0%',
      byType: serviceStats?.byType || {
        email: { sent: 0, failed: 0 },
        sms: { sent: 0, failed: 0 },
        push: { sent: 0, failed: 0 },
        webhook: { sent: 0, failed: 0 }
      }
    };

    // Queue statistics
    const queueStats = serviceHealth?.services.queue || {
      connected: false,
      queues: {}
    };

    // Provider status
    const providers = {
      email: {
        connected: serviceHealth?.services.email.connected || false,
        rateLimit: serviceHealth?.services.email.rateLimit || null
      },
      sms: {
        connected: serviceHealth?.services.sms.connected || false,
        accountInfo: serviceHealth?.services.sms.accountInfo || null,
        rateLimit: serviceHealth?.services.sms.rateLimit || null
      }
    };

    const isHealthy = serviceHealth?.status === 'healthy';

    const detailedResponse = {
      status: serviceHealth?.status || 'unknown',
      timestamp: new Date().toISOString(),
      service: 'notification-service',
      version: process.env.npm_package_version || '1.0.0',
      environment: config.server.environment,
      responseTime: `${Date.now() - startTime}ms`,
      system: systemMetrics,
      notifications: notificationMetrics,
      queues: queueStats,
      providers,
      configuration: {
        features: config.features,
        server: {
          port: config.server.port,
          environment: config.server.environment
        }
      },
      checks: {
        system: systemMetrics.memory.used < 1000 ? 'pass' : 'warn', // Warn if over 1GB
        queues: queueStats.connected ? 'pass' : 'fail',
        providers: (providers.email.connected || providers.sms.connected) ? 'pass' : 'warn'
      }
    };

    const statusCode = isHealthy ? 200 : 503;
    res.status(statusCode).json(detailedResponse);

  } catch (error) {
    logger.error('Detailed health check failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      requestId: req.headers['x-request-id']
    });

    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      service: 'notification-service',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Readiness probe (Kubernetes-style)
router.get('/ready', async (req: Request, res: Response) => {
  try {
    let ready = true;
    const checks = [];

    // Check if notification service is initialized
    if (!notificationService) {
      ready = false;
      checks.push('Notification service not initialized');
    } else {
      // Check critical dependencies
      const health = await notificationService.healthCheck();

      if (!health.services.queue.connected) {
        ready = false;
        checks.push('RabbitMQ not connected');
      }

      // At least one notification provider should be available
      const hasProvider = health.services.email.connected || health.services.sms.connected;
      if (!hasProvider) {
        ready = false;
        checks.push('No notification providers available');
      }
    }

    if (ready) {
      res.status(200).json({
        status: 'ready',
        timestamp: new Date().toISOString(),
        service: 'notification-service'
      });
    } else {
      res.status(503).json({
        status: 'not ready',
        timestamp: new Date().toISOString(),
        service: 'notification-service',
        checks
      });
    }

  } catch (error) {
    res.status(503).json({
      status: 'not ready',
      timestamp: new Date().toISOString(),
      service: 'notification-service',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Liveness probe (Kubernetes-style)
router.get('/live', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    service: 'notification-service',
    uptime: process.uptime()
  });
});

// Service statistics endpoint
router.get('/stats', async (req: Request, res: Response) => {
  try {
    if (!notificationService) {
      return res.status(503).json({
        error: 'Notification service not initialized'
      });
    }

    const stats = notificationService.getStats();
    const health = await notificationService.healthCheck();

    res.status(200).json({
      timestamp: new Date().toISOString(),
      service: 'notification-service',
      statistics: stats,
      serviceHealth: health.status,
      providers: {
        email: health.services.email.connected,
        sms: health.services.sms.connected,
        queue: health.services.queue.connected
      }
    });

  } catch (error) {
    logger.error('Stats endpoint failed', {
      error: error instanceof Error ? error.message : error,
      requestId: req.headers['x-request-id']
    });

    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;
