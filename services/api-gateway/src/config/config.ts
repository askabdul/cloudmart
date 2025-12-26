import dotenv from 'dotenv';

dotenv.config();

interface ServiceConfig {
  userService: string;
  productService: string;
  orderService: string;
  paymentService: string;
  inventoryService: string;
  notificationService: string;
}

interface DatabaseConfig {
  redis: {
    url: string;
    password?: string;
    db?: number;
  };
  rabbitmq: {
    url: string;
  };
}

interface SecurityConfig {
  jwtSecret: string;
  jwtExpiresIn: string;
  bcryptRounds: number;
  corsOrigin: string;
}

interface RateLimitConfig {
  windowMs: number;
  max: number;
  message: string;
}

interface LoggingConfig {
  level: string;
  format: string;
  filename?: string;
}

interface MetricsConfig {
  enabled: boolean;
  path: string;
  collectDefaultMetrics: boolean;
}

interface TracingConfig {
  enabled: boolean;
  serviceName: string;
  jaegerEndpoint?: string;
  sampleRate: number;
}

interface Config {
  env: string;
  port: number;
  services: ServiceConfig;
  database: DatabaseConfig;
  security: SecurityConfig;
  rateLimit: RateLimitConfig;
  logging: LoggingConfig;
  metrics: MetricsConfig;
  tracing: TracingConfig;
}

const config: Config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),

  services: {
    userService: process.env.USER_SERVICE_URL || 'http://localhost:3003',
    productService: process.env.PRODUCT_SERVICE_URL || 'http://localhost:3002',
    orderService: process.env.ORDER_SERVICE_URL || 'http://localhost:3004',
    paymentService: process.env.PAYMENT_SERVICE_URL || 'http://localhost:3005',
    inventoryService: process.env.INVENTORY_SERVICE_URL || 'http://localhost:3006',
    notificationService: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3007',
  },

  database: {
    redis: {
      url: process.env.REDIS_URL || 'redis://localhost:6379',
      password: process.env.REDIS_PASSWORD,
      db: parseInt(process.env.REDIS_DB || '0', 10),
    },
    rabbitmq: {
      url: process.env.RABBITMQ_URL || 'amqp://localhost:5672',
    },
  },

  security: {
    jwtSecret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-this-in-production',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
    bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS || '12', 10),
    corsOrigin: process.env.CORS_ORIGIN || '*',
  },

  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10), // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX || '1000', 10), // limit each IP to 1000 requests per windowMs
    message: 'Too many requests from this IP, please try again later.',
  },

  logging: {
    level: process.env.LOG_LEVEL || 'info',
    format: process.env.LOG_FORMAT || 'json',
    filename: process.env.LOG_FILE,
  },

  metrics: {
    enabled: process.env.METRICS_ENABLED === 'true' || true,
    path: process.env.METRICS_PATH || '/metrics',
    collectDefaultMetrics: process.env.COLLECT_DEFAULT_METRICS === 'true' || true,
  },

  tracing: {
    enabled: process.env.TRACING_ENABLED === 'true' || true,
    serviceName: process.env.TRACING_SERVICE_NAME || 'api-gateway',
    jaegerEndpoint: process.env.JAEGER_ENDPOINT,
    sampleRate: parseFloat(process.env.TRACING_SAMPLE_RATE || '1.0'),
  },
};

// Validate required configuration
const validateConfig = (): void => {
  const requiredFields = [
    'security.jwtSecret',
  ];

  const missingFields = requiredFields.filter(field => {
    const keys = field.split('.');
    let current: any = config;

    for (const key of keys) {
      if (current[key] === undefined) {
        return true;
      }
      current = current[key];
    }

    return false;
  });

  if (missingFields.length > 0) {
    throw new Error(`Missing required configuration fields: ${missingFields.join(', ')}`);
  }

  // Warn about default JWT secret in production
  if (config.env === 'production' && config.security.jwtSecret === 'your-super-secret-jwt-key-change-this-in-production') {
    console.warn('WARNING: Using default JWT secret in production environment!');
  }
};

// Validate configuration on module load
validateConfig();

export { config, Config, ServiceConfig, DatabaseConfig, SecurityConfig };
