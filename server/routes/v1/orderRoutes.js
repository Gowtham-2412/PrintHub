import express from 'express';
import {
  createOrder,
  deleteOrder,
  getOrder,
  listOrders,
  notifyCustomerOrder,
  updateOrderPricing,
  updateOrderStatus,
} from '../../controllers/orderController.js';
import protect from '../../middleware/authMiddleware.js';
import { requireShopOwner } from '../../middleware/shopOwnership.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createOrderSchema,
  notifyOrderSchema,
  updateOrderPricingSchema,
  updateOrderStatusSchema,
} from '../../validation/schemas.js';

const router = express.Router({ mergeParams: true });

router.use(protect, requireShopOwner);

router.post('/', validateBody(createOrderSchema), createOrder);
router.get('/', listOrders);
router.get('/:id', getOrder);
router.patch('/:id/status', validateBody(updateOrderStatusSchema), updateOrderStatus);
router.patch('/:id/pricing', validateBody(updateOrderPricingSchema), updateOrderPricing);
router.post('/:id/notify', validateBody(notifyOrderSchema), notifyCustomerOrder);
router.delete('/:id', deleteOrder);

export default router;
