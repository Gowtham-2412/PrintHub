import express from 'express';
import {
  acceptTransfer,
  cancelTransfer,
  createTransfer,
  getTransferDownloads,
  getTransfer,
  markTransferUploaded,
} from '../../controllers/transferController.js';
import protect from '../../middleware/authMiddleware.js';
import { transferLimiter } from '../../middleware/rateLimiters.js';
import { validateBody } from '../../middleware/validate.js';
import { cancelTransferSchema, createTransferSchema } from '../../validation/schemas.js';

export const shopTransferRouter = express.Router({ mergeParams: true });
shopTransferRouter.post('/', transferLimiter, validateBody(createTransferSchema), createTransfer);
shopTransferRouter.get('/:id', getTransfer);

export const transferActionRouter = express.Router();
transferActionRouter.post('/:id/accept', protect, acceptTransfer);
transferActionRouter.get('/:id/downloads', protect, getTransferDownloads);
transferActionRouter.post('/:id/uploaded', markTransferUploaded);
transferActionRouter.post('/:id/cancel', validateBody(cancelTransferSchema), cancelTransfer);
