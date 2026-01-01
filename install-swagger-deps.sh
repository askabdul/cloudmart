#!/bin/bash

# CloudMart Swagger Dependencies Installation Script
# This script installs the necessary dependencies for Swagger/OpenAPI documentation
# across the inventory, order, and product services.

set -e

echo "🚀 Installing Swagger dependencies for CloudMart services..."

# Colors for output
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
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

# Check if we're in the right directory
if [ ! -f "package.json" ]; then
    print_error "Please run this script from the CloudMart root directory"
    exit 1
fi

# Services that need Swagger dependencies
SERVICES=("inventory-service" "order-service" "product-service")

# Dependencies to install
DEPS="swagger-ui-express yaml"
DEV_DEPS="@types/swagger-ui-express"

echo ""
print_status "Installing Swagger dependencies for ${#SERVICES[@]} services..."
echo ""

# Install dependencies for each service
for service in "${SERVICES[@]}"; do
    SERVICE_PATH="services/$service"

    if [ -d "$SERVICE_PATH" ]; then
        print_status "Installing dependencies for $service..."

        cd "$SERVICE_PATH"

        # Check if package.json exists
        if [ ! -f "package.json" ]; then
            print_error "package.json not found in $SERVICE_PATH"
            cd - > /dev/null
            continue
        fi

        # Install production dependencies
        print_status "  Installing production dependencies..."
        if npm install $DEPS --save; then
            print_success "  Production dependencies installed"
        else
            print_error "  Failed to install production dependencies for $service"
            cd - > /dev/null
            continue
        fi

        # Install development dependencies
        print_status "  Installing development dependencies..."
        if npm install $DEV_DEPS --save-dev; then
            print_success "  Development dependencies installed"
        else
            print_error "  Failed to install development dependencies for $service"
        fi

        print_success "✅ $service dependencies installed successfully"
        echo ""

        cd - > /dev/null
    else
        print_warning "Service directory not found: $SERVICE_PATH"
    fi
done

echo ""
print_status "Verifying installations..."

# Verify installations
for service in "${SERVICES[@]}"; do
    SERVICE_PATH="services/$service"

    if [ -d "$SERVICE_PATH" ]; then
        cd "$SERVICE_PATH"

        # Check if swagger-ui-express is installed
        if npm list swagger-ui-express > /dev/null 2>&1; then
            print_success "✅ swagger-ui-express verified in $service"
        else
            print_warning "⚠️  swagger-ui-express not found in $service"
        fi

        # Check if yaml is installed
        if npm list yaml > /dev/null 2>&1; then
            print_success "✅ yaml verified in $service"
        else
            print_warning "⚠️  yaml not found in $service"
        fi

        cd - > /dev/null
    fi
done

echo ""
print_success "🎉 Swagger dependencies installation complete!"
echo ""
print_status "Next steps:"
echo "1. Start the services: npm run dev:all"
echo "2. Access Swagger documentation:"
echo "   • Inventory Service: http://localhost:3003/docs"
echo "   • Order Service:     http://localhost:3004/docs"
echo "   • Product Service:   http://localhost:3005/docs"
echo ""
print_status "For comprehensive API testing, see: API_TESTING.md"
