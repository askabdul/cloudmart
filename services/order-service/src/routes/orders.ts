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

// Cancel order
router.patch('/:id/cancel',
  validateRequest({ params: orderSchemas.orderParams }),
  orderController.cancelOrder
);

// Add tracking information
router.patch('/:id/tracking',
  validateRequest({
    params: orderSchemas.orderParams,
    body: orderSchemas.updateTracking
  }),
  orderController.updateTracking
);

export default router;
