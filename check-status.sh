#!/bin/bash

# CloudMart Status Checker Script
# This script checks the status of all CloudMart services and infrastructure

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
    echo -e "${GREEN}[✓]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[⚠]${NC} $1"
}

log_error() {
    echo -e "${RED}[✗]${NC} $1"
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

# Function to check if a port is open
check_port() {
    local port=$1
    local service_name=$2

    if nc -z localhost "$port" 2>/dev/null; then
        log_success "$service_name is running on port $port"
        return 0
    else
        log_error "$service_name is not running on port $port"
        return 1
    fi
}

# Function to check HTTP endpoint
check_http() {
    local url=$1
    local service_name=$2
    local timeout=${3:-5}

    if curl -s --max-time "$timeout" "$url" >/dev/null 2>&1; then
        log_success "$service_name is responding at $url"
        return 0
    else
        log_error "$service_name is not responding at $url"
        return 1
    fi
}

# Function to check Docker container
check_docker_container() {
    local container_name=$1
    local service_name=$2

    if docker ps --format "table {{.Names}}\t{{.Status}}" | grep -q "$container_name.*Up"; then
        local status=$(docker ps --format "{{.Status}}" --filter "name=$container_name")
        log_success "$service_name container is running ($status)"
        return 0
    elif docker ps -a --format "table {{.Names}}\t{{.Status}}" | grep -q "$container_name"; then
        local status=$(docker ps -a --format "{{.Status}}" --filter "name=$container_name")
        log_warning "$service_name container exists but is not running ($status)"
        return 1
    else
        log_error "$service_name container not found"
        return 1
    fi
}

# Function to get Docker container health
get_container_health() {
    local container_name=$1
    local health=$(docker inspect --format='{{.State.Health.Status}}' "$container_name" 2>/dev/null || echo "no-health-check")

    case $health in
        "healthy")
            echo -e "${GREEN}healthy${NC}"
            ;;
        "unhealthy")
            echo -e "${RED}unhealthy${NC}"
            ;;
        "starting")
            echo -e "${YELLOW}starting${NC}"
            ;;
        "no-health-check")
            echo -e "${CYAN}no health check${NC}"
            ;;
        *)
            echo -e "${YELLOW}unknown${NC}"
            ;;
    esac
}

# Function to check Node.js processes
check_node_processes() {
    log_header "NODE.JS PROCESSES"

    local processes=$(pgrep -f "node\|nodemon\|ts-node" 2>/dev/null || true)

    if [ -z "$processes" ]; then
        log_warning "No Node.js processes found"
        return 1
    fi

    echo -e "${CYAN}Active Node.js processes:${NC}"
    ps -p $processes -o pid,ppid,cmd --no-headers | while read line; do
        echo "  $line"
    done

    # Check specific service processes
    if pgrep -f "api-gateway.*ts-node" >/dev/null 2>&1; then
        log_success "API Gateway process is running"
    else
        log_error "API Gateway process not found"
    fi

    if pgrep -f "user-service.*ts-node" >/dev/null 2>&1; then
        log_success "User Service process is running"
    else
        log_error "User Service process not found"
    fi
}

# Function to check infrastructure services
check_infrastructure() {
    log_header "INFRASTRUCTURE SERVICES"

    # Check if Docker is running
    if ! command_exists docker; then
        log_error "Docker is not installed"
        return 1
    fi

    if ! docker info >/dev/null 2>&1; then
        log_error "Docker daemon is not running"
        return 1
    fi

    log_success "Docker daemon is running"

    # Check individual infrastructure services
    declare -A infra_services=(
        ["cloudmart-postgres"]="PostgreSQL"
        ["cloudmart-redis"]="Redis"
        ["cloudmart-rabbitmq"]="RabbitMQ"
        ["cloudmart-prometheus"]="Prometheus"
        ["cloudmart-grafana"]="Grafana"
        ["cloudmart-jaeger"]="Jaeger"
        ["cloudmart-elasticsearch"]="Elasticsearch"
        ["cloudmart-kibana"]="Kibana"
    )

    echo
    echo -e "${CYAN}Infrastructure container status:${NC}"
    for container in "${!infra_services[@]}"; do
        service_name="${infra_services[$container]}"
        if check_docker_container "$container" "$service_name"; then
            health=$(get_container_health "$container")
            echo "    Health: $health"
        fi
    done
}

# Function to check microservices
check_microservices() {
    log_header "MICROSERVICES"

    # API Gateway
    echo -e "${CYAN}API Gateway:${NC}"
    check_port 3000 "API Gateway"
    check_http "http://localhost:3000/health" "API Gateway Health Check"
    check_http "http://localhost:3000" "API Gateway Root"

    echo
    echo -e "${CYAN}User Service:${NC}"
    check_port 3003 "User Service"
    check_http "http://localhost:3003/health" "User Service Health Check"
    check_http "http://localhost:3003" "User Service Root"
}

# Function to check database connectivity
check_databases() {
    log_header "DATABASE CONNECTIVITY"

    # PostgreSQL
    echo -e "${CYAN}PostgreSQL:${NC}"
    if command_exists psql; then
        if PGPASSWORD=postgres psql -h localhost -U postgres -d postgres -c "SELECT 1;" >/dev/null 2>&1; then
            log_success "PostgreSQL connection successful"

            # Check specific databases
            local databases=("users" "products" "orders" "payments" "inventory" "notifications")
            for db in "${databases[@]}"; do
                if PGPASSWORD=postgres psql -h localhost -U postgres -d "$db" -c "SELECT 1;" >/dev/null 2>&1; then
                    log_success "Database '$db' is accessible"
                else
                    log_warning "Database '$db' is not accessible"
                fi
            done
        else
            log_error "PostgreSQL connection failed"
        fi
    else
        log_warning "psql not installed, skipping PostgreSQL connectivity test"
    fi

    # Redis
    echo
    echo -e "${CYAN}Redis:${NC}"
    if command_exists redis-cli; then
        if redis-cli --no-auth-warning -a redis123 ping >/dev/null 2>&1; then
            log_success "Redis connection successful"
        else
            log_error "Redis connection failed"
        fi
    else
        log_warning "redis-cli not installed, skipping Redis connectivity test"
    fi
}

# Function to check monitoring services
check_monitoring() {
    log_header "MONITORING SERVICES"

    # Prometheus
    echo -e "${CYAN}Prometheus:${NC}"
    check_port 9090 "Prometheus"
    check_http "http://localhost:9090/-/ready" "Prometheus Ready Check"

    # Grafana
    echo
    echo -e "${CYAN}Grafana:${NC}"
    check_port 3001 "Grafana"
    check_http "http://localhost:3001/api/health" "Grafana Health Check"

    # Jaeger
    echo
    echo -e "${CYAN}Jaeger:${NC}"
    check_port 16686 "Jaeger UI"
    check_http "http://localhost:16686" "Jaeger UI"

    # Elasticsearch
    echo
    echo -e "${CYAN}Elasticsearch:${NC}"
    check_port 9200 "Elasticsearch"
    check_http "http://localhost:9200/_cluster/health" "Elasticsearch Cluster Health"

    # Kibana
    echo
    echo -e "${CYAN}Kibana:${NC}"
    check_port 5601 "Kibana"
    check_http "http://localhost:5601/api/status" "Kibana Status"
}

# Function to show resource usage
show_resource_usage() {
    log_header "RESOURCE USAGE"

    echo -e "${CYAN}Docker container resource usage:${NC}"
    docker stats --no-stream --format "table {{.Container}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.NetIO}}" | head -20

    echo
    echo -e "${CYAN}System resource usage:${NC}"
    echo "Memory: $(free -h | awk '/^Mem/ {print $3 "/" $2}' 2>/dev/null || echo 'N/A')"
    echo "Disk: $(df -h . | awk 'NR==2 {print $3 "/" $2 " (" $5 " used)"}' 2>/dev/null || echo 'N/A')"
    if command_exists uptime; then
        echo "Load: $(uptime | awk '{print $10, $11, $12}')"
    fi
}

# Function to show service endpoints
show_endpoints() {
    log_header "SERVICE ENDPOINTS"

    echo -e "${CYAN}Infrastructure Services:${NC}"
    echo "  PostgreSQL:       localhost:5432 (postgres/postgres)"
    echo "  Redis:            localhost:6379 (password: redis123)"
    echo "  RabbitMQ:         localhost:15672 (admin/admin123)"
    echo "  Prometheus:       http://localhost:9090"
    echo "  Grafana:          http://localhost:3001 (admin/admin123)"
    echo "  Jaeger:           http://localhost:16686"
    echo "  Elasticsearch:    http://localhost:9200"
    echo "  Kibana:           http://localhost:5601"

    echo
    echo -e "${CYAN}Microservices:${NC}"
    echo "  API Gateway:      http://localhost:3000"
    echo "  User Service:     http://localhost:3003"

    echo
    echo -e "${CYAN}Development Tools:${NC}"
    echo "  pgAdmin:          http://localhost:5050 (admin@cloudmart.local/admin123)"
    echo "  Redis Commander:  http://localhost:8081 (admin/admin123)"
    echo "  Prisma Studio:    Run 'npm run db:studio'"
}

# Function to run quick health checks
quick_check() {
    local all_good=true

    # Check critical services
    if ! check_port 3000 "API Gateway" >/dev/null 2>&1; then
        all_good=false
    fi

    if ! check_port 5432 "PostgreSQL" >/dev/null 2>&1; then
        all_good=false
    fi

    if ! check_port 6379 "Redis" >/dev/null 2>&1; then
        all_good=false
    fi

    if [ "$all_good" = true ]; then
        echo -e "${GREEN}✅ Core services are running${NC}"
        return 0
    else
        echo -e "${RED}❌ Some core services are not running${NC}"
        return 1
    fi
}

# Main function
main() {
    echo -e "${PURPLE}CloudMart Status Checker${NC}"
    echo -e "${PURPLE}========================${NC}"
    echo

    # Parse command line arguments
    case "${1:-}" in
        "quick"|"-q"|"--quick")
            quick_check
            ;;
        "infra"|"-i"|"--infrastructure")
            check_infrastructure
            ;;
        "services"|"-s"|"--services")
            check_microservices
            ;;
        "db"|"--database")
            check_databases
            ;;
        "monitoring"|"-m"|"--monitoring")
            check_monitoring
            ;;
        "resources"|"-r"|"--resources")
            show_resource_usage
            ;;
        "endpoints"|"-e"|"--endpoints")
            show_endpoints
            ;;
        "help"|"-h"|"--help")
            echo "Usage: $0 [OPTION]"
            echo
            echo "Options:"
            echo "  quick, -q, --quick          Quick check of core services"
            echo "  infra, -i, --infrastructure Check infrastructure services"
            echo "  services, -s, --services    Check microservices"
            echo "  db, --database              Check database connectivity"
            echo "  monitoring, -m, --monitoring Check monitoring services"
            echo "  resources, -r, --resources  Show resource usage"
            echo "  endpoints, -e, --endpoints  Show service endpoints"
            echo "  help, -h, --help           Show this help message"
            echo
            echo "With no arguments, performs a comprehensive status check."
            ;;
        *)
            # Full status check
            check_infrastructure
            echo
            check_microservices
            echo
            check_node_processes
            echo
            check_databases
            echo
            check_monitoring
            echo
            show_endpoints
            echo
            show_resource_usage
            ;;
    esac
}

# Run main function
main "$@"
