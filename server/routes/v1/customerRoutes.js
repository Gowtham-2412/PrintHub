import express from 'express';
import {
  createOrUpdateCustomer,
  deleteCustomer,
  getCustomer,
  listCustomers,
  updateCustomer,
} from '../../controllers/customerController.js';
import protect from '../../middleware/authMiddleware.js';
import { requireShopOwner } from '../../middleware/shopOwnership.js';
import { validateBody } from '../../middleware/validate.js';
import { updateCustomerSchema, upsertCustomerSchema } from '../../validation/schemas.js';

const router = express.Router({ mergeParams: true });

router.use(protect, requireShopOwner);

router.post('/', validateBody(upsertCustomerSchema), createOrUpdateCustomer);
router.get('/', listCustomers);
router.get('/:id', getCustomer);
router.patch('/:id', validateBody(updateCustomerSchema), updateCustomer);
router.delete('/:id', deleteCustomer);

export default router;
