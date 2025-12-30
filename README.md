# 🛒 CloudMart - Enterprise E-Commerce Microservices Platform

A cloud-native, microservices-based e-commerce platform built with TypeScript, featuring real RabbitMQ messaging, Stripe payments, and comprehensive email notifications.

## 🏗️ Architecture Overview

CloudMart demonstrates production-ready microservices architecture with event-driven communication and resilient messaging patterns.

### 🔧 Core Services

| Service | Port | Technology | Database | Purpose |
|---------|------|------------|----------|---------|
| **API Gateway** | 3000 | TypeScript/Express | - | Request routing, authentication, rate limiting |
| **User Service** | 3003 | TypeScript/Express/Prisma | PostgreSQL (`users`) | User management, authentication, profiles |
| **Product Service** | 3002 | Python/FastAPI | MongoDB (`products`) | Product catalog, search, categories |
| **Order Service** | 3004 | TypeScript/Express/Prisma | PostgreSQL (`orders`) | Order processing, order history |
| **Payment Service** | 3005 | TypeScript/Express/Prisma | PostgreSQL (`payments`) | Stripe payment processing, webhooks |
| **Inventory Service** | 3006 | TypeScript/Express | Redis | Stock management, real-time inventory |
| **Notification Service** | 3007 | TypeScript/Express | RabbitMQ | Mailgun/Gmail email notifications, SMS |

### 🎯 Key Features & Patterns

- **Microservices Architecture** - Domain-driven design with clear service boundaries
- **Event-Driven Architecture** - Real RabbitMQ messaging with graceful fallbacks
- **Database per Service** - Each service owns its PostgreSQL database
- **API Gateway Pattern** - Centralized routing and cross-cutting concerns
- **Stripe Integration** - Production-ready payment processing with webhooks
- **Email Notifications** - Mailgun/Gmail integration with template support
- **Resilient Messaging** - Services continue operating if RabbitMQ is unavailable
- **TypeScript Throughout** - Type-safe development across all services

## 🛠️ Technology Stack

### **Backend Services**
- **TypeScript/Node.js** - All microservices runtime
- **Express.js** - Web framework for all services
- **Prisma ORM** - Type-safe database access and migrations
- **JWT Authentication** - Secure user authentication across services

### **Databases & Messaging**
- **PostgreSQL** - Dedicated database per service (users, orders, payments)
- **MongoDB** - Document database for product catalog
- **Redis** - Real-time inventory management and caching
- **RabbitMQ** - Asynchronous messaging between services
- **Nodemailer** - Email delivery with Mailgun/Gmail support

### **External Integrations**
- **Stripe** - Payment processing with webhook support
- **Mailgun** - Production email delivery (recommended)
- **Gmail SMTP** - Alternative email provider with App Password support

### DevOps & Development
- **Docker Compose** - Local development infrastructure
- **npm Workspaces** - Monorepo management
- **Concurrently** - Multi-service development workflow
- **TypeScript** - Type safety across the entire platform

### **Monitoring & Observability**
- **Prometheus** - Metrics collection and storage
- **Grafana** - Visualization dashboards and alerting
- **Jaeger** - Distributed tracing and request tracking
- **Loki** - Centralized log aggregation
- **AlertManager** - Intelligent alert routing and management
- **Node Exporter** - System and hardware metrics
- **cAdvisor** - Container performance metrics
- **Elasticsearch + Kibana** - Full-text search and log analytics

## 📁 Project Structure

```
cloudmart/
├── services/
│   ├── api-gateway/           # API Gateway (port 3000)
│   ├── user-service/          # User management (port 3001)
│   ├── product-service/       # Product catalog (port 3002)
│   ├── order-service/         # Order processing (port 3003)
│   ├── payment-service/       # Stripe payments (port 3004)
│   ├── inventory-service/     # Redis inventory (port 3005)
│   └── notification-service/  # Email/SMS notifications (port 3007)
├── scripts/
│   ├── setup-databases.sh    # Database initialization
│   ├── setup-env.sh          # Environment configuration
│   └── health-check.sh       # Service health monitoring
├── monitoring/
│   ├── prometheus.yml        # Metrics collection config
│   ├── grafana/              # Dashboard configurations
│   ├── rules/                # Alerting rules
│   └── alertmanager.yml      # Alert routing config
├── docker-compose.yml        # Main application services
├── docker-compose.monitoring.yml # Monitoring stack
├── package.json             # Root package with helpful scripts
├── SETUP.md                 # Comprehensive setup guide
└── README.md               # This file
```

### Service Details

Each service is a complete TypeScript application with:
- **Prisma schema** (for database services)
- **Environment configuration** (.env files)
- **Health check endpoints** (/health)
- **Docker support** (Dockerfile)
- **Type definitions** (TypeScript throughout)

## 🚀 Quick Start

### Prerequisites
- **Node.js 18+** and npm 9+
- **Docker & Docker Compose** (for infrastructure)
- **Git** for cloning the repository

### One-Command Setup

```bash
# Clone and start everything
git clone <repository-url>
cd cloudmart
npm run setup:dev
```

This command will:
1. Install all dependencies
2. Start Docker infrastructure (PostgreSQL, Redis, RabbitMQ)
3. Setup databases and run migrations
4. Create environment files
5. Start all microservices

### Step-by-Step Setup

1. **Clone the repository**
```bash
git clone <repository-url>
cd cloudmart
```

2. **Install dependencies**
```bash
npm run install:all
```

3. **Start infrastructure**
```bash
npm run infrastructure:up
```

4. **Setup databases**
```bash
npm run setup:databases
```

5. **Configure environment variables**
```bash
npm run setup:env
```

6. **Setup email service (choose one)**
```bash
# Option A: Mailgun (recommended)
cd services/notification-service
node setup-mailgun.js

# Option B: Gmail
cd services/notification-service
node setup-email.js
```

7. **Start all services**
```bash
npm run dev:all
```

8. **Check service health**
```bash
npm run health:all
```

### Access Points
- **API Gateway**: http://localhost:3000
- **RabbitMQ Management**: http://localhost:15672 (admin/admin123)
- **Individual Services**: User(3003), Product(3002), Order(3004), Payment(3005), Inventory(3006), Notification(3007)

### Monitoring Access Points
- **Grafana Dashboards**: http://localhost:3001 (admin/cloudmart123)
- **Prometheus Metrics**: http://localhost:9090
- **Jaeger Tracing**: http://localhost:16686
- **AlertManager**: http://localhost:9093
- **Kibana Logs**: http://localhost:5601
- **Elasticsearch**: http://localhost:9200

## 🔄 Development Workflow

### Available Commands

```bash
# Development
npm run dev:all              # Start all services
npm run dev:core             # Start core services only
npm run dev:user             # Start user service only
npm run dev:payment          # Start payment service only

# Infrastructure
npm run infrastructure:up    # Start Docker containers
npm run infrastructure:down  # Stop Docker containers
npm run infrastructure:logs  # View container logs

# Monitoring & Observability
npm run monitoring:up        # Start monitoring stack
npm run monitoring:down      # Stop monitoring stack
npm run monitoring:logs      # View monitoring logs
npm run monitoring:status    # Check monitoring services
npm run prometheus:reload    # Reload Prometheus config
npm run grafana:restart      # Restart Grafana service

# Database Management
npm run setup:databases      # Initialize all databases
npm run db:migrate:all       # Run all migrations
npm run db:generate:all      # Generate Prisma clients
npm run db:studio            # Open Prisma Studio

# Health & Monitoring
npm run health:all           # Check all service health
npm run status               # Quick health check
npm run logs:all             # View all service logs

# Utilities
npm run clean:all            # Clean build artifacts
npm run restart:all          # Restart all services
npm run stop:all             # Stop all services
```

### Service Development

Each service can be developed independently:

```bash
# Work on user service
cd services/user-service
npm run dev

# Work on payment service
cd services/payment-service
npm run dev

# Run tests
npm run test

# Database operations
npx prisma migrate dev
npx prisma generate
npx prisma studio
```

## 🔧 Configuration

### Email Service Setup

**Mailgun (Recommended for Production)**
```bash
cd services/notification-service
node setup-mailgun.js
```

**Gmail (Simple for Development)**
```bash
cd services/notification-service
node setup-email.js
```

### Payment Service Setup

Configure Stripe in `services/payment-service/.env`:
```env
STRIPE_SECRET_KEY=sk_test_your_key_here
STRIPE_PUBLISHABLE_KEY=pk_test_your_key_here
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret
```

### Environment Variables

Each service has its own `.env` file:
- **Database URLs** are automatically configured per service
- **JWT secrets** are auto-generated for security
- **External service keys** need manual configuration

See [SETUP.md](SETUP.md) for complete configuration details.

## 🏛️ Architecture Highlights

### Real-World Production Patterns

**Event-Driven Architecture**
- RabbitMQ messaging with exchange/queue setup
- Graceful degradation when messaging is unavailable
- User service publishes events, notification service consumes

**Database per Service**
- Each service owns its PostgreSQL database
- Clean data boundaries with Prisma ORM
- Separate schemas: `users`, `products`, `orders`, `payments`

**Payment Integration**
- Full Stripe payment processing
- Webhook handling for payment events
- Production-ready error handling

**Email Notifications**
- Multiple provider support (Mailgun, Gmail, SendGrid)
- Template-based email system
- Rate limiting and retry logic

**Service Resilience**
- Health check endpoints on all services
- Circuit breaker patterns for external services
- Comprehensive error handling and logging

## 🧪 Testing

### Service Testing
```bash
# Test all services
npm run test:all

# Test specific service
cd services/user-service
npm run test

# Integration tests
npm run test:integration
```

### API Testing

Test the complete user flow:

```bash
# Register user
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password","name":"Test User"}'

# Login
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password"}'

# Check service health
curl http://localhost:3000/health
```

## 💡 What This Project Demonstrates

### Senior Engineering Skills

**System Architecture**
- Microservices design with proper service boundaries
- Event-driven architecture with RabbitMQ
- Database design with Prisma ORM
- API Gateway pattern implementation

**Production Readiness**
- Real payment processing with Stripe
- Email delivery with multiple provider support
- Comprehensive error handling and logging
- Health checks and monitoring endpoints

**DevOps & Operations**
- Docker containerization for all services
- Automated database migrations
- Environment management and secrets
- Service orchestration with npm scripts

**Code Quality**
- TypeScript throughout for type safety
- Comprehensive setup documentation
- Automated testing infrastructure
- Clear project structure and patterns

## 🚀 Getting Started Checklist

### For Evaluators/Developers

1. **Quick Demo Setup**
   ```bash
   git clone <repository-url>
   cd cloudmart
   npm run setup:dev  # One command setup
   ```

2. **Verify Everything Works**
   ```bash
   npm run health:all  # Check all services
   npm run logs:all    # View service logs
   ```

3. **Test Key Features**
   - User registration/login via API Gateway
   - Product catalog browsing
   - Order creation and processing  
   - Payment flow with Stripe test mode
   - Email notifications via Mailgun/Gmail

4. **Explore the Codebase**
   - Review service architecture in `services/`
   - Check database schemas in `prisma/`
   - Examine API routes and business logic
   - Look at messaging integration

### Next Steps

- **Production Deployment**: See [SETUP.md](SETUP.md) for deployment guides
- **Customization**: Add new services or modify existing ones
- **Integration**: Connect with front-end applications
- **Scaling**: Add load balancing and horizontal scaling

## 📚 Documentation

### Setup & Configuration
- **[SETUP.md](SETUP.md)** - Complete setup and configuration guide
- **[API_TESTING.md](API_TESTING.md)** - Comprehensive API testing guide
- **Service READMEs** - Each service has detailed documentation
- **Email Setup Guides** - Mailgun and Gmail configuration guides

### Interactive API Documentation
All services now include comprehensive Swagger/OpenAPI documentation with interactive testing capabilities:

| Service | Port | Swagger UI | Description |
|---------|------|------------|-------------|
| **API Gateway** | 3000 | `/api-docs` | Central API gateway and routing |
| **User Service** | 3001 | `/docs/users` | User authentication and management |
| **Product Service** | 3005 | `/docs` | Product catalog and inventory |
| **Order Service** | 3004 | `/docs` | Order processing and management |
| **Payment Service** | 3006 | `/docs/payments` | Payment processing (Stripe) |
| **Inventory Service** | 3003 | `/docs` | Stock management and reservations |
| **Notification Service** | 3007 | `/api/docs` | Email and SMS notifications |

### Quick API Access
After starting the services with `npm run dev:all`, access the documentation at:
- **Central Hub**: http://localhost:3000/api-docs
- **Individual Services**: http://localhost:{PORT}/docs

### API Features
- **Interactive Testing** - Test endpoints directly from the browser
- **Authentication Support** - JWT token management built-in
- **Request/Response Examples** - Complete examples for all endpoints
- **Error Code Documentation** - Detailed error handling information
- **Schema Validation** - Request/response schema documentation

## 🐛 Troubleshooting

### Common Issues

**Services won't start**
```bash
npm run stop:all     # Stop any running services
npm run infrastructure:up  # Ensure infrastructure is running
npm run dev:all      # Restart services
```

**Database connection errors**
```bash
npm run infrastructure:restart  # Restart PostgreSQL
npm run setup:databases        # Reinitialize databases
```

**Email not working**
```bash
cd services/notification-service
node test-gmail.js  # Test email configuration
```

**RabbitMQ connection issues**
```bash
docker-compose restart rabbitmq
# Wait 30 seconds, then restart services
```

For more detailed troubleshooting, see [SETUP.md](SETUP.md).

## 📞 Support & Contact

This project demonstrates production-ready microservices architecture suitable for:
- **E-commerce platforms**
- **Enterprise applications** 
- **Learning microservices patterns**
- **Interview/portfolio demonstrations**

For questions about implementation or architecture decisions, please create an issue in the repository.

## 📊 Monitoring & Observability

CloudMart includes a comprehensive monitoring stack that provides full visibility into system performance, business metrics, and operational health.

### 🔍 Monitoring Stack Components

| Component | Purpose | Access URL | Credentials |
|-----------|---------|------------|-------------|
| **Grafana** | Dashboards & Visualization | http://localhost:3001 | admin/cloudmart123 |
| **Prometheus** | Metrics Collection | http://localhost:9090 | - |
| **Jaeger** | Distributed Tracing | http://localhost:16686 | - |
| **AlertManager** | Alert Management | http://localhost:9093 | - |
| **Kibana** | Log Analytics | http://localhost:5601 | - |
| **Elasticsearch** | Search & Analytics | http://localhost:9200 | - |

### 📈 Available Dashboards

**System Overview Dashboards**
- **CloudMart System Overview** - High-level system health and performance
- **CloudMart Infrastructure** - Database, cache, and messaging metrics
- **Node Exporter Full** - Detailed system and hardware metrics
- **Docker Container Monitoring** - Container resource usage and health

**Service-Specific Dashboards**
- **CloudMart Microservices** - Service-level metrics and performance
- **CloudMart API Gateway** - Request routing and authentication metrics
- **CloudMart Database Performance** - PostgreSQL performance and queries
- **CloudMart Payment Processing** - Stripe payment transaction metrics

**Business Intelligence Dashboards**
- **CloudMart Business Metrics** - Orders, revenue, and customer metrics
- **CloudMart Error Tracking** - Error rates and failure analysis

### 🚨 Alerting & Notifications

**Alert Categories**
- **Critical Alerts** - Service outages, security breaches (immediate notification)
- **Warning Alerts** - Performance degradation, resource usage (2-hour intervals)
- **Business Alerts** - Payment failures, inventory issues (1-hour intervals)
- **Security Alerts** - Unauthorized access, suspicious activity (immediate)

**Notification Channels**
- **Email Notifications** - Sent to MailHog for development
- **Webhook Integration** - Custom webhook endpoints for external systems
- **Slack Integration** - Ready for Slack webhook configuration

### 🚀 Quick Monitoring Setup

```bash
# Start the complete monitoring stack
npm run monitoring:up

# Verify monitoring services
npm run monitoring:status

# Access Grafana dashboards
open http://localhost:3001

# Check Prometheus targets
open http://localhost:9090/targets

# View distributed traces
open http://localhost:16686
```

### 📊 Key Metrics Monitored

**Service Health Metrics**
- Request rates, response times, error rates
- Service availability and uptime
- Database connection pools and query performance
- Cache hit rates and memory usage

**Infrastructure Metrics**
- CPU, memory, disk, and network utilization
- Container resource usage and restart counts
- PostgreSQL query performance and connection counts
- Redis memory usage and command statistics
- RabbitMQ queue lengths and message rates

**Business Metrics**
- Order processing times and success rates
- Payment transaction success/failure rates
- User registration and authentication rates
- Inventory levels and stock alerts
- Email delivery success rates

**Security Metrics**
- Authentication failures and unauthorized access attempts
- Rate limiting violations
- Suspicious activity patterns

### 🔧 Monitoring Configuration

The monitoring stack is fully configured with:
- **Prometheus scraping** all services every 15 seconds
- **Grafana provisioning** with pre-built dashboards
- **Alert rules** for common failure scenarios
- **Log aggregation** from all services via Loki
- **Distributed tracing** integrated across services

### 📝 Monitoring Best Practices

**For Development**
- Monitor service startup and health check endpoints
- Use Jaeger to trace request flows across services
- Check Grafana dashboards for performance bottlenecks
- Review logs in Kibana for debugging issues

**For Production**
- Configure proper SMTP settings for AlertManager
- Set up Slack/PagerDuty integrations for critical alerts
- Implement custom business metric dashboards
- Configure log retention and backup policies
- Set up monitoring for external dependencies

---

**🎯 Built to showcase real-world microservices architecture with TypeScript, RabbitMQ messaging, Stripe payments, comprehensive monitoring, and production-ready patterns.**