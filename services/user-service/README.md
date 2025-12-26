# 👤 CloudMart User Service

The **User Service** is a core microservice in the CloudMart e-commerce platform responsible for user authentication, user management, profiles, and security features.

## 🎯 **Service Overview**

The User Service handles all user-related operations including:
- User registration and authentication
- Profile and address management
- Two-factor authentication (2FA)
- Password reset and email verification
- Session management
- User roles and permissions
- Security auditing and compliance

## 🏗️ **Architecture & Features**

### **Core Features**
- **JWT Authentication** - Secure token-based authentication
- **Password Security** - Bcrypt hashing with configurable rounds
- **Rate Limiting** - Protection against brute force attacks
- **Email Verification** - User email validation workflow
- **Password Reset** - Secure password recovery
- **Two-Factor Auth** - TOTP-based 2FA support
- **Session Management** - Redis-based session storage
- **User Profiles** - Extended user information and preferences
- **Address Management** - Multiple shipping/billing addresses
- **Audit Logging** - Comprehensive security event tracking

### **Security Features**
- **Account Lockout** - Automatic lockout after failed attempts
- **Password History** - Prevent password reuse
- **Login Tracking** - Monitor suspicious login activity
- **Input Validation** - Comprehensive request validation
- **SQL Injection Protection** - Parameterized queries via Prisma
- **XSS Prevention** - Input sanitization and CSP headers

## 📊 **Technology Stack**

| Component | Technology | Purpose |
|-----------|------------|---------|
| **Runtime** | Node.js 18+ | Server runtime |
| **Language** | TypeScript | Type-safe development |
| **Framework** | Express.js | HTTP server framework |
| **Database** | PostgreSQL + Prisma | Primary data storage |
| **Cache** | Redis | Session storage & caching |
| **Message Queue** | RabbitMQ | Event publishing |
| **Validation** | express-validator | Input validation |
| **Authentication** | JWT | Token-based auth |
| **Password Hashing** | bcrypt | Secure password storage |
| **2FA** | speakeasy + qrcode | TOTP implementation |
| **Logging** | Winston | Structured logging |
| **Monitoring** | Prometheus | Metrics collection |
| **Tracing** | Jaeger | Distributed tracing |

## 🚀 **Quick Start**

### **Prerequisites**
- Node.js 18+
- PostgreSQL 15+
- Redis 7+
- RabbitMQ 3.11+

### **Environment Setup**
1. **Copy environment variables**
   ```bash
   cp .env.example .env
   ```

2. **Configure database connection**
   ```bash
   # Update DATABASE_URL in .env
   DATABASE_URL=postgresql://user:password@localhost:5432/users
   ```

3. **Install dependencies**
   ```bash
   npm install
   ```

4. **Generate Prisma client**
   ```bash
   npm run db:generate
   ```

5. **Run database migrations**
   ```bash
   npm run db:migrate
   ```

6. **Seed initial data (optional)**
   ```bash
   npm run db:seed
   ```

### **Development**
```bash
# Start in development mode
npm run dev

# Run tests
npm test

# Run tests with coverage
npm run test:coverage

# Run integration tests
npm run test:integration
```

### **Production**
```bash
# Build the application
npm run build

# Start production server
npm start
```

## 📡 **API Endpoints**

### **Authentication**
```http
POST /api/v1/auth/register          # Register new user
POST /api/v1/auth/login            # User login
POST /api/v1/auth/logout           # User logout
POST /api/v1/auth/refresh          # Refresh JWT token
POST /api/v1/auth/forgot-password  # Request password reset
POST /api/v1/auth/reset-password   # Reset password
POST /api/v1/auth/verify-email     # Verify email address
POST /api/v1/auth/resend-verification # Resend verification email
GET  /api/v1/auth/me               # Get current user info
```

### **User Management**
```http
GET    /api/v1/users               # List users (admin)
GET    /api/v1/users/:id           # Get user by ID
PUT    /api/v1/users/:id           # Update user
DELETE /api/v1/users/:id           # Delete user (soft delete)
POST   /api/v1/users/:id/activate  # Activate user account
POST   /api/v1/users/:id/deactivate # Deactivate user account
```

### **Profile Management**
```http
GET    /api/v1/profile             # Get user profile
PUT    /api/v1/profile             # Update profile
POST   /api/v1/profile/avatar      # Upload avatar
DELETE /api/v1/profile/avatar      # Remove avatar
PUT    /api/v1/profile/password    # Change password
```

### **Address Management**
```http
GET    /api/v1/addresses           # List user addresses
POST   /api/v1/addresses           # Create new address
GET    /api/v1/addresses/:id       # Get address by ID
PUT    /api/v1/addresses/:id       # Update address
DELETE /api/v1/addresses/:id       # Delete address
POST   /api/v1/addresses/:id/default # Set as default address
```

### **Two-Factor Authentication**
```http
POST   /api/v1/auth/2fa/enable     # Enable 2FA
POST   /api/v1/auth/2fa/verify     # Verify 2FA setup
POST   /api/v1/auth/2fa/disable    # Disable 2FA
POST   /api/v1/auth/2fa/backup-codes # Generate backup codes
```

### **Admin & Monitoring**
```http
GET    /health                     # Health check
GET    /health/detailed            # Detailed health status
GET    /metrics                    # Prometheus metrics
GET    /api-docs                   # API documentation
```

## 🗄️ **Database Schema**

### **Core Tables**
- **users** - Main user accounts
- **user_profiles** - Extended user information
- **addresses** - User addresses (shipping/billing)
- **user_sessions** - Active user sessions
- **audit_logs** - Security and action audit trail
- **login_attempts** - Login attempt tracking
- **password_history** - Previous password hashes
- **user_notifications** - In-app notifications

### **Key Relationships**
```
users (1) → (1) user_profiles
users (1) → (n) addresses
users (1) → (n) user_sessions
users (1) → (n) audit_logs
users (1) → (n) user_notifications
```

## 📊 **Monitoring & Observability**

### **Metrics Collected**
- HTTP request rates and latency
- Authentication success/failure rates
- Database operation performance
- Redis operation performance
- Active user sessions
- Registration and login trends
- Password reset attempts
- Email verification rates

### **Health Checks**
- **Liveness** - `/health/live` - Basic service health
- **Readiness** - `/health/ready` - Service dependencies
- **Detailed** - `/health/detailed` - Comprehensive status

### **Logging**
- **Structured JSON** logging with Winston
- **Request correlation** IDs for tracing
- **Security events** for audit compliance
- **Performance metrics** for optimization
- **Error tracking** with stack traces

### **Tracing**
- **Distributed tracing** with Jaeger
- **Request flow** across microservices
- **Database query** performance
- **External service** call tracking

## 🔒 **Security Features**

### **Authentication Security**
- **JWT tokens** with configurable expiration
- **Refresh token** rotation
- **Account lockout** after failed attempts
- **Password complexity** requirements
- **Password history** to prevent reuse

### **Rate Limiting**
- **Login attempts** - 5 per 15 minutes
- **Registration** - 3 per hour
- **Password reset** - 3 per hour
- **Email verification** - 5 per hour

### **Data Protection**
- **Password hashing** with bcrypt (12 rounds)
- **Sensitive data** encryption at rest
- **Input validation** and sanitization
- **SQL injection** prevention via Prisma
- **XSS protection** with CSP headers

### **Audit & Compliance**
- **All user actions** logged for audit
- **Login/logout events** tracked
- **Permission changes** recorded
- **Data access** patterns monitored
- **GDPR compliance** ready features

## 🚀 **Deployment**

### **Docker**
```bash
# Build Docker image
npm run docker:build

# Run with Docker
npm run docker:run
```

### **Docker Compose**
```bash
# Start with infrastructure
docker-compose up -d
```

### **Kubernetes**
```bash
# Deploy to Kubernetes
kubectl apply -f ../infrastructure/kubernetes/user-service/
```

### **Environment Variables**
Key environment variables to configure:
- `DATABASE_URL` - PostgreSQL connection string
- `REDIS_URL` - Redis connection string
- `RABBITMQ_URL` - RabbitMQ connection string
- `JWT_SECRET` - JWT signing secret
- `JWT_REFRESH_SECRET` - Refresh token secret
- `BCRYPT_ROUNDS` - Password hashing rounds

## 🧪 **Testing**

### **Test Types**
- **Unit Tests** - Individual function testing
- **Integration Tests** - Database and Redis integration
- **API Tests** - HTTP endpoint testing
- **Security Tests** - Authentication and authorization
- **Load Tests** - Performance under load

### **Test Commands**
```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Run integration tests
npm run test:integration

# Run specific test file
npm test -- auth.test.ts

# Watch mode for development
npm run test:watch
```

## 🔧 **Configuration**

### **Key Configuration Options**
```typescript
{
  // Security
  bcryptRounds: 12,
  maxLoginAttempts: 5,
  lockoutDuration: 900000, // 15 minutes
  
  // JWT
  jwtExpiresIn: '24h',
  refreshExpiresIn: '7d',
  
  // Rate Limiting
  rateLimitWindow: 900000, // 15 minutes
  rateLimitMax: 100,
  
  // Session
  sessionTimeout: 86400000, // 24 hours
  
  // Password Policy
  passwordMinLength: 8,
  requireSpecialChars: true,
  passwordHistory: 5
}
```

## 📈 **Performance**

### **Optimization Features**
- **Connection pooling** for PostgreSQL
- **Redis caching** for session data
- **Query optimization** with Prisma
- **Pagination** for large result sets
- **Compression** for HTTP responses
- **CDN ready** static asset serving

### **Scaling Considerations**
- **Stateless design** for horizontal scaling
- **Database read replicas** for read scaling
- **Redis clustering** for session scaling
- **Load balancer** compatible
- **Health checks** for auto-scaling

## 🛠️ **Development**

### **Code Structure**
```
src/
├── config/          # Configuration management
├── controllers/     # Request handlers
├── middleware/      # Express middleware
├── routes/          # API route definitions
├── services/        # Business logic
├── utils/           # Utility functions
├── validators/      # Input validation schemas
└── types/           # TypeScript type definitions
```

### **Development Commands**
```bash
# Development server with hot reload
npm run dev

# Type checking
npm run type-check

# Linting
npm run lint
npm run lint:fix

# Database operations
npm run db:migrate
npm run db:seed
npm run db:studio

# Code formatting
npm run format
```

## 📚 **Documentation**

- **API Documentation** - Available at `/api-docs` in development
- **Database Schema** - Generated with Prisma Studio
- **Architecture Diagrams** - In `/docs` directory
- **Security Guidelines** - See SECURITY.md
- **Contributing Guide** - See CONTRIBUTING.md

## 🤝 **Contributing**

1. **Fork** the repository
2. **Create** feature branch (`git checkout -b feature/amazing-feature`)
3. **Commit** changes (`git commit -m 'Add amazing feature'`)
4. **Push** to branch (`git push origin feature/amazing-feature`)
5. **Open** Pull Request

## 📄 **License**

This project is licensed under the MIT License - see the [LICENSE](../../LICENSE) file for details.

---

**Built with ❤️ as part of the CloudMart microservices platform demonstrating enterprise-grade user management and security practices.**