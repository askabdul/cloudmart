# CloudMart Microservices Platform - Analysis & Setup Guide

## 🔍 Project Analysis Summary

### Current State Assessment

**✅ Successfully Fixed:**
- TypeScript configuration issues (trailing commas in JSON)
- Package.json dependency conflicts and duplicates
- Service startup scripts and configurations
- Docker infrastructure setup with comprehensive services
- Database initialization scripts and configurations
- Development workflow and helper scripts

**✅ Infrastructure Components:**
- PostgreSQL with multi-database setup
- Redis for caching and session management
- RabbitMQ with pre-configured exchanges and queues
- Prometheus, Grafana, Jaeger for observability
- Elasticsearch and Kibana for logging
- Development tools (pgAdmin, Redis Commander)

**✅ Microservices:**
- API Gateway: ✅ Functional (simplified version)
- User Service: ✅ Functional (simplified version)
- Product Service: 🔄 Placeholder (Python-based)
- Order Service: 🔄 Placeholder
- Payment Service: 🔄 Placeholder
- Inventory Service: 🔄 Placeholder
- Notification Service: 🔄 Placeholder

### Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                     API Gateway (Port 3000)                 │
│                    ┌─────────────────────┐                  │
│                    │   Rate Limiting     │                  │
│                    │   Authentication    │                  │
│                    │   Request Routing   │                  │
│                    │   Load Balancing    │                  │
│                    └─────────────────────┘                  │
└─────────────────────────┬───────────────────────────────────┘
                          │
           ┌──────────────┼──────────────┐
           │              │              │
           ▼              ▼              ▼
  ┌───────────────┐ ┌───────────┐ ┌────────────┐
  │ User Service  │ │  Product  │ │   Other    │
  │  (Port 3003)  │ │  Service  │ │ Services   │
  │               │ │(Port 3002)│ │            │
  └───────────────┘ └───────────┘ └────────────┘
           │              │              │
           └──────────────┼──────────────┘
                          │
    ┌─────────────────────┼─────────────────────┐
    │                     ▼                     │
    │            Infrastructure Layer           │
    │                                           │
    │  PostgreSQL  │   Redis   │   RabbitMQ    │
    │  (Port 5432) │(Port 6379)│ (Port 5672)   │
    │              │           │               │
    │  Prometheus  │  Grafana  │   Jaeger      │
    │  (Port 9090) │(Port 3001)│ (Port 16686)  │
    └───────────────────────────────────────────┘
```

## 🚀 Quick Start Guide

### Prerequisites
- Docker and Docker Compose
- Node.js 18+ and npm 9+
- Git
- curl (for health checks)

### Option 1: Complete Development Setup
```bash
# Clone and navigate to project
cd cloudmart

# Start everything (infrastructure + services)
./start-dev.sh

# Or step by step:
npm run infrastructure:start    # Start infrastructure
npm run setup                  # Install deps and run migrations
npm run dev                    # Start all services
```

### Option 2: Simplified Setup (Recommended for Testing)
```bash
# Start infrastructure only
npm run infrastructure:start

# Wait for services to be ready (30-60 seconds)
npm run infrastructure:status

# Start simplified services (no external dependencies)
npm run dev:simple
```

### Option 3: Individual Service Testing
```bash
# API Gateway only
npm run dev:gateway-only

# User Service only (simplified)
npm run dev:user-simple
```

## 📊 Service Status Check

```bash
# Comprehensive status check
./check-status.sh

# Quick check
./check-status.sh quick

# Check specific components
./check-status.sh infra          # Infrastructure only
./check-status.sh services      # Microservices only
./check-status.sh db            # Database connectivity
```

## 🔧 Available Scripts

### Root Level Scripts
```bash
# Development
npm run dev                     # Start all services
npm run dev:simple             # Start simplified services
npm run quick-start            # One-command startup

# Infrastructure Management
npm run infrastructure:start   # Start infrastructure
npm run infrastructure:stop    # Stop infrastructure
npm run infrastructure:restart # Restart infrastructure
npm run infrastructure:status  # Check infrastructure status

# Database Operations
npm run db:migrate             # Run migrations
npm run db:seed               # Seed database
npm run db:studio             # Open Prisma Studio

# Utilities
npm run status                # Check service status
npm run health-check          # Quick health check
npm run clean                 # Clean up processes
npm run monitor              # Open monitoring dashboards
```

### Service-Specific Scripts
```bash
# API Gateway
cd services/api-gateway
npm run dev                   # Full development mode
npm run build                 # Build for production
npm run type-check           # TypeScript validation

# User Service
cd services/user-service
npm run dev                   # Full development mode
npm run dev:simple           # Simplified development mode
npm run db:generate          # Generate Prisma client
npm run db:migrate           # Run migrations
```

## 🌐 Service Endpoints

### API Gateway (Port 3000)
- **Root**: http://localhost:3000/
- **Health**: http://localhost:3000/health
- **Auth Proxy**: http://localhost:3000/api/auth/*
- **Users Proxy**: http://localhost:3000/api/users/*
- **Profile Proxy**: http://localhost:3000/api/profile/*

### User Service (Port 3003)
- **Root**: http://localhost:3003/
- **Health**: http://localhost:3003/health
- **Login**: POST http://localhost:3003/api/v1/auth/login
- **Register**: POST http://localhost:3003/api/v1/auth/register
- **Users**: GET http://localhost:3003/api/v1/users
- **User Details**: GET http://localhost:3003/api/v1/users/:id
- **Profile**: GET http://localhost:3003/api/v1/profile/:userId
- **DB Test**: GET http://localhost:3003/api/v1/test/db

### Infrastructure Services
- **PostgreSQL**: localhost:5432 (postgres/postgres)
- **Redis**: localhost:6379 (password: redis123)
- **RabbitMQ Management**: http://localhost:15672 (admin/admin123)
- **Prometheus**: http://localhost:9090
- **Grafana**: http://localhost:3001 (admin/admin123)
- **Jaeger**: http://localhost:16686
- **Elasticsearch**: http://localhost:9200
- **Kibana**: http://localhost:5601

### Development Tools
- **pgAdmin**: http://localhost:5050 (admin@cloudmart.local/admin123)
- **Redis Commander**: http://localhost:8081 (admin/admin123)
- **Prisma Studio**: npm run db:studio

## 🧪 Testing the Setup

### 1. Health Checks
```bash
# API Gateway
curl http://localhost:3000/health

# User Service
curl http://localhost:3003/health

# Database connectivity
curl http://localhost:3003/api/v1/test/db
```

### 2. User Registration & Login
```bash
# Register a new user
curl -X POST http://localhost:3003/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "firstName": "Test",
    "lastName": "User",
    "password": "password123"
  }'

# Login
curl -X POST http://localhost:3003/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "password123"
  }'

# Get users list
curl http://localhost:3003/api/v1/users
```

### 3. Proxy Testing (via API Gateway)
```bash
# Test auth proxy
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "password123"
  }'

# Test users proxy
curl http://localhost:3000/api/users
```

## 🔧 Configuration Files

### Environment Files
- `services/api-gateway/.env` - API Gateway configuration
- `services/user-service/.env` - User Service configuration

### Key Configuration
- **Database**: PostgreSQL with multiple databases (users, products, orders, etc.)
- **Caching**: Redis for sessions and rate limiting
- **Messaging**: RabbitMQ with pre-configured exchanges
- **Monitoring**: Prometheus + Grafana + Jaeger stack
- **Logging**: Elasticsearch + Kibana

### Database Schema
The User Service uses Prisma with a comprehensive schema including:
- Users with roles and permissions
- User profiles and preferences
- Addresses and contact information
- Sessions and authentication
- Audit logs and notifications
- Password history and security features

## 📝 Development Workflow

### Daily Development
1. Start infrastructure: `npm run infrastructure:start`
2. Start services: `npm run dev:simple`
3. Check status: `./check-status.sh`
4. Develop and test
5. Clean up: `npm run kill-services`

### Adding New Services
1. Create service directory in `services/`
2. Add to workspace in root `package.json`
3. Update docker-compose files
4. Add proxy routes to API Gateway
5. Update documentation

### Database Changes
1. Modify Prisma schema in `services/user-service/prisma/schema.prisma`
2. Generate migration: `npm run db:migrate`
3. Update seed file if needed: edit `prisma/seed.ts`
4. Test changes: `npm run db:studio`

## 🚨 Troubleshooting

### Common Issues

**Services won't start:**
```bash
npm run kill-services          # Kill existing processes
npm run infrastructure:restart # Restart infrastructure
npm run dev:simple            # Try simplified version
```

**Database connection failed:**
```bash
# Check if PostgreSQL is running
docker ps | grep postgres

# Restart infrastructure
npm run infrastructure:restart

# Test connection
curl http://localhost:3003/api/v1/test/db
```

**Port conflicts:**
```bash
# Check what's using ports
lsof -i :3000  # API Gateway
lsof -i :3003  # User Service
lsof -i :5432  # PostgreSQL

# Kill processes
npm run kill-services
```

**TypeScript errors:**
```bash
# Check TypeScript configuration
cd services/api-gateway && npm run type-check
cd services/user-service && npm run type-check
```

### Logs and Debugging
```bash
# Service logs
npm run logs:gateway
npm run logs:user

# Infrastructure logs
npm run infrastructure:logs

# Docker container logs
docker logs cloudmart-postgres
docker logs cloudmart-redis
docker logs cloudmart-rabbitmq
```

## 🎯 Next Steps

### Immediate Priority
1. **Complete User Service**: Add JWT authentication, password hashing, email verification
2. **Enhanced API Gateway**: Add authentication middleware, request validation, monitoring
3. **Database Setup**: Ensure PostgreSQL is running and migrations work correctly

### Short Term
1. **Product Service**: Implement Python-based product management service
2. **Order Service**: Create order processing and management
3. **Payment Service**: Integrate payment processing (Stripe/PayPal)
4. **Testing Suite**: Add comprehensive unit and integration tests

### Long Term
1. **Kubernetes Deployment**: Add K8s manifests for production deployment
2. **CI/CD Pipeline**: Implement GitHub Actions for automated testing and deployment
3. **Advanced Monitoring**: Enhanced observability with custom metrics
4. **API Documentation**: Complete OpenAPI/Swagger documentation

## 📊 Project Status

**Overall Health**: 🟡 **Good - Ready for Development**

**Components Status**:
- ✅ Infrastructure (Docker, databases, monitoring)
- ✅ API Gateway (basic functionality)
- ✅ User Service (simplified but functional)
- ✅ Development tools and scripts
- ✅ Database schema and migrations
- 🔄 Advanced features (authentication, validation, monitoring)
- 🔄 Additional microservices
- 🔄 Production deployment setup

**Development Readiness**: ✅ **Ready**
- All core services can start and run
- Database connectivity established
- Basic API endpoints functional
- Development workflow operational
- Comprehensive tooling available

This CloudMart project now provides a solid foundation for a senior-level microservices portfolio, with working services, proper infrastructure, and comprehensive development tools.