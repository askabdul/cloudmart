import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

export const config = {
  // Server Configuration
  server: {
    port: parseInt(process.env.PORT || '3007', 10),
    host: process.env.HOST || 'localhost',
    environment: process.env.NODE_ENV || 'development',
    logLevel: process.env.LOG_LEVEL || 'info'
  },

  // RabbitMQ Configuration
  rabbitmq: {
    url: process.env.RABBITMQ_URL || 'amqp://localhost:5672',
    exchange: process.env.RABBITMQ_EXCHANGE || 'cloudmart-notifications',
    queues: {
      email: process.env.EMAIL_QUEUE || 'email-notifications',
      sms: process.env.SMS_QUEUE || 'sms-notifications',
      push: process.env.PUSH_QUEUE || 'push-notifications',
      webhook: process.env.WEBHOOK_QUEUE || 'webhook-notifications'
    },
    options: {
      heartbeat: 60,
      reconnect: true,
      reconnectBackoffStrategy: 'linear',
      reconnectBackoffTime: 1000,
      maxReconnectAttempts: 10
    }
  },

  // Email Configuration (Nodemailer)
  email: {
    service: process.env.EMAIL_SERVICE || 'gmail',
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.EMAIL_PORT || '587', 10),
    secure: process.env.EMAIL_SECURE === 'true',
    auth: {
      user: process.env.EMAIL_USER || '',
      pass: process.env.EMAIL_PASSWORD || ''
    },
    from: {
      name: process.env.EMAIL_FROM_NAME || 'CloudMart',
      address: process.env.EMAIL_FROM_ADDRESS || 'noreply@cloudmart.com'
    },
    templates: {
      path: process.env.EMAIL_TEMPLATES_PATH || './src/templates/email'
    },
    rateLimit: {
      maxEmails: parseInt(process.env.EMAIL_RATE_LIMIT || '100', 10),
      perHour: true
    }
  },

  // SMS Configuration (Twilio)
  sms: {
    twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
    twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
    twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
    enabled: process.env.SMS_ENABLED === 'true',
    rateLimit: {
      maxSMS: parseInt(process.env.SMS_RATE_LIMIT || '50', 10),
      perHour: true
    }
  },

  // Push Notification Configuration
  push: {
    fcmServerKey: process.env.FCM_SERVER_KEY || '',
    apnsKeyId: process.env.APNS_KEY_ID || '',
    apnsTeamId: process.env.APNS_TEAM_ID || '',
    apnsKeyPath: process.env.APNS_KEY_PATH || '',
    enabled: process.env.PUSH_ENABLED === 'true'
  },

  // Webhook Configuration
  webhook: {
    timeout: parseInt(process.env.WEBHOOK_TIMEOUT || '5000', 10),
    retryAttempts: parseInt(process.env.WEBHOOK_RETRY_ATTEMPTS || '3', 10),
    retryDelay: parseInt(process.env.WEBHOOK_RETRY_DELAY || '1000', 10)
  },

  // Security Configuration
  security: {
    jwtSecret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-this-in-production',
    jwtExpiration: process.env.JWT_EXPIRATION || '24h',
    apiKeyHeader: process.env.API_KEY_HEADER || 'x-api-key',
    allowedOrigins: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
    rateLimitWindow: parseInt(process.env.RATE_LIMIT_WINDOW || '900000', 10), // 15 minutes
    rateLimitMax: parseInt(process.env.RATE_LIMIT_MAX || '100', 10)
  },

  // Database/Storage Configuration (for notification history)
  storage: {
    type: process.env.STORAGE_TYPE || 'memory', // 'memory', 'redis', 'mongodb'
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
      password: process.env.REDIS_PASSWORD || '',
      db: parseInt(process.env.REDIS_DB || '0', 10)
    },
    mongodb: {
      url: process.env.MONGODB_URL || 'mongodb://localhost:27017/cloudmart-notifications'
    }
  },

  // Monitoring Configuration
  monitoring: {
    enabled: process.env.MONITORING_ENABLED === 'true',
    metricsPort: parseInt(process.env.METRICS_PORT || '9090', 10),
    healthCheckInterval: parseInt(process.env.HEALTH_CHECK_INTERVAL || '30000', 10)
  },

  // Feature Flags
  features: {
    emailEnabled: process.env.FEATURE_EMAIL !== 'false',
    smsEnabled: process.env.FEATURE_SMS === 'true',
    pushEnabled: process.env.FEATURE_PUSH === 'true',
    webhookEnabled: process.env.FEATURE_WEBHOOK === 'true',
    templateEngine: process.env.TEMPLATE_ENGINE || 'handlebars',
    batchProcessing: process.env.BATCH_PROCESSING === 'true',
    priorityQueue: process.env.PRIORITY_QUEUE === 'true'
  }
};

// Validate required configuration
export function validateConfig(): void {
  const errors: string[] = [];

  // Check email configuration if email is enabled
  if (config.features.emailEnabled) {
    if (!config.email.auth.user) {
      errors.push('EMAIL_USER is required when email is enabled');
    }
    if (!config.email.auth.pass) {
      errors.push('EMAIL_PASSWORD is required when email is enabled');
    }
  }

  // Check SMS configuration if SMS is enabled
  if (config.features.smsEnabled) {
    if (!config.sms.twilioAccountSid) {
      errors.push('TWILIO_ACCOUNT_SID is required when SMS is enabled');
    }
    if (!config.sms.twilioAuthToken) {
      errors.push('TWILIO_AUTH_TOKEN is required when SMS is enabled');
    }
    if (!config.sms.twilioPhoneNumber) {
      errors.push('TWILIO_PHONE_NUMBER is required when SMS is enabled');
    }
  }

  // Check push notification configuration if push is enabled
  if (config.features.pushEnabled) {
    if (!config.push.fcmServerKey && !config.push.apnsKeyId) {
      errors.push('FCM_SERVER_KEY or APNS configuration is required when push notifications are enabled');
    }
  }

  if (errors.length > 0) {
    throw new Error(`Configuration validation failed:\n${errors.join('\n')}`);
  }
}

export default config;
