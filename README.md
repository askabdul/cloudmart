# 🛒 CloudMart - Enterprise E-Commerce Microservices Platform

A cloud-native, microservices-based e-commerce platform showcasing enterprise-grade architecture, DevOps practices, and observability patterns.

## 🏗️ Architecture Overview

CloudMart is a polyglot microservices platform demonstrating modern software architecture patterns and cloud-native technologies.

### 🔧 Core Services

| Service | Technology | Database | Purpose |
|---------|------------|----------|---------|
| **API Gateway** | TypeScript/Express | - | Request routing, authentication, rate limiting |
| **User Service** | TypeScript/Express | PostgreSQL | User management, authentication, profiles |
| **Product Service** | Python/FastAPI | MongoDB | Product catalog, search, categories |
| **Order Service** | TypeScript/Express | PostgreSQL | Order processing, order history |
| **Payment Service** | TypeScript/Express | PostgreSQL | Payment processing, transactions |
| **Inventory Service** | TypeScript/Express | Redis | Stock management, real-time inventory |
| **Notification Service** | TypeScript/Express | RabbitMQ | Email/SMS notifications, events |

### 🎯 Key Features & Patterns

- **Microservices Architecture** - Domain-driven design with service boundaries
- **Event-Driven Architecture** - Asynchronous communication via RabbitMQ
- **CQRS Pattern** - Command Query Responsibility Segregation
- **API Gateway Pattern** - Centralized routing and cross-cutting concerns
- **Database per Service** - Polyglot persistence strategy
- **Circuit Breaker** - Resilience patterns for service failures
- **Distributed Tracing** - End-to-end request tracking

## 🛠️ Technology Stack

### **Backend Services**
- **TypeScript/Node.js** - Main microservices runtime
- **Python/FastAPI** - Product service with ML capabilities
- **Express.js** - Web framework for TypeScript services
- **Prisma** - Type-safe database ORM

### **Databases & Storage**
- **PostgreSQL** - Primary relational database
- **MongoDB** - Document store for product catalog
- **Redis** - Caching and session storage
- **RabbitMQ** - Message broker for async communication

### **DevOps & Infrastructure**
- **Docker** - Containerization
- **Kubernetes** - Container orchestration
- **Terraform** - Infrastructure as Code
- **GitHub Actions** - CI/CD pipelines
- **ArgoCD** - GitOps deployment

### **Observability**
- **Prometheus** - Metrics collection
- **Grafana** - Monitoring dashboards
- **ELK Stack** - Centralized logging
- **Jaeger** - Distributed tracing
- **AlertManager** - Alerting system

## 📁 Project Structure

```
cloudmart/
├── services/
│   ├── api-gateway/          # API Gateway service
│   ├── user-service/         # User management
│   ├── product-service/      # Product catalog (Python)
│   ├── order-service/        # Order processing
│   ├── payment-service/      # Payment handling
│   ├── inventory-service/    # Stock management
│   └── notification-service/ # Notifications
├── infrastructure/
│   ├── terraform/           # Infrastructure as Code
│   ├── kubernetes/          # K8s manifests
│   └── docker-compose/      # Local development
├── monitoring/
│   ├── prometheus/          # Metrics configuration
│   ├── grafana/            # Dashboards
│   └── jaeger/             # Tracing setup
├── ci-cd/
│   ├── .github/workflows/  # GitHub Actions
│   └── scripts/           # Deployment scripts
├── docs/
│   ├── architecture/       # System design docs
│   ├── adr/               # Architecture Decision Records
│   └── runbooks/          # Operational guides
└── docker-compose.yml     # Local development setup
```

## 🚀 Quick Start

### Prerequisites
- Docker & Docker Compose
- Node.js 18+
- Python 3.11+
- Kubectl (for Kubernetes deployment)
- Terraform (for cloud deployment)

### Local Development

1. **Clone the repository**
```bash
git clone <repository-url>
cd cloudmart
```

2. **Start infrastructure services**
```bash
docker-compose up -d postgres mongodb redis rabbitmq
```

3. **Install dependencies and start services**
```bash
# Start all services
npm run dev

# Or start individual services
npm run dev:user-service
npm run dev:product-service
npm run dev:order-service
```

4. **Access services**
- API Gateway: http://localhost:3000
- Grafana Dashboard: http://localhost:3001
- RabbitMQ Management: http://localhost:15672
- Jaeger UI: http://localhost:16686

## 🔄 Development Workflow

### Running Tests
```bash
# Run all tests
npm test

# Run tests for specific service
npm run test:user-service

# Integration tests
npm run test:integration

# Load tests
npm run test:load
```

### Database Migrations
```bash
# User service migrations
npm run migrate:user-service

# Order service migrations
npm run migrate:order-service
```

## ☁️ Cloud Deployment

### AWS Deployment with Terraform
```bash
cd infrastructure/terraform/aws
terraform init
terraform plan
terraform apply
```

### Kubernetes Deployment
```bash
# Deploy to local cluster
kubectl apply -f infrastructure/kubernetes/

# Deploy with ArgoCD
kubectl apply -f infrastructure/argocd/
```

## 📊 Monitoring & Observability

### Metrics & Dashboards
- **Prometheus**: Metrics collection from all services
- **Grafana**: Pre-configured dashboards for business and technical metrics
- **Custom Metrics**: Business KPIs, SLA monitoring, error rates

### Logging
- **Centralized Logging**: ELK stack for log aggregation
- **Structured Logging**: JSON format with correlation IDs
- **Log Levels**: Configurable per service and environment

### Tracing
- **Distributed Tracing**: Jaeger for end-to-end request tracking
- **Performance Monitoring**: Latency analysis and bottleneck identification
- **Service Dependency Mapping**: Visual service interaction maps

## 🔒 Security Features

- **API Gateway Security**: Rate limiting, CORS, input validation
- **Authentication**: JWT-based with refresh tokens
- **Authorization**: Role-based access control (RBAC)
- **Service-to-Service**: mTLS for internal communication
- **Secrets Management**: Kubernetes secrets and external secret stores
- **Data Encryption**: At rest and in transit

## 📈 Performance & Scalability

- **Horizontal Scaling**: Auto-scaling based on CPU/memory metrics
- **Database Optimization**: Read replicas, connection pooling
- **Caching Strategy**: Multi-level caching with Redis
- **Load Balancing**: Service mesh with circuit breakers
- **Performance Testing**: Automated load testing in CI/CD

## 🎓 What This Project Demonstrates

### Senior Engineering Skills
- **System Architecture**: Microservices design and communication patterns
- **Database Design**: Polyglot persistence and optimization
- **DevOps Excellence**: Complete CI/CD pipeline and infrastructure automation
- **Observability**: Comprehensive monitoring, logging, and tracing
- **Security**: Multi-layered security approach
- **Performance**: Scalability and optimization strategies

### Leadership & Process
- **Documentation**: Comprehensive technical documentation
- **Architecture Decisions**: Recorded ADRs with rationale
- **Code Quality**: Comprehensive testing and code review processes
- **Operational Excellence**: Runbooks and incident response procedures

## 🤝 Contributing

Please read our [Contributing Guide](docs/CONTRIBUTING.md) and [Code of Conduct](docs/CODE_OF_CONDUCT.md).

## 📚 Documentation

- [Architecture Overview](docs/architecture/README.md)
- [API Documentation](docs/api/README.md)
- [Deployment Guide](docs/deployment/README.md)
- [Monitoring Guide](docs/monitoring/README.md)
- [Troubleshooting](docs/troubleshooting/README.md)

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

**Built with ❤️ to demonstrate enterprise-grade microservices architecture and cloud-native best practices.**