import dotenv from "dotenv";

dotenv.config();

interface DatabaseConfig {
  url: string;
  maxConnections: number;
  connectionTimeout: number;
  queryTimeout: number;
}

interface RedisConfig {
  url: string;
  password?: string;
  db: number;
  keyPrefix: string;
  ttl: {
    session: number;
    emailVerification: number;
    passwordReset: number;
    rateLimiting: number;
    twoFactor: number;
  };
}

interface RabbitMQConfig {
  url: string;
  exchanges: {
    userEvents: string;
    notifications: string;
  };
  queues: {
    emailVerification: string;
    passwordReset: string;
    userRegistered: string;
    userUpdated: string;
    userDeleted: string;
  };
}

interface JWTConfig {
  secret: string;
  expiresIn: string;
  refreshSecret: string;
  refreshExpiresIn: string;
  issuer: string;
  audience: string;
}

interface SecurityConfig {
  bcryptRounds: number;
  maxLoginAttempts: number;
  lockoutDuration: number; // in milliseconds
  passwordHistory: number; // number of previous passwords to remember
  sessionTimeout: number; // in milliseconds
  twoFactor: {
    enabled: boolean;
    issuer: string;
    window: number; // time window for TOTP
  };
  cors: {
    origin: string | string[];
    credentials: boolean;
  };
}

interface RateLimitConfig {
  login: {
    windowMs: number;
    max: number;
  };
  register: {
    windowMs: number;
    max: number;
  };
  passwordReset: {
    windowMs: number;
    max: number;
  };
  emailVerification: {
    windowMs: number;
    max: number;
  };
  general: {
    windowMs: number;
    max: number;
  };
}

interface EmailConfig {
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
  };
  from: {
    name: string;
    address: string;
  };
  templates: {
    welcome: string;
    emailVerification: string;
    passwordReset: string;
    twoFactorEnabled: string;
    loginAlert: string;
  };
}

interface LoggingConfig {
  level: string;
  format: string;
  file?: {
    enabled: boolean;
    filename: string;
    maxsize: number;
    maxFiles: number;
  };
  console: {
    enabled: boolean;
    colorize: boolean;
  };
}

interface MonitoringConfig {
  metrics: {
    enabled: boolean;
    path: string;
    collectDefaultMetrics: boolean;
  };
  tracing: {
    enabled: boolean;
    serviceName: string;
    jaegerEndpoint?: string;
    sampleRate: number;
  };
  healthCheck: {
    path: string;
    timeout: number;
  };
}

interface ValidationConfig {
  password: {
    minLength: number;
    maxLength: number;
    requireUppercase: boolean;
    requireLowercase: boolean;
    requireNumbers: boolean;
    requireSpecialChars: boolean;
    forbiddenPasswords: string[];
  };
  email: {
    maxLength: number;
    allowedDomains?: string[];
    blockedDomains?: string[];
  };
  name: {
    minLength: number;
    maxLength: number;
    allowedChars: RegExp;
  };
}

interface FileUploadConfig {
  avatar: {
    maxSize: number; // in bytes
    allowedTypes: string[];
    dimensions: {
      min: { width: number; height: number };
      max: { width: number; height: number };
    };
  };
  storage: {
    type: "local" | "s3" | "gcs";
    local?: {
      uploadDir: string;
      baseUrl: string;
    };
    s3?: {
      bucket: string;
      region: string;
      accessKeyId: string;
      secretAccessKey: string;
    };
  };
}

export interface Config {
  env: string;
  port: number;
  serviceName: string;
  version: string;
  database: DatabaseConfig;
  redis: RedisConfig;
  rabbitmq: RabbitMQConfig;
  jwt: JWTConfig;
  security: SecurityConfig;
  rateLimit: RateLimitConfig;
  email: EmailConfig;
  logging: LoggingConfig;
  monitoring: MonitoringConfig;
  validation: ValidationConfig;
  fileUpload: FileUploadConfig;
}

const config: Config = {
  env: process.env.NODE_ENV || "development",
  port: parseInt(process.env.PORT || "3003", 10),
  serviceName: "user-service",
  version: process.env.npm_package_version || "1.0.0",

  database: {
    url:
      process.env.DATABASE_URL ||
      "postgresql://postgres:postgres@localhost:5432/users",
    maxConnections: parseInt(process.env.DB_MAX_CONNECTIONS || "20", 10),
    connectionTimeout: parseInt(
      process.env.DB_CONNECTION_TIMEOUT || "60000",
      10,
    ),
    queryTimeout: parseInt(process.env.DB_QUERY_TIMEOUT || "30000", 10),
  },

  redis: {
    url: process.env.REDIS_URL || "redis://localhost:6379",
    password: process.env.REDIS_PASSWORD,
    db: parseInt(process.env.REDIS_DB || "0", 10),
    keyPrefix: process.env.REDIS_KEY_PREFIX || "cloudmart:user:",
    ttl: {
      session: parseInt(process.env.REDIS_SESSION_TTL || "86400", 10), // 24 hours
      emailVerification: parseInt(
        process.env.REDIS_EMAIL_VERIFICATION_TTL || "3600",
        10,
      ), // 1 hour
      passwordReset: parseInt(
        process.env.REDIS_PASSWORD_RESET_TTL || "1800",
        10,
      ), // 30 minutes
      rateLimiting: parseInt(process.env.REDIS_RATE_LIMIT_TTL || "900", 10), // 15 minutes
      twoFactor: parseInt(process.env.REDIS_TWO_FACTOR_TTL || "300", 10), // 5 minutes
    },
  },

  rabbitmq: {
    url: process.env.RABBITMQ_URL || "amqp://admin:admin123@localhost:5672",
    exchanges: {
      userEvents: process.env.RABBITMQ_USER_EVENTS_EXCHANGE || "user.events",
      notifications:
        process.env.RABBITMQ_NOTIFICATIONS_EXCHANGE || "notifications",
    },
    queues: {
      emailVerification:
        process.env.RABBITMQ_EMAIL_VERIFICATION_QUEUE || "email.verification",
      passwordReset:
        process.env.RABBITMQ_PASSWORD_RESET_QUEUE || "password.reset",
      userRegistered:
        process.env.RABBITMQ_USER_REGISTERED_QUEUE || "user.registered",
      userUpdated: process.env.RABBITMQ_USER_UPDATED_QUEUE || "user.updated",
      userDeleted: process.env.RABBITMQ_USER_DELETED_QUEUE || "user.deleted",
    },
  },

  jwt: {
    secret:
      process.env.JWT_SECRET ||
      "your-super-secret-jwt-key-change-this-in-production",
    expiresIn: process.env.JWT_EXPIRES_IN || "24h",
    refreshSecret:
      process.env.JWT_REFRESH_SECRET ||
      "your-super-secret-refresh-key-change-this-in-production",
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
    issuer: process.env.JWT_ISSUER || "cloudmart-user-service",
    audience: process.env.JWT_AUDIENCE || "cloudmart-services",
  },

  security: {
    bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS || "12", 10),
    maxLoginAttempts: parseInt(process.env.MAX_LOGIN_ATTEMPTS || "5", 10),
    lockoutDuration: parseInt(process.env.LOCKOUT_DURATION || "900000", 10), // 15 minutes
    passwordHistory: parseInt(process.env.PASSWORD_HISTORY || "5", 10),
    sessionTimeout: parseInt(process.env.SESSION_TIMEOUT || "86400000", 10), // 24 hours
    twoFactor: {
      enabled: process.env.TWO_FACTOR_ENABLED === "true",
      issuer: process.env.TWO_FACTOR_ISSUER || "CloudMart",
      window: parseInt(process.env.TWO_FACTOR_WINDOW || "2", 10),
    },
    cors: {
      origin: process.env.CORS_ORIGIN?.split(",") || [
        "http://localhost:3000",
        "http://localhost:3001",
      ],
      credentials: true,
    },
  },

  rateLimit: {
    login: {
      windowMs: parseInt(process.env.RATE_LIMIT_LOGIN_WINDOW || "900000", 10), // 15 minutes
      max: parseInt(process.env.RATE_LIMIT_LOGIN_MAX || "5", 10),
    },
    register: {
      windowMs: parseInt(
        process.env.RATE_LIMIT_REGISTER_WINDOW || "3600000",
        10,
      ), // 1 hour
      max: parseInt(process.env.RATE_LIMIT_REGISTER_MAX || "20", 10),
    },
    passwordReset: {
      windowMs: parseInt(
        process.env.RATE_LIMIT_PASSWORD_RESET_WINDOW || "3600000",
        10,
      ), // 1 hour
      max: parseInt(process.env.RATE_LIMIT_PASSWORD_RESET_MAX || "3", 10),
    },
    emailVerification: {
      windowMs: parseInt(
        process.env.RATE_LIMIT_EMAIL_VERIFICATION_WINDOW || "3600000",
        10,
      ), // 1 hour
      max: parseInt(process.env.RATE_LIMIT_EMAIL_VERIFICATION_MAX || "5", 10),
    },
    general: {
      windowMs: parseInt(process.env.RATE_LIMIT_GENERAL_WINDOW || "900000", 10), // 15 minutes
      max: parseInt(process.env.RATE_LIMIT_GENERAL_MAX || "100", 10),
    },
  },

  email: {
    smtp: {
      host: process.env.SMTP_HOST || "smtp.mailtrap.io",
      port: parseInt(process.env.SMTP_PORT || "2525", 10),
      secure: process.env.SMTP_SECURE === "true",
      user: process.env.SMTP_USER || "",
      pass: process.env.SMTP_PASS || "",
    },
    from: {
      name: process.env.EMAIL_FROM_NAME || "CloudMart",
      address: process.env.EMAIL_FROM_ADDRESS || "noreply@cloudmart.com",
    },
    templates: {
      welcome: process.env.EMAIL_TEMPLATE_WELCOME || "welcome",
      emailVerification:
        process.env.EMAIL_TEMPLATE_VERIFICATION || "email-verification",
      passwordReset:
        process.env.EMAIL_TEMPLATE_PASSWORD_RESET || "password-reset",
      twoFactorEnabled:
        process.env.EMAIL_TEMPLATE_TWO_FACTOR || "two-factor-enabled",
      loginAlert: process.env.EMAIL_TEMPLATE_LOGIN_ALERT || "login-alert",
    },
  },

  logging: {
    level: process.env.LOG_LEVEL || "info",
    format: process.env.LOG_FORMAT || "json",
    file: {
      enabled: process.env.LOG_FILE_ENABLED === "true",
      filename: process.env.LOG_FILENAME || "user-service.log",
      maxsize: parseInt(process.env.LOG_MAX_SIZE || "10485760", 10), // 10MB
      maxFiles: parseInt(process.env.LOG_MAX_FILES || "5", 10),
    },
    console: {
      enabled: process.env.LOG_CONSOLE_ENABLED !== "false",
      colorize: process.env.NODE_ENV === "development",
    },
  },

  monitoring: {
    metrics: {
      enabled: process.env.METRICS_ENABLED !== "false",
      path: process.env.METRICS_PATH || "/metrics",
      collectDefaultMetrics: process.env.COLLECT_DEFAULT_METRICS !== "false",
    },
    tracing: {
      enabled: process.env.TRACING_ENABLED !== "false",
      serviceName: process.env.TRACING_SERVICE_NAME || "user-service",
      jaegerEndpoint: process.env.JAEGER_ENDPOINT,
      sampleRate: parseFloat(process.env.TRACING_SAMPLE_RATE || "1.0"),
    },
    healthCheck: {
      path: process.env.HEALTH_CHECK_PATH || "/health",
      timeout: parseInt(process.env.HEALTH_CHECK_TIMEOUT || "5000", 10),
    },
  },

  validation: {
    password: {
      minLength: parseInt(process.env.PASSWORD_MIN_LENGTH || "8", 10),
      maxLength: parseInt(process.env.PASSWORD_MAX_LENGTH || "128", 10),
      requireUppercase: process.env.PASSWORD_REQUIRE_UPPERCASE !== "false",
      requireLowercase: process.env.PASSWORD_REQUIRE_LOWERCASE !== "false",
      requireNumbers: process.env.PASSWORD_REQUIRE_NUMBERS !== "false",
      requireSpecialChars: process.env.PASSWORD_REQUIRE_SPECIAL !== "false",
      forbiddenPasswords: process.env.PASSWORD_FORBIDDEN?.split(",") || [
        "password",
        "123456",
        "password123",
        "admin",
        "qwerty",
      ],
    },
    email: {
      maxLength: parseInt(process.env.EMAIL_MAX_LENGTH || "254", 10),
      allowedDomains: process.env.EMAIL_ALLOWED_DOMAINS?.split(","),
      blockedDomains: process.env.EMAIL_BLOCKED_DOMAINS?.split(",") || [
        "10minutemail.com",
        "tempmail.org",
        "guerrillamail.com",
      ],
    },
    name: {
      minLength: parseInt(process.env.NAME_MIN_LENGTH || "1", 10),
      maxLength: parseInt(process.env.NAME_MAX_LENGTH || "50", 10),
      allowedChars: new RegExp(
        process.env.NAME_ALLOWED_CHARS || "^[a-zA-Z\\s\\.'-]+$",
      ),
    },
  },

  fileUpload: {
    avatar: {
      maxSize: parseInt(process.env.AVATAR_MAX_SIZE || "5242880", 10), // 5MB
      allowedTypes: process.env.AVATAR_ALLOWED_TYPES?.split(",") || [
        "image/jpeg",
        "image/png",
        "image/gif",
        "image/webp",
      ],
      dimensions: {
        min: {
          width: parseInt(process.env.AVATAR_MIN_WIDTH || "50", 10),
          height: parseInt(process.env.AVATAR_MIN_HEIGHT || "50", 10),
        },
        max: {
          width: parseInt(process.env.AVATAR_MAX_WIDTH || "1000", 10),
          height: parseInt(process.env.AVATAR_MAX_HEIGHT || "1000", 10),
        },
      },
    },
    storage: {
      type: (process.env.STORAGE_TYPE as "local" | "s3" | "gcs") || "local",
      local: {
        uploadDir: process.env.UPLOAD_DIR || "./uploads",
        baseUrl: process.env.UPLOAD_BASE_URL || "/uploads",
      },
      s3: {
        bucket: process.env.S3_BUCKET || "",
        region: process.env.S3_REGION || "us-east-1",
        accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
      },
    },
  },
};

// Validation function to ensure required configuration is present
export const validateConfig = (): void => {
  const requiredFields = ["database.url", "jwt.secret", "jwt.refreshSecret"];

  const missingFields = requiredFields.filter((field) => {
    const keys = field.split(".");
    let current: any = config;

    for (const key of keys) {
      if (current[key] === undefined || current[key] === "") {
        return true;
      }
      current = current[key];
    }

    return false;
  });

  if (missingFields.length > 0) {
    throw new Error(
      `Missing required configuration fields: ${missingFields.join(", ")}`,
    );
  }

  // Warn about default secrets in production
  if (config.env === "production") {
    if (config.jwt.secret.includes("change-this-in-production")) {
      console.warn("WARNING: Using default JWT secret in production!");
    }
    if (config.jwt.refreshSecret.includes("change-this-in-production")) {
      console.warn("WARNING: Using default JWT refresh secret in production!");
    }
  }

  // Validate password requirements
  if (
    config.validation.password.minLength > config.validation.password.maxLength
  ) {
    throw new Error(
      "Password minimum length cannot be greater than maximum length",
    );
  }
};

// Validate configuration on module load
validateConfig();

export { config };
export default config;
