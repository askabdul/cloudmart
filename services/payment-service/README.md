# CloudMart Payment Service

The Payment Service is a microservice responsible for handling all payment-related operations in the CloudMart e-commerce platform. It integrates with Stripe for payment processing and provides RESTful APIs for payment intents, confirmations, refunds, and webhook handling.

## Features

- 💳 **Payment Processing**: Create and manage payment intents with Stripe
- 🔄 **Payment Confirmation**: Secure payment confirmation with 3D Secure support
- 💰 **Refund Management**: Full and partial refund capabilities
- 🔔 **Webhook Handling**: Real-time payment status updates via Stripe webhooks
- 📊 **Payment Analytics**: Transaction history and payment method management
- 🔒 **Security**: Rate limiting, CORS protection, and secure error handling
- 📝 **Logging**: Comprehensive logging with Winston
- 🏥 **Health Checks**: Service health monitoring and database connectivity checks

## Technology Stack

- **Runtime**: Node.js 18+
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: PostgreSQL with Prisma ORM
- **Payment Gateway**: Stripe
- **Logging**: Winston
- **Security**: Helmet, CORS, Rate Limiting

## Prerequisites

- Node.js 18.0.0 or higher
- npm 9.0.0 or higher
- PostgreSQL database
- Stripe account with API keys

## Quick Start

### 1. Environment Setup

Copy the environment template and configure your settings:

```bash
cp .env.example .env
```

Edit `.env` with your actual configuration:

```env
# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/payments

# Stripe Keys (get from https://dashboard.stripe.com/apikeys)
STRIPE_SECRET_KEY=sk_test_your_actual_stripe_secret_key
STRIPE_PUBLISHABLE_KEY=pk_test_your_actual_stripe_publishable_key
STRIPE_WEBHOOK_SECRET=whsec_your_actual_webhook_secret

# Other settings (see .env.example for full list)
```

### 2. Install Dependencies

From the root directory (monorepo):
```bash
npm install
```

Or from this service directory:
```bash
cd services/payment-service
npm install
```

### 3. Database Setup

Start the infrastructure (PostgreSQL, Redis, etc.):
```bash
# From root directory
npm run infrastructure:start
```

Generate Prisma client and run migrations:
```bash
npm run db:generate
npm run db:migrate
```

### 4. Start the Service

Development mode with auto-reload:
```bash
npm run dev
```

Production mode:
```bash
npm run build
npm start
```

## API Endpoints

### Service Information
- `GET /` - Service information and available endpoints
- `GET /health` - Health check endpoint

### Payment Operations
- `POST /api/v1/payments/intent` - Create payment intent
- `POST /api/v1/payments/:id/confirm` - Confirm payment
- `GET /api/v1/payments/:id` - Get payment details
- `POST /api/v1/payments/:id/refund` - Process refund

### Webhooks
- `POST /api/v1/webhooks/stripe` - Stripe webhook endpoint

## API Usage Examples

### Create Payment Intent

```bash
curl -X POST http://localhost:3005/api/v1/payments/intent \
  -H "Content-Type: application/json" \
  -d '{
    "orderId": "order_123",
    "userId": "user_456",
    "amount": 29.99,
    "currency": "usd",
    "metadata": {
      "productId": "prod_789"
    }
  }'
```

### Confirm Payment

```bash
curl -X POST http://localhost:3005/api/v1/payments/pi_1234567890/confirm \
  -H "Content-Type: application/json" \
  -d '{
    "paymentMethodId": "pm_1234567890",
    "returnUrl": "http://localhost:3000/payment/success"
  }'
```

### Process Refund

```bash
curl -X POST http://localhost:3005/api/v1/payments/pi_1234567890/refund \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 15.00,
    "reason": "requested_by_customer"
  }'
```

## Environment Variables

| Variable | Description | Required | Default |
|----------|-------------|----------|---------|
| `NODE_ENV` | Environment mode | No | `development` |
| `PORT` | Server port | No | `3005` |
| `DATABASE_URL` | PostgreSQL connection string for payments database | Yes | - |
| `STRIPE_SECRET_KEY` | Stripe secret API key | Yes | - |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook endpoint secret | Yes | - |
| `FRONTEND_URL` | Frontend application URL | No | `http://localhost:3000` |
| `CORS_ORIGIN` | Allowed CORS origins | No | `http://localhost:3000,...` |
| `LOG_LEVEL` | Logging level | No | `info` |

See `.env.example` for the complete list of configuration options.

## Database Architecture

The CloudMart platform uses a **microservice-per-database** pattern where each service has its own dedicated PostgreSQL database:

- **Payment Service Database**: `payments`
- **User Service Database**: `users`  
- **Order Service Database**: `orders`
- **Product Service Database**: `products`
- **Inventory Service Database**: `inventory`
- **Notification Service Database**: `notifications`

### Payment Service Schema

The payment service uses the following main database models in the `payments` database:

- **PaymentIntent**: Core payment records with Stripe integration
- **Transaction**: Individual payment transactions and charges
- **Refund**: Refund records and status tracking
- **PaymentMethod**: Stored customer payment methods
- **WebhookEvent**: Webhook event processing and deduplication

## Stripe Integration

### Setting Up Stripe

1. Create a Stripe account at [https://stripe.com](https://stripe.com)
2. Get your API keys from the [Stripe Dashboard](https://dashboard.stripe.com/apikeys)
3. Set up a webhook endpoint pointing to your service:
   - URL: `https://your-domain.com/api/v1/webhooks/stripe`
   - Events: `payment_intent.succeeded`, `payment_intent.payment_failed`, etc.

### Webhook Configuration

The service handles the following Stripe webhook events:

- `payment_intent.succeeded` - Payment completed successfully
- `payment_intent.payment_failed` - Payment failed
- `payment_intent.canceled` - Payment canceled
- `refund.created` - Refund initiated
- `refund.updated` - Refund status changed

## Development

### Available Scripts

- `npm run dev` - Start development server with auto-reload
- `npm run build` - Build TypeScript to JavaScript
- `npm start` - Start production server
- `npm test` - Run tests
- `npm run lint` - Lint code with ESLint
- `npm run format` - Format code with Prettier
- `npm run type-check` - Type check without emitting files

### Database Operations

- `npm run db:generate` - Generate Prisma client
- `npm run db:migrate` - Run database migrations
- `npm run db:seed` - Seed database with test data
- `npm run db:studio` - Open Prisma Studio (database GUI)

### Testing Payments

For testing, use Stripe's test card numbers:

- **Successful payment**: `4242424242424242`
- **Requires authentication**: `4000002500003155`
- **Declined**: `4000000000000002`

## Monitoring and Observability

### Health Checks

The service provides health check endpoints that monitor:

- Service status and uptime
- Database connectivity
- Stripe API connectivity
- Memory usage and performance metrics

### Logging

All operations are logged with structured JSON format including:

- Request/response details
- Payment processing events
- Error tracking and stack traces
- Performance metrics

### Metrics

Key metrics tracked:

- Payment success/failure rates
- Average processing time
- API response times
- Database query performance

## Security Considerations

- All API keys are stored as environment variables
- Webhook signatures are verified for authenticity
- Rate limiting prevents API abuse
- CORS configuration restricts cross-origin requests
- Sensitive data is excluded from logs
- Database connections use connection pooling

## Troubleshooting

### Common Issues

1. **Database Connection Errors**
   ```bash
   # Check if PostgreSQL is running
   docker ps | grep postgres
   
   # Restart infrastructure (this will auto-create the payments database)
   npm run infrastructure:restart
   ```

2. **Stripe API Errors**
   ```bash
   # Verify API keys are set correctly
   echo $STRIPE_SECRET_KEY
   
   # Test Stripe connectivity
   curl -u sk_test_your_key: https://api.stripe.com/v1/customers/limit=1
   ```

3. **TypeScript Compilation Errors**
   ```bash
   # Regenerate Prisma client
   npm run db:generate
   
   # Check for type errors
   npm run type-check
   ```

4. **Port Already in Use**
   ```bash
   # Kill existing processes
   lsof -ti:3005 | xargs kill -9
   
   # Or change port in .env
   PORT=3006
   ```

### Database Connection Issues

If you get database connection errors:

```bash
# Check if the payments database exists
psql -h localhost -U postgres -d postgres -c "\l" | grep payments

# The infrastructure startup should auto-create it, but you can create it manually:
psql -h localhost -U postgres -d postgres -c "CREATE DATABASE payments;"
```

### Debug Mode

Enable debug logging for troubleshooting:

```env
LOG_LEVEL=debug
ENABLE_DEBUG_LOGGING=true
```

## Contributing

1. Follow the existing code style and patterns
2. Add tests for new functionality
3. Update documentation for API changes
4. Ensure all environment variables are documented

## License

This project is licensed under the MIT License.

## Support

For issues and questions:

- Create an issue in the project repository
- Check the logs for detailed error messages
- Consult the Stripe documentation for payment-related issues