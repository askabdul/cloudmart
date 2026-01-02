#!/bin/bash

# CloudMart RabbitMQ Setup Script
# This script sets up RabbitMQ with proper users and permissions for the CloudMart user service

set -e

echo "🐰 Setting up RabbitMQ for CloudMart User Service..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${GREEN}✅ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

print_error() {
    echo -e "${RED}❌ $1${NC}"
}

# Check if RabbitMQ is running
if ! pgrep -f "rabbitmq" > /dev/null; then
    print_warning "RabbitMQ is not running. Starting it now..."
    brew services start rabbitmq
    sleep 5
else
    print_status "RabbitMQ is already running"
fi

# Wait for RabbitMQ to be ready
echo "Waiting for RabbitMQ to be ready..."
timeout=30
while [ $timeout -gt 0 ]; do
    if rabbitmqctl status > /dev/null 2>&1; then
        break
    fi
    sleep 1
    timeout=$((timeout - 1))
done

if [ $timeout -eq 0 ]; then
    print_error "RabbitMQ failed to start or become ready"
    exit 1
fi

print_status "RabbitMQ is ready"

# Create cloudmart_service user if it doesn't exist
echo "Setting up cloudmart_service user..."
if rabbitmqctl list_users | grep -q "cloudmart_service"; then
    print_warning "User 'cloudmart_service' already exists, updating password..."
    rabbitmqctl change_password cloudmart_service "cloudmart_password_2024"
else
    print_status "Creating user 'cloudmart_service'..."
    rabbitmqctl add_user cloudmart_service "cloudmart_password_2024"
fi

# Set user tags
rabbitmqctl set_user_tags cloudmart_service management

# Set permissions for cloudmart_service user
print_status "Setting permissions for cloudmart_service user..."
rabbitmqctl set_permissions -p / cloudmart_service ".*" ".*" ".*"

# Create exchanges
print_status "Creating exchanges..."
rabbitmqctl declare exchange name=user.events type=topic durable=true
rabbitmqctl declare exchange name=notifications type=topic durable=true

# Create queues
print_status "Creating queues..."

# User event queues
rabbitmqctl declare queue name=user.events.registered durable=true arguments='{"x-message-ttl":86400000}'
rabbitmqctl declare queue name=user.events.updated durable=true arguments='{"x-message-ttl":86400000}'
rabbitmqctl declare queue name=user.events.deleted durable=true arguments='{"x-message-ttl":86400000}'

# Notification queues
rabbitmqctl declare queue name=email.verification durable=true arguments='{"x-message-ttl":3600000}'
rabbitmqctl declare queue name=password.reset durable=true arguments='{"x-message-ttl":1800000}'

# Create bindings
print_status "Creating queue bindings..."
rabbitmqctl bind_queue user.events user.events.registered user.registered
rabbitmqctl bind_queue user.events user.events.updated user.updated
rabbitmqctl bind_queue user.events user.events.deleted user.deleted

rabbitmqctl bind_queue notifications email.verification email.verification
rabbitmqctl bind_queue notifications password.reset password.reset

# Enable management plugin if not already enabled
print_status "Enabling RabbitMQ management plugin..."
rabbitmq-plugins enable rabbitmq_management

print_status "RabbitMQ setup completed successfully!"
echo
echo "📋 Configuration Summary:"
echo "   - User: cloudmart_service"
echo "   - Password: cloudmart_password_2024"
echo "   - URL: amqp://cloudmart_service:cloudmart_password_2024@localhost:5672"
echo "   - Management UI: http://localhost:15672"
echo
echo "💡 Next steps:"
echo "   1. Add this to your .env file:"
echo "      RABBITMQ_URL=amqp://cloudmart_service:cloudmart_password_2024@localhost:5672"
echo "   2. Restart your user service"
echo
print_warning "Note: Store the password securely and consider using environment variables in production"
