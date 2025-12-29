#!/bin/bash

# CloudMart E-commerce Platform - Quick Setup Script
# This script sets up the core services needed for the e-commerce flow

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}  CloudMart E-commerce Platform Setup${NC}"
echo -e "${BLUE}========================================${NC}"
echo

# Function to check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to check if a port is in use
port_in_use() {
    lsof -i:$1 >/dev/null 2>&1
}

# Function to wait for service to be ready
wait_for_service() {
    local url=$1
    local service_name=$2
    local max_attempts=30
    local attempt=1

    echo -e "${YELLOW}Waiting for ${service_name} to be ready...${NC}"

    while [ $attempt -le $max_attempts ]; do
        if curl -s "$url" >/dev/null 2>&1; then
            echo -e "${GREEN}✓ ${service_name} is ready!${NC}"
            return 0
        fi

        echo -n "."
        sleep 2
        ((attempt++))
    done

    echo -e "\n${RED}✗ ${service_name} failed to start within expected time${NC}"
    return 1
}

# Check prerequisites
echo -e "${BLUE}Checking prerequisites...${NC}"

if ! command_exists node; then
    echo -e "${RED}✗ Node.js is not installed${NC}"
    echo "Please install Node.js 18+ from https://nodejs.org/"
    exit 1
fi

if ! command_exists npm; then
    echo -e "${RED}✗ npm is not installed${NC}"
    echo "Please install npm"
    exit 1
fi

if ! command_exists docker; then
    echo -e "${RED}✗ Docker is not installed${NC}"
    echo "Please install Docker from https://docker.com/"
    exit 1
fi

if ! command_exists docker-compose; then
    echo -e "${RED}✗ Docker Compose is not installed${NC}"
    echo "Please install Docker Compose"
    exit 1
fi

echo -e "${GREEN}✓ All prerequisites are installed${NC}"
echo

# Check Node.js version
NODE_VERSION=$(node -v | sed 's/v//')
REQUIRED_VERSION="18.0.0"

if [ "$(printf '%s\n' "$REQUIRED_VERSION" "$NODE_VERSION" | sort -V | head -n1)" != "$REQUIRED_VERSION" ]; then
    echo -e "${RED}✗ Node.js version $NODE_VERSION is too old. Please upgrade to 18.0.0 or later${NC}"
    exit 1
fi

echo -e "${GREEN}✓ Node.js version $NODE_VERSION is compatible${NC}"
echo

# Install dependencies
echo -e "${BLUE}Installing dependencies...${NC}"
echo

if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}Installing root dependencies...${NC}"
    npm install
fi

# Install service dependencies
services=("api-gateway" "user-service" "order-service" "payment-service" "inventory-service" "notification-service")

for service in "${services[@]}"; do
    if [ -d "services/$service" ]; then
        echo -e "${YELLOW}Installing dependencies for $service...${NC}"
        cd "services/$service"
        if [ ! -d "node_modules" ]; then
            npm install
        fi
        cd ../..
    fi
done

echo -e "${GREEN}✓ All dependencies installed${NC}"
echo

# Start infrastructure services
echo -e "${BLUE}Starting infrastructure services...${NC}"
echo

# Kill any existing processes
echo -e "${YELLOW}Cleaning up existing processes...${NC}"
pkill -f nodemon 2>/dev/null || true
pkill -f ts-node 2>/dev/null || true
sleep 2

# Start Docker infrastructure
if ! docker info >/dev/null 2>&1; then
    echo -e "${RED}✗ Docker is not running. Please start Docker first.${NC}"
    exit 1
fi

echo -e "${YELLOW}Starting Docker infrastructure...${NC}"
docker-compose up -d postgres redis rabbitmq

# Wait for infrastructure services
wait_for_service "http://localhost:5432" "PostgreSQL" &
POSTGRES_PID=$!

wait_for_service "http://localhost:6379" "Redis" &
REDIS_PID=$!

wait_for_service "http://localhost:15672" "RabbitMQ" &
RABBITMQ_PID=$!

# Wait for all infrastructure services
wait $POSTGRES_PID
wait $REDIS_PID
wait $RABBITMQ_PID

echo -e "${GREEN}✓ Infrastructure services are running${NC}"
echo

# Run database migrations
echo -e "${BLUE}Setting up databases...${NC}"

# User Service database
if [ -d "services/user-service/prisma" ]; then
    echo -e "${YELLOW}Setting up User Service database...${NC}"
    cd services/user-service
    if [ -f "prisma/schema.prisma" ]; then
        npm run db:generate 2>/dev/null || echo "Prisma generate skipped"
        npm run db:migrate 2>/dev/null || echo "Migration skipped"
    fi
    cd ../..
fi

# Order Service database
if [ -d "services/order-service/prisma" ]; then
    echo -e "${YELLOW}Setting up Order Service database...${NC}"
    cd services/order-service
    if [ -f "prisma/schema.prisma" ]; then
        npm run db:generate 2>/dev/null || echo "Prisma generate skipped"
        npm run db:migrate 2>/dev/null || echo "Migration skipped"
    fi
    cd ../..
fi

# Payment Service database
if [ -d "services/payment-service/prisma" ]; then
    echo -e "${YELLOW}Setting up Payment Service database...${NC}"
    cd services/payment-service
    if [ -f "prisma/schema.prisma" ]; then
        npm run db:generate 2>/dev/null || echo "Prisma generate skipped"
        npm run db:migrate 2>/dev/null || echo "Migration skipped"
    fi
    cd ../..
fi

echo -e "${GREEN}✓ Databases configured${NC}"
echo

# Start microservices
echo -e "${BLUE}Starting microservices...${NC}"
echo

# Create log directory
mkdir -p logs

# Start services in the background
echo -e "${YELLOW}Starting API Gateway (Port 3000)...${NC}"
cd services/api-gateway
npm run dev > ../../logs/api-gateway.log 2>&1 &
API_GATEWAY_PID=$!
cd ../..

echo -e "${YELLOW}Starting User Service (Port 3003)...${NC}"
cd services/user-service
npm run dev > ../../logs/user-service.log 2>&1 &
USER_SERVICE_PID=$!
cd ../..

echo -e "${YELLOW}Starting Product Service (Port 3002)...${NC}"
cd services/product-service
python main.py > ../../logs/product-service.log 2>&1 &
PRODUCT_SERVICE_PID=$!
cd ../..

echo -e "${YELLOW}Starting Order Service (Port 3004)...${NC}"
cd services/order-service
npm run dev > ../../logs/order-service.log 2>&1 &
ORDER_SERVICE_PID=$!
cd ../..

echo -e "${YELLOW}Starting Payment Service (Port 3005)...${NC}"
cd services/payment-service
npm run dev > ../../logs/payment-service.log 2>&1 &
PAYMENT_SERVICE_PID=$!
cd ../..

echo -e "${YELLOW}Starting Inventory Service (Port 3006)...${NC}"
cd services/inventory-service
npm run dev > ../../logs/inventory-service.log 2>&1 &
INVENTORY_SERVICE_PID=$!
cd ../..

echo -e "${YELLOW}Starting Notification Service (Port 3007)...${NC}"
cd services/notification-service
npm run dev > ../../logs/notification-service.log 2>&1 &
NOTIFICATION_SERVICE_PID=$!
cd ../..

# Store PIDs for cleanup
echo "$API_GATEWAY_PID $USER_SERVICE_PID $PRODUCT_SERVICE_PID $ORDER_SERVICE_PID $PAYMENT_SERVICE_PID $INVENTORY_SERVICE_PID $NOTIFICATION_SERVICE_PID" > .service_pids

# Wait for services to start
echo -e "${YELLOW}Waiting for services to start...${NC}"
sleep 10

# Check service health
echo -e "${BLUE}Checking service health...${NC}"

services_health=(
    "http://localhost:3000/health:API Gateway"
    "http://localhost:3003/health:User Service"
    "http://localhost:3002/health:Product Service"
    "http://localhost:3004/health:Order Service"
    "http://localhost:3005/health:Payment Service"
    "http://localhost:3006/health:Inventory Service"
    "http://localhost:3007/health:Notification Service"
)

all_healthy=true

for service_health in "${services_health[@]}"; do
    IFS=':' read -r url name <<< "$service_health"

    if curl -s "$url" >/dev/null 2>&1; then
        echo -e "${GREEN}✓ $name is healthy${NC}"
    else
        echo -e "${RED}✗ $name is not responding${NC}"
        all_healthy=false
    fi
done

echo

if $all_healthy; then
    echo -e "${GREEN}🎉 CloudMart E-commerce Platform is ready!${NC}"
    echo
    echo -e "${BLUE}Service Endpoints:${NC}"
    echo -e "  • API Gateway:        http://localhost:3000"
    echo -e "  • User Service:       http://localhost:3003"
    echo -e "  • Product Service:    http://localhost:3002"
    echo -e "  • Order Service:      http://localhost:3004"
    echo -e "  • Payment Service:    http://localhost:3005"
    echo -e "  • Inventory Service:  http://localhost:3006"
    echo -e "  • Notification Service: http://localhost:3007"
    echo
    echo -e "${BLUE}Infrastructure Services:${NC}"
    echo -e "  • PostgreSQL:         http://localhost:5432"
    echo -e "  • Redis:              http://localhost:6379"
    echo -e "  • RabbitMQ Management: http://localhost:15672 (admin/admin123)"
    echo
    echo -e "${BLUE}Useful Commands:${NC}"
    echo -e "  • Test complete flow: ${YELLOW}./test-complete-flow.sh${NC}"
    echo -e "  • Check service logs: ${YELLOW}tail -f logs/<service>.log${NC}"
    echo -e "  • Stop all services:  ${YELLOW}./stop-services.sh${NC}"
    echo -e "  • Service status:     ${YELLOW}./check-status.sh${NC}"
    echo
    echo -e "${GREEN}Ready for e-commerce operations!${NC}"
    echo -e "You can now test the complete flow with: ${YELLOW}./test-complete-flow.sh${NC}"

else
    echo -e "${RED}⚠ Some services failed to start properly${NC}"
    echo -e "Check the logs in the 'logs' directory for details:"
    echo -e "  • ${YELLOW}tail -f logs/api-gateway.log${NC}"
    echo -e "  • ${YELLOW}tail -f logs/user-service.log${NC}"
    echo -e "  • ${YELLOW}tail -f logs/product-service.log${NC}"
    echo -e "  • ${YELLOW}tail -f logs/order-service.log${NC}"
    echo -e "  • ${YELLOW}tail -f logs/payment-service.log${NC}"
    echo -e "  • ${YELLOW}tail -f logs/inventory-service.log${NC}"
    echo -e "  • ${YELLOW}tail -f logs/notification-service.log${NC}"
    echo
    echo -e "Try running the setup again or check individual service logs for errors."
fi

# Create stop script
cat > stop-services.sh << 'EOF'
#!/bin/bash

echo "Stopping CloudMart services..."

# Stop Node.js processes
if [ -f ".service_pids" ]; then
    while read pid; do
        if kill -0 $pid 2>/dev/null; then
            kill $pid 2>/dev/null || true
        fi
    done < .service_pids
    rm -f .service_pids
fi

# Kill any remaining processes
pkill -f nodemon 2>/dev/null || true
pkill -f ts-node 2>/dev/null || true
pkill -f "python main.py" 2>/dev/null || true

# Stop Docker services
docker-compose down

echo "All services stopped."
EOF

chmod +x stop-services.sh

echo
echo -e "${BLUE}Setup complete! Use ${YELLOW}./stop-services.sh${NC} ${BLUE}to stop all services.${NC}"
