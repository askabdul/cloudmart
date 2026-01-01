import { Request, Response, NextFunction } from 'express';
import client from 'prom-client';

// Create a Registry which registers the metrics
const register = new client.Registry();

// Add a default label which is added to all metrics
register.setDefaultLabels({
  app: 'cloudmart-api-gateway',
  service: 'api-gateway'
});

// Enable the collection of default metrics
client.collectDefaultMetrics({ register });

// Custom metrics for API Gateway
const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code', 'service'],
  buckets: [0.1, 0.5, 1, 2, 5, 10]
});

const httpRequestTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code', 'service']
});

const httpRequestsInFlight = new client.Gauge({
  name: 'http_requests_in_flight',
  help: 'Number of HTTP requests currently being processed',
  labelNames: ['service']
});

const gatewayProxyRequests = new client.Counter({
  name: 'gateway_proxy_requests_total',
  help: 'Total number of requests proxied to backend services',
  labelNames: ['target_service', 'method', 'status_code']
});

const gatewayProxyDuration = new client.Histogram({
  name: 'gateway_proxy_duration_seconds',
  help: 'Duration of proxy requests to backend services',
  labelNames: ['target_service', 'method', 'status_code'],
  buckets: [0.1, 0.5, 1, 2, 5, 10]
});

const authenticationAttempts = new client.Counter({
  name: 'authentication_attempts_total',
  help: 'Total number of authentication attempts',
  labelNames: ['status', 'method']
});

const rateLimitHits = new client.Counter({
  name: 'rate_limit_hits_total',
  help: 'Total number of rate limit hits',
  labelNames: ['endpoint', 'client_ip']
});

const activeConnections = new client.Gauge({
  name: 'active_connections',
  help: 'Number of active connections to the API Gateway',
  labelNames: ['service']
});

// Register custom metrics
register.registerMetric(httpRequestDuration);
register.registerMetric(httpRequestTotal);
register.registerMetric(httpRequestsInFlight);
register.registerMetric(gatewayProxyRequests);
register.registerMetric(gatewayProxyDuration);
register.registerMetric(authenticationAttempts);
register.registerMetric(rateLimitHits);
register.registerMetric(activeConnections);

// Middleware to collect HTTP metrics
export const metricsMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();

  // Track requests in flight
  httpRequestsInFlight.inc({ service: 'api-gateway' });

  // Capture original end function
  const originalEnd = res.end;

  // Override end function to capture metrics
  res.end = function(chunk?: any, encoding?: BufferEncoding) {
    const duration = (Date.now() - startTime) / 1000;
    const route = req.route?.path || req.path;
    const statusCode = res.statusCode.toString();

    // Record metrics
    httpRequestDuration.observe(
      { method: req.method, route, status_code: statusCode, service: 'api-gateway' },
      duration
    );

    httpRequestTotal.inc({
      method: req.method,
      route,
      status_code: statusCode,
      service: 'api-gateway'
    });

    httpRequestsInFlight.dec({ service: 'api-gateway' });

    // Call original end function
    originalEnd.call(this, chunk, encoding);
  };

  next();
};

// Middleware for tracking proxy metrics
export const proxyMetricsMiddleware = (targetService: string) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const startTime = Date.now();

    // Capture original end function for proxy metrics
    const originalEnd = res.end;

    res.end = function(chunk?: any, encoding?: BufferEncoding) {
      const duration = (Date.now() - startTime) / 1000;
      const statusCode = res.statusCode.toString();

      // Record proxy metrics
      gatewayProxyRequests.inc({
        target_service: targetService,
        method: req.method,
        status_code: statusCode
      });

      gatewayProxyDuration.observe(
        { target_service: targetService, method: req.method, status_code: statusCode },
        duration
      );

      originalEnd.call(this, chunk, encoding);
    };

    next();
  };
};

// Function to record authentication metrics
export const recordAuthMetrics = (success: boolean, method: string) => {
  authenticationAttempts.inc({
    status: success ? 'success' : 'failure',
    method
  });
};

// Function to record rate limit hits
export const recordRateLimitHit = (endpoint: string, clientIp: string) => {
  rateLimitHits.inc({ endpoint, client_ip: clientIp });
};

// Function to update active connections
export const updateActiveConnections = (delta: number) => {
  if (delta > 0) {
    activeConnections.inc({ service: 'api-gateway' }, delta);
  } else {
    activeConnections.dec({ service: 'api-gateway' }, Math.abs(delta));
  }
};

// Metrics endpoint handler
export const getMetrics = async (req: Request, res: Response) => {
  try {
    res.set('Content-Type', register.contentType);
    const metrics = await register.metrics();
    res.end(metrics);
  } catch (error) {
    res.status(500).end('Error collecting metrics');
  }
};

// Health metrics for service discovery
export const getHealthMetrics = (req: Request, res: Response) => {
  const healthMetrics = {
    service: 'api-gateway',
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    version: process.env.npm_package_version || '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    metrics_endpoint: '/metrics'
  };

  res.json(healthMetrics);
};

// Export the registry for testing
export { register };

// Custom business metrics for API Gateway
export const businessMetrics = {
  // Track API usage by client
  recordApiUsage: (clientId: string, endpoint: string) => {
    const apiUsage = new client.Counter({
      name: 'api_usage_total',
      help: 'Total API usage by client and endpoint',
      labelNames: ['client_id', 'endpoint']
    });

    if (!register.getSingleMetric('api_usage_total')) {
      register.registerMetric(apiUsage);
    }

    apiUsage.inc({ client_id: clientId, endpoint });
  },

  // Track JWT token validation
  recordTokenValidation: (valid: boolean, expired: boolean = false) => {
    const tokenValidation = new client.Counter({
      name: 'jwt_token_validation_total',
      help: 'JWT token validation attempts',
      labelNames: ['status', 'reason']
    });

    if (!register.getSingleMetric('jwt_token_validation_total')) {
      register.registerMetric(tokenValidation);
    }

    const status = valid ? 'valid' : 'invalid';
    const reason = expired ? 'expired' : (valid ? 'success' : 'malformed');

    tokenValidation.inc({ status, reason });
  },

  // Track CORS requests
  recordCorsRequest: (origin: string, allowed: boolean) => {
    const corsRequests = new client.Counter({
      name: 'cors_requests_total',
      help: 'CORS requests by origin',
      labelNames: ['origin', 'allowed']
    });

    if (!register.getSingleMetric('cors_requests_total')) {
      register.registerMetric(corsRequests);
    }

    corsRequests.inc({ origin, allowed: allowed.toString() });
  }
};
