# 🚀 CloudMart Implementation Checklist

## 📋 Complete Implementation Guide for Remaining Services

This checklist provides step-by-step instructions to complete the implementation of all CloudMart microservices. Follow these tasks in order to achieve a fully functional e-commerce platform.

---

## ⚡ **IMMEDIATE PRIORITIES (Complete First)**

### 🛒 **1. Order Service - Complete Implementation**

#### **A. Create Prisma Schema**
```bash
cd services/order-service
mkdir prisma
```

Create `prisma/schema.prisma`:
```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model Order {
  id                String      @id @default(uuid())
  orderNumber       String      @unique
  userId            String
  status            OrderStatus @default(PENDING)
  subtotal          Float
  tax               Float
  shipping          Float
  total             Float
  currency          String      @default("USD")
  notes             String?
  couponCode        String?
  discount          Float       @default(0)
  createdAt         DateTime    @default(now())
  updatedAt         DateTime    @updatedAt

  // Relations
  items             OrderItem[]
  shippingAddress   Address     @relation("ShippingAddress")
  billingAddress    Address?    @relation("BillingAddress")
  statusHistory     OrderStatusHistory[]

  @@map("orders")
}

model OrderItem {
  id          String @id @default(uuid())
  orderId     String
  productId   String
  productSku  String
  productName String
  quantity    Int
  price       Float
  total       Float

  // Relations
  order       Order  @relation(fields: [orderId], references: [id], onDelete: Cascade)

  @@map("order_items")
}

model Address {
  id          String  @id @default(uuid())
  firstName   String
  lastName    String
  company     String?
  street      String
  city        String
  state       String
  postalCode  String
  country     String
  phone       String?

  // Relations
  shippingOrders Order[] @relation("ShippingAddress")
  billingOrders  Order[] @relation("BillingAddress")

  @@map("addresses")
}

model OrderStatusHistory {
  id        String      @id @default(uuid())
  orderId   String
  status    OrderStatus
  notes     String?
  createdAt DateTime    @default(now())
  createdBy String?

  // Relations
  order     Order       @relation(fields: [orderId], references: [id], onDelete: Cascade)

  @@map("order_status_history")
}

enum OrderStatus {
  PENDING
  CONFIRMED
  PROCESSING
  SHIPPED
  DELIVERED
  CANCELLED
  REFUNDED
}
```

#### **B. Create Order Routes**
Create `src/routes/orders.ts`:
```typescript
import { Router } from 'express';
import { orderSchemas, validateRequest } from '../middleware/validation';
import * as orderController from '../controllers/orderController';

const router = Router();

// Create new order
router.post('/', 
  validateRequest({ body: orderSchemas.createOrder }),
  orderController.createOrder
);

// Get orders with filtering
router.get('/',
  validateRequest({ query: orderSchemas.getOrders }),
  orderController.getOrders
);

// Get order by ID
router.get('/:id',
  validateRequest({ params: orderSchemas.orderParams }),
  orderController.getOrderById
);

// Update order status
router.patch('/:id/status',
  validateRequest({ 
    params: orderSchemas.orderParams,
    body: orderSchemas.updateOrderStatus
  }),
  orderController.updateOrderStatus
);

// Get user orders
router.get('/user/:userId',
  validateRequest({ params: orderSchemas.userOrdersParams }),
  orderController.getUserOrders
);

export default router;
```

#### **C. Create Order Controller**
Create `src/controllers/orderController.ts`:
```typescript
import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler';

export const createOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prisma = (req as any).prisma as PrismaClient;
    const orderData = req.body;

    // Generate order number
    const orderNumber = `ORD-${Date.now()}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`;

    // Calculate totals
    const subtotal = orderData.items.reduce((sum: number, item: any) => sum + (item.price * item.quantity), 0);
    const tax = subtotal * 0.08; // 8% tax rate
    const shipping = subtotal > 100 ? 0 : 10; // Free shipping over $100
    const total = subtotal + tax + shipping;

    // Create order with address and items
    const order = await prisma.order.create({
      data: {
        orderNumber,
        userId: orderData.userId,
        subtotal,
        tax,
        shipping,
        total,
        notes: orderData.notes,
        couponCode: orderData.couponCode,
        shippingAddress: {
          create: orderData.shippingAddress
        },
        billingAddress: orderData.billingAddress ? {
          create: orderData.billingAddress
        } : undefined,
        items: {
          create: orderData.items.map((item: any) => ({
            productId: item.productId,
            productSku: item.productSku,
            productName: item.productName,
            quantity: item.quantity,
            price: item.price,
            total: item.price * item.quantity
          }))
        },
        statusHistory: {
          create: {
            status: 'PENDING',
            notes: 'Order created'
          }
        }
      },
      include: {
        items: true,
        shippingAddress: true,
        billingAddress: true,
        statusHistory: true
      }
    });

    res.status(201).json(order);
  } catch (error) {
    next(error);
  }
};

export const getOrders = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prisma = (req as any).prisma as PrismaClient;
    const { page = 1, limit = 20, status, userId, startDate, endDate } = req.query;

    const where: any = {};
    if (status) where.status = status;
    if (userId) where.userId = userId;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }

    const orders = await prisma.order.findMany({
      where,
      include: {
        items: true,
        shippingAddress: true,
        billingAddress: true
      },
      skip: (Number(page) - 1) * Number(limit),
      take: Number(limit),
      orderBy: { createdAt: 'desc' }
    });

    const total = await prisma.order.count({ where });

    res.json({
      orders,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error) {
    next(error);
  }
};

// Add other controller methods...
```

#### **D. Setup Environment & Run Migrations**
```bash
# Create .env file
echo "DATABASE_URL=postgresql://postgres:postgres@localhost:5432/orders?schema=public" > .env
echo "PORT=3004" >> .env

# Install dependencies and generate Prisma client
npm install
npm run db:generate
npm run db:migrate
```

### 💳 **2. Payment Service - Stripe Integration**

#### **A. Create Payment Models**
Create `src/types/payment.ts`:
```typescript
export interface PaymentIntent {
  id: string;
  amount: number;
  currency: string;
  orderId: string;
  userId: string;
  status: 'pending' | 'processing' | 'succeeded' | 'failed' | 'cancelled';
  paymentMethod?: string;
  stripePaymentIntentId?: string;
  metadata?: any;
}

export interface CreatePaymentRequest {
  orderId: string;
  amount: number;
  currency: string;
  paymentMethodId: string;
  userId: string;
}

export interface RefundRequest {
  paymentId: string;
  amount?: number;
  reason?: string;
}
```

#### **B. Create Stripe Service**
Create `src/services/stripeService.ts`:
```typescript
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2023-10-16'
});

export class StripeService {
  async createPaymentIntent(amount: number, currency: string, metadata?: any) {
    return await stripe.paymentIntents.create({
      amount: amount * 100, // Convert to cents
      currency,
      metadata,
      automatic_payment_methods: {
        enabled: true
      }
    });
  }

  async confirmPayment(paymentIntentId: string, paymentMethodId: string) {
    return await stripe.paymentIntents.confirm(paymentIntentId, {
      payment_method: paymentMethodId
    });
  }

  async createRefund(paymentIntentId: string, amount?: number) {
    return await stripe.refunds.create({
      payment_intent: paymentIntentId,
      amount: amount ? amount * 100 : undefined
    });
  }

  async handleWebhook(body: Buffer, signature: string) {
    return stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  }
}

export const stripeService = new StripeService();
```

#### **C. Environment Setup**
```bash
cd services/payment-service

# Create .env file
echo "DATABASE_URL=postgresql://postgres:postgres@localhost:5432/payments?schema=public" > .env
echo "PORT=3005" >> .env
echo "STRIPE_SECRET_KEY=sk_test_your_stripe_secret_key" >> .env
echo "STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret" >> .env

npm install
```

### 📦 **3. Inventory Service - Redis Integration**

#### **A. Create Redis Client**
Create `src/services/redisService.ts`:
```typescript
import Redis from 'ioredis';

class RedisService {
  private client: Redis;

  constructor() {
    this.client = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || 'redis123',
      retryDelayOnFailover: 100,
      maxRetriesPerRequest: 3
    });
  }

  // Inventory operations
  async getStock(productId: string): Promise<number> {
    const stock = await this.client.get(`inventory:${productId}`);
    return stock ? parseInt(stock) : 0;
  }

  async updateStock(productId: string, quantity: number): Promise<void> {
    await this.client.set(`inventory:${productId}`, quantity);
  }

  async reserveStock(productId: string, quantity: number, reservationId: string): Promise<boolean> {
    const available = await this.getStock(productId);
    if (available >= quantity) {
      await this.client.multi()
        .decrby(`inventory:${productId}`, quantity)
        .set(`reservation:${reservationId}`, JSON.stringify({
          productId,
          quantity,
          timestamp: Date.now()
        }), 'EX', 900) // 15 minutes expiry
        .exec();
      return true;
    }
    return false;
  }

  async releaseReservation(reservationId: string): Promise<void> {
    const reservation = await this.client.get(`reservation:${reservationId}`);
    if (reservation) {
      const { productId, quantity } = JSON.parse(reservation);
      await this.client.multi()
        .incrby(`inventory:${productId}`, quantity)
        .del(`reservation:${reservationId}`)
        .exec();
    }
  }
}

export const redisService = new RedisService();
```

#### **B. Create Inventory Controller**
Create `src/controllers/inventoryController.ts`:
```typescript
import { Request, Response, NextFunction } from 'express';
import { redisService } from '../services/redisService';
import { v4 as uuidv4 } from 'uuid';

export const getStock = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { productId } = req.params;
    const stock = await redisService.getStock(productId);
    
    res.json({
      productId,
      stock,
      available: stock > 0,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    next(error);
  }
};

export const updateStock = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { productId } = req.params;
    const { quantity } = req.body;
    
    await redisService.updateStock(productId, quantity);
    
    res.json({
      productId,
      stock: quantity,
      message: 'Stock updated successfully'
    });
  } catch (error) {
    next(error);
  }
};

export const reserveStock = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { productId, quantity } = req.body;
    const reservationId = uuidv4();
    
    const success = await redisService.reserveStock(productId, quantity, reservationId);
    
    if (success) {
      res.json({
        reservationId,
        productId,
        quantity,
        message: 'Stock reserved successfully',
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString()
      });
    } else {
      res.status(400).json({
        error: 'Insufficient stock',
        productId,
        requestedQuantity: quantity
      });
    }
  } catch (error) {
    next(error);
  }
};
```

### 📧 **4. Notification Service - RabbitMQ & Email**

#### **A. Create RabbitMQ Connection**
Create `src/services/rabbitMQService.ts`:
```typescript
import amqp, { Connection, Channel } from 'amqplib';

class RabbitMQService {
  private connection: Connection | null = null;
  private channel: Channel | null = null;

  async connect(): Promise<void> {
    try {
      this.connection = await amqp.connect(
        process.env.RABBITMQ_URL || 'amqp://admin:admin123@localhost:5672'
      );
      this.channel = await this.connection.createChannel();

      // Setup exchanges and queues
      await this.setupQueues();
      
      console.log('Connected to RabbitMQ');
    } catch (error) {
      console.error('RabbitMQ connection failed:', error);
      throw error;
    }
  }

  private async setupQueues(): Promise<void> {
    if (!this.channel) throw new Error('Channel not initialized');

    // Declare exchanges
    await this.channel.assertExchange('notifications', 'direct', { durable: true });

    // Declare queues
    await this.channel.assertQueue('email.notifications', { durable: true });
    await this.channel.assertQueue('sms.notifications', { durable: true });

    // Bind queues to exchanges
    await this.channel.bindQueue('email.notifications', 'notifications', 'email');
    await this.channel.bindQueue('sms.notifications', 'notifications', 'sms');
  }

  async consumeEmailNotifications(callback: (message: any) => Promise<void>): Promise<void> {
    if (!this.channel) throw new Error('Channel not initialized');

    await this.channel.consume('email.notifications', async (msg) => {
      if (msg) {
        try {
          const notification = JSON.parse(msg.content.toString());
          await callback(notification);
          this.channel!.ack(msg);
        } catch (error) {
          console.error('Error processing email notification:', error);
          this.channel!.nack(msg, false, true);
        }
      }
    });
  }

  async publishNotification(type: 'email' | 'sms', data: any): Promise<void> {
    if (!this.channel) throw new Error('Channel not initialized');

    await this.channel.publish(
      'notifications',
      type,
      Buffer.from(JSON.stringify(data)),
      { persistent: true }
    );
  }
}

export const rabbitMQService = new RabbitMQService();
```

#### **B. Create Email Service**
Create `src/services/emailService.ts`:
```typescript
import nodemailer from 'nodemailer';

class EmailService {
  private transporter: nodemailer.Transporter;

  constructor() {
    this.transporter = nodemailer.createTransporter({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }

  async sendOrderConfirmation(to: string, orderData: any): Promise<void> {
    const html = `
      <h2>Order Confirmation</h2>
      <p>Thank you for your order!</p>
      <p><strong>Order Number:</strong> ${orderData.orderNumber}</p>
      <p><strong>Total:</strong> $${orderData.total}</p>
      <h3>Items:</h3>
      <ul>
        ${orderData.items.map((item: any) => `
          <li>${item.productName} - Qty: ${item.quantity} - $${item.total}</li>
        `).join('')}
      </ul>
    `;

    await this.transporter.sendMail({
      from: process.env.FROM_EMAIL || 'noreply@cloudmart.com',
      to,
      subject: `Order Confirmation - ${orderData.orderNumber}`,
      html
    });
  }

  async sendShippingNotification(to: string, orderData: any): Promise<void> {
    const html = `
      <h2>Your Order Has Shipped!</h2>
      <p>Your order ${orderData.orderNumber} is on its way!</p>
      <p><strong>Tracking Number:</strong> ${orderData.trackingNumber}</p>
      <p><strong>Estimated Delivery:</strong> ${orderData.estimatedDelivery}</p>
    `;

    await this.transporter.sendMail({
      from: process.env.FROM_EMAIL || 'noreply@cloudmart.com',
      to,
      subject: `Order Shipped - ${orderData.orderNumber}`,
      html
    });
  }
}

export const emailService = new EmailService();
```

---

## 🔧 **CONFIGURATION TASKS**

### **1. Update Docker Compose**
Add service configurations to `docker-compose.yml`:
```yaml
services:
  # Add to existing services
  
  order-service:
    build: ./services/order-service
    ports:
      - "3004:3004"
    environment:
      - DATABASE_URL=postgresql://postgres:postgres@postgres:5432/orders
      - PORT=3004
    depends_on:
      - postgres
      
  payment-service:
    build: ./services/payment-service
    ports:
      - "3005:3005"
    environment:
      - DATABASE_URL=postgresql://postgres:postgres@postgres:5432/payments
      - PORT=3005
      - STRIPE_SECRET_KEY=${STRIPE_SECRET_KEY}
    depends_on:
      - postgres
      
  inventory-service:
    build: ./services/inventory-service
    ports:
      - "3006:3006"
    environment:
      - REDIS_HOST=redis
      - REDIS_PASSWORD=redis123
      - PORT=3006
    depends_on:
      - redis
      
  notification-service:
    build: ./services/notification-service
    ports:
      - "3007:3007"
    environment:
      - RABBITMQ_URL=amqp://admin:admin123@rabbitmq:5672
      - PORT=3007
      - SMTP_HOST=${SMTP_HOST}
      - SMTP_USER=${SMTP_USER}
      - SMTP_PASS=${SMTP_PASS}
    depends_on:
      - rabbitmq
```

### **2. Create Missing Dockerfiles**
For each service, create `Dockerfile`:
```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .
RUN npm run build

EXPOSE 300X

CMD ["npm", "start"]
```

### **3. Update Root Package.json Scripts**
Add comprehensive service management:
```json
{
  "scripts": {
    "dev:all": "concurrently --kill-others --prefix \"[{name}]\" --names \"gateway,user,product,order,payment,inventory,notification\" \"npm run dev:api-gateway\" \"npm run dev:user-service\" \"npm run dev:product-service\" \"npm run dev:order-service\" \"npm run dev:payment-service\" \"npm run dev:inventory-service\" \"npm run dev:notification-service\"",
    "install:all": "npm install && npm install --workspaces",
    "build:all": "npm run build --workspaces",
    "test:all": "npm run test --workspaces",
    "migrate:all": "npm run db:migrate --workspaces --if-present"
  }
}
```

---

## ✅ **VERIFICATION CHECKLIST**

### **Service Health Checks**
```bash
# Test all service endpoints
curl http://localhost:3000/health  # API Gateway
curl http://localhost:3002/health  # Product Service
curl http://localhost:3003/health  # User Service
curl http://localhost:3004/health  # Order Service
curl http://localhost:3005/health  # Payment Service
curl http://localhost:3006/health  # Inventory Service
curl http://localhost:3007/health  # Notification Service
```

### **Database Connections**
```bash
# Test database connectivity
npm run db:studio  # Open Prisma Studio
docker exec -it cloudmart-postgres psql -U postgres -l
docker exec -it cloudmart-mongodb mongo admin -u admin -p admin123
docker exec -it cloudmart-redis redis-cli -a redis123 ping
```

### **Message Queue & Cache**
```bash
# Test RabbitMQ
curl -u admin:admin123 http://localhost:15672/api/overview

# Test Redis
docker exec -it cloudmart-redis redis-cli -a redis123 info
```

### **End-to-End Flow Test**
```bash
# 1. Register user
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123","firstName":"John","lastName":"Doe"}'

# 2. Get products
curl http://localhost:3000/api/products

# 3. Create order
curl -X POST http://localhost:3000/api/orders \
  -H "Content-Type: application/json" \
  -d '{"userId":"user-id","items":[{"productId":"product-id","quantity":1,"price":29.99}]}'

# 4. Process payment
curl -X POST http://localhost:3000/api/payments \
  -H "Content-Type: application/json" \
  -d '{"orderId":"order-id","amount":29.99,"paymentMethodId":"pm_card_visa"}'

# 5. Check inventory
curl http://localhost:3000/api/inventory/product-id
```

---

## 🎯 **SUCCESS CRITERIA**

### **✅ All Services Running**
- [ ] All 7 microservices start without errors
- [ ] Health checks return 200 status
- [ ] Database connections established
- [ ] Message queues processing

### **✅ API Gateway Routing**
- [ ] All service endpoints accessible via gateway
- [ ] Request/response logging working
- [ ] Error handling and timeouts configured
- [ ] Load balancing and failover tested

### **✅ Data Flow**
- [ ] User registration and authentication
- [ ] Product catalog browsing and search
- [ ] Order creation and processing
- [ ] Payment processing (test mode)
- [ ] Inventory updates in real-time
- [ ] Email notifications sent

### **✅ Monitoring & Observability**
- [ ] Prometheus metrics collection
- [ ] Grafana dashboards displaying data
- [ ] Jaeger traces for requests
- [ ] Centralized logging in Kibana
- [ ] Service dependency maps

---

## 🚀 **DEPLOYMENT READY**

Once all tasks are completed:

1. **Documentation Updated**: API docs, deployment guides
2. **Testing Complete**: Unit, integration, and e2e tests passing
3. **Security Hardened**: Input validation, authentication, authorization
4. **Performance Optimized**: Database queries, caching, connection pooling
5. **Monitoring Configured**: Alerts, dashboards, log aggregation

**Result**: Production-ready enterprise e-commerce microservices platform demonstrating senior-level engineering skills and modern architectural patterns.

---

**Estimated Completion Time**: 3-5 days of focused development
**Difficulty Level**: Intermediate to Advanced
**Skills Demonstrated**: Full-stack microservices architecture, DevOps, cloud-native development