import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { NotFoundError, BadRequestError, ConflictError } from '../middleware/errorHandler';
import winston from 'winston';

// Configure logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'order-service' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

interface OrderItem {
  productId: string;
  productSku: string;
  productName: string;
  quantity: number;
  price: number;
}

interface Address {
  firstName: string;
  lastName: string;
  company?: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phone?: string;
}

interface CreateOrderRequest {
  userId: string;
  items: OrderItem[];
  shippingAddress: Address;
  billingAddress?: Address;
  notes?: string;
  couponCode?: string;
}

// Create new order
export const createOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prisma = (req as any).prisma as PrismaClient;
    const orderData: CreateOrderRequest = req.body;
    const requestId = req.headers['x-request-id'] as string;

    logger.info('Creating new order', {
      requestId,
      userId: orderData.userId,
      itemsCount: orderData.items.length
    });

    // Generate unique order number
    const orderNumber = `ORD-${Date.now()}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`;

    // Calculate totals
    const subtotal = orderData.items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const taxRate = 0.08; // 8% tax rate (should come from configuration)
    const tax = Math.round(subtotal * taxRate * 100) / 100;
    const shippingCost = subtotal > 100 ? 0 : 10; // Free shipping over $100
    const discount = 0; // TODO: Apply coupon discount logic
    const total = Math.round((subtotal + tax + shippingCost - discount) * 100) / 100;

    // Validate items
    if (!orderData.items || orderData.items.length === 0) {
      throw new BadRequestError('Order must contain at least one item');
    }

    // Create order with nested data
    const order = await prisma.order.create({
      data: {
        orderNumber,
        userId: orderData.userId,
        status: 'PENDING',
        subtotal,
        tax,
        shipping: shippingCost,
        discount,
        total,
        currency: 'USD',
        notes: orderData.notes,
        couponCode: orderData.couponCode,
        shippingAddress: {
          create: orderData.shippingAddress
        },
        billingAddress: orderData.billingAddress ? {
          create: orderData.billingAddress
        } : undefined,
        items: {
          create: orderData.items.map(item => ({
            productId: item.productId,
            productSku: item.productSku,
            productName: item.productName,
            quantity: item.quantity,
            price: item.price,
            total: Math.round(item.price * item.quantity * 100) / 100
          }))
        },
        statusHistory: {
          create: {
            status: 'PENDING',
            notes: 'Order created',
            createdBy: orderData.userId
          }
        }
      },
      include: {
        items: true,
        shippingAddress: true,
        billingAddress: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    logger.info('Order created successfully', {
      requestId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      total: order.total
    });

    // TODO: Publish order created event to RabbitMQ
    // await publishEvent('order.created', order);

    res.status(201).json({
      success: true,
      data: order,
      message: 'Order created successfully'
    });

  } catch (error) {
    logger.error('Failed to create order', {
      requestId: req.headers['x-request-id'],
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.body.userId
    });
    next(error);
  }
};

// Get orders with filtering and pagination
export const getOrders = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prisma = (req as any).prisma as PrismaClient;
    const requestId = req.headers['x-request-id'] as string;

    const {
      page = 1,
      limit = 20,
      status,
      userId,
      startDate,
      endDate,
      minTotal,
      maxTotal
    } = req.query;

    // Build filter conditions
    const where: any = {};

    if (status) {
      where.status = status;
    }

    if (userId) {
      where.userId = userId;
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt.gte = new Date(startDate as string);
      }
      if (endDate) {
        where.createdAt.lte = new Date(endDate as string);
      }
    }

    if (minTotal || maxTotal) {
      where.total = {};
      if (minTotal) {
        where.total.gte = parseFloat(minTotal as string);
      }
      if (maxTotal) {
        where.total.lte = parseFloat(maxTotal as string);
      }
    }

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string)));
    const skip = (pageNum - 1) * limitNum;

    logger.info('Fetching orders', {
      requestId,
      filters: where,
      pagination: { page: pageNum, limit: limitNum }
    });

    // Get orders with pagination
    const [orders, totalCount] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          items: true,
          shippingAddress: true,
          billingAddress: true,
          statusHistory: {
            orderBy: { createdAt: 'desc' },
            take: 1 // Only latest status
          }
        },
        skip,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.order.count({ where })
    ]);

    const totalPages = Math.ceil(totalCount / limitNum);

    res.json({
      success: true,
      data: {
        orders,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: totalCount,
          pages: totalPages,
          hasNext: pageNum < totalPages,
          hasPrev: pageNum > 1
        }
      }
    });

  } catch (error) {
    logger.error('Failed to fetch orders', {
      requestId: req.headers['x-request-id'],
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    next(error);
  }
};

// Get order by ID
export const getOrderById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prisma = (req as any).prisma as PrismaClient;
    const { id } = req.params;
    const requestId = req.headers['x-request-id'] as string;

    logger.info('Fetching order by ID', { requestId, orderId: id });

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        shippingAddress: true,
        billingAddress: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    if (!order) {
      throw new NotFoundError('Order', id);
    }

    res.json({
      success: true,
      data: order
    });

  } catch (error) {
    logger.error('Failed to fetch order', {
      requestId: req.headers['x-request-id'],
      error: error instanceof Error ? error.message : 'Unknown error',
      orderId: req.params.id
    });
    next(error);
  }
};

// Update order status
export const updateOrderStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prisma = (req as any).prisma as PrismaClient;
    const { id } = req.params;
    const { status, notes } = req.body;
    const requestId = req.headers['x-request-id'] as string;

    logger.info('Updating order status', {
      requestId,
      orderId: id,
      newStatus: status
    });

    // Check if order exists
    const existingOrder = await prisma.order.findUnique({
      where: { id },
      select: { id: true, status: true, orderNumber: true }
    });

    if (!existingOrder) {
      throw new NotFoundError('Order', id);
    }

    // Validate status transition
    const validTransitions: { [key: string]: string[] } = {
      'PENDING': ['CONFIRMED', 'CANCELLED'],
      'CONFIRMED': ['PROCESSING', 'CANCELLED'],
      'PROCESSING': ['SHIPPED', 'CANCELLED'],
      'SHIPPED': ['DELIVERED'],
      'DELIVERED': ['REFUNDED'],
      'CANCELLED': [],
      'REFUNDED': []
    };

    const allowedStatuses = validTransitions[existingOrder.status] || [];
    if (!allowedStatuses.includes(status)) {
      throw new BadRequestError(
        `Cannot change order status from ${existingOrder.status} to ${status}`
      );
    }

    // Update order status and add history entry
    const updatedOrder = await prisma.order.update({
      where: { id },
      data: {
        status,
        updatedAt: new Date(),
        statusHistory: {
          create: {
            status,
            notes: notes || `Order status changed to ${status}`,
            createdBy: 'system' // TODO: Get from authenticated user
          }
        }
      },
      include: {
        items: true,
        shippingAddress: true,
        billingAddress: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    logger.info('Order status updated successfully', {
      requestId,
      orderId: id,
      oldStatus: existingOrder.status,
      newStatus: status
    });

    // TODO: Publish status change event
    // await publishEvent('order.status_changed', { orderId: id, oldStatus: existingOrder.status, newStatus: status });

    res.json({
      success: true,
      data: updatedOrder,
      message: `Order status updated to ${status}`
    });

  } catch (error) {
    logger.error('Failed to update order status', {
      requestId: req.headers['x-request-id'],
      error: error instanceof Error ? error.message : 'Unknown error',
      orderId: req.params.id
    });
    next(error);
  }
};

// Get orders for a specific user
export const getUserOrders = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prisma = (req as any).prisma as PrismaClient;
    const { userId } = req.params;
    const { page = 1, limit = 20, status } = req.query;
    const requestId = req.headers['x-request-id'] as string;

    logger.info('Fetching user orders', { requestId, userId });

    const where: any = { userId };
    if (status) {
      where.status = status;
    }

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string)));
    const skip = (pageNum - 1) * limitNum;

    const [orders, totalCount] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          items: true,
          shippingAddress: true,
          statusHistory: {
            orderBy: { createdAt: 'desc' },
            take: 1
          }
        },
        skip,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.order.count({ where })
    ]);

    const totalPages = Math.ceil(totalCount / limitNum);

    res.json({
      success: true,
      data: {
        orders,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: totalCount,
          pages: totalPages
        }
      }
    });

  } catch (error) {
    logger.error('Failed to fetch user orders', {
      requestId: req.headers['x-request-id'],
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.params.userId
    });
    next(error);
  }
};

// Cancel order
export const cancelOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prisma = (req as any).prisma as PrismaClient;
    const { id } = req.params;
    const requestId = req.headers['x-request-id'] as string;

    logger.info('Cancelling order', { requestId, orderId: id });

    const order = await prisma.order.findUnique({
      where: { id },
      select: { id: true, status: true, orderNumber: true }
    });

    if (!order) {
      throw new NotFoundError('Order', id);
    }

    // Check if order can be cancelled
    const cancellableStatuses = ['PENDING', 'CONFIRMED', 'PROCESSING'];
    if (!cancellableStatuses.includes(order.status)) {
      throw new ConflictError(`Cannot cancel order with status ${order.status}`);
    }

    const cancelledOrder = await prisma.order.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        updatedAt: new Date(),
        statusHistory: {
          create: {
            status: 'CANCELLED',
            notes: 'Order cancelled by request',
            createdBy: 'system' // TODO: Get from authenticated user
          }
        }
      },
      include: {
        items: true,
        shippingAddress: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    logger.info('Order cancelled successfully', {
      requestId,
      orderId: id,
      orderNumber: order.orderNumber
    });

    // TODO: Publish cancellation event and restore inventory
    // await publishEvent('order.cancelled', cancelledOrder);

    res.json({
      success: true,
      data: cancelledOrder,
      message: 'Order cancelled successfully'
    });

  } catch (error) {
    logger.error('Failed to cancel order', {
      requestId: req.headers['x-request-id'],
      error: error instanceof Error ? error.message : 'Unknown error',
      orderId: req.params.id
    });
    next(error);
  }
};

// Update tracking information
export const updateTracking = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prisma = (req as any).prisma as PrismaClient;
    const { id } = req.params;
    const { trackingNumber, carrier, estimatedDelivery } = req.body;
    const requestId = req.headers['x-request-id'] as string;

    logger.info('Updating order tracking', {
      requestId,
      orderId: id,
      trackingNumber
    });

    const order = await prisma.order.findUnique({
      where: { id },
      select: { id: true, status: true }
    });

    if (!order) {
      throw new NotFoundError('Order', id);
    }

    // Only allow tracking updates for shipped orders
    if (order.status !== 'SHIPPED') {
      throw new BadRequestError('Tracking information can only be added to shipped orders');
    }

    // TODO: Add tracking fields to schema
    // For now, we'll add it to the status history as notes
    const trackingInfo = {
      trackingNumber,
      carrier,
      estimatedDelivery,
      updatedAt: new Date().toISOString()
    };

    const updatedOrder = await prisma.order.update({
      where: { id },
      data: {
        statusHistory: {
          create: {
            status: 'SHIPPED',
            notes: `Tracking updated: ${JSON.stringify(trackingInfo)}`,
            createdBy: 'system'
          }
        }
      },
      include: {
        items: true,
        shippingAddress: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    logger.info('Order tracking updated successfully', {
      requestId,
      orderId: id,
      trackingNumber
    });

    res.json({
      success: true,
      data: updatedOrder,
      message: 'Tracking information updated successfully'
    });

  } catch (error) {
    logger.error('Failed to update tracking', {
      requestId: req.headers['x-request-id'],
      error: error instanceof Error ? error.message : 'Unknown error',
      orderId: req.params.id
    });
    next(error);
  }
};
