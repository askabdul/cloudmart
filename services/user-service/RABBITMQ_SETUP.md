# RabbitMQ Setup Guide for CloudMart User Service

This guide explains how RabbitMQ works with the CloudMart User Service and provides setup instructions for both development and production environments.

## Overview

The User Service uses RabbitMQ for asynchronous messaging and event publishing. The service has been designed with **graceful degradation** - it will continue to operate normally even when RabbitMQ is unavailable, but some features will be disabled.

## Features Affected by RabbitMQ

### ✅ Core Features (Always Available)
- User registration and authentication
- Password management
- Profile updates
- User data retrieval
- API endpoints
- Database operations

### 📧 RabbitMQ-Dependent Features
- Email verification notifications
- Password reset notifications  
- Welcome email triggers
- User event broadcasting
- Login alerts
- Inter-service messaging

## Quick Start

### Option 1: Start Infrastructure (Recommended)

Start all infrastructure services including RabbitMQ:

```bash
# From the root cloudmart directory
npm run infrastructure:start
```

This will start:
- RabbitMQ (port 5672, management UI on 15672)
- PostgreSQL (port 5432)
- Redis (port 6379)
- MongoDB (port 27017)
- Other monitoring services

### Option 2: RabbitMQ Only (Docker)

If you only need RabbitMQ:

```bash
docker run -d \
  --name cloudmart-rabbitmq \
  -p 5672:5672 \
  -p 15672:15672 \
  -e RABBITMQ_DEFAULT_USER=admin \
  -e RABBITMQ_DEFAULT_PASS=admin123 \
  rabbitmq:3-management-alpine
```

### Option 3: Local Installation

#### macOS (with Homebrew)
```bash
brew install rabbitmq
brew services start rabbitmq
```

#### Ubuntu/Debian
```bash
sudo apt-get update
sudo apt-get install rabbitmq-server
sudo systemctl start rabbitmq-server
sudo systemctl enable rabbitmq-server
```

#### Windows
Download and install from: https://www.rabbitmq.com/install-windows.html

## Configuration

### Environment Variables

The user service requires these RabbitMQ-related environment variables:

```env
# RabbitMQ Connection
RABBITMQ_URL=amqp://admin:admin123@localhost:5672

# Exchange Names
RABBITMQ_USER_EVENTS_EXCHANGE=user.events
RABBITMQ_NOTIFICATIONS_EXCHANGE=notifications

# Queue Names  
RABBITMQ_EMAIL_VERIFICATION_QUEUE=email.verification
RABBITMQ_PASSWORD_RESET_QUEUE=password.reset
RABBITMQ_USER_REGISTERED_QUEUE=user.registered
RABBITMQ_USER_UPDATED_QUEUE=user.updated
RABBITMQ_USER_DELETED_QUEUE=user.deleted
```

### Default Configuration

If environment variables are not set, the service uses these defaults:

- URL: `amqp://localhost:5672`
- User Events Exchange: `user.events`
- Notifications Exchange: `notifications`
- Queue names follow the pattern: `[action].[type]`

## Verification

### Check RabbitMQ Status

```bash
# Check if RabbitMQ is running
docker ps | grep rabbitmq

# Or if installed locally
sudo systemctl status rabbitmq-server  # Linux
brew services list | grep rabbitmq     # macOS
```

### Test Connection

Run the connection test script:

```bash
cd services/user-service
node test-rabbitmq.js
```

Expected output for successful connection:
```
✅ RabbitMQ Connection: SUCCESS
✅ Basic operations: SUCCESS  
🎉 User Service startup: COMPLETE (with RabbitMQ)
```

Expected output for graceful degradation:
```
⚠️  RabbitMQ Connection: FAILED (Graceful)
🎉 User Service startup: COMPLETE (without RabbitMQ)
```

### Check User Service Health

```bash
curl http://localhost:3002/health/detailed
```

Look for RabbitMQ status in the response:
```json
{
  "status": "healthy",
  "checks": {
    "rabbitmq": {
      "status": "healthy",
      "responseTime": 45
    }
  }
}
```

## Management UI

RabbitMQ provides a web-based management interface:

- **URL**: http://localhost:15672
- **Username**: `admin` (or as configured)
- **Password**: `admin123` (or as configured)

### What to Monitor

1. **Connections**: Should show user-service connection
2. **Exchanges**: Look for `user.events` and `notifications`
3. **Queues**: Verify email and user event queues exist
4. **Message Rates**: Monitor publishing and consuming rates

## Troubleshooting

### Common Issues

#### 1. Connection Refused
```
Error: connect ECONNREFUSED 127.0.0.1:5672
```

**Solution**: Start RabbitMQ service
```bash
# Docker
docker start cloudmart-rabbitmq

# Local service
sudo systemctl start rabbitmq-server  # Linux
brew services start rabbitmq          # macOS
```

#### 2. Authentication Failed
```
Error: ACCESS_REFUSED - Login was refused using authentication mechanism PLAIN
```

**Solutions**:
- Check username/password in `RABBITMQ_URL`
- Create user if using local installation:
```bash
sudo rabbitmqctl add_user admin admin123
sudo rabbitmqctl set_user_tags admin administrator
sudo rabbitmqctl set_permissions -p / admin ".*" ".*" ".*"
```

#### 3. Port Already in Use
```
Error: bind EADDRINUSE :::5672
```

**Solution**: Stop existing RabbitMQ instance or change port
```bash
docker stop $(docker ps -q --filter "ancestor=rabbitmq")
```

#### 4. Queue/Exchange Not Found
```
Error: NOT_FOUND - no queue 'email.verification'
```

**Solution**: Restart user service to recreate exchanges and queues
```bash
npm run dev
```

### Debug Mode

Enable detailed RabbitMQ logging:

```env
LOG_LEVEL=debug
RABBITMQ_DEBUG=true
```

Then check logs for detailed connection and operation information.

### Health Check Failures

If health checks show RabbitMQ as unhealthy:

1. Verify RabbitMQ is running
2. Check connection credentials
3. Ensure network connectivity
4. Review RabbitMQ logs:
```bash
docker logs cloudmart-rabbitmq
```

## Production Considerations

### High Availability

For production deployments:

1. **Cluster Setup**: Use RabbitMQ clustering for redundancy
2. **Load Balancing**: Use HAProxy or similar for connection distribution
3. **Monitoring**: Implement Prometheus metrics and Grafana dashboards
4. **Persistence**: Enable message persistence for critical queues

### Security

1. **TLS/SSL**: Enable encrypted connections
```env
RABBITMQ_URL=amqps://user:pass@host:5671
```

2. **Firewall**: Restrict access to RabbitMQ ports
3. **User Permissions**: Create service-specific users with minimal permissions
4. **Network Isolation**: Use VPC/private networks

### Performance Tuning

1. **Connection Pooling**: Configure connection limits
2. **Message TTL**: Set appropriate message expiration times
3. **Queue Limits**: Configure maximum queue sizes
4. **Consumer Prefetch**: Optimize message delivery rates

### Example Production Configuration

```env
# Production RabbitMQ Setup
RABBITMQ_URL=amqps://cloudmart-user:secure-password@rabbitmq.company.com:5671
RABBITMQ_CONNECTION_TIMEOUT=30000
RABBITMQ_HEARTBEAT=60
RABBITMQ_MAX_RETRIES=5
RABBITMQ_RETRY_DELAY=5000
```

## Message Schemas

### User Events

#### User Registered
```json
{
  "eventType": "user.registered",
  "userId": "uuid",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "firstName": "John",
    "lastName": "Doe"
  },
  "timestamp": 1640995200000,
  "service": "user-service"
}
```

#### User Updated
```json
{
  "eventType": "user.updated", 
  "userId": "uuid",
  "changes": {
    "firstName": "Jane",
    "updatedAt": "2023-01-01T00:00:00Z"
  },
  "timestamp": 1640995200000,
  "service": "user-service"
}
```

### Notification Events

#### Email Verification
```json
{
  "eventType": "email.verification",
  "userId": "uuid",
  "email": "user@example.com",
  "token": "verification-token",
  "template": "email-verification",
  "timestamp": 1640995200000,
  "service": "user-service"
}
```

## Development Workflow

### 1. Start Development Environment
```bash
# Start infrastructure
npm run infrastructure:start

# Start user service
cd services/user-service
npm run dev
```

### 2. Test Message Publishing
```bash
# Register a new user to trigger events
curl -X POST http://localhost:3002/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "password123",
    "firstName": "Test",
    "lastName": "User"
  }'
```

### 3. Monitor Messages
- Check RabbitMQ Management UI at http://localhost:15672
- Look for messages in notification queues
- Verify user events are published

## Integration with Other Services

### Notification Service
The notification service consumes messages from these queues:
- `email.verification` → Sends verification emails
- `password.reset` → Sends password reset emails  
- `user.registered` → Sends welcome emails

### Order Service
Listens for user events to:
- Update user profiles in order history
- Handle user deletions

### Analytics Service
Consumes user events for:
- User behavior tracking
- Registration analytics
- Activity monitoring

## Support

For RabbitMQ-related issues:

1. **Check Logs**: User service logs contain RabbitMQ connection details
2. **Test Connection**: Use the provided test script
3. **Health Endpoints**: Monitor service health via REST API
4. **Management UI**: Use RabbitMQ's web interface for debugging

## Further Reading

- [RabbitMQ Documentation](https://www.rabbitmq.com/documentation.html)
- [AMQP 0.9.1 Protocol](https://www.rabbitmq.com/amqp-0-9-1-reference.html)
- [Production Checklist](https://www.rabbitmq.com/production-checklist.html)
- [Monitoring Guide](https://www.rabbitmq.com/monitoring.html)