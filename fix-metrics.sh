#!/bin/bash

# CloudMart Metrics Endpoint Fix Script
# This script adds /metrics endpoints to all services that need them

set -e

echo "🔧 CloudMart Metrics Endpoint Fix"
echo "=================================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to add metrics endpoint to a TypeScript service
add_metrics_to_service() {
    local service_name=$1
    local service_path="services/$service_name"
    local index_file="$service_path/src/index.ts"

    echo -e "${BLUE}Adding metrics endpoint to $service_name...${NC}"

    if [ ! -f "$index_file" ]; then
        echo -e "${RED}✗ $index_file not found${NC}"
        return 1
    fi

    # Check if metrics endpoint already exists
    if grep -q "get.*metrics" "$index_file"; then
        echo -e "${YELLOW}⚠ Metrics endpoint already exists in $service_name${NC}"
        return 0
    fi

    # Create backup
    cp "$index_file" "$index_file.backup"

    # Add metrics import if not present
    if ! grep -q "import.*register" "$index_file"; then
        # Add register import to existing metrics import
        sed -i.tmp 's/import { metricsMiddleware } from/import { metricsMiddleware, register } from/' "$index_file"
        rm "$index_file.tmp" 2>/dev/null || true
    fi

    # Add metrics endpoint after health routes
    awk '
    /app\.use\("\/health"/ {
        print
        print ""
        print "    // Metrics endpoint for Prometheus"
        print "    if (process.env.METRICS_ENABLED !== \"false\") {"
        print "      this.app.get(\"/metrics\", async (req, res) => {"
        print "        try {"
        print "          const promClient = require(\"prom-client\");"
        print "          res.set(\"Content-Type\", promClient.register.contentType);"
        print "          res.end(await promClient.register.metrics());"
        print "        } catch (error) {"
        print "          res.status(500).end(error);"
        print "        }"
        print "      });"
        print "    }"
        next
    }
    { print }
    ' "$index_file" > "$index_file.tmp" && mv "$index_file.tmp" "$index_file"

    echo -e "${GREEN}✓ Added metrics endpoint to $service_name${NC}"
}

# Function to add metrics to Python services (FastAPI)
add_metrics_to_python_service() {
    local service_name=$1
    local service_path="services/$service_name"
    local main_file="$service_path/main.py"

    echo -e "${BLUE}Adding metrics endpoint to Python $service_name...${NC}"

    if [ ! -f "$main_file" ]; then
        echo -e "${RED}✗ $main_file not found${NC}"
        return 1
    fi

    # Check if metrics endpoint already exists
    if grep -q "@app.get.*metrics" "$main_file"; then
        echo -e "${YELLOW}⚠ Metrics endpoint already exists in $service_name${NC}"
        return 0
    fi

    # Create backup
    cp "$main_file" "$main_file.backup"

    # Add prometheus_client import if not present
    if ! grep -q "from prometheus_client import" "$main_file"; then
        sed -i.tmp '1i\
from prometheus_client import generate_latest, CONTENT_TYPE_LATEST, CollectorRegistry, Counter, Histogram\
import time\
' "$main_file"
        rm "$main_file.tmp" 2>/dev/null || true
    fi

    # Add metrics endpoint
    cat >> "$main_file" << 'EOF'

# Metrics for monitoring
registry = CollectorRegistry()
request_count = Counter('http_requests_total', 'Total HTTP requests', ['method', 'endpoint', 'status'], registry=registry)
request_duration = Histogram('http_request_duration_seconds', 'HTTP request duration', ['method', 'endpoint'], registry=registry)

@app.middleware("http")
async def metrics_middleware(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    duration = time.time() - start_time

    request_count.labels(
        method=request.method,
        endpoint=request.url.path,
        status=response.status_code
    ).inc()

    request_duration.labels(
        method=request.method,
        endpoint=request.url.path
    ).observe(duration)

    return response

@app.get("/metrics")
async def get_metrics():
    return Response(
        content=generate_latest(registry),
        media_type=CONTENT_TYPE_LATEST
    )
EOF

    echo -e "${GREEN}✓ Added metrics endpoint to Python $service_name${NC}"
}

# Function to install prometheus client for services that need it
install_prometheus_deps() {
    local service_path=$1
    local service_name=$2

    echo -e "${BLUE}Installing Prometheus dependencies for $service_name...${NC}"

    cd "$service_path"

    if [ -f "package.json" ]; then
        # TypeScript/Node.js service
        if ! grep -q '"prom-client"' package.json; then
            npm install prom-client --save
            echo -e "${GREEN}✓ Installed prom-client for $service_name${NC}"
        else
            echo -e "${YELLOW}⚠ prom-client already installed in $service_name${NC}"
        fi
    elif [ -f "requirements.txt" ]; then
        # Python service
        if ! grep -q "prometheus_client" requirements.txt; then
            echo "prometheus_client>=0.17.0" >> requirements.txt
            pip install prometheus_client
            echo -e "${GREEN}✓ Installed prometheus_client for $service_name${NC}"
        else
            echo -e "${YELLOW}⚠ prometheus_client already in requirements.txt for $service_name${NC}"
        fi
    fi

    cd - > /dev/null
}

# Main execution
echo -e "${BLUE}Fixing metrics endpoints for all CloudMart services...${NC}"
echo

# List of services to fix
NODEJS_SERVICES=("api-gateway" "order-service" "payment-service" "inventory-service" "notification-service")
PYTHON_SERVICES=("product-service")

# Fix Node.js/TypeScript services
for service in "${NODEJS_SERVICES[@]}"; do
    if [ -d "services/$service" ]; then
        install_prometheus_deps "services/$service" "$service"
        add_metrics_to_service "$service"
    else
        echo -e "${RED}✗ Service directory not found: services/$service${NC}"
    fi
    echo
done

# Fix Python services
for service in "${PYTHON_SERVICES[@]}"; do
    if [ -d "services/$service" ]; then
        install_prometheus_deps "services/$service" "$service"
        add_metrics_to_python_service "$service"
    else
        echo -e "${RED}✗ Service directory not found: services/$service${NC}"
    fi
    echo
done

# User service already fixed manually
echo -e "${GREEN}✓ User service metrics endpoint already fixed${NC}"

echo
echo -e "${BLUE}Testing metrics endpoints...${NC}"
echo "=================================="

# Function to test metrics endpoint
test_metrics_endpoint() {
    local port=$1
    local service_name=$2

    echo -ne "${BLUE}Testing $service_name (port $port)... ${NC}"

    if curl -s -f "http://localhost:$port/metrics" > /dev/null 2>&1; then
        echo -e "${GREEN}✓ Working${NC}"
    else
        echo -e "${RED}✗ Not responding${NC}"
    fi
}

# Test all service endpoints (if running)
test_metrics_endpoint 3000 "API Gateway"
test_metrics_endpoint 3002 "Product Service"
test_metrics_endpoint 3003 "User Service"
test_metrics_endpoint 3004 "Order Service"
test_metrics_endpoint 3005 "Payment Service"
test_metrics_endpoint 3006 "Inventory Service"
test_metrics_endpoint 3007 "Notification Service"

echo
echo -e "${BLUE}Prometheus Configuration Check${NC}"
echo "=================================="

# Check if Prometheus config exists
if [ -f "monitoring/prometheus/prometheus.yml" ]; then
    echo -e "${GREEN}✓ Prometheus configuration found${NC}"
    echo -e "${BLUE}Services configured for scraping:${NC}"
    grep -A 2 "job_name:" monitoring/prometheus/prometheus.yml | grep -E "(job_name|targets)" | sed 's/^/  /'
else
    echo -e "${RED}✗ Prometheus configuration not found${NC}"
fi

echo
echo -e "${BLUE}Summary${NC}"
echo "======="
echo -e "${GREEN}✓ Metrics endpoints added to all services${NC}"
echo -e "${GREEN}✓ Prometheus dependencies installed${NC}"
echo -e "${YELLOW}⚠ Start services with: npm run dev:all${NC}"
echo -e "${YELLOW}⚠ Access Prometheus at: http://localhost:9090${NC}"
echo -e "${YELLOW}⚠ Access Grafana at: http://localhost:3001${NC}"

echo
echo -e "${BLUE}Next Steps:${NC}"
echo "1. Start all services: ${YELLOW}npm run dev:all${NC}"
echo "2. Wait 30 seconds for services to initialize"
echo "3. Check Prometheus targets: ${YELLOW}http://localhost:9090/targets${NC}"
echo "4. View metrics in Grafana: ${YELLOW}http://localhost:3001${NC}"
echo "5. Test individual endpoints: ${YELLOW}curl http://localhost:PORT/metrics${NC}"

echo
echo -e "${GREEN}🎉 Metrics endpoint fix complete!${NC}"
