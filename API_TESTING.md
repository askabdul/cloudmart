# CloudMart API Testing Guide

Complete guide for testing CloudMart microservices APIs using Swagger documentation and various testing tools.

## 📚 Table of Contents

1. [API Documentation Overview](#api-documentation-overview)
2. [Getting Started](#getting-started)
3. [Authentication](#authentication)
4. [Service-Specific Testing](#service-specific-testing)
5. [Testing Tools](#testing-tools)
6. [Common Workflows](#common-workflows)
7. [Troubleshooting](#troubleshooting)

## 📖 API Documentation Overview

CloudMart provides comprehensive Swagger/OpenAPI documentation for all services:

### Main Documentation Endpoints

| Service | Swagger UI | Port | Base URL |
|---------|------------|------|----------|
| **API Gateway** | http://localhost:3000/api-docs | 3000 | http://localhost:3000 |
| **User Service** | http://localhost:3001/api-docs | 3001 | http://localhost:3001 |
| **Payment Service** | http://localhost:3004/api-docs | 3004 | http://localhost:3004 |
| **Notification Service** | http://localhost:3007/api-docs | 3007 | http://localhost:3007 |

### Centralized Documentation Access

Through the API Gateway, you can access all documentation:

- **Gateway Docs**: http://localhost:3000/api-docs
- **User Service**: http://localhost:3000/docs/users
- **Payment Service**: http://localhost:3000/docs/payments
- **Notification Service**: http://localhost:3000/docs/notifications

## 🚀 Getting Started

### 1. Start All Services

```bash
# Start infrastructure
npm run infrastructure:up

# Start all services
npm run dev:all

# Check service health
npm run health:all
```

### 2. Verify Documentation Access

```bash
# Check if Swagger UI is accessible
curl -s http://localhost:3000/api-docs | head -10
curl -s http://localhost:3001/api-docs | head -10
curl -s http://localhost:3004/api-docs | head -10
curl -s http://localhost:3007/api-docs | head -10
```

### 3. Service Information

```bash
# Get API Gateway info
curl http://localhost:3000/

# Get individual service info
curl http://localhost:3001/
curl http://localhost:3004/
curl http://localhost:3007/
```

## 🔐 Authentication

Most CloudMart APIs require JWT authentication. Here's how to get and use tokens:

### Register a New User

**Via API Gateway:**
```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "SecurePassword123!",
    "firstName": "John",
    "lastName": "Doe",
    "acceptTerms": true
  }'
```

**Response:**
```json
{
  "message": "User registered successfully",
  "user": {
    "id": "123e4567-e89b-12d3-a456-426614174000",
    "email": "test@example.com",
    "firstName": "John",
    "lastName": "Doe",
    "role": "USER"
  },
  "tokens": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": 3600
  }
}
```

### Login User

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "SecurePassword123!"
  }'
```

### Using JWT Token

```bash
# Set token as environment variable
export JWT_TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."

# Use token in requests
curl -H "Authorization: Bearer $JWT_TOKEN" \
     http://localhost:3000/api/users/profile
```

## 🔬 Service-Specific Testing

### API Gateway (Port 3000)

The API Gateway provides centralized access to all services with unified routing.

**Key Features to Test:**
- Request routing to microservices
- Rate limiting
- CORS headers
- Request/response logging
- Health check aggregation

**Test Scenarios:**

```bash
# 1. Health Check
curl http://localhost:3000/health

# 2. Service Information
curl http://localhost:3000/

# 3. Rate Limiting Test
for i in {1..10}; do
  curl -w "%{http_code}\n" -o /dev/null -s http://localhost:3000/health
done

# 4. CORS Headers
curl -H "Origin: http://localhost:3001" \
     -H "Access-Control-Request-Method: POST" \
     -H "Access-Control-Request-Headers: X-Requested-With" \
     -X OPTIONS \
     http://localhost:3000/api/auth/login
```

### User Service (Port 3001)

Handles user authentication, profile management, and address management.

**Swagger UI:** http://localhost:3001/api-docs

**Test User Registration Flow:**

```bash
# 1. Register user
curl -X POST http://localhost:3001/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "john.doe@example.com",
    "password": "SecurePassword123!",
    "firstName": "John",
    "lastName": "Doe"
  }'

# 2. Login
curl -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "john.doe@example.com",
    "password": "SecurePassword123!"
  }'

# 3. Get Profile (requires JWT)
curl -H "Authorization: Bearer $JWT_TOKEN" \
     http://localhost:3001/api/v1/users/profile

# 4. Update Profile
curl -X PUT http://localhost:3001/api/v1/users/profile \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "firstName": "John",
    "lastName": "Smith",
    "phone": "+1234567890"
  }'
```

**Test Address Management:**

```bash
# Add Address
curl -X POST http://localhost:3001/api/v1/addresses \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "HOME",
    "firstName": "John",
    "lastName": "Doe",
    "addressLine1": "123 Main Street",
    "city": "New York",
    "state": "NY",
    "postalCode": "10001",
    "country": "US"
  }'

# Get Addresses
curl -H "Authorization: Bearer $JWT_TOKEN" \
     http://localhost:3001/api/v1/addresses
```

### Payment Service (Port 3004)

Handles Stripe payment processing, payment intents, and refunds.

**Swagger UI:** http://localhost:3004/api-docs

**Test Payment Intent Flow:**

```bash
# 1. Create Payment Intent
curl -X POST http://localhost:3004/api/v1/payments/intent \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "orderId": "123e4567-e89b-12d3-a456-426614174000",
    "amount": 199999,
    "currency": "usd"
  }'

# 2. Get Payment Intent
curl -H "Authorization: Bearer $JWT_TOKEN" \
     http://localhost:3004/api/v1/payments/intent/pi_3OKcQD2eZvKYlo2C0123456789

# 3. List User Payments
curl -H "Authorization: Bearer $JWT_TOKEN" \
     "http://localhost:3004/api/v1/payments?page=1&limit=10"

# 4. Get Payment Details
curl -H "Authorization: Bearer $JWT_TOKEN" \
     http://localhost:3004/api/v1/payments/123e4567-e89b-12d3-a456-426614174000
```

**Test Refund Flow:**

```bash
# Create Refund
curl -X POST http://localhost:3004/api/v1/payments/123e4567-e89b-12d3-a456-426614174000/refund \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 99999,
    "reason": "requested_by_customer"
  }'
```

### Notification Service (Port 3007)

Handles email, SMS, push, and webhook notifications.

**Swagger UI:** http://localhost:3007/api-docs

**Test Email Notifications:**

```bash
# 1. Send Email
curl -X POST http://localhost:3007/api/v1/notifications/email \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "test@example.com",
    "subject": "Test Email from CloudMart",
    "html": "<h1>Hello World!</h1><p>This is a test email.</p>",
    "text": "Hello World! This is a test email."
  }'

# 2. Send Email with Template
curl -X POST http://localhost:3007/api/v1/notifications/email \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "test@example.com",
    "subject": "Welcome to CloudMart!",
    "templateId": "welcome-email",
    "templateData": {
      "firstName": "John",
      "lastName": "Doe"
    }
  }'

# 3. Send Batch Emails
curl -X POST http://localhost:3007/api/v1/notifications/email/batch \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "emails": [
      {
        "to": "user1@example.com",
        "subject": "Batch Email 1",
        "text": "This is batch email 1"
      },
      {
        "to": "user2@example.com",
        "subject": "Batch Email 2",
        "text": "This is batch email 2"
      }
    ]
  }'
```

**Test SMS Notifications:**

```bash
# Send SMS (requires Twilio configuration)
curl -X POST http://localhost:3007/api/v1/notifications/sms \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "+1234567890",
    "message": "Your CloudMart order has been confirmed!"
  }'
```

**Test Notification Tracking:**

```bash
# Get Notification Status
curl -H "Authorization: Bearer $JWT_TOKEN" \
     http://localhost:3007/api/v1/notifications/123e4567-e89b-12d3-a456-426614174000/status

# Get Notification History
curl -H "Authorization: Bearer $JWT_TOKEN" \
     "http://localhost:3007/api/v1/notifications/history?page=1&limit=10&channel=email"
```

## 🛠️ Testing Tools

### 1. Swagger UI (Browser-based)

**Pros:**
- Interactive testing
- Built-in authentication
- Schema validation
- Response examples

**How to Use:**
1. Open http://localhost:3000/api-docs
2. Click "Authorize" button
3. Enter JWT token: `Bearer your-jwt-token`
4. Test endpoints directly in browser

### 2. cURL (Command Line)

**Pros:**
- Scriptable
- Fast testing
- CI/CD integration

**Examples:**
```bash
# Simple GET request
curl http://localhost:3000/health

# POST with JSON data
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password"}'

# With authentication
curl -H "Authorization: Bearer $JWT_TOKEN" \
     http://localhost:3000/api/users/profile
```

### 3. Postman

**Setup Collection:**

1. Import Swagger documentation:
   - File → Import → Link
   - Enter: `http://localhost:3000/api-docs`

2. Set up environment variables:
   - Variable: `baseUrl` = `http://localhost:3000`
   - Variable: `jwt_token` = `your-token-here`

3. Use variables in requests:
   - URL: `{{baseUrl}}/api/users/profile`
   - Header: `Authorization: Bearer {{jwt_token}}`

### 4. HTTPie

**Install:**
```bash
pip install httpie
```

**Examples:**
```bash
# GET request
http GET localhost:3000/health

# POST request with JSON
http POST localhost:3000/api/auth/login email=test@example.com password=password

# With authentication
http GET localhost:3000/api/users/profile "Authorization:Bearer $JWT_TOKEN"
```

### 5. Insomnia

1. Create new workspace
2. Import from URL: `http://localhost:3000/api-docs`
3. Set up environment with base URLs and tokens

## 🔄 Common Workflows

### Complete User Registration and Order Flow

```bash
#!/bin/bash
set -e

echo "🚀 Testing Complete CloudMart User Flow"

# 1. Register User
echo "📝 Registering user..."
REGISTER_RESPONSE=$(curl -s -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "testuser@example.com",
    "password": "SecurePassword123!",
    "firstName": "Test",
    "lastName": "User",
    "acceptTerms": true
  }')

JWT_TOKEN=$(echo $REGISTER_RESPONSE | jq -r '.tokens.accessToken')
USER_ID=$(echo $REGISTER_RESPONSE | jq -r '.user.id')

echo "✅ User registered with ID: $USER_ID"

# 2. Update Profile
echo "📋 Updating profile..."
curl -s -X PUT http://localhost:3000/api/users/profile \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "phone": "+1234567890",
    "dateOfBirth": "1990-01-15"
  }' | jq '.'

# 3. Add Address
echo "🏠 Adding address..."
ADDRESS_RESPONSE=$(curl -s -X POST http://localhost:3001/api/v1/addresses \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "HOME",
    "firstName": "Test",
    "lastName": "User",
    "addressLine1": "123 Test Street",
    "city": "Test City",
    "state": "TS",
    "postalCode": "12345",
    "country": "US"
  }')

ADDRESS_ID=$(echo $ADDRESS_RESPONSE | jq -r '.address.id')
echo "✅ Address added with ID: $ADDRESS_ID"

# 4. Create Payment Intent
echo "💳 Creating payment intent..."
PAYMENT_RESPONSE=$(curl -s -X POST http://localhost:3004/api/v1/payments/intent \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "orderId": "123e4567-e89b-12d3-a456-426614174000",
    "amount": 199999,
    "currency": "usd"
  }')

PAYMENT_INTENT_ID=$(echo $PAYMENT_RESPONSE | jq -r '.paymentIntent.id')
echo "✅ Payment intent created: $PAYMENT_INTENT_ID"

# 5. Send Notification
echo "📧 Sending notification..."
curl -s -X POST http://localhost:3007/api/v1/notifications/email \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "testuser@example.com",
    "subject": "Welcome to CloudMart!",
    "html": "<h1>Welcome!</h1><p>Your account has been created successfully.</p>"
  }' | jq '.'

echo "🎉 Complete workflow test finished!"
```

## 11. Performance Testing

### Load Testing with Artillery

#### Install Artillery
```bash
npm install -g artillery
```

#### Product Service Load Test
```bash
# Create artillery-products.yml
cat > artillery-products.yml << EOF
config:
  target: 'http://localhost:3005'
  phases:
    - duration: 60
      arrivalRate: 10
  defaults:
    headers:
      Authorization: 'Bearer YOUR_JWT_TOKEN_HERE'

scenarios:
  - name: "Product API Load Test"
    flow:
      - get:
          url: "/api/v1/products"
      - get:
          url: "/api/v1/products/{{ \$randomString() }}"
      - get:
          url: "/api/v1/products/search?q=laptop"
EOF

# Run load test
artillery run artillery-products.yml
```

#### Inventory Service Load Test
```bash
# Create artillery-inventory.yml
cat > artillery-inventory.yml << EOF
config:
  target: 'http://localhost:3003'
  phases:
    - duration: 60
      arrivalRate: 5
  defaults:
    headers:
      Authorization: 'Bearer YOUR_JWT_TOKEN_HERE'
      Content-Type: 'application/json'

scenarios:
  - name: "Inventory API Load Test"
    flow:
      - get:
          url: "/api/v1/inventory/prod_12345"
      - post:
          url: "/api/v1/inventory/prod_12345/reserve"
          json:
            quantity: 1
            userId: "user_12345"
            orderId: "load_test_{{ \$randomString() }}"
EOF

# Run load test
artillery run artillery-inventory.yml
```

## 12. Performance Testing

```bash
#!/bin/bash

echo "⚡ Performance Testing CloudMart APIs"

# Test concurrent requests
echo "Testing 100 concurrent health checks..."
time seq 1 100 | xargs -n1 -P10 -I{} curl -s http://localhost:3000/health > /dev/null

# Test authentication endpoint
echo "Testing login performance..."
time for i in {1..10}; do
  curl -s -X POST http://localhost:3000/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"email":"test@example.com","password":"SecurePassword123!"}' > /dev/null
done

# Test rate limiting
echo "Testing rate limiting..."
for i in {1..20}; do
  STATUS=$(curl -s -w "%{http_code}" -o /dev/null http://localhost:3000/health)
  echo "Request $i: HTTP $STATUS"
  if [ "$STATUS" != "200" ]; then
    echo "Rate limit hit at request $i"
    break
  fi
done
```

## 🐛 Troubleshooting

## 14. Common Issues and Solutions

### Service-Specific Issues

#### Inventory Service Issues
**Issue**: Stock reservation failures
```bash
# Solution: Check Redis connection
docker exec -it redis-container redis-cli ping

# Check stock levels
curl -X GET "http://localhost:3003/api/v1/inventory/prod_12345"
```

**Issue**: Reservation expiration
```bash
# Solution: Check reservation status
curl -X GET "http://localhost:3003/api/v1/inventory/prod_12345/reservations"
```

#### Order Service Issues
**Issue**: Database connection errors
```bash
# Solution: Check PostgreSQL connection
docker exec -it postgres-container pg_isready -U cloudmart

# Check order service logs
docker logs order-service-container
```

**Issue**: Invalid order status transitions
```bash
# Solution: Check current order status first
curl -X GET "http://localhost:3004/api/v1/orders/ord_12345"

# Valid transitions:
# PENDING -> CONFIRMED, CANCELLED
# CONFIRMED -> PROCESSING, CANCELLED  
# PROCESSING -> SHIPPED, CANCELLED
# SHIPPED -> DELIVERED
```

#### Product Service Issues
**Issue**: Search not returning results
```bash
# Solution: Check product data and search terms
curl -X GET "http://localhost:3005/api/v1/products?search=laptop&category=ELECTRONICS"

# Verify products exist
curl -X GET "http://localhost:3005/api/v1/products"
```

**Issue**: SKU conflicts during product creation
```bash
# Solution: Check existing SKUs
curl -X GET "http://localhost:3005/api/v1/products/sku/SKU-LAPTOP-001"
```

## 15. Common Issues and Solutions

#### 1. Service Not Responding

**Problem:** `curl: (7) Failed to connect to localhost port 3001: Connection refused`

**Solutions:**
```bash
# Check if service is running
npm run health:all

# Check individual service
curl http://localhost:3001/health

# Restart services
npm run restart:all

# Check logs
npm run logs:user
```

#### 2. Authentication Errors

**Problem:** `{"error": "Unauthorized", "message": "Invalid or missing token"}`

**Solutions:**
```bash
# Verify token format
echo $JWT_TOKEN | cut -d. -f1 | base64 -d

# Get new token
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password"}'

# Check token expiration
curl -H "Authorization: Bearer $JWT_TOKEN" \
     http://localhost:3000/api/auth/refresh
```

#### 3. Swagger UI Not Loading

**Problem:** Swagger UI shows "Failed to fetch"

**Solutions:**
```bash
# Check if service is in development mode
echo $NODE_ENV  # Should be 'development' or empty

# Verify Swagger file exists
ls -la services/*/docs/api.yaml

# Check server logs
npm run logs:gateway
```

#### 4. Email Notifications Not Working

**Problem:** Email notifications fail to send

**Solutions:**
```bash
# Test email configuration
cd services/notification-service
node test-gmail.js

# Check email service status
curl http://localhost:3007/health

# Reconfigure email service
node setup-mailgun.js
```

### Debugging Commands

```bash
# Check all service health
for port in 3000 3001 3002 3003 3004 3005 3007; do
  echo "Port $port: $(curl -s http://localhost:$port/health | jq -r '.status // "ERROR"')"
done

# Test database connections
curl -s http://localhost:3001/health | jq '.dependencies.database'
curl -s http://localhost:3004/health | jq '.dependencies.database'

# Test external service connections
curl -s http://localhost:3004/health | jq '.dependencies.stripe'
curl -s http://localhost:3007/health | jq '.dependencies.email'

# Check RabbitMQ connectivity
curl -s http://localhost:3007/health | jq '.dependencies.rabbitmq'
```

## 📊 Testing Best Practices

### 1. Test Data Management

```bash
# Use consistent test data
export TEST_EMAIL="test@example.com"
export TEST_PASSWORD="SecurePassword123!"
export TEST_PHONE="+1234567890"

# Clean up test data after tests
curl -X DELETE http://localhost:3001/api/v1/users/profile \
  -H "Authorization: Bearer $JWT_TOKEN"
```

### 2. Environment Separation

```bash
# Use different base URLs for different environments
export BASE_URL_DEV="http://localhost:3000"
export BASE_URL_STAGING="https://staging.cloudmart.com"
export BASE_URL_PROD="https://api.cloudmart.com"
```

### 3. Automated Testing

```bash
# Create test scripts
cat > test-auth.sh << 'EOF'
#!/bin/bash
set -e

# Test user registration and login flow
echo "Testing authentication flow..."

# Register
REGISTER_RESPONSE=$(curl -s -X POST $BASE_URL/api/auth/register \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\",\"firstName\":\"Test\",\"lastName\":\"User\",\"acceptTerms\":true}")

if echo $REGISTER_RESPONSE | jq -e '.tokens.accessToken' > /dev/null; then
  echo "✅ Registration successful"
else
  echo "❌ Registration failed"
  exit 1
fi

# Login
LOGIN_RESPONSE=$(curl -s -X POST $BASE_URL/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}")

if echo $LOGIN_RESPONSE | jq -e '.tokens.accessToken' > /dev/null; then
  echo "✅ Login successful"
else
  echo "❌ Login failed"
  exit 1
fi

echo "🎉 Authentication tests passed!"
EOF

chmod +x test-auth.sh
```

## 📈 Monitoring and Metrics

### Health Check Monitoring

```bash
#!/bin/bash

# Continuous health monitoring
while true; do
  echo "$(date): Health Check Results"
  
  for service in gateway:3000 user:3001 payment:3004 notification:3007; do
    name=$(echo $service | cut -d: -f1)
    port=$(echo $service | cut -d: -f2)
    
    status=$(curl -s -w "%{http_code}" -o /dev/null http://localhost:$port/health)
    if [ "$status" = "200" ]; then
      echo "  ✅ $name service: healthy"
    else
      echo "  ❌ $name service: unhealthy (HTTP $status)"
    fi
  done
  
  echo ""
  sleep 30
done
```

### Response Time Testing

```bash
# Test API response times
for endpoint in /health /api/auth/login /api/users/profile; do
  echo "Testing $endpoint..."
  curl -w "Response time: %{time_total}s\n" -o /dev/null -s http://localhost:3000$endpoint
done
```

## 🎯 Conclusion

This guide provides comprehensive coverage for testing CloudMart APIs using Swagger documentation and various testing tools. The interactive Swagger UI at each service endpoint provides the most user-friendly way to explore and test the APIs, while the command-line examples enable automation and integration testing.

### Quick Reference

- **Start Services**: `npm run dev:all`
- **Main API Docs**: http://localhost:3000/api-docs
- **Health Checks**: `npm run health:all`
- **Service Logs**: `npm run logs:all`
- **Test Email**: `cd services/notification-service && node test-gmail.js`

### Next Steps

1. Explore each service's Swagger UI documentation
2. Set up your preferred testing tool (Postman, Insomnia, etc.)
3. Create automated test scripts for your use cases
4. Integrate API testing into your CI/CD pipeline
5. Monitor API performance and reliability

Happy testing! 🚀