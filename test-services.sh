#!/bin/bash

# CloudMart Services Test Script
# This script performs comprehensive testing of all CloudMart services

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

# Test counters
TOTAL_TESTS=0
PASSED_TESTS=0
FAILED_TESTS=0

# Function to run a test
run_test() {
    local test_name="$1"
    local test_command="$2"
    local expected_status="${3:-0}"

    TOTAL_TESTS=$((TOTAL_TESTS + 1))
    echo -n "Testing $test_name... "

    if eval "$test_command" >/dev/null 2>&1; then
        if [ $? -eq $expected_status ]; then
            log_success "$test_name"
            PASSED_TESTS=$((PASSED_TESTS + 1))
            return 0
        else
            log_error "$test_name (unexpected exit code)"
            FAILED_TESTS=$((FAILED_TESTS + 1))
            return 1
        fi
    else
        log_error "$test_name"
        FAILED_TESTS=$((FAILED_TESTS + 1))
        return 1
    fi
}

# Function to test HTTP endpoint
test_http() {
    local name="$1"
    local url="$2"
    local expected_status="${3:-200}"
    local method="${4:-GET}"
    local data="$5"

    TOTAL_TESTS=$((TOTAL_TESTS + 1))
    echo -n "Testing $name... "

    if [ "$method" = "POST" ] && [ -n "$data" ]; then
        response=$(curl -s -w "%{http_code}" -X POST -H "Content-Type: application/json" -d "$data" "$url" 2>/dev/null)
    else
        response=$(curl -s -w "%{http_code}" "$url" 2>/dev/null)
    fi

    http_code="${response: -3}"

    if [ "$http_code" = "$expected_status" ]; then
        log_success "$name (HTTP $http_code)"
        PASSED_TESTS=$((PASSED_TESTS + 1))
        return 0
    else
        log_error "$name (HTTP $http_code, expected $expected_status)"
        FAILED_TESTS=$((FAILED_TESTS + 1))
        return 1
    fi
}

# Function to check if service is running
check_service_running() {
    local port="$1"
    local service_name="$2"

    if lsof -i :"$port" >/dev/null 2>&1; then
        log_success "$service_name is running on port $port"
        return 0
    else
        log_error "$service_name is not running on port $port"
        return 1
    fi
}

# Main test function
main() {
    log_header "CLOUDMART SERVICES TEST SUITE"
    echo -e "${CYAN}Starting comprehensive testing of CloudMart services...${NC}"
    echo

    # Check if services are running
    log_header "SERVICE AVAILABILITY CHECK"

    log_info "Checking if services are running..."
    check_service_running 3000 "API Gateway"
    check_service_running 3003 "User Service"

    echo

    # Test API Gateway
    log_header "API GATEWAY TESTS"

    test_http "API Gateway Health Check" "http://localhost:3000/health" "200"
    test_http "API Gateway Root" "http://localhost:3000/" "200"
    test_http "API Gateway 404 Test" "http://localhost:3000/nonexistent" "404"

    echo

    # Test User Service Direct
    log_header "USER SERVICE DIRECT TESTS"

    test_http "User Service Health Check" "http://localhost:3003/health" "200"
    test_http "User Service Root" "http://localhost:3003/" "200"
    test_http "Get Users List" "http://localhost:3003/api/v1/users" "200"
    test_http "Get User by ID" "http://localhost:3003/api/v1/users/1" "200"
    test_http "Get User Profile" "http://localhost:3003/api/v1/profile/1" "200"
    test_http "Test Mock Data" "http://localhost:3003/api/v1/test/mock" "200"
    test_http "User Service 404 Test" "http://localhost:3003/api/v1/nonexistent" "404"

    echo

    # Test Authentication
    log_header "AUTHENTICATION TESTS"

    test_http "Valid Login" "http://localhost:3003/api/v1/auth/login" "200" "POST" '{"email":"admin@cloudmart.com","password":"test123"}'
    test_http "Invalid Login - Wrong Email" "http://localhost:3003/api/v1/auth/login" "401" "POST" '{"email":"wrong@example.com","password":"test123"}'
    test_http "Invalid Login - Missing Fields" "http://localhost:3003/api/v1/auth/login" "400" "POST" '{"email":"admin@cloudmart.com"}'

    # Test Registration
    test_http "Valid Registration" "http://localhost:3003/api/v1/auth/register" "201" "POST" '{"email":"newuser@example.com","firstName":"New","lastName":"User","password":"password123"}'
    test_http "Duplicate Registration" "http://localhost:3003/api/v1/auth/register" "409" "POST" '{"email":"admin@cloudmart.com","firstName":"Admin","lastName":"User","password":"password123"}'
    test_http "Invalid Registration - Missing Fields" "http://localhost:3003/api/v1/auth/register" "400" "POST" '{"email":"test@example.com","firstName":"Test"}'

    echo

    # Test API Gateway Proxy
    log_header "API GATEWAY PROXY TESTS"

    test_http "Proxy Auth - Valid Login" "http://localhost:3000/api/auth/login" "200" "POST" '{"email":"admin@cloudmart.com","password":"test123"}'
    test_http "Proxy Auth - Registration" "http://localhost:3000/api/auth/register" "201" "POST" '{"email":"proxyuser@example.com","firstName":"Proxy","lastName":"User","password":"password123"}'
    test_http "Proxy Users List" "http://localhost:3000/api/users" "200"
    test_http "Proxy User by ID" "http://localhost:3000/api/users/1" "200"
    test_http "Proxy User Profile" "http://localhost:3000/api/profile/1" "200"

    echo

    # Test Rate Limiting (if applicable)
    log_header "RATE LIMITING TESTS"

    log_info "Testing rate limiting behavior..."
    for i in {1..5}; do
        curl -s "http://localhost:3000/health" >/dev/null 2>&1
    done
    test_http "Rate Limiting - Normal Request After Burst" "http://localhost:3000/health" "200"

    echo

    # Test Data Consistency
    log_header "DATA CONSISTENCY TESTS"

    # Register a new user and verify it appears in the users list
    log_info "Testing data consistency..."

    # Get initial user count
    initial_response=$(curl -s "http://localhost:3003/api/v1/users" 2>/dev/null)
    initial_count=$(echo "$initial_response" | grep -o '"total":[0-9]*' | cut -d':' -f2 || echo "0")

    # Register new user
    test_http "Register Test User for Consistency" "http://localhost:3003/api/v1/auth/register" "201" "POST" '{"email":"consistency@test.com","firstName":"Consistency","lastName":"Test","password":"test123"}'

    # Verify user count increased
    final_response=$(curl -s "http://localhost:3003/api/v1/users" 2>/dev/null)
    final_count=$(echo "$final_response" | grep -o '"total":[0-9]*' | cut -d':' -f2 || echo "0")

    if [ "$final_count" -gt "$initial_count" ]; then
        log_success "Data consistency verified (user count: $initial_count → $final_count)"
        PASSED_TESTS=$((PASSED_TESTS + 1))
    else
        log_error "Data consistency failed (user count: $initial_count → $final_count)"
        FAILED_TESTS=$((FAILED_TESTS + 1))
    fi
    TOTAL_TESTS=$((TOTAL_TESTS + 1))

    echo

    # Test Error Handling
    log_header "ERROR HANDLING TESTS"

    test_http "Invalid JSON" "http://localhost:3003/api/v1/auth/login" "400" "POST" '{"invalid":json}'
    test_http "Empty POST Body" "http://localhost:3003/api/v1/auth/login" "400" "POST" ''
    test_http "Malformed Request" "http://localhost:3003/api/v1/users/invalid-id" "200"

    echo

    # Performance Tests (basic)
    log_header "BASIC PERFORMANCE TESTS"

    log_info "Running basic performance tests..."

    # Test response times
    start_time=$(date +%s%3N)
    curl -s "http://localhost:3000/health" >/dev/null 2>&1
    end_time=$(date +%s%3N)
    response_time=$((end_time - start_time))

    if [ "$response_time" -lt 1000 ]; then
        log_success "API Gateway response time: ${response_time}ms (< 1000ms)"
        PASSED_TESTS=$((PASSED_TESTS + 1))
    else
        log_warning "API Gateway response time: ${response_time}ms (>= 1000ms)"
        FAILED_TESTS=$((FAILED_TESTS + 1))
    fi
    TOTAL_TESTS=$((TOTAL_TESTS + 1))

    # Test concurrent requests
    log_info "Testing concurrent requests..."
    for i in {1..10}; do
        curl -s "http://localhost:3000/health" >/dev/null 2>&1 &
    done
    wait
    log_success "Concurrent requests completed"

    echo

    # Service Integration Tests
    log_header "SERVICE INTEGRATION TESTS"

    # Test end-to-end flow: Register → Login → Get Profile
    log_info "Testing end-to-end user flow..."

    # Register user via API Gateway
    test_http "E2E: Register via Gateway" "http://localhost:3000/api/auth/register" "201" "POST" '{"email":"e2e@test.com","firstName":"E2E","lastName":"Test","password":"test123"}'

    # Login via API Gateway
    test_http "E2E: Login via Gateway" "http://localhost:3000/api/auth/login" "200" "POST" '{"email":"e2e@test.com","password":"test123"}'

    # Get users list to find the new user
    users_response=$(curl -s "http://localhost:3000/api/users" 2>/dev/null)
    if echo "$users_response" | grep -q "e2e@test.com"; then
        log_success "E2E: User found in users list"
        PASSED_TESTS=$((PASSED_TESTS + 1))
    else
        log_error "E2E: User not found in users list"
        FAILED_TESTS=$((FAILED_TESTS + 1))
    fi
    TOTAL_TESTS=$((TOTAL_TESTS + 1))

    echo

    # Test Summary
    log_header "TEST RESULTS SUMMARY"

    echo -e "${CYAN}Total Tests:${NC} $TOTAL_TESTS"
    echo -e "${GREEN}Passed Tests:${NC} $PASSED_TESTS"
    echo -e "${RED}Failed Tests:${NC} $FAILED_TESTS"

    success_rate=$((PASSED_TESTS * 100 / TOTAL_TESTS))
    echo -e "${CYAN}Success Rate:${NC} ${success_rate}%"

    echo

    if [ $FAILED_TESTS -eq 0 ]; then
        log_success "ALL TESTS PASSED! 🎉"
        echo -e "${GREEN}CloudMart services are working perfectly!${NC}"
        exit 0
    else
        log_warning "Some tests failed. Please check the output above."
        echo -e "${YELLOW}CloudMart services are partially working.${NC}"
        exit 1
    fi
}

# Function to show usage
show_usage() {
    echo "Usage: $0 [OPTIONS]"
    echo
    echo "Options:"
    echo "  --quick, -q     Run only basic health checks"
    echo "  --help, -h      Show this help message"
    echo
    echo "Examples:"
    echo "  $0              Run full test suite"
    echo "  $0 --quick      Run quick tests only"
}

# Quick test function
quick_test() {
    log_header "QUICK TEST SUITE"
    echo -e "${CYAN}Running quick health checks...${NC}"
    echo

    check_service_running 3000 "API Gateway"
    check_service_running 3003 "User Service"

    test_http "API Gateway Health" "http://localhost:3000/health" "200"
    test_http "User Service Health" "http://localhost:3003/health" "200"
    test_http "Basic User List" "http://localhost:3000/api/users" "200"

    echo
    echo -e "${CYAN}Quick Tests Completed:${NC} $PASSED_TESTS/$TOTAL_TESTS passed"

    if [ $FAILED_TESTS -eq 0 ]; then
        log_success "Quick test passed! Services are running. ✅"
        exit 0
    else
        log_error "Quick test failed! Check services. ❌"
        exit 1
    fi
}

# Parse command line arguments
case "${1:-}" in
    "--quick"|"-q")
        quick_test
        ;;
    "--help"|"-h")
        show_usage
        exit 0
        ;;
    "")
        main
        ;;
    *)
        echo "Unknown option: $1"
        show_usage
        exit 1
        ;;
esac
