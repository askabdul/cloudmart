import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import winston from 'winston';

// Load environment variables
dotenv.config();

// Configure logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
  ),
  defaultMeta: { service: 'order-service' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
      ),
    }),
  ],
});

const app = express();

// Security middleware
app.use(helmet());

// CORS configuration
app.use(cors({
  origin: process.env.CORS_ORIGIN?.split(',') || [
    'http://localhost:3000',
    'http://localhost:3001'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

// Basic middleware
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(morgan('combined'));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // limit each IP to 500 requests per windowMs
  message: {
    error: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false
});
app.use(limiter);

// Request ID middleware
app.use((req, res, next) => {
  req.headers['x-request-id'] = req.headers['x-request-id'] ||
    Math.random().toString(36).substring(2, 15);
  res.setHeader('x-request-id', req.headers['x-request-id'] as string);
  next();
});

// Routes
app.get('/', (req, res) => {
  res.json({
    message: 'CloudMart Order Service',
    version: '1.0.0',
    service: 'order-service',
    environment: process.env.NODE_ENV || 'development',
    endpoints: {
      health: '/health',
      orders: '/api/v1/orders',
      'order-details': '/api/v1/orders/:id'
    },
    timestamp: new Date().toISOString()
  });
});

// Health check
app.get('/health', (req, res) => {
  const memoryUsage = process.memoryUsage();
  const memoryInfo = {
    used: `${Math.round(memoryUsage.heapUsed / 1024 / 1024)} MB`,
    total: `${Math.round(memoryUsage.heapTotal / 1024 / 1024)} MB`,
    percentage: `${Math.round((memoryUsage.heapUsed / memoryUsage.heapTotal) * 100)}%`
  };

  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'order-service',
    version: '1.0.0',
    uptime: process.uptime(),
    database: {
      connected: false,
      message: 'Database not configured yet'
    },
    memory: memoryInfo,
    environment: process.env.NODE_ENV || 'development'
  });
});

// Simple orders endpoint
app.get('/api/v1/orders', (req, res) => {
  res.json({
    message: 'Order Service - Coming Soon',
    service: 'order-service',
    status: 'placeholder',
    timestamp: new Date().toISOString(),
    note: 'This endpoint will be implemented with full database integration'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `The requested endpoint ${req.originalUrl} was not found.`,
    timestamp: new Date().toISOString(),
    requestId: req.headers['x-request-id']
  });
});

// Error handler
app.use((error: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error('Error:', {
    message: error.message,
    stack: error.stack,
    requestId: req.headers['x-request-id'],
    url: req.originalUrl,
    method: req.method
  });

  res.status(error.status || 500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? error.message : 'An unexpected error occurred',
    timestamp: new Date().toISOString(),
    requestId: req.headers['x-request-id']
  });
});

// Start server
const port = parseInt(process.env.PORT || '3004', 10);

app.listen(port, () => {
  logger.info('🚀 Order Service started successfully');
  logger.info(`📍 Server running on port ${port}`);
  logger.info(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
  logger.info(`🔗 Health Check: http://localhost:${port}/health`);
  logger.info(`📋 API Info: http://localhost:${port}/`);
  logger.info(`⏰ Started at: ${new Date().toISOString()}`);
  logger.info('💾 Database: Not connected (minimal version)');
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  process.exit(0);
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Promise Rejection:', reason);
  process.exit(1);
});

export default app;
