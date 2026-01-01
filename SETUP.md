# CloudMart Microservices Setup Guide

Complete setup documentation for the CloudMart e-commerce microservices platform.

## 📋 Table of Contents

1. [Overview](#overview)
2. [Prerequisites](#prerequisites)
3. [Quick Start](#quick-start)
4. [Infrastructure Setup](#infrastructure-setup)
5. [Services Configuration](#services-configuration)
6. [Database Setup](#database-setup)
7. [Environment Variables](#environment-variables)
8. [Development Workflow](#development-workflow)
9. [Testing](#testing)
10. [API Documentation & Testing](#api-documentation--testing)
11. [Production Deployment](#production-deployment)
12. [Troubleshooting](#troubleshooting)

## 📖 Overview

CloudMart is a modern e-commerce platform built with microservices architecture. The system consists of 7 core services:

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   API Gateway   │────│   User Service   │────│ Product Service │
│   Port: 3000    │    │   Port: 3001     │    │   Port: 3002    │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         │                        │                       │
         ▼                        ▼                       ▼
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│  Order Service  │    │ Payment Service  │    │Inventory Service│
│   Port: 3003    │    │   Port: 3004     │    │   Port: 3005    │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                 │
                                 ▼
                    ┌──────────────────┐
                    │Notification Svc  │
                    │   Port: 3007     │
                    └──────────────────┘
```

### Services Overview

| Service | Port | Database | Description |
|---------|------|----------|-------------|
| **API Gateway** | 3000 | - | Entry point, routing, authentication |
| **User Service** | 3001 | PostgreSQL | User management, authentication |
| **Product Service** | 3002 | PostgreSQL | Product catalog, inventory |
| **Order Service** | 3003 | PostgreSQL | Order processing, management |
| **Payment Service** | 3004 | PostgreSQL | Payment processing (Stripe) |
| **Inventory Service** | 3005 | Redis | Stock management, reservations |
| **Notification Service** | 3007 | RabbitMQ | Email, SMS, push notifications |

## 🔧 Prerequisites

### System Requirements

- **Node.js**: 18+ LTS
- **npm**: 9+ or **pnpm**: 8+
- **Docker**: 24+ with Docker Compose
- **PostgreSQL**: 15+
- **Redis**: 7+
- **RabbitMQ**: 3.12+

### Development Tools

- **Git**: Version control
- **VS Code**: Recommended editor with extensions:
  - TypeScript and JavaScript
  - Prisma
  - Docker
  - Thunder Client or REST Client

### External Services (Optional)

- **Stripe Account**: Payment processing
- **Mailgun/SendGrid**: Email delivery
- **Twilio**: SMS notifications

## 🚀 Quick Start

### 1. Clone and Setup

```bash
# Clone the repository
git clone <repository-url>
cd cloudmart

# Install dependencies for all services
npm run install:all

# Or install individually
cd services/user-service && npm install
cd ../product-service && npm install
cd ../order-service && npm install
cd ../payment-service && npm install
cd ../inventory-service && npm install
cd ../notification-service && npm install
cd ../api-gateway && npm install
```

### 2. Start Infrastructure

```bash
# Start Docker infrastructure
docker-compose up -d

# This starts:
# - PostgreSQL (port 5432)
# - Redis (port 6379)
# - RabbitMQ (port 5672, management UI: 15672)
```

### 3. Setup Databases

```bash
# Run database setup script
npm run setup:databases

# Or manually setup each service
cd services/user-service && npx prisma migrate dev
cd ../product-service && npx prisma migrate dev
cd ../order-service && npx prisma migrate dev
cd ../payment-service && npx prisma migrate dev
```

### 4. Configure Environment Variables

```bash
# Copy example environment files
npm run setup:env

# Edit configuration files
# See "Environment Variables" section below
```

### 5. Start All Services

```bash
# Start all services in development mode
npm run dev:all

# Or start individually
npm run dev:user
npm run dev:product
npm run dev:order
npm run dev:payment
npm run dev:inventory
npm run dev:notification
npm run dev:gateway
```

### 6. Verify Setup

```bash
# Check service health
curl http://localhost:3000/health

# Run integration tests
npm run test:integration
```

## 🏗️ Infrastructure Setup

### Docker Infrastructure

The `docker-compose.yml` provides all required infrastructure:

```yaml
# Key services in docker-compose.yml
services:
  postgres:
    image: postgres:15
    ports: ["5432:5432"]
    
  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]
    
  rabbitmq:
    image: rabbitmq:3.12-management
    ports: ["5672:5672", "15672:15672"]
```

### Start Infrastructure

```bash
# Start all infrastructure
docker-compose up -d

# Check status
docker-compose ps

# View logs
docker-compose logs postgres
docker-compose logs redis
docker-compose logs rabbitmq
```

### Infrastructure URLs

- **PostgreSQL**: `localhost:5432`
- **Redis**: `localhost:6379`
- **RabbitMQ**: `localhost:5672`
- **RabbitMQ Management**: http://localhost:15672 (admin/admin123)

## ⚙️ Services Configuration

### 1. User Service (Port 3001)

**Purpose**: User authentication, profile management, JWT tokens

**Database**: `users` (PostgreSQL)

```bash
cd services/user-service

# Setup database
npx prisma migrate dev
npx prisma generate

# Configure environment
cp .env.example .env
# Edit .env with your settings

# Start service
npm run dev
```

**Key Environment Variables**:
```env
DATABASE_URL=postgresql://postgres:password@localhost:5432/users
JWT_SECRET=your-secret-key
BCRYPT_ROUNDS=10
RABBITMQ_URL=amqp://localhost:5672
```

### 2. Product Service (Port 3002)

**Purpose**: Product catalog, categories, search

**Database**: `products` (PostgreSQL)

```bash
cd services/product-service

# Setup
npx prisma migrate dev
npx prisma generate
cp .env.example .env

# Start service
npm run dev
```

### 3. Order Service (Port 3003)

**Purpose**: Order processing, order management

**Database**: `orders` (PostgreSQL)

```bash
cd services/order-service

# Setup
npx prisma migrate dev
npx prisma generate
cp .env.example .env

# Start service
npm run dev
```

### 4. Payment Service (Port 3004)

**Purpose**: Payment processing with Stripe integration

**Database**: `payments` (PostgreSQL)

```bash
cd services/payment-service

# Setup
npx prisma migrate dev
npx prisma generate
cp .env.example .env

# Configure Stripe
# Get keys from https://dashboard.stripe.com/apikeys

# Start service
npm run dev
```

**Key Environment Variables**:
```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

### 5. Inventory Service (Port 3005)

**Purpose**: Stock management, inventory tracking

**Database**: Redis

```bash
cd services/inventory-service

# Setup
cp .env.example .env

# Start service
npm run dev
```

### 6. Notification Service (Port 3007)

**Purpose**: Email, SMS, push notifications

**Dependencies**: RabbitMQ, Email service (Mailgun/SendGrid)

```bash
cd services/notification-service

# Setup email service (choose one):
node setup-mailgun.js    # Recommended
node setup-email.js      # Multiple options

# Start service
npm run dev
```

### 7. API Gateway (Port 3000)

**Purpose**: Request routing, authentication, rate limiting

```bash
cd services/api-gateway

# Setup
cp .env.example .env

# Start service
npm run dev
```

## 🗄️ Database Setup

### PostgreSQL Databases

Each service has its own database:

```sql
-- Create databases
CREATE DATABASE users;
CREATE DATABASE products;
CREATE DATABASE orders;
CREATE DATABASE payments;
```

### Prisma Setup

Each service uses Prisma ORM:

```bash
# For each service with PostgreSQL
cd services/{service-name}

# Generate Prisma client
npx prisma generate

# Run migrations
npx prisma migrate dev

# Seed database (if available)
npx prisma db seed
```

### Database Scripts

```bash
# Setup all databases
npm run setup:databases

# Reset all databases
npm run reset:databases

# Seed test data
npm run seed:all
```

## 🔐 Environment Variables

### Global Environment Setup

Create a `.env` file in the root directory:

```env
# Infrastructure
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_USER=postgres
POSTGRES_PASSWORD=password

REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

RABBITMQ_URL=amqp://localhost:5672

# Security
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production
ENCRYPTION_KEY=your-32-character-encryption-key

# External Services
STRIPE_SECRET_KEY=sk_test_your_stripe_key
STRIPE_PUBLISHABLE_KEY=pk_test_your_stripe_key

# Email Service (choose one)
EMAIL_SERVICE=mailgun
EMAIL_HOST=smtp.mailgun.org
EMAIL_USER=postmaster@your-domain.mailgun.org
EMAIL_PASSWORD=your-mailgun-password

# Development
NODE_ENV=development
LOG_LEVEL=debug
```

### Service-Specific Environment Files

Each service needs its own `.env` file:

```bash
# Copy example files
for service in services/*/; do
  if [ -f "$service/.env.example" ]; then
    cp "$service/.env.example" "$service/.env"
  fi
done
```

### Environment Templates

**User Service** (`.env`):
```env
PORT=3001
DATABASE_URL=postgresql://postgres:password@localhost:5432/users
JWT_SECRET=your-jwt-secret
BCRYPT_ROUNDS=10
RABBITMQ_URL=amqp://localhost:5672
```

**Payment Service** (`.env`):
```env
PORT=3004
DATABASE_URL=postgresql://postgres:password@localhost:5432/payments
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

**Notification Service** (`.env`):
```env
PORT=3007
EMAIL_HOST=smtp.mailgun.org
EMAIL_USER=postmaster@sandbox...mailgun.org
EMAIL_PASSWORD=your-mailgun-password
RABBITMQ_URL=amqp://localhost:5672
```

## 🔄 Development Workflow

### Starting Services

```bash
# Option 1: Start all services
npm run dev:all

# Option 2: Start services individually
npm run dev:user        # User service
npm run dev:product     # Product service
npm run dev:order       # Order service
npm run dev:payment     # Payment service
npm run dev:inventory   # Inventory service
npm run dev:notification # Notification service
npm run dev:gateway     # API Gateway

# Option 3: Start specific services
npm run dev:core        # User, Product, Order services
npm run dev:infrastructure # Start Docker containers only
```

### Development Commands

```bash
# Install dependencies
npm run install:all

# Build all services
npm run build:all

# Lint all services
npm run lint:all

# Format code
npm run format:all

# Type check
npm run type-check:all
```

### Service Management

```bash
# Check service status
npm run status

# Stop all services
npm run stop:all

# Restart services
npm run restart:all

# Clean build artifacts
npm run clean:all
```

## 🧪 Testing

### Unit Tests

```bash
# Run all unit tests
npm run test:unit

# Run tests for specific service
cd services/user-service
npm run test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage
```

### Integration Tests

```bash
# Start test environment
npm run test:setup

# Run integration tests
npm run test:integration

# Run end-to-end tests
npm run test:e2e

# Clean test environment
npm run test:cleanup
```

### API Testing

```bash
# Test all service endpoints
npm run test:api

# Test specific service
npm run test:api:user
npm run test:api:product
npm run test:api:order
```

### Test Data

```bash
# Seed test data
npm run seed:test

# Clean test data
npm run clean:test

# Reset test databases
npm run reset:test
```

## 📚 API Documentation & Testing

### Comprehensive Swagger/OpenAPI Documentation

CloudMart provides complete interactive API documentation for all services:

#### Main Documentation Access Points

| Service | Swagger UI | Direct Access |
|---------|------------|---------------|
| **API Gateway** | http://localhost:3000/api-docs | Main entry point |
| **User Service** | http://localhost:3001/api-docs | http://localhost:3000/docs/users |
| **Payment Service** | http://localhost:3004/api-docs | http://localhost:3000/docs/payments |
| **Notification Service** | http://localhost:3007/api-docs | http://localhost:3000/docs/notifications |

#### Interactive API Testing

1. **Start all services**:
   ```bash
   npm run dev:all
   ```

2. **Open Swagger UI** in your browser:
   - Main Gateway Docs: http://localhost:3000/api-docs
   - Individual service docs available through gateway

3. **Authenticate and test**:
   - Click "Authorize" button in Swagger UI
   - Register/login to get JWT token
   - Enter token as: `Bearer your-jwt-token`
   - Test endpoints directly in the browser

#### Command Line API Testing

**Quick Registration and Authentication:**
```bash
# Register a new user
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "SecurePassword123!",
    "firstName": "John",
    "lastName": "Doe",
    "acceptTerms": true
  }'

# Login and get JWT token
TOKEN=$(curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"SecurePassword123!"}' \
  | jq -r '.tokens.accessToken')

# Use token for authenticated requests
curl -H "Authorization: Bearer $TOKEN" \
     http://localhost:3000/api/users/profile
```

**Test Email Notifications:**
```bash
# Send test email
curl -X POST http://localhost:3007/api/v1/notifications/email \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "test@example.com",
    "subject": "Test Email",
    "html": "<h1>Hello from CloudMart!</h1>",
    "text": "Hello from CloudMart!"
  }'
```

**Test Payment Processing:**
```bash
# Create payment intent
curl -X POST http://localhost:3004/api/v1/payments/intent \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "orderId": "123e4567-e89b-12d3-a456-426614174000",
    "amount": 199999,
    "currency": "usd"
  }'
```

#### Comprehensive Testing Guide

For complete API testing instructions, examples, and troubleshooting, see:
**[API_TESTING.md](API_TESTING.md)** - Comprehensive API testing guide with:
- Detailed testing workflows
- Authentication examples
- Service-specific test scenarios
- Testing tools setup (Postman, Insomnia, etc.)
- Performance testing scripts
- Troubleshooting common issues

#### Key Features of API Documentation

- **Interactive Testing**: Test all endpoints directly in browser
- **Authentication Support**: Built-in JWT token management
- **Request/Response Examples**: Complete examples for all endpoints
- **Schema Validation**: Real-time request validation
- **Error Documentation**: Detailed error codes and messages
- **Rate Limiting Info**: Clear rate limit documentation
- **Multi-Environment Support**: Easy switching between dev/staging/prod

## 🚀 Production Deployment

### Environment Setup

```bash
# Production environment variables
NODE_ENV=production
LOG_LEVEL=info

# Security
JWT_SECRET=production-secret-key
ENCRYPTION_KEY=production-encryption-key

# Databases
DATABASE_URL=postgresql://user:pass@prod-db:5432/dbname
REDIS_URL=redis://user:pass@prod-redis:6379

# External Services
STRIPE_SECRET_KEY=sk_live_...
EMAIL_HOST=smtp.mailgun.org
EMAIL_USER=production@yourdomain.com
```

### Docker Production

```bash
# Build production images
docker-compose -f docker-compose.prod.yml build

# Start production stack
docker-compose -f docker-compose.prod.yml up -d

# Scale services
docker-compose -f docker-compose.prod.yml up -d --scale user-service=3
```

### Health Checks

```bash
# Service health endpoints
curl http://localhost:3001/health  # User Service
curl http://localhost:3002/health  # Product Service
curl http://localhost:3003/health  # Order Service
curl http://localhost:3004/health  # Payment Service
curl http://localhost:3005/health  # Inventory Service
curl http://localhost:3007/health  # Notification Service
curl http://localhost:3000/health  # API Gateway
```

### Monitoring

```bash
# Check service logs
docker-compose logs -f user-service
docker-compose logs -f payment-service

# Monitor resource usage
docker stats

# Database monitoring
docker-compose exec postgres psql -U postgres -c "\l"
```

## 🔧 Troubleshooting

### Common Issues

#### 1. Service Won't Start

**Error**: `Port already in use`

**Solution**:
```bash
# Find process using port
lsof -i :3001

# Kill process
kill -9 <PID>

# Or change port in .env
PORT=3011
```

#### 2. Database Connection Failed

**Error**: `Connection refused`

**Solution**:
```bash
# Check if PostgreSQL is running
docker-compose ps postgres

# Restart PostgreSQL
docker-compose restart postgres

# Check connection
psql -h localhost -U postgres -d users
```

#### 3. Prisma Migration Failed

**Error**: `Migration failed`

**Solution**:
```bash
# Reset database
npx prisma migrate reset

# Generate client
npx prisma generate

# Run migrations
npx prisma migrate dev
```

#### 4. RabbitMQ Connection Failed

**Error**: `ECONNREFUSED localhost:5672`

**Solution**:
```bash
# Check RabbitMQ status
docker-compose ps rabbitmq

# Restart RabbitMQ
docker-compose restart rabbitmq

# Check management UI
open http://localhost:15672
```

#### 5. Email Service Not Working

**Error**: `Authentication failed`

**Solution**:
```bash
# Test email configuration
cd services/notification-service
node test-gmail.js

# Reconfigure email service
node setup-mailgun.js
```

### Debugging Tools

```bash
# Service logs
npm run logs:user
npm run logs:payment
npm run logs:all

# Database debugging
npm run db:studio      # Prisma Studio
npm run db:logs        # Database logs

# Redis debugging
redis-cli -h localhost -p 6379
redis-cli ping

# RabbitMQ debugging
rabbitmqctl status
rabbitmqctl list_queues
```

### Performance Issues

```bash
# Monitor service performance
npm run monitor

# Check database performance
npm run db:analyze

# Redis performance
redis-cli --latency

# Check memory usage
docker stats --no-stream
```

## 📚 API Documentation

CloudMart provides comprehensive interactive API documentation via Swagger/OpenAPI for all services.

### Quick Access to Documentation

- **Main API Gateway**: http://localhost:3000/api-docs
- **Service Discovery**: http://localhost:3000/ (lists all available documentation)
- **Individual Services**: Access through gateway or directly

### Complete Testing Guide

For comprehensive API testing instructions, authentication examples, and troubleshooting:
👉 **See [API_TESTING.md](API_TESTING.md)** for complete details

### Key API Endpoints Summary

All endpoints are documented with interactive examples in Swagger UI:

| Service | Key Endpoints | Authentication |
|---------|---------------|----------------|
| **Gateway** | `/health`, `/api/*` (proxy) | JWT for protected routes |
| **User** | `/auth/login`, `/auth/register`, `/users/profile` | JWT required |
| **Payment** | `/payments/intent`, `/payments/{id}`, `/refunds` | JWT required |
| **Notification** | `/notifications/email`, `/notifications/sms` | JWT required |

### Authentication Flow

```bash
# 1. Register user
POST /api/auth/register
# Returns: { user, tokens: { accessToken, refreshToken } }

# 2. Use token in subsequent requests
GET /api/users/profile
Header: Authorization: Bearer <accessToken>

# 3. Refresh when needed
POST /api/auth/refresh
Body: { refreshToken }
```

### Interactive Testing

1. **Start services**: `npm run dev:all`
2. **Open Swagger UI**: http://localhost:3000/api-docs
3. **Authenticate**: Click "Authorize" → Enter `Bearer <token>`
4. **Test endpoints**: Click "Try it out" on any endpoint

## 📁 Project Structure

```
cloudmart/
├── services/
│   ├── api-gateway/           # API Gateway service
│   ├── user-service/          # User management
│   ├── product-service/       # Product catalog
│   ├── order-service/         # Order processing
│   ├── payment-service/       # Payment handling
│   ├── inventory-service/     # Stock management
│   └── notification-service/  # Notifications
├── docker-compose.yml         # Infrastructure setup
├── package.json              # Root package.json
├── SETUP.md                  # This file
└── README.md                 # Project overview
```

## 🤝 Contributing

1. **Fork the repository**
2. **Create feature branch**: `git checkout -b feature/your-feature`
3. **Follow coding standards**: Run `npm run lint` and `npm run format`
4. **Add tests**: Ensure good test coverage
5. **Update documentation**: Update relevant docs
6. **Submit PR**: Create pull request with clear description

## 📞 Support

- **Documentation**: Check service-specific README files
- **Issues**: Use GitHub issues for bug reports
- **Discussions**: Use GitHub discussions for questions
- **Email**: contact@cloudmart.com

## 📄 License

This project is licensed under the MIT License. See LICENSE file for details.

---

🎉 **Congratulations!** You now have a complete CloudMart microservices platform running locally. Happy coding!