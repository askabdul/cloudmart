#!/bin/bash

# CloudMart Health Check Script
# This script checks the health of all CloudMart microservices and infrastructure

set -e  # Exit on any error

echo "🏥 CloudMart Health Check"
echo "========================"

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
    echo -e "${GREEN}[✓]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[⚠]${NC} $1"
}

print_error() {
    echo -e "${RED}[✗]${NC} $1"
}

# Service endpoints - using simple arrays instead of associative arrays
SERVICE_NAMES=("API_Gateway" "User_Service" "Product_Service" "Order_Service" "Payment_Service" "Inventory_Service" "Notification_Service")
SERVICE_URLS=("http://localhost:3000/health" "http://localhost:3001/health" "http://localhost:3002/health" "http://localhost:3003/health" "http://localhost:3004/health" "http://localhost:3005/health" "http://localhost:3007/health")
SERVICE_DISPLAY_NAMES=("API Gateway" "User Service" "Product Service" "Order Service" "Payment Service" "Inventory Service" "Notification Service")

# Infrastructure services
INFRA_NAMES=("PostgreSQL" "Redis" "RabbitMQ")
INFRA_HOSTS=("localhost" "localhost" "localhost")
INFRA_PORTS=("5432" "6379" "5672")

# Counters
HEALTHY_SERVICES=0
TOTAL_SERVICES=${#SERVICE_NAMES[@]}
HEALTHY_INFRA=0
TOTAL_INFRA=${#INFRA_NAMES[@]}

# Check if a URL is accessible
check_url() {
    local url=$1
    local timeout=${2:-5}

    if curl -s --max-time "$timeout" "$url" &>/dev/null; then
        return 0
    else
        return 1
    fi
}

# Check if a port is open
check_port() {
    local host=$1
    local port=$2
    local timeout=${3:-3}

    if timeout "$timeout" bash -c "</dev/tcp/$host/$port" &>/dev/null 2>&1; then
        return 0
    else
        return 1
    fi
}

# Check PostgreSQL specifically
check_postgres() {
    if command -v docker &> /dev/null; then
        if docker compose ps postgres 2>/dev/null | grep -q "Up"; then
            if docker compose exec -T postgres pg_isready -U postgres &>/dev/null; then
                return 0
            fi
        fi
    fi
    # Fallback to port check
    if check_port "localhost" "5432" 3; then
        return 0
    fi
    return 1
}

# Check Redis specifically
check_redis() {
    if command -v docker &> /dev/null; then
        if docker compose ps redis 2>/dev/null | grep -q "Up"; then
            if docker compose exec -T redis redis-cli ping 2>/dev/null | grep -q "PONG"; then
                return 0
            fi
        fi
    fi
    # Fallback to port check
    if check_port "localhost" "6379" 3; then
        return 0
    fi
    return 1
}

# Check RabbitMQ specifically
check_rabbitmq() {
    if command -v docker &> /dev/null; then
        if docker compose ps rabbitmq 2>/dev/null | grep -q "Up"; then
            if docker compose exec -T rabbitmq rabbitmqctl status &>/dev/null; then
                return 0
            fi
        fi
    fi
    # Fallback to port check
    if check_port "localhost" "5672" 3; then
        return 0
    fi
    return 1
}

# Get service response time
get_response_time() {
    local url=$1
    local time=$(curl -s -o /dev/null -w "%{time_total}" --max-time 5 "$url" 2>/dev/null || echo "timeout")
    echo "$time"
}

# Get service version/status info
get_service_info() {
    local url=$1
    local info=$(curl -s --max-time 3 "$url" 2>/dev/null | grep -o '"status":"[^"]*"' | cut -d'"' -f4 2>/dev/null || echo "unknown")
    if [[ "$info" == "" ]]; then
        info="unknown"
    fi
    echo "$info"
}

# Check all microservices
check_services() {
    echo ""
    print_status "Checking microservices health..."
    echo "=================================="

    for i in "${!SERVICE_NAMES[@]}"; do
        local service_name="${SERVICE_DISPLAY_NAMES[$i]}"
        local url="${SERVICE_URLS[$i]}"

        printf "%-20s " "$service_name:"

        if check_url "$url" 5; then
            local response_time=$(get_response_time "$url")
            local info=$(get_service_info "$url")

            if [[ "$response_time" != "timeout" ]]; then
                printf "${GREEN}HEALTHY${NC} (${response_time}s)"
                if [[ "$info" != "unknown" && "$info" != "null" && "$info" != "" ]]; then
                    printf " - $info"
                fi
                echo ""
                ((HEALTHY_SERVICES++))
            else
                print_error "SLOW RESPONSE"
            fi
        else
            print_error "UNHEALTHY"
        fi
    done
}

# Check infrastructure services
check_infrastructure() {
    echo ""
    print_status "Checking infrastructure health..."
    echo "================================="

    # Check PostgreSQL
    printf "%-20s " "PostgreSQL:"
    if check_postgres; then
        print_success "HEALTHY"
        ((HEALTHY_INFRA++))
    else
        print_error "UNHEALTHY"
    fi

    # Check Redis
    printf "%-20s " "Redis:"
    if check_redis; then
        print_success "HEALTHY"
        ((HEALTHY_INFRA++))
    else
        print_error "UNHEALTHY"
    fi

    # Check RabbitMQ
    printf "%-20s " "RabbitMQ:"
    if check_rabbitmq; then
        print_success "HEALTHY"
        ((HEALTHY_INFRA++))
    else
        print_error "UNHEALTHY"
    fi
}

# Check Docker containers
check_docker_containers() {
    echo ""
    print_status "Checking Docker containers..."
    echo "============================="

    if ! command -v docker &> /dev/null; then
        print_warning "docker not found, skipping container check"
        return
    fi

    if ! docker info &>/dev/null; then
        print_error "Docker daemon not running"
        return
    fi

    local containers=$(docker compose ps --format "table {{.Service}}\t{{.State}}" 2>/dev/null || echo "")

    if [[ -z "$containers" ]]; then
        print_warning "No Docker containers found or compose.yml missing"
        return
    fi

    echo "$containers" | tail -n +2 | while IFS=$'\t' read -r service state; do
        printf "%-20s " "$service:"
        if [[ "$state" == "Up" ]]; then
            print_success "$state"
        else
            print_error "$state"
        fi
    done
}

# Check system resources
check_system_resources() {
    echo ""
    print_status "Checking system resources..."
    echo "============================"

    # Check disk space
    local disk_usage=$(df / | awk 'NR==2 {print $5}' | sed 's/%//')
    printf "%-20s " "Disk Usage:"
    if [[ "$disk_usage" -lt 80 ]]; then
        print_success "${disk_usage}% used"
    elif [[ "$disk_usage" -lt 90 ]]; then
        print_warning "${disk_usage}% used"
    else
        print_error "${disk_usage}% used (LOW SPACE)"
    fi

    # Check memory usage
    if command -v free &> /dev/null; then
        local mem_usage=$(free | awk 'NR==2{printf "%.0f", $3*100/$2}')
        printf "%-20s " "Memory Usage:"
        if [[ "$mem_usage" -lt 80 ]]; then
            print_success "${mem_usage}% used"
        elif [[ "$mem_usage" -lt 90 ]]; then
            print_warning "${mem_usage}% used"
        else
            print_error "${mem_usage}% used (HIGH USAGE)"
        fi
    elif command -v vm_stat &> /dev/null; then
        # macOS memory check
        printf "%-20s " "Memory Usage:"
        print_success "Available (macOS)"
    fi

    # Check load average
    if command -v uptime &> /dev/null; then
        local load_avg=$(uptime | awk -F'load average:' '{print $2}' | awk '{print $1}' | sed 's/,//')
        printf "%-20s " "Load Average:"
        print_success "$load_avg"
    fi
}

# Check network connectivity
check_network() {
    echo ""
    print_status "Checking network connectivity..."
    echo "==============================="

    # Check localhost connectivity
    printf "%-20s " "Localhost:"
    if ping -c 1 127.0.0.1 &>/dev/null; then
        print_success "REACHABLE"
    else
        print_error "UNREACHABLE"
    fi

    # Check internet connectivity (optional)
    printf "%-20s " "Internet:"
    if ping -c 1 8.8.8.8 &>/dev/null 2>&1; then
        print_success "CONNECTED"
    else
        print_warning "NO INTERNET (optional for local development)"
    fi
}

# Check service dependencies
check_dependencies() {
    echo ""
    print_status "Checking service dependencies..."
    echo "==============================="

    # Check Node.js
    printf "%-20s " "Node.js:"
    if command -v node &> /dev/null; then
        local node_version=$(node --version)
        print_success "$node_version"
    else
        print_error "NOT FOUND"
    fi

    # Check npm
    printf "%-20s " "npm:"
    if command -v npm &> /dev/null; then
        local npm_version=$(npm --version)
        print_success "v$npm_version"
    else
        print_error "NOT FOUND"
    fi

    # Check Docker
    printf "%-20s " "Docker:"
    if command -v docker &> /dev/null; then
        local docker_version=$(docker --version | awk '{print $3}' | sed 's/,//')
        print_success "$docker_version"
    else
        print_error "NOT FOUND"
    fi
}

# Display summary
display_summary() {
    echo ""
    echo "=========================================="
    print_status "Health Check Summary"
    echo "=========================================="

    # Services summary
    if [[ "$HEALTHY_SERVICES" -eq "$TOTAL_SERVICES" ]]; then
        print_success "Microservices: $HEALTHY_SERVICES/$TOTAL_SERVICES healthy"
    else
        print_warning "Microservices: $HEALTHY_SERVICES/$TOTAL_SERVICES healthy"
    fi

    # Infrastructure summary
    if [[ "$HEALTHY_INFRA" -eq "$TOTAL_INFRA" ]]; then
        print_success "Infrastructure: $HEALTHY_INFRA/$TOTAL_INFRA healthy"
    else
        print_warning "Infrastructure: $HEALTHY_INFRA/$TOTAL_INFRA healthy"
    fi

    # Overall status
    local total_healthy=$((HEALTHY_SERVICES + HEALTHY_INFRA))
    local total_services=$((TOTAL_SERVICES + TOTAL_INFRA))

    echo ""
    if [[ "$total_healthy" -eq "$total_services" ]]; then
        print_success "🎉 All systems operational!"
        echo "   Your CloudMart platform is running smoothly."
    elif [[ "$total_healthy" -gt $((total_services / 2)) ]]; then
        print_warning "⚠️  Some issues detected"
        echo "   Most services are running, but some attention needed."
    else
        print_error "🚨 Major issues detected"
        echo "   Multiple services are down. Check the logs and restart services."
    fi

    echo ""
    print_status "Quick actions:"
    echo "• Start infrastructure: npm run infrastructure:up"
    echo "• Start all services:   npm run dev:all"
    echo "• View service logs:    npm run logs:all"
    echo "• Restart services:     npm run restart:all"
}

# Detailed mode function
run_detailed_check() {
    check_dependencies
    check_system_resources
    check_network
    check_docker_containers
    check_infrastructure
    check_services
}

# Quick mode function
run_quick_check() {
    check_infrastructure
    check_services
}

# Main function
main() {
    local mode="quick"

    # Parse command line arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --detailed|-d)
                mode="detailed"
                shift
                ;;
            --quick|-q)
                mode="quick"
                shift
                ;;
            --help|-h)
                echo "CloudMart Health Check Script"
                echo ""
                echo "Usage: $0 [options]"
                echo ""
                echo "Options:"
                echo "  -q, --quick      Quick health check (default)"
                echo "  -d, --detailed   Detailed health check with system info"
                echo "  -h, --help       Show this help message"
                echo ""
                echo "This script checks the health of:"
                echo "• All CloudMart microservices"
                echo "• Infrastructure services (PostgreSQL, Redis, RabbitMQ)"
                echo "• Docker containers"
                echo "• System resources (detailed mode)"
                echo ""
                exit 0
                ;;
            *)
                print_error "Unknown option: $1"
                exit 1
                ;;
        esac
    done

    # Change to project root directory
    cd "$(dirname "$0")/.."

    # Run appropriate check mode
    case "$mode" in
        "detailed")
            print_status "Running detailed health check..."
            run_detailed_check
            ;;
        "quick")
            print_status "Running quick health check..."
            run_quick_check
            ;;
    esac

    # Display summary
    display_summary

    # Exit with appropriate code
    local total_healthy=$((HEALTHY_SERVICES + HEALTHY_INFRA))
    local total_services=$((TOTAL_SERVICES + TOTAL_INFRA))

    if [[ "$total_healthy" -eq "$total_services" ]]; then
        exit 0  # All healthy
    elif [[ "$total_healthy" -gt $((total_services / 2)) ]]; then
        exit 1  # Some issues
    else
        exit 2  # Major issues
    fi
}

# Handle script interruption
trap 'print_error "Health check interrupted"; exit 1' INT TERM

# Run main function
main "$@"
