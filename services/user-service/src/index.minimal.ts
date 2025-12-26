import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Mock user data for testing
const mockUsers = [
  {
    id: '1',
    email: 'admin@cloudmart.com',
    firstName: 'Admin',
    lastName: 'User',
    role: 'SUPER_ADMIN',
    isActive: true,
    emailVerified: true,
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  },
  {
    id: '2',
    email: 'john.doe@example.com',
    firstName: 'John',
    lastName: 'Doe',
    role: 'USER',
    isActive: true,
    emailVerified: true,
    createdAt: new Date('2024-01-02'),
    updatedAt: new Date('2024-01-02'),
  },
  {
    id: '3',
    email: 'jane.smith@example.com',
    firstName: 'Jane',
    lastName: 'Smith',
    role: 'USER',
    isActive: true,
    emailVerified: true,
    createdAt: new Date('2024-01-03'),
    updatedAt: new Date('2024-01-03'),
  },
];

class MinimalUserService {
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
    this.app.get('/health', (req, res) => {
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        service: 'user-service',
        version: process.env.npm_package_version || '1.0.0',
        uptime: process.uptime(),
        database: 'mock',
        mode: 'minimal',
      });
    });

    // Root endpoint
    this.app.get('/', (req, res) => {
      res.json({
        service: 'user-service',
        version: process.env.npm_package_version || '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        timestamp: new Date().toISOString(),
        health: '/health',
        mode: 'minimal',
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
    this.app.post(`${apiV1}/auth/login`, (req, res) => {
      try {
        const { email, password } = req.body;

        if (!email || !password) {
          return res.status(400).json({
            error: 'Email and password are required',
            timestamp: new Date().toISOString(),
          });
        }

        const user = mockUsers.find((u) => u.email === email);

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

        // Return user info (simplified - no JWT in minimal version)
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
          note: 'Minimal version - any password accepted',
        });
      } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
          error: 'Internal server error',
          timestamp: new Date().toISOString(),
        });
      }
    });

    this.app.post(`${apiV1}/auth/register`, (req, res) => {
      try {
        const { email, firstName, lastName, password } = req.body;

        if (!email || !firstName || !lastName || !password) {
          return res.status(400).json({
            error: 'All fields are required',
            timestamp: new Date().toISOString(),
          });
        }

        // Check if user already exists
        const existingUser = mockUsers.find((u) => u.email === email);

        if (existingUser) {
          return res.status(409).json({
            error: 'User already exists',
            timestamp: new Date().toISOString(),
          });
        }

        // Create new user (mock)
        const newUser = {
          id: (mockUsers.length + 1).toString(),
          email,
          firstName,
          lastName,
          role: 'USER' as const,
          isActive: true,
          emailVerified: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        mockUsers.push(newUser);

        res.status(201).json({
          message: 'User registered successfully',
          user: {
            id: newUser.id,
            email: newUser.email,
            firstName: newUser.firstName,
            lastName: newUser.lastName,
            role: newUser.role,
            createdAt: newUser.createdAt,
          },
          timestamp: new Date().toISOString(),
          note: 'Minimal version - data not persisted',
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
    this.app.get(`${apiV1}/users`, (req, res) => {
      try {
        const page = parseInt(req.query.page as string) || 1;
        const limit = Math.min(parseInt(req.query.limit as string) || 10, 100);
        const skip = (page - 1) * limit;

        const paginatedUsers = mockUsers
          .slice(skip, skip + limit)
          .map(({ id, email, firstName, lastName, role, isActive, createdAt, updatedAt }) => ({
            id,
            email,
            firstName,
            lastName,
            role,
            isActive,
            createdAt,
            updatedAt,
          }));

        const total = mockUsers.length;

        res.json({
          users: paginatedUsers,
          pagination: {
            page,
            limit,
            total,
            pages: Math.ceil(total / limit),
          },
          timestamp: new Date().toISOString(),
          note: 'Minimal version - mock data',
        });
      } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({
          error: 'Internal server error',
          timestamp: new Date().toISOString(),
        });
      }
    });

    this.app.get(`${apiV1}/users/:id`, (req, res) => {
      try {
        const { id } = req.params;

        const user = mockUsers.find((u) => u.id === id);

        if (!user) {
          return res.status(404).json({
            error: 'User not found',
            timestamp: new Date().toISOString(),
          });
        }

        res.json({
          user: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            isActive: user.isActive,
            emailVerified: user.emailVerified,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
          },
          timestamp: new Date().toISOString(),
          note: 'Minimal version - mock data',
        });
      } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({
          error: 'Internal server error',
          timestamp: new Date().toISOString(),
        });
      }
    });

    // Profile routes (mock)
    this.app.get(`${apiV1}/profile/:userId`, (req, res) => {
      try {
        const { userId } = req.params;

        const user = mockUsers.find((u) => u.id === userId);

        if (!user) {
          return res.status(404).json({
            error: 'Profile not found',
            timestamp: new Date().toISOString(),
          });
        }

        // Mock profile data
        const mockProfile = {
          id: `profile-${userId}`,
          userId: user.id,
          bio: `Profile for ${user.firstName} ${user.lastName}`,
          location: 'Mock City, MC',
          timezone: 'America/New_York',
          language: 'en',
          currency: 'USD',
          theme: 'light',
          user: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
          },
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        };

        res.json({
          profile: mockProfile,
          timestamp: new Date().toISOString(),
          note: 'Minimal version - mock profile data',
        });
      } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({
          error: 'Internal server error',
          timestamp: new Date().toISOString(),
        });
      }
    });

    // Test endpoint
    this.app.get(`${apiV1}/test/mock`, (req, res) => {
      res.json({
        message: 'Mock service connection successful',
        userCount: mockUsers.length,
        users: mockUsers.map(u => ({ id: u.id, email: u.email, name: `${u.firstName} ${u.lastName}` })),
        timestamp: new Date().toISOString(),
        note: 'This is a minimal version without database dependencies',
      });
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

      console.log('✅ Starting minimal user service (no database required)');

      // Start HTTP server
      this.server = this.app.listen(port, '0.0.0.0', () => {
        console.log('🚀 User Service (Minimal) started successfully');
        console.log(`📍 Server running on port ${port}`);
        console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
        console.log(`🔗 Health Check: http://localhost:${port}/health`);
        console.log(`📋 API Info: http://localhost:${port}/`);
        console.log(`⏰ Started at: ${new Date().toISOString()}`);
        console.log('🔧 Mode: Minimal (Mock data, no database)');

        console.log('\n📍 Available endpoints:');
        console.log('   POST /api/v1/auth/login');
        console.log('   POST /api/v1/auth/register');
        console.log('   GET  /api/v1/users');
        console.log('   GET  /api/v1/users/:id');
        console.log('   GET  /api/v1/profile/:userId');
        console.log('   GET  /api/v1/test/mock');

        console.log('\n👤 Test users available:');
        mockUsers.forEach(user => {
          console.log(`   - ${user.email} (${user.role})`);
        });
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

  public async shutdown(): Promise<void> {
    console.log('🛑 User Service (Minimal) shutting down...');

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

      console.log('✅ User Service (Minimal) shut down successfully');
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
const userService = new MinimalUserService();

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
    console.error('Failed to start User Service (Minimal):', error);
    process.exit(1);
  });
}

export { MinimalUserService };
export default userService;
