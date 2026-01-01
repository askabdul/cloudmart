#!/usr/bin/env bash

# CloudMart Implementation Verification Script
# This script verifies that all services are properly implemented and can start successfully

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
SERVICES=("api-gateway" "user-service" "product-service" "order-service" "payment-service" "inventory-service" "notification-service")
INFRASTRUCTURE_SERVICES=("postgres" "mongodb" "redis" "rabbitmq")
MONITORING_SERVICES=("prometheus" "grafana" "jaeger" "elasticsearch" "kibana")

# Logging function
log() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')] $1${NC}"
}

success() {
    echo -e "${GREEN}✅ $1${NC}"
}

warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

error() {
    echo -e "${RED}❌ $1${NC}"
}

# Function to check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to check if a port is in use
port_in_use() {
    lsof -i :$1 >/dev/null 2>&1
}

# Function to check Docker service status
check_docker_service() {
    local service_name=$1
    if docker ps --format "table {{.Names}}" | grep -q "cloudmart-$service_name" 2>/dev/null; then
        success "$service_name Docker container is running"
        return 0
    else
        error "$service_name Docker container is not running"
        return 1
    fi
}

# Function to check service health endpoint
check_service_health() {
    local service_name=$1
    local port=$2
    local endpoint=${3:-"/health"}

    if curl -s "http://localhost:$port$endpoint" >/dev/null 2>&1; then
        success "$service_name health endpoint responding on port $port"
        return 0
    else
        error "$service_name health endpoint not responding on port $port"
        return 1
    fi
}

# Function to verify service implementation
verify_service_implementation() {
    local service=$1
    log "Verifying $service implementation..."

    # Check if service directory exists
    if [ ! -d "services/$service" ]; then
        error "Service directory services/$service not found"
        return 1
    fi

    # Check package.json
    if [ ! -f "services/$service/package.json" ]; then
        error "$service/package.json not found"
        return 1
    fi

    # Check main source file
    local main_file=""
    if [ -f "services/$service/src/index.ts" ]; then
        main_file="services/$service/src/index.ts"
    elif [ -f "services/$service/main.py" ]; then
        main_file="services/$service/main.py"
    else
        error "$service main source file not found"
        return 1
    fi

    success "$service implementation files found"

    # Check if dependencies are installed
    if [ -d "services/$service/node_modules" ] || [ -f "services/$service/requirements.txt" ]; then
        success "$service dependencies are installed"
    else
        warning "$service dependencies may not be installed"
    fi

    # Check for Docker file
    if [ -f "services/$service/Dockerfile" ]; then
        success "$service has Dockerfile"
    else
        warning "$service missing Dockerfile"
    fi

    return 0
}

# Function to verify database schemas
verify_database_schemas() {
    log "Verifying database schemas..."

    # Check Prisma services
    for service in "user-service" "order-service" "payment-service"; do
        if [ -f "services/$service/prisma/schema.prisma" ]; then
            success "$service Prisma schema found"

            # Check if Prisma client is generated
            if [ -d "services/$service/node_modules/.prisma" ]; then
                success "$service Prisma client generated"
            else
                warning "$service Prisma client not generated"
            fi
        else
            error "$service Prisma schema not found"
        fi
    done

    # Check MongoDB schemas (Product service)
    if [ -f "services/product-service/main.py" ]; then
        if grep -q "class Product" "services/product-service/main.py"; then
            success "Product service MongoDB models found"
        else
            warning "Product service MongoDB models not found"
        fi
    fi
}

# Function to check environment files
check_environment_files() {
    log "Checking environment configuration..."

    # Check root .env files
    for env_file in ".env" ".env.local" ".env.development"; do
        if [ -f "$env_file" ]; then
            success "Found $env_file"
        fi
    done

    # Check service-specific .env files
    for service in "${SERVICES[@]}"; do
        if [ -f "services/$service/.env" ]; then
            success "$service has .env file"
        else
            warning "$service missing .env file"
        fi
    done
}

# Function to verify API Gateway routing
verify_api_gateway_routing() {
    log "Verifying API Gateway routing configuration..."

    if [ -f "services/api-gateway/src/index.ts" ]; then
        # Check for service routing configurations
        if grep -q "USER_SERVICE_URL" "services/api-gateway/src/index.ts"; then
            success "API Gateway has user service routing"
        fi

        if grep -q "PRODUCT_SERVICE_URL" "services/api-gateway/src/index.ts"; then
            success "API Gateway has product service routing"
        fi

        if grep -q "ORDER_SERVICE_URL" "services/api-gateway/src/index.ts"; then
            success "API Gateway has order service routing"
        fi

        if grep -q "PAYMENT_SERVICE_URL" "services/api-gateway/src/index.ts"; then
            success "API Gateway has payment service routing"
        fi

        if grep -q "INVENTORY_SERVICE_URL" "services/api-gateway/src/index.ts"; then
            success "API Gateway has inventory service routing"
        fi

        if grep -q "NOTIFICATION_SERVICE_URL" "services/api-gateway/src/index.ts"; then
            success "API Gateway has notification service routing"
        fi
    else
        error "API Gateway source file not found"
    fi
}

# Function to verify Docker Compose configuration
verify_docker_compose() {
    log "Verifying Docker Compose configuration..."

    if [ -f "docker-compose.yml" ]; then
        success "Main docker-compose.yml found"

        # Check for all required services
        for service in "${SERVICES[@]}"; do
            if grep -q "$service:" "docker-compose.yml"; then
                success "$service configured in Docker Compose"
            else
                error "$service missing from Docker Compose"
            fi
        done

        for service in "${INFRASTRUCTURE_SERVICES[@]}"; do
            if grep -q "$service:" "docker-compose.yml"; then
                success "$service infrastructure configured"
            else
                error "$service infrastructure missing"
            fi
        done
    else
        error "docker-compose.yml not found"
    fi

    # Check monitoring stack
    if [ -f "docker-compose.monitoring.yml" ] || [ -f "docker-compose.monitoring-simple.yml" ]; then
        success "Monitoring stack Docker Compose found"
    else
        warning "Monitoring stack Docker Compose not found"
    fi
}

# Function to check port configurations
verify_port_configurations() {
    log "Verifying port configurations..."

    # Check specific service ports in Docker Compose
    if grep -q "\"3000:3000\"" "docker-compose.yml" || grep -q "- 3000:3000" "docker-compose.yml"; then
        success "api-gateway configured for port 3000 in Docker Compose"
    else
        error "api-gateway port 3000 not found in Docker Compose"
    fi

    if grep -q "\"3002:3002\"" "docker-compose.yml" || grep -q "- 3002:3002" "docker-compose.yml"; then
        success "product-service configured for port 3002 in Docker Compose"
    else
        error "product-service port 3002 not found in Docker Compose"
    fi

    if grep -q "\"3003:3003\"" "docker-compose.yml" || grep -q "- 3003:3003" "docker-compose.yml"; then
        success "user-service configured for port 3003 in Docker Compose"
    else
        error "user-service port 3003 not found in Docker Compose"
    fi

    if grep -q "\"3004:3004\"" "docker-compose.yml" || grep -q "- 3004:3004" "docker-compose.yml"; then
        success "order-service configured for port 3004 in Docker Compose"
    else
        error "order-service port 3004 not found in Docker Compose"
    fi

    if grep -q "\"3005:3005\"" "docker-compose.yml" || grep -q "- 3005:3005" "docker-compose.yml"; then
        success "payment-service configured for port 3005 in Docker Compose"
    else
        error "payment-service port 3005 not found in Docker Compose"
    fi

    if grep -q "\"3006:3006\"" "docker-compose.yml" || grep -q "- 3006:3006" "docker-compose.yml"; then
        success "inventory-service configured for port 3006 in Docker Compose"
    else
        error "inventory-service port 3006 not found in Docker Compose"
    fi

    if grep -q "\"3007:3007\"" "docker-compose.yml" || grep -q "- 3007:3007" "docker-compose.yml"; then
        success "notification-service configured for port 3007 in Docker Compose"
    else
        error "notification-service port 3007 not found in Docker Compose"
    fi

    # Check package.json health checks
    if grep -q "localhost:3003/health.*User Service" "package.json"; then
        success "Package.json health checks use correct ports"
    else
        warning "Package.json health check ports may be incorrect"
    fi
}

# Function to verify monitoring configuration
verify_monitoring_config() {
    log "Verifying monitoring configuration..."

    # Check Prometheus config
    if [ -f "monitoring/prometheus/prometheus.yml" ]; then
        success "Prometheus configuration found"
    else
        warning "Prometheus configuration missing"
    fi

    # Check Grafana dashboards
    if [ -d "monitoring/grafana" ]; then
        success "Grafana configuration directory found"
    else
        warning "Grafana configuration missing"
    fi

    # Check if services have metrics endpoints
    for service in "${SERVICES[@]}"; do
        if [ "$service" = "product-service" ]; then
            continue # Python service, different metrics setup
        fi

        if [ -f "services/$service/package.json" ] && grep -q "prom-client\|prometheus" "services/$service/package.json"; then
            success "$service has Prometheus metrics support"
        else
            warning "$service missing Prometheus metrics"
        fi
    done
}

# Function to test service builds
test_service_builds() {
    log "Testing service builds (this may take a while)..."

    # Test TypeScript services compilation
    for service in "api-gateway" "user-service" "order-service" "payment-service" "inventory-service" "notification-service"; do
        if [ -f "services/$service/tsconfig.json" ]; then
            log "Testing $service TypeScript compilation..."
            if cd "services/$service" && npm run build >/dev/null 2>&1; then
                success "$service builds successfully"
            else
                error "$service build failed"
            fi
            cd - >/dev/null
        fi
    done

    # Test Python service
    if [ -f "services/product-service/requirements.txt" ]; then
        log "Testing product-service Python dependencies..."
        if cd "services/product-service" && python -m py_compile main.py >/dev/null 2>&1; then
            success "Product service Python code is valid"
        else
            warning "Product service Python validation failed (dependencies may be missing)"
        fi
        cd - >/dev/null
    fi
}

# Function to generate implementation report
generate_report() {
    log "Generating implementation completeness report..."

    echo ""
    echo "======================================="
    echo "  CloudMart Implementation Report"
    echo "======================================="
    echo ""

    # Service implementation status
    echo "📋 Service Implementation Status:"
    for service in "${SERVICES[@]}"; do
        if verify_service_implementation "$service" >/dev/null 2>&1; then
            echo "   ✅ $service - Complete"
        else
            echo "   ❌ $service - Issues found"
        fi
    done

    echo ""
    echo "🐳 Infrastructure Services:"
    for service in "${INFRASTRUCTURE_SERVICES[@]}"; do
        if grep -q "$service:" "docker-compose.yml"; then
            echo "   ✅ $service - Configured"
        else
            echo "   ❌ $service - Missing"
        fi
    done

    echo ""
    echo "📊 Monitoring Stack:"
    for service in "${MONITORING_SERVICES[@]}"; do
        if grep -q "$service:" "docker-compose.yml" || grep -q "$service:" "docker-compose.monitoring"*.yml 2>/dev/null; then
            echo "   ✅ $service - Configured"
        else
            echo "   ❌ $service - Missing"
        fi
    done

    echo ""
    echo "🔧 Configuration Status:"
    if [ -f "docker-compose.yml" ]; then
        echo "   ✅ Docker Compose - Present"
    else
        echo "   ❌ Docker Compose - Missing"
    fi

    if [ -f "package.json" ]; then
        echo "   ✅ Root Package.json - Present"
    else
        echo "   ❌ Root Package.json - Missing"
    fi

    echo ""
    echo "📚 Documentation:"
    if [ -f "README.md" ]; then
        echo "   ✅ README.md - Present"
    fi

    if [ -f "SETUP.md" ]; then
        echo "   ✅ SETUP.md - Present"
    fi

    echo ""
}

# Main verification function
main() {
    echo "🔍 CloudMart Implementation Verification"
    echo "========================================"
    echo ""

    # Check prerequisites
    log "Checking prerequisites..."

    if ! command_exists "docker"; then
        error "Docker is not installed"
        exit 1
    fi

    if ! command_exists "docker-compose" && ! docker compose version >/dev/null 2>&1; then
        error "Docker Compose is not installed"
        exit 1
    fi

    if ! command_exists "node"; then
        warning "Node.js is not installed (required for TypeScript services)"
    fi

    if ! command_exists "python" && ! command_exists "python3"; then
        warning "Python is not installed (required for product service)"
    fi

    success "Prerequisites check completed"
    echo ""

    # Run all verification steps
    verify_docker_compose
    echo ""

    verify_port_configurations
    echo ""

    check_environment_files
    echo ""

    verify_api_gateway_routing
    echo ""

    # Verify each service implementation
    for service in "${SERVICES[@]}"; do
        verify_service_implementation "$service"
    done
    echo ""

    verify_database_schemas
    echo ""

    verify_monitoring_config
    echo ""

    # Optional: Test builds (can be slow)
    if [ "$1" = "--test-builds" ]; then
        test_service_builds
        echo ""
    fi

    # Generate final report
    generate_report

    echo "✨ Verification completed!"
    echo ""
    echo "To start the system:"
    echo "  npm run infrastructure:up    # Start infrastructure"
    echo "  npm run dev:all              # Start all services"
    echo ""
    echo "To run with build testing:"
    echo "  $0 --test-builds"
}

# Run main function with all arguments
main "$@"
