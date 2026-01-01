#!/bin/bash

# CloudMart Database Setup Script
# This script sets up all databases and runs migrations for CloudMart microservices

set -e  # Exit on any error

echo "🚀 CloudMart Database Setup Script"
echo "=================================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if Docker is running
check_docker() {
    print_status "Checking Docker status..."
    if ! docker info &> /dev/null; then
        print_error "Docker is not running. Please start Docker and try again."
        exit 1
    fi
    print_success "Docker is running"
}

# Check if PostgreSQL container is running
check_postgres() {
    print_status "Checking PostgreSQL container..."
    if ! docker-compose ps postgres | grep -q "Up"; then
        print_warning "PostgreSQL container is not running. Starting infrastructure..."
        docker-compose up -d postgres
        sleep 10
    fi
    print_success "PostgreSQL container is running"
}

# Wait for PostgreSQL to be ready
wait_for_postgres() {
    print_status "Waiting for PostgreSQL to be ready..."
    local max_attempts=30
    local attempt=1

    while [ $attempt -le $max_attempts ]; do
        if docker-compose exec -T postgres pg_isready -U postgres &> /dev/null; then
            print_success "PostgreSQL is ready"
            return 0
        fi

        print_status "Attempt $attempt/$max_attempts: PostgreSQL not ready yet..."
        sleep 2
        ((attempt++))
    done

    print_error "PostgreSQL failed to become ready after $max_attempts attempts"
    exit 1
}

# Create databases if they don't exist
create_databases() {
    print_status "Creating databases..."

    local databases=("users" "products" "orders" "payments")

    for db in "${databases[@]}"; do
        print_status "Creating database: $db"

        # Check if database exists
        local db_exists=$(docker-compose exec -T postgres psql -U postgres -lqt | cut -d \| -f 1 | grep -w "$db" | wc -l)

        if [ "$db_exists" -eq 0 ]; then
            docker-compose exec -T postgres psql -U postgres -c "CREATE DATABASE $db;" || {
                print_warning "Database $db might already exist or creation failed"
            }
            print_success "Database $db created"
        else
            print_success "Database $db already exists"
        fi
    done
}

# Setup Prisma for a service
setup_service_prisma() {
    local service_dir=$1
    local service_name=$2

    print_status "Setting up Prisma for $service_name..."

    if [ ! -d "$service_dir" ]; then
        print_warning "Service directory $service_dir does not exist, skipping..."
        return
    fi

    cd "$service_dir"

    # Check if package.json exists
    if [ ! -f "package.json" ]; then
        print_warning "No package.json found in $service_dir, skipping..."
        cd - > /dev/null
        return
    fi

    # Check if Prisma schema exists
    if [ ! -f "prisma/schema.prisma" ]; then
        print_warning "No Prisma schema found in $service_dir, skipping..."
        cd - > /dev/null
        return
    fi

    # Install dependencies if node_modules doesn't exist
    if [ ! -d "node_modules" ]; then
        print_status "Installing dependencies for $service_name..."
        npm install --silent
    fi

    # Generate Prisma client
    print_status "Generating Prisma client for $service_name..."
    npx prisma generate --silent || {
        print_error "Failed to generate Prisma client for $service_name"
        cd - > /dev/null
        return 1
    }

    # Run migrations
    print_status "Running migrations for $service_name..."
    npx prisma migrate dev --name init --skip-generate || {
        print_warning "Migration failed for $service_name, this might be normal if migrations already exist"
    }

    print_success "Prisma setup completed for $service_name"
    cd - > /dev/null
}

# Setup Redis (for inventory service)
setup_redis() {
    print_status "Setting up Redis for inventory service..."

    if ! docker-compose ps redis | grep -q "Up"; then
        print_status "Starting Redis container..."
        docker-compose up -d redis
        sleep 5
    fi

    # Test Redis connection
    if docker-compose exec -T redis redis-cli ping | grep -q "PONG"; then
        print_success "Redis is ready"
    else
        print_error "Redis setup failed"
        return 1
    fi
}

# Setup RabbitMQ (for notification service)
setup_rabbitmq() {
    print_status "Setting up RabbitMQ for notification service..."

    if ! docker-compose ps rabbitmq | grep -q "Up"; then
        print_status "Starting RabbitMQ container..."
        docker-compose up -d rabbitmq
        sleep 10
    fi

    # Wait for RabbitMQ to be ready
    local max_attempts=20
    local attempt=1

    while [ $attempt -le $max_attempts ]; do
        if docker-compose exec -T rabbitmq rabbitmqctl status &> /dev/null; then
            print_success "RabbitMQ is ready"
            return 0
        fi

        print_status "Attempt $attempt/$max_attempts: RabbitMQ not ready yet..."
        sleep 3
        ((attempt++))
    done

    print_warning "RabbitMQ might not be fully ready, but continuing..."
}

# Main setup function
main() {
    print_status "Starting CloudMart database setup..."

    # Change to project root directory
    cd "$(dirname "$0")/.."

    # Check prerequisites
    check_docker

    # Start and check infrastructure
    check_postgres
    wait_for_postgres

    # Create databases
    create_databases

    # Setup services with Prisma
    print_status "Setting up Prisma for services with databases..."

    setup_service_prisma "services/user-service" "User Service"
    setup_service_prisma "services/product-service" "Product Service"
    setup_service_prisma "services/order-service" "Order Service"
    setup_service_prisma "services/payment-service" "Payment Service"

    # Setup Redis and RabbitMQ
    setup_redis
    setup_rabbitmq

    print_success "Database setup completed successfully!"
    echo ""
    print_status "Next steps:"
    echo "1. Configure environment variables (.env files)"
    echo "2. Start the services: npm run dev:all"
    echo "3. Check service health: npm run health:all"
    echo ""
    print_status "Infrastructure access:"
    echo "• PostgreSQL: localhost:5432"
    echo "• Redis: localhost:6379"
    echo "• RabbitMQ Management: http://localhost:15672 (admin/admin123)"
    echo ""
}

# Handle script interruption
trap 'print_error "Setup interrupted"; exit 1' INT TERM

# Run main function
main "$@"
