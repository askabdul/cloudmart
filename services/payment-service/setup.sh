#!/bin/bash

# CloudMart Payment Service Setup Script
# =====================================

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Print colored output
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

print_header() {
    echo ""
    echo -e "${BLUE}================================${NC}"
    echo -e "${BLUE} CloudMart Payment Service Setup${NC}"
    echo -e "${BLUE}================================${NC}"
    echo ""
}

# Check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Check Node.js version
check_node_version() {
    if ! command_exists node; then
        print_error "Node.js is not installed. Please install Node.js 18+ first."
        exit 1
    fi

    NODE_VERSION=$(node -v | cut -d'v' -f2)
    REQUIRED_VERSION="18.0.0"

    if ! node -e "
        const current = '$NODE_VERSION'.split('.').map(Number);
        const required = '$REQUIRED_VERSION'.split('.').map(Number);
        const valid = current[0] > required[0] ||
                     (current[0] === required[0] && current[1] >= required[1]);
        process.exit(valid ? 0 : 1);
    "; then
        print_error "Node.js version $NODE_VERSION is not supported. Please install Node.js 18.0.0 or higher."
        exit 1
    fi

    print_success "Node.js version $NODE_VERSION is compatible"
}

# Check npm version
check_npm_version() {
    if ! command_exists npm; then
        print_error "npm is not installed. Please install npm 9+ first."
        exit 1
    fi

    NPM_VERSION=$(npm -v)
    print_success "npm version $NPM_VERSION is available"
}

# Setup environment file
setup_environment() {
    print_status "Setting up environment configuration..."

    if [ ! -f ".env" ]; then
        if [ -f ".env.example" ]; then
            cp .env.example .env
            print_success "Created .env from .env.example template"
            print_warning "Please edit .env file with your actual configuration values:"
            print_warning "  - DATABASE_URL: Your PostgreSQL connection string"
            print_warning "  - STRIPE_SECRET_KEY: Your Stripe secret key"
            print_warning "  - STRIPE_WEBHOOK_SECRET: Your Stripe webhook secret"
            print_warning "  - JWT_SECRET: A secure random string (32+ characters)"
        else
            print_error ".env.example file not found. Cannot create .env file."
            exit 1
        fi
    else
        print_success ".env file already exists"
    fi
}

# Install dependencies
install_dependencies() {
    print_status "Installing dependencies..."

    # Check if we're in the root of the monorepo
    if [ -f "../../package.json" ]; then
        print_status "Installing from monorepo root..."
        cd ../..
        npm install
        cd services/payment-service
    else
        print_status "Installing local dependencies..."
        npm install
    fi

    print_success "Dependencies installed successfully"
}

# Generate Prisma client
generate_prisma() {
    print_status "Generating Prisma client..."

    if [ -f "prisma/schema.prisma" ]; then
        npm run db:generate
        print_success "Prisma client generated successfully"
    else
        print_warning "Prisma schema not found. Skipping Prisma client generation."
    fi
}

# Check database connection
check_database() {
    print_status "Checking database connection..."

    # Load environment variables
    if [ -f ".env" ]; then
        export $(cat .env | grep -v '^#' | xargs)
    fi

    if [ -z "$DATABASE_URL" ]; then
        print_warning "DATABASE_URL not set in .env file"
        print_warning "Please set DATABASE_URL and run database migrations manually:"
        print_warning "  npm run db:migrate"
        return
    fi

    # Try to connect to database
    if command_exists psql; then
        if echo "SELECT 1;" | psql "$DATABASE_URL" >/dev/null 2>&1; then
            print_success "Database connection successful"

            # Run migrations if possible
            print_status "Running database migrations..."
            if npm run db:migrate >/dev/null 2>&1; then
                print_success "Database migrations completed"
            else
                print_warning "Database migrations failed. You may need to run them manually:"
                print_warning "  npm run db:migrate"
            fi
        else
            print_warning "Cannot connect to database. Please ensure PostgreSQL is running and DATABASE_URL is correct."
        fi
    else
        print_warning "psql not found. Cannot verify database connection."
        print_warning "Please ensure your database is running and accessible."
    fi
}

# Build the service
build_service() {
    print_status "Building TypeScript code..."

    if npm run build >/dev/null 2>&1; then
        print_success "Build completed successfully"
    else
        print_error "Build failed. Please check for TypeScript errors:"
        print_error "  npm run type-check"
        exit 1
    fi
}

# Test the setup
test_setup() {
    print_status "Testing service configuration..."

    # Test environment loading
    if node -e "
        require('dotenv').config();
        const required = ['DATABASE_URL', 'STRIPE_SECRET_KEY'];
        const missing = required.filter(key => !process.env[key]);
        if (missing.length > 0) {
            console.error('Missing required environment variables:', missing.join(', '));
            process.exit(1);
        }
        console.log('Environment configuration is valid');
    " 2>/dev/null; then
        print_success "Environment configuration is valid"
    else
        print_warning "Some required environment variables are missing"
        print_warning "Please check your .env file and ensure all required values are set"
    fi

    # Test TypeScript compilation
    if npm run type-check >/dev/null 2>&1; then
        print_success "TypeScript compilation successful"
    else
        print_error "TypeScript compilation failed"
        exit 1
    fi
}

# Start infrastructure services
start_infrastructure() {
    print_status "Checking infrastructure services..."

    if [ -f "../../docker-compose.infrastructure.yml" ]; then
        print_status "Starting infrastructure services (PostgreSQL, Redis, etc.)..."
        cd ../..

        if command_exists docker-compose || command_exists docker; then
            npm run infrastructure:start
            print_success "Infrastructure services started"

            print_status "Waiting for services to be ready..."
            sleep 10
        else
            print_warning "Docker not found. Please start PostgreSQL manually or install Docker."
        fi

        cd services/payment-service
    else
        print_warning "Infrastructure configuration not found. Please ensure database is running."
    fi
}

# Display next steps
show_next_steps() {
    echo ""
    echo -e "${GREEN}🎉 Payment Service setup completed successfully!${NC}"
    echo ""
    echo -e "${BLUE}Next Steps:${NC}"
    echo "  1. Review and update .env file with your actual values"
    echo "  2. Get Stripe API keys from: https://dashboard.stripe.com/apikeys"
    echo "  3. Set up Stripe webhooks pointing to your service"
    echo "  4. Start the service:"
    echo "     ${YELLOW}npm run dev${NC}     # Development mode"
    echo "     ${YELLOW}npm run start${NC}   # Production mode"
    echo ""
    echo -e "${BLUE}Useful Commands:${NC}"
    echo "  ${YELLOW}npm run health-check${NC}    # Check service health"
    echo "  ${YELLOW}npm run db:studio${NC}       # Open database GUI"
    echo "  ${YELLOW}npm run logs${NC}            # View service logs"
    echo "  ${YELLOW}npm test${NC}                # Run tests"
    echo ""
    echo -e "${BLUE}API Endpoints:${NC}"
    echo "  Health Check: http://localhost:3005/health"
    echo "  API Info:     http://localhost:3005/"
    echo "  Payments:     http://localhost:3005/api/v1/payments/"
    echo ""
    echo -e "${BLUE}Documentation:${NC}"
    echo "  See README.md for detailed usage instructions"
    echo ""
}

# Main execution
main() {
    print_header

    print_status "Starting Payment Service setup..."

    # Pre-flight checks
    check_node_version
    check_npm_version

    # Setup steps
    setup_environment
    install_dependencies
    generate_prisma

    # Infrastructure and database
    start_infrastructure
    check_database

    # Build and test
    build_service
    test_setup

    # Show completion message
    show_next_steps
}

# Handle script interruption
trap 'print_error "Setup interrupted"; exit 1' INT

# Check if running from correct directory
if [ ! -f "package.json" ] || ! grep -q "payment-service" package.json 2>/dev/null; then
    print_error "Please run this script from the payment-service directory"
    exit 1
fi

# Run main function
main

exit 0
