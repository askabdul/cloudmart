#!/bin/bash

# CloudMart Quick Start Script
# This script gets CloudMart up and running with minimal user input

set -e  # Exit on any error

echo "🚀 CloudMart Quick Start"
echo "======================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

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

# Check prerequisites
check_prerequisites() {
    print_status "Checking prerequisites..."

    # Check Node.js
    if ! command -v node &> /dev/null; then
        print_error "Node.js is not installed. Please install Node.js 18+ and try again."
        exit 1
    fi

    local node_version=$(node --version | sed 's/v//')
    local major_version=$(echo $node_version | cut -d. -f1)

    if [ "$major_version" -lt 18 ]; then
        print_error "Node.js version $node_version is too old. Please install Node.js 18+ and try again."
        exit 1
    fi

    print_success "Node.js version $node_version found"

    # Check npm
    if ! command -v npm &> /dev/null; then
        print_error "npm is not installed. Please install npm and try again."
        exit 1
    fi

    local npm_version=$(npm --version)
    print_success "npm version $npm_version found"

    # Check Docker
    if ! command -v docker &> /dev/null; then
        print_error "Docker is not installed. Please install Docker and try again."
        exit 1
    fi

    if ! docker info &> /dev/null; then
        print_error "Docker is not running. Please start Docker and try again."
        exit 1
    fi

    print_success "Docker is running"

    # Check docker-compose
    if ! command -v docker-compose &> /dev/null; then
        print_error "docker-compose is not installed. Please install docker-compose and try again."
        exit 1
    fi

    print_success "docker-compose found"
}

# Setup function
setup_cloudmart() {
    print_status "Starting CloudMart setup process..."

    # Install dependencies
    print_status "Installing dependencies for all services..."
    npm install --silent

    # Start infrastructure
    print_status "Starting infrastructure (PostgreSQL, Redis, RabbitMQ)..."
    docker-compose up -d

    print_status "Waiting for infrastructure to be ready..."
    sleep 15

    # Setup databases
    print_status "Setting up databases and running migrations..."
    chmod +x scripts/setup-databases.sh
    ./scripts/setup-databases.sh

    # Setup environment files
    print_status "Creating environment configuration files..."
    chmod +x scripts/setup-env.sh
    ./scripts/setup-env.sh
}

# Start services
start_services() {
    print_status "Starting all CloudMart microservices..."

    # Start services in background
    npm run dev:all &

    local services_pid=$!

    print_status "Services are starting... waiting for them to be ready"
    sleep 20

    # Check if services are healthy
    print_status "Checking service health..."

    local max_attempts=12
    local attempt=1
    local all_healthy=false

    while [ $attempt -le $max_attempts ] && [ "$all_healthy" = false ]; do
        print_status "Health check attempt $attempt/$max_attempts..."

        local healthy_count=0
        local total_services=7

        # Check each service
        services=("3000" "3001" "3002" "3003" "3004" "3005" "3007")

        for port in "${services[@]}"; do
            if curl -s --max-time 3 "http://localhost:$port/health" &>/dev/null; then
                ((healthy_count++))
            fi
        done

        if [ $healthy_count -eq $total_services ]; then
            all_healthy=true
            break
        fi

        print_status "$healthy_count/$total_services services healthy, waiting..."
        sleep 10
        ((attempt++))
    done

    if [ "$all_healthy" = true ]; then
        print_success "All services are healthy!"
    else
        print_warning "Some services may still be starting. You can check status with: npm run health"
    fi
}

# Display access information
show_access_info() {
    echo ""
    echo "🎉 CloudMart is now running!"
    echo "============================"
    echo ""
    echo "📋 Service Access:"
    echo "• API Gateway:        http://localhost:3000"
    echo "• User Service:       http://localhost:3001/health"
    echo "• Product Service:    http://localhost:3002/health"
    echo "• Order Service:      http://localhost:3003/health"
    echo "• Payment Service:    http://localhost:3004/health"
    echo "• Inventory Service:  http://localhost:3005/health"
    echo "• Notification Svc:   http://localhost:3007/health"
    echo ""
    echo "🔧 Infrastructure:"
    echo "• RabbitMQ Management: http://localhost:15672 (admin/admin123)"
    echo "• PostgreSQL:          localhost:5432 (postgres/password)"
    echo "• Redis:               localhost:6379"
    echo ""
    echo "⚡ Quick Commands:"
    echo "• Check health:        npm run health"
    echo "• View logs:           npm run logs:all"
    echo "• Stop services:       npm run stop:all"
    echo "• Restart services:    npm run restart:all"
    echo ""
    echo "📧 Next Steps:"
    echo "1. Configure email service:"
    echo "   cd services/notification-service"
    echo "   node setup-mailgun.js  # Recommended"
    echo ""
    echo "2. Configure Stripe payments:"
    echo "   Edit services/payment-service/.env"
    echo "   Add your Stripe test keys"
    echo ""
    echo "3. Test the API:"
    echo "   curl http://localhost:3000/health"
    echo ""
    print_success "CloudMart is ready for development!"
}

# Handle interruption
cleanup() {
    print_warning "Setup interrupted. Cleaning up..."
    npm run stop:all &>/dev/null || true
    exit 1
}

trap cleanup INT TERM

# Main execution
main() {
    echo "This script will set up and start the complete CloudMart platform."
    echo "The process will:"
    echo "1. Check prerequisites (Node.js, Docker, etc.)"
    echo "2. Install all service dependencies"
    echo "3. Start infrastructure containers"
    echo "4. Initialize databases and run migrations"
    echo "5. Create environment configuration files"
    echo "6. Start all microservices"
    echo ""

    read -p "Continue with setup? (y/N): " -n 1 -r
    echo ""

    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        print_status "Setup cancelled."
        exit 0
    fi

    echo ""
    print_status "Starting CloudMart quick setup..."

    check_prerequisites
    setup_cloudmart
    start_services
    show_access_info

    echo ""
    print_success "🚀 CloudMart setup complete! Happy coding!"
}

# Run main function
main "$@"
