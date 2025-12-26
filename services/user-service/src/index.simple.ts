import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

// Load environment variables
dotenv.config();

// Initialize Prisma client
const prisma = new PrismaClient();

class UserService {
  private app: express.Application;
  private server: any;

  constructor() {
    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  private setupMiddleware(): void {
    // Security middleware
    this.app.use(helmet());

    // CORS configuration
    this.app.use(
      cors({
        origin: process.env.CORS_ORIGIN?.split(',') || [
          'http://localhost:3000',
          'http://localhost:3001',
        ],
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
        allowedHeaders: [
          'Content-Type',
          'Authorization',
          'X-Requested-With',
          'X-Request-ID',
        ],
      })
    );

    // Compression and parsing
    this.app.use(compression());
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Trust proxy for accurate IP addresses
    this.app.set('trust proxy', true);

    // Request logging
    this.app.use(
      morgan('combined', {
        skip: (req) => req.url === '/health',
      })
    );

    // Rate limiting
    const generalLimiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 100, // limit each IP to 100 requests per windowMs
      message: {
        error: 'Too many requests from this IP',
        code: 'RATE_LIMIT_EXCEEDED',
      },
      standardHeaders: true,
      legacyHeaders: false,
    });
    this.app.use(generalLimiter);

    // Request ID middleware
    this.app.use((req, res, next) => {
      req.headers['x-request-id'] =
        req.headers['x-request-id'] ||
        Math.random().toString(36).substring(2, 15);
      res.setHeader('x-request-id', req.headers['x-request-id'] as string);
      next();
    });
  }

  private setupRoutes(): void {
    // Health check endpoint
    this.app.get('/health', async (req, res) => {
      try {
        // Test database connection
        await prisma.$queryRaw`SELECT 1`;

        res.json({
          status: 'healthy',
          timestamp: new Date().toISOString(),
          service: 'user-service',
          version: process.env.npm_package_version || '1.0.0',
          uptime: process.uptime(),
          database: 'connected',
        });
      } catch (error) {
        res.status(503).json({
          status: 'unhealthy',
          timestamp: new Date().toISOString(),
          service: 'user-service',
          version: process.env.npm_package_version || '1.0.0',
          uptime: process.uptime(),
          database: 'disconnected',
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    });

    // Root endpoint
    this.app.get('/', (req, res) => {
      res.json({
        service: 'user-service',
        version: process.env.npm_package_version || '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        timestamp: new Date().toISOString(),
        health: '/health',
        endpoints: {
          auth: '/api/v1/auth',
          users: '/api/v1/users',
          profile: '/api/v1/profile',
        },
      });
    });

    // API v1 routes
    const apiV1 = '/api/v1';

    // Authentication routes
    this.app.post(`${apiV1}/auth/login`, async (req, res) => {
      try {
        const { email, password } = req.body;

        if (!email || !password) {
          return res.status(400).json({
            error: 'Email and password are required',
            timestamp: new Date().toISOString(),
          });
        }

        // This is a simplified version - in production you'd verify password with bcrypt
        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            isActive: true,
            emailVerified: true,
          },
        });

        if (!user) {
          return res.status(401).json({
            error: 'Invalid credentials',
            timestamp: new Date().toISOString(),
          });
        }

        if (!user.isActive) {
          return res.status(401).json({
            error: 'Account is deactivated',
            timestamp: new Date().toISOString(),
          });
        }

        // Return user info (in production, you'd return a JWT token)
        res.json({
          message: 'Login successful',
          user: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
          },
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
          error: 'Internal server error',
          timestamp: new Date().toISOString(),
        });
      }
    });

    this.app.post(`${apiV1}/auth/register`, async (req, res) => {
      try {
        const { email, firstName, lastName, password } = req.body;

        if (!email || !firstName || !lastName || !password) {
          return res.status(400).json({
            error: 'All fields are required',
            timestamp: new Date().toISOString(),
          });
        }

        // Check if user already exists
        const existingUser = await prisma.user.findUnique({
          where: { email },
        });

        if (existingUser) {
          return res.status(409).json({
            error: 'User already exists',
            timestamp: new Date().toISOString(),
          });
        }

        // Create new user (simplified - in production you'd hash the password)
        const user = await prisma.user.create({
          data: {
            email,
            firstName,
            lastName,
            password, // In production, hash this with bcrypt
            emailVerified: false,
            role: 'USER',
          },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            createdAt: true,
          },
        });

        res.status(201).json({
          message: 'User registered successfully',
          user,
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({
          error: 'Internal server error',
          timestamp: new Date().toISOString(),
        });
      }
    });

    // User routes
    this.app.get(`${apiV1}/users`, async (req, res) => {
      try {
        const page = parseInt(req.query.page as string) || 1;
        const limit = Math.min(parseInt(req.query.limit as string) || 10, 100);
        const skip = (page - 1) * limit;

        const users = await prisma.user.findMany({
          skip,
          take: limit,
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
        });

        const total = await prisma.user.count();

        res.json({
          users,
          pagination: {
            page,
            limit,
            total,
            pages: Math.ceil(total / limit),
          },
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({
          error: 'Internal server error',
          timestamp: new Date().toISOString(),
        });
      }
    });

    this.app.get(`${apiV1}/users/:id`, async (req, res) => {
      try {
        const { id } = req.params;

        const user = await prisma.user.findUnique({
          where: { id },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            isActive: true,
            emailVerified: true,
            createdAt: true,
            updatedAt: true,
            profile: true,
            addresses: true,
          },
        });

        if (!user) {
          return res.status(404).json({
            error: 'User not found',
            timestamp: new Date().toISOString(),
          });
        }

        res.json({
          user,
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({
          error: 'Internal server error',
          timestamp: new Date().toISOString(),
        });
      }
    });

    // Profile routes
    this.app.get(`${apiV1}/profile/:userId`, async (req, res) => {
      try {
        const { userId } = req.params;

        const profile = await prisma.userProfile.findUnique({
          where: { userId },
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        });

        if (!profile) {
          return res.status(404).json({
            error: 'Profile not found',
            timestamp: new Date().toISOString(),
          });
        }

        res.json({
          profile,
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({
          error: 'Internal server error',
          timestamp: new Date().toISOString(),
        });
      }
    });

    // Test database connection route
    this.app.get(`${apiV1}/test/db`, async (req, res) => {
      try {
        const result = await prisma.$queryRaw`SELECT current_database(), current_user, version()`;
        const userCount = await prisma.user.count();

        res.json({
          message: 'Database connection successful',
          database: result,
          userCount,
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        console.error('Database test error:', error);
        res.status(500).json({
          error: 'Database connection failed',
          details: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString(),
        });
      }
    });
  }

  private setupErrorHandling(): void {
    // 404 handler for unmatched routes
    this.app.use('*', (req, res) => {
      res.status(404).json({
        error: 'Not Found',
        message: `The requested endpoint ${req.originalUrl} was not found.`,
        timestamp: new Date().toISOString(),
        requestId: req.headers['x-request-id'],
      });
    });

    // Global error handler
    this.app.use(
      (
        error: any,
        req: express.Request,
        res: express.Response,
        next: express.NextFunction
      ) => {
        console.error('Error:', {
          message: error.message,
          stack: error.stack,
          requestId: req.headers['x-request-id'],
          url: req.originalUrl,
          method: req.method,
        });

        res.status(error.status || 500).json({
          error: 'Internal Server Error',
          message:
            process.env.NODE_ENV === 'development'
              ? error.message
              : 'An unexpected error occurred',
          timestamp: new Date().toISOString(),
          requestId: req.headers['x-request-id'],
        });
      }
    );
  }

  public async start(): Promise<void> {
    try {
      const port = parseInt(process.env.PORT || '3003', 10);

      // Test database connection
      await this.connectToDatabase();
      console.log('✅ Connected to PostgreSQL database');

      // Start HTTP server
      this.server = this.app.listen(port, '0.0.0.0', () => {
        console.log('🚀 User Service started successfully');
        console.log(`📍 Server running on port ${port}`);
        console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
        console.log(`🔗 Health Check: http://localhost:${port}/health`);
        console.log(`📋 API Info: http://localhost:${port}/`);
        console.log(`⏰ Started at: ${new Date().toISOString()}`);

        console.log('\n📍 Available endpoints:');
        console.log('   POST /api/v1/auth/login');
        console.log('   POST /api/v1/auth/register');
        console.log('   GET  /api/v1/users');
        console.log('   GET  /api/v1/users/:id');
        console.log('   GET  /api/v1/profile/:userId');
        console.log('   GET  /api/v1/test/db');
      });

      // Handle server errors
      this.server.on('error', (error: NodeJS.ErrnoException) => {
        if (error.code === 'EADDRINUSE') {
          console.error(`❌ Port ${port} is already in use`);
          process.exit(1);
        } else {
          console.error('❌ Server error:', error.message);
          process.exit(1);
        }
      });
    } catch (error) {
      console.error('❌ Failed to start User Service:', error);
      process.exit(1);
    }
  }

  private async connectToDatabase(): Promise<void> {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      console.log('✅ Database connection verified');
    } catch (error) {
      console.error('❌ Failed to connect to database:', error);
      throw error;
    }
  }

  public async shutdown(): Promise<void> {
    console.log('🛑 User Service shutting down...');

    try {
      // Stop accepting new requests
      if (this.server) {
        await new Promise<void>((resolve, reject) => {
          this.server.close((error: Error | undefined) => {
            if (error) reject(error);
            else resolve();
          });
        });
        console.log('✅ HTTP server closed');
      }

      // Close database connections
      await prisma.$disconnect();
      console.log('✅ Database disconnected');

      console.log('✅ User Service shut down successfully');
    } catch (error) {
      console.error('❌ Error during shutdown:', error);
      throw error;
    }
  }
}

// Global error handlers
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Promise Rejection:', reason);
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

// Graceful shutdown handlers
const userService = new UserService();

const gracefulShutdown = async (signal: string) => {
  console.log(`Received ${signal}, initiating graceful shutdown`);

  try {
    await userService.shutdown();
    process.exit(0);
  } catch (error) {
    console.error('Error during graceful shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start the service
if (require.main === module) {
  userService.start().catch((error) => {
    console.error('Failed to start User Service:', error);
    process.exit(1);
  });
}

export { UserService };
export default userService;
