import express from 'express';
import {
  createShop,
  getMyShop,
  getMyShopQr,
  getPublicShopBySlug,
  getPublicShopDirectory,
  updateMyShop,
  updateMyShopSettings,
} from '../../controllers/shopController.js';
import { getPublicOrderStatus } from '../../controllers/orderController.js';
import protect from '../../middleware/authMiddleware.js';
import { requireShopOwner } from '../../middleware/shopOwnership.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createShopSchema,
  updateShopSchema,
  updateShopSettingsSchema,
} from '../../validation/schemas.js';

const router = express.Router();

router.get('/public', getPublicShopDirectory);
router.get('/me', protect, requireShopOwner, getMyShop);
router.patch('/me', protect, requireShopOwner, validateBody(updateShopSchema), updateMyShop);
router.patch(
  '/me/settings',
  protect,
  requireShopOwner,
  validateBody(updateShopSettingsSchema),
  updateMyShopSettings
);
router.get('/me/qr', protect, requireShopOwner, getMyShopQr);
router.post('/', protect, validateBody(createShopSchema), createShop);
router.get('/:slug/orders/:orderNumber/status', getPublicOrderStatus);
router.get('/:slug/public', getPublicShopBySlug);

export default router;
