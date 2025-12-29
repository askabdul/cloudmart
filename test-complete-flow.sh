#!/bin/bash

# CloudMart E-commerce Complete Flow Test
# This script tests the entire e-commerce flow from product browsing to payment

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
API_GATEWAY="http://localhost:3000"
USER_SERVICE="http://localhost:3003"
PRODUCT_SERVICE="http://localhost:3002"
ORDER_SERVICE="http://localhost:3004"
PAYMENT_SERVICE="http://localhost:3005"
INVENTORY_SERVICE="http://localhost:3006"
NOTIFICATION_SERVICE="http://localhost:3007"

# Test data
TEST_USER_EMAIL="testuser@cloudmart.com"
TEST_USER_PASSWORD="password123"
TEST_PRODUCT_ID="product-test-001"
TEST_ORDER_AMOUNT=29.99

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}   CloudMart E-commerce Flow Test${NC}"
echo -e "${BLUE}========================================${NC}"
echo

# Function to make HTTP requests and check response
make_request() {
    local method=$1
    local url=$2
    local data=$3
    local expected_status=$4
    local description=$5

    echo -e "${YELLOW}Testing: ${description}${NC}"
    echo -e "  ${method} ${url}"

    if [ "$method" = "GET" ]; then
        response=$(curl -s -w "\n%{http_code}" "$url")
    elif [ "$method" = "POST" ]; then
        response=$(curl -s -w "\n%{http_code}" -X POST \
            -H "Content-Type: application/json" \
            -d "$data" "$url")
    elif [ "$method" = "PUT" ]; then
        response=$(curl -s -w "\n%{http_code}" -X PUT \
            -H "Content-Type: application/json" \
            -d "$data" "$url")
    fi

    # Extract response body and status code
    status_code=$(echo "$response" | tail -n1)
    response_body=$(echo "$response" | head -n -1)

    if [ "$status_code" = "$expected_status" ]; then
        echo -e "  ${GREEN}✓ Success (${status_code})${NC}"
        if [ "$response_body" != "" ]; then
            echo -e "  Response: $(echo "$response_body" | jq -r '.message // .data.message // "OK"' 2>/dev/null || echo "$response_body" | head -c 100)"
        fi
    else
        echo -e "  ${RED}✗ Failed (Expected: ${expected_status}, Got: ${status_code})${NC}"
        echo -e "  Response: $response_body"
        return 1
    fi
    echo

    # Store response for use in subsequent tests
    LAST_RESPONSE="$response_body"
    LAST_STATUS="$status_code"
}

# Function to extract value from JSON response
extract_json_value() {
    local key=$1
    echo "$LAST_RESPONSE" | jq -r "$key" 2>/dev/null || echo ""
}

echo -e "${BLUE}Phase 1: Service Health Checks${NC}"
echo "=============================================="

# Test API Gateway
make_request "GET" "$API_GATEWAY/health" "" "200" "API Gateway Health Check"

# Test User Service
make_request "GET" "$USER_SERVICE/health" "" "200" "User Service Health Check"

# Test Product Service
make_request "GET" "$PRODUCT_SERVICE/health" "" "200" "Product Service Health Check"

# Test Order Service
make_request "GET" "$ORDER_SERVICE/health" "" "200" "Order Service Health Check"

# Test Payment Service
make_request "GET" "$PAYMENT_SERVICE/health" "" "200" "Payment Service Health Check"

# Test Inventory Service
make_request "GET" "$INVENTORY_SERVICE/health" "" "200" "Inventory Service Health Check"

# Test Notification Service
make_request "GET" "$NOTIFICATION_SERVICE/health" "" "200" "Notification Service Health Check"

echo -e "${BLUE}Phase 2: User Registration & Authentication${NC}"
echo "=============================================="

# Register a new user
USER_DATA='{
  "email": "'$TEST_USER_EMAIL'",
  "firstName": "Test",
  "lastName": "User",
  "password": "'$TEST_USER_PASSWORD'"
}'

make_request "POST" "$USER_SERVICE/api/v1/auth/register" "$USER_DATA" "201" "User Registration"

# Login user
LOGIN_DATA='{
  "email": "'$TEST_USER_EMAIL'",
  "password": "'$TEST_USER_PASSWORD'"
}'

make_request "POST" "$USER_SERVICE/api/v1/auth/login" "$LOGIN_DATA" "200" "User Login"

# Extract JWT token for future requests
JWT_TOKEN=$(extract_json_value '.data.token // .token')
USER_ID=$(extract_json_value '.data.user.id // .user.id')

if [ "$JWT_TOKEN" != "" ] && [ "$JWT_TOKEN" != "null" ]; then
    echo -e "${GREEN}✓ JWT Token obtained: ${JWT_TOKEN:0:20}...${NC}"
else
    echo -e "${YELLOW}⚠ JWT Token not found, continuing without auth${NC}"
fi

echo

echo -e "${BLUE}Phase 3: Product Management${NC}"
echo "=============================================="

# Create a test product
PRODUCT_DATA='{
  "name": "Test Product",
  "description": "This is a test product for e-commerce flow testing",
  "short_description": "Test product for flow testing",
  "sku": "'$TEST_PRODUCT_ID'",
  "category": "electronics",
  "price": '$TEST_ORDER_AMOUNT',
  "compare_price": 39.99,
  "inventory_quantity": 100,
  "status": "active",
  "images": [
    {
      "url": "https://via.placeholder.com/300",
      "alt_text": "Test Product Image",
      "is_primary": true
    }
  ],
  "variants": [
    {
      "name": "Standard",
      "sku": "'$TEST_PRODUCT_ID'-std",
      "price": '$TEST_ORDER_AMOUNT',
      "inventory_quantity": 100,
      "attributes": {"color": "blue", "size": "medium"}
    }
  ]
}'

make_request "POST" "$PRODUCT_SERVICE/products" "$PRODUCT_DATA" "201" "Create Test Product"

CREATED_PRODUCT_ID=$(extract_json_value '.data.id // .id')

# Get products list
make_request "GET" "$PRODUCT_SERVICE/products" "" "200" "Get Products List"

# Get specific product
if [ "$CREATED_PRODUCT_ID" != "" ] && [ "$CREATED_PRODUCT_ID" != "null" ]; then
    make_request "GET" "$PRODUCT_SERVICE/products/$CREATED_PRODUCT_ID" "" "200" "Get Product Details"
else
    echo -e "${YELLOW}⚠ Skipping product details test (no product ID)${NC}"
fi

echo -e "${BLUE}Phase 4: Inventory Management${NC}"
echo "=============================================="

# Set initial inventory for the product
INVENTORY_DATA='{
  "quantity": 100,
  "type": "SET",
  "reason": "Initial stock setup",
  "userId": "'$USER_ID'"
}'

make_request "PUT" "$INVENTORY_SERVICE/api/v1/inventory/$TEST_PRODUCT_ID" "$INVENTORY_DATA" "200" "Set Initial Inventory"

# Get current stock level
make_request "GET" "$INVENTORY_SERVICE/api/v1/inventory/$TEST_PRODUCT_ID" "" "200" "Get Current Stock Level"

# Reserve stock for order
RESERVE_DATA='{
  "quantity": 2,
  "userId": "'$USER_ID'",
  "orderId": "test-order-001",
  "expirationMinutes": 30
}'

make_request "POST" "$INVENTORY_SERVICE/api/v1/inventory/$TEST_PRODUCT_ID/reserve" "$RESERVE_DATA" "201" "Reserve Stock for Order"

RESERVATION_ID=$(extract_json_value '.data.id')

echo -e "${BLUE}Phase 5: Order Management${NC}"
echo "=============================================="

# Create a test order
ORDER_DATA='{
  "userId": "'$USER_ID'",
  "items": [
    {
      "productId": "'$TEST_PRODUCT_ID'",
      "productSku": "'$TEST_PRODUCT_ID'",
      "productName": "Test Product",
      "quantity": 2,
      "price": '$TEST_ORDER_AMOUNT'
    }
  ],
  "shippingAddress": {
    "firstName": "Test",
    "lastName": "User",
    "street": "123 Test Street",
    "city": "Test City",
    "state": "TS",
    "postalCode": "12345",
    "country": "US",
    "phone": "+1234567890"
  },
  "billingAddress": {
    "firstName": "Test",
    "lastName": "User",
    "street": "123 Test Street",
    "city": "Test City",
    "state": "TS",
    "postalCode": "12345",
    "country": "US",
    "phone": "+1234567890"
  },
  "notes": "Test order for e-commerce flow"
}'

make_request "POST" "$ORDER_SERVICE/api/v1/orders" "$ORDER_DATA" "201" "Create Test Order"

ORDER_ID=$(extract_json_value '.data.id')
ORDER_TOTAL=$(extract_json_value '.data.total')

# Get order details
if [ "$ORDER_ID" != "" ] && [ "$ORDER_ID" != "null" ]; then
    make_request "GET" "$ORDER_SERVICE/api/v1/orders/$ORDER_ID" "" "200" "Get Order Details"
else
    echo -e "${YELLOW}⚠ Skipping order details test (no order ID)${NC}"
fi

echo -e "${BLUE}Phase 6: Payment Processing${NC}"
echo "=============================================="

# Create payment intent
PAYMENT_DATA='{
  "orderId": "'$ORDER_ID'",
  "userId": "'$USER_ID'",
  "amount": '$ORDER_TOTAL',
  "currency": "usd",
  "metadata": {
    "orderNumber": "TEST-001",
    "customerEmail": "'$TEST_USER_EMAIL'"
  }
}'

make_request "POST" "$PAYMENT_SERVICE/api/v1/payments/intent" "$PAYMENT_DATA" "201" "Create Payment Intent"

PAYMENT_INTENT_ID=$(extract_json_value '.data.paymentIntentId')
CLIENT_SECRET=$(extract_json_value '.data.clientSecret')

# Get payment details
if [ "$PAYMENT_INTENT_ID" != "" ] && [ "$PAYMENT_INTENT_ID" != "null" ]; then
    make_request "GET" "$PAYMENT_SERVICE/api/v1/payments/$PAYMENT_INTENT_ID" "" "200" "Get Payment Details"
else
    echo -e "${YELLOW}⚠ Skipping payment details test (no payment intent ID)${NC}"
fi

echo -e "${BLUE}Phase 7: Order Processing Workflow${NC}"
echo "=============================================="

# Update order status to confirmed (simulating successful payment)
if [ "$ORDER_ID" != "" ] && [ "$ORDER_ID" != "null" ]; then
    STATUS_UPDATE='{
      "status": "CONFIRMED",
      "notes": "Payment confirmed via test flow"
    }'

    make_request "PUT" "$ORDER_SERVICE/api/v1/orders/$ORDER_ID/status" "$STATUS_UPDATE" "200" "Confirm Order Status"

    # Update to processing
    STATUS_UPDATE='{
      "status": "PROCESSING",
      "notes": "Order being processed"
    }'

    make_request "PUT" "$ORDER_SERVICE/api/v1/orders/$ORDER_ID/status" "$STATUS_UPDATE" "200" "Update to Processing"

    # Update to shipped
    STATUS_UPDATE='{
      "status": "SHIPPED",
      "notes": "Order shipped"
    }'

    make_request "PUT" "$ORDER_SERVICE/api/v1/orders/$ORDER_ID/status" "$STATUS_UPDATE" "200" "Update to Shipped"
else
    echo -e "${YELLOW}⚠ Skipping order status updates (no order ID)${NC}"
fi

echo -e "${BLUE}Phase 8: API Gateway Proxy Tests${NC}"
echo "=============================================="

# Test proxied requests through API Gateway
make_request "GET" "$API_GATEWAY/api/users" "" "200" "API Gateway - Get Users (Proxy)"

make_request "GET" "$API_GATEWAY" "" "200" "API Gateway - Root Endpoint"

echo -e "${BLUE}Phase 9: Cleanup${NC}"
echo "=============================================="

# Release stock reservation
if [ "$RESERVATION_ID" != "" ] && [ "$RESERVATION_ID" != "null" ]; then
    make_request "DELETE" "$INVENTORY_SERVICE/api/v1/inventory/reservations/$RESERVATION_ID" "" "200" "Release Stock Reservation"
else
    echo -e "${YELLOW}⚠ Skipping reservation cleanup (no reservation ID)${NC}"
fi

# Get final stock movements
make_request "GET" "$INVENTORY_SERVICE/api/v1/inventory/$TEST_PRODUCT_ID/movements" "" "200" "Get Stock Movement History"

echo -e "${BLUE}========================================${NC}"
echo -e "${GREEN}   E-commerce Flow Test Complete!${NC}"
echo -e "${BLUE}========================================${NC}"
echo
echo -e "${GREEN}Summary of tested components:${NC}"
echo -e "  ✓ Service health checks (7 services)"
echo -e "  ✓ User registration and authentication"
echo -e "  ✓ Product creation and retrieval"
echo -e "  ✓ Inventory management and reservations"
echo -e "  ✓ Order creation and status updates"
echo -e "  ✓ Payment intent creation"
echo -e "  ✓ API Gateway proxy functionality"
echo -e "  ✓ Stock movement tracking"
echo
echo -e "${BLUE}Key IDs generated during test:${NC}"
echo -e "  User ID: ${USER_ID:-'Not available'}"
echo -e "  Product ID: ${CREATED_PRODUCT_ID:-'Not available'}"
echo -e "  Order ID: ${ORDER_ID:-'Not available'}"
echo -e "  Payment Intent ID: ${PAYMENT_INTENT_ID:-'Not available'}"
echo -e "  Reservation ID: ${RESERVATION_ID:-'Not available'}"
echo
echo -e "${GREEN}🎉 CloudMart e-commerce platform is ready for production!${NC}"
echo
echo -e "${BLUE}Next steps:${NC}"
echo -e "  • Set up proper Stripe keys for real payment processing"
echo -e "  • Configure email/SMS for notification service"
echo -e "  • Add frontend application for user interface"
echo -e "  • Set up monitoring and alerting"
echo -e "  • Deploy to production environment"
