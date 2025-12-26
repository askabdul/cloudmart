#!/bin/bash

# CloudMart Development Startup Script
# This script starts the infrastructure and microservices for local development

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# Logging functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

log_header() {
    echo -e "${PURPLE}========================================${NC}"
    echo -e "${PURPLE}$1${NC}"
    echo -e "${PURPLE}========================================${NC}"
}

# Function to check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to check if a port is in use
port_in_use() {
    lsof -i :"$1" >/dev/null 2>&1
}

# Function to wait for a service to be ready
wait_for_service() {
    local url=$1
    local service_name=$2
    local max_attempts=30
    local attempt=0

    log_info "Waiting for $service_name to be ready..."

    while [ $attempt -lt $max_attempts ]; do
        if curl -s "$url" >/dev/null 2>&1; then
            log_success "$service_name is ready!"
            return 0
        fi

        attempt=$((attempt + 1))
        printf "."
        sleep 2
    done

    echo
    log_error "$service_name failed to start after $((max_attempts * 2)) seconds"
    return 1
}

# Function to kill existing processes
cleanup_processes() {
    log_info "Cleaning up existing processes..."

    # Kill nodemon and ts-node processes
    pkill -f nodemon 2>/dev/null || true
    pkill -f ts-node 2>/dev/null || true

    # Wait a moment for processes to die
    sleep 2

    log_success "Process cleanup completed"
}

# Function to check prerequisites
check_prerequisites() {
    log_header "CHECKING PREREQUISITES"

    # Check for required commands
    local required_commands=("docker" "docker-compose" "node" "npm" "curl")
    local missing_commands=()

    for cmd in "${required_commands[@]}"; do
        if ! command_exists "$cmd"; then
            missing_commands+=("$cmd")
        else
            log_success "$cmd is installed"
        fi
    done

    if [ ${#missing_commands[@]} -ne 0 ]; then
        log_error "Missing required commands: ${missing_commands[*]}"
        echo "Please install the missing commands and try again."
        exit 1
    fi

    # Check Docker daemon
    if ! docker info >/dev/null 2>&1; then
        log_error "Docker daemon is not running. Please start Docker and try again."
        exit 1
    fi

    log_success "All prerequisites met"
}

# Function to start infrastructure
start_infrastructure() {
    log_header "STARTING INFRASTRUCTURE SERVICES"

    # Check if infrastructure is already running
    if docker-compose -f docker-compose.infrastructure.yml ps | grep -q "Up"; then
        log_warning "Infrastructure services are already running"
        read -p "Do you want to restart them? (y/N): " -n 1 -r
        echo
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            log_info "Stopping existing infrastructure..."
            docker-compose -f docker-compose.infrastructure.yml down
        else
            log_info "Keeping existing infrastructure running"
            return 0
        fi
    fi

    # Start infrastructure services
    log_info "Starting infrastructure services..."
    if docker-compose -f docker-compose.infrastructure.yml up -d; then
        log_success "Infrastructure services started"
    else
        log_error "Failed to start infrastructure services"
        exit 1
    fi

    # Wait for services to be ready
    log_info "Waiting for infrastructure services to be ready..."

    # PostgreSQL
    wait_for_service "http://localhost:5432" "PostgreSQL" || {
        # Alternative check for PostgreSQL
        log_info "Checking PostgreSQL via docker..."
        if docker-compose -f docker-compose.infrastructure.yml exec -T postgres pg_isready -U postgres >/dev/null 2>&1; then
            log_success "PostgreSQL is ready!"
        else
            log_error "PostgreSQL failed to start"
            exit 1
        fi
    }

    # Redis
    if docker-compose -f docker-compose.infrastructure.yml exec -T redis redis-cli --no-auth-warning -a redis123 ping >/dev/null 2>&1; then
        log_success "Redis is ready!"
    else
        log_error "Redis failed to start"
        exit 1
    fi

    # RabbitMQ
    wait_for_service "http://localhost:15672" "RabbitMQ Management" || true

    log_success "Infrastructure services are ready!"
}

# Function to install dependencies
install_dependencies() {
    log_header "INSTALLING DEPENDENCIES"

    # Install root dependencies
    if [ -f package.json ]; then
        log_info "Installing root dependencies..."
        npm install --silent
    fi

    # Install service dependencies
    for service_dir in services/*/; do
        if [ -d "$service_dir" ] && [ -f "$service_dir/package.json" ]; then
            service_name=$(basename "$service_dir")
            log_info "Installing dependencies for $service_name..."
            (cd "$service_dir" && npm install --silent)
        fi
    done

    log_success "Dependencies installed"
}

# Function to run database migrations
run_migrations() {
    log_header "RUNNING DATABASE MIGRATIONS"

    # Generate Prisma client
    log_info "Generating Prisma client..."
    (cd services/user-service && npm run db:generate)

    # Run migrations
    log_info "Running database migrations..."
    (cd services/user-service && npm run db:migrate)

    # Seed database
    log_info "Seeding database..."
    (cd services/user-service && npm run db:seed)

    log_success "Database setup completed"
}

# Function to start services
start_services() {
    log_header "STARTING MICROSERVICES"

    # Check for conflicting processes
    if port_in_use 3000; then
        log_warning "Port 3000 is already in use"
        cleanup_processes
    fi

    if port_in_use 3003; then
        log_warning "Port 3003 is already in use"
        cleanup_processes
    fi

    # Start services in the background
    log_info "Starting API Gateway..."
    (cd services/api-gateway && npm run dev) &
    API_GATEWAY_PID=$!

    log_info "Starting User Service..."
    (cd services/user-service && npm run dev) &
    USER_SERVICE_PID=$!

    # Wait a moment for services to start
    sleep 5

    # Check if services are running
    wait_for_service "http://localhost:3000/health" "API Gateway" || {
        log_error "API Gateway failed to start"
        kill $API_GATEWAY_PID $USER_SERVICE_PID 2>/dev/null || true
        exit 1
    }

    wait_for_service "http://localhost:3003/health" "User Service" || {
        log_warning "User Service health check failed, but continuing..."
    }

    log_success "Microservices started successfully!"
}

# Function to show status
show_status() {
    log_header "DEVELOPMENT ENVIRONMENT STATUS"

    echo -e "${CYAN}Infrastructure Services:${NC}"
    echo "  - PostgreSQL:     http://localhost:5432"
    echo "  - Redis:          http://localhost:6379"
    echo "  - RabbitMQ:       http://localhost:15672 (admin/admin123)"
    echo "  - Prometheus:     http://localhost:9090"
    echo "  - Grafana:        http://localhost:3001 (admin/admin123)"
    echo "  - Jaeger:         http://localhost:16686"
    echo "  - Elasticsearch:  http://localhost:9200"
    echo "  - Kibana:         http://localhost:5601"
    echo
    echo -e "${CYAN}Microservices:${NC}"
    echo "  - API Gateway:    http://localhost:3000"
    echo "  - User Service:   http://localhost:3003"
    echo
    echo -e "${CYAN}Management Tools (dev profile):${NC}"
    echo "  - pgAdmin:        http://localhost:5050 (admin@cloudmart.local/admin123)"
    echo "  - Redis Commander: http://localhost:8081 (admin/admin123)"
    echo
    echo -e "${GREEN}✅ Development environment is ready!${NC}"
    echo
    echo -e "${YELLOW}Useful Commands:${NC}"
    echo "  - Check status:           ./check-status.sh"
    echo "  - View logs:              npm run logs:infra"
    echo "  - Stop services:          npm run kill-services"
    echo "  - Restart infrastructure: npm run infrastructure:restart"
    echo "  - Database studio:        npm run db:studio"
}

# Function to handle cleanup on exit
cleanup() {
    log_info "Shutting down services..."
    kill $API_GATEWAY_PID $USER_SERVICE_PID 2>/dev/null || true
    exit 0
}

# Main function
main() {
    # Set up signal handlers
    trap cleanup SIGINT SIGTERM

    log_header "CLOUDMART DEVELOPMENT ENVIRONMENT"
    echo -e "${CYAN}Starting CloudMart microservices platform...${NC}"
    echo

    # Parse command line arguments
    SKIP_DEPS=false
    SKIP_INFRA=false
    SKIP_MIGRATIONS=false

    while [[ $# -gt 0 ]]; do
        case $1 in
            --skip-deps)
                SKIP_DEPS=true
                shift
                ;;
            --skip-infra)
                SKIP_INFRA=true
                shift
                ;;
            --skip-migrations)
                SKIP_MIGRATIONS=true
                shift
                ;;
            --help)
                echo "Usage: $0 [OPTIONS]"
                echo "Options:"
                echo "  --skip-deps        Skip dependency installation"
                echo "  --skip-infra       Skip infrastructure startup"
                echo "  --skip-migrations  Skip database migrations"
                echo "  --help            Show this help message"
                exit 0
                ;;
            *)
                log_error "Unknown option: $1"
                exit 1
                ;;
        esac
    done

    # Run startup sequence
    check_prerequisites

    if [ "$SKIP_INFRA" != true ]; then
        start_infrastructure
    fi

    if [ "$SKIP_DEPS" != true ]; then
        install_dependencies
    fi

    if [ "$SKIP_MIGRATIONS" != true ]; then
        run_migrations
    fi

    start_services
    show_status

    # Keep the script running
    log_info "Press Ctrl+C to stop all services"
    wait
}

# Run main function
main "$@"
