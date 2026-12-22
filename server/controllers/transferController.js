import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import Shop from '../models/shop.js';
import User from '../models/user.js';
import TransferSession from '../models/transferSession.js';
import env from '../config/env.js';
import { computeExpiresAt, generateOpaqueToken, hashToken, maskPhone } from '../utils/crypto.js';
import { recordAudit } from '../utils/audit.js';
import {
  createB2DownloadUrls,
  createB2UploadUrls,
  verifyB2Object,
} from '../services/b2Service.js';

const getFileExtension = (name = '') => {
  const parts = String(name).toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
};

const getActorForTransfer = async (req, session) => {
  const transferToken = req.headers['x-transfer-token'];
  if (transferToken && hashToken(transferToken) === session.sessionTokenHash) {
    return { type: 'customer' };
  }

  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(header.slice(7).trim(), env.jwtSecret);
      const user = await User.findById(decoded.sub || decoded._id).select('_id role');
      if (user) {
        const shop = await Shop.findOne({ _id: session.shopId, ownerId: user._id });
        if (shop) {
          return { type: 'shop_owner', user, shop };
        }
      }
    } catch {
      return null;
    }
  }
  return null;
};

export const createTransfer = async (req, res) => {
  let session = null;
  try {
    const { shopId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(shopId)) {
      return res.status(400).json({ error: 'INVALID_SHOP_ID', message: 'Invalid shop ID' });
    }

    const shop = await Shop.findById(shopId);
    if (!shop || !shop.isActive) {
      return res.status(404).json({ error: 'SHOP_UNAVAILABLE', message: 'Shop is not active' });
    }

    if (!shop.settings?.acceptOrders) {
      return res.status(409).json({
        error: 'ORDERS_PAUSED',
        message: 'This shop is currently not accepting new print orders.',
      });
    }

    const data = req.validatedBody;
    if (shop.settings?.requireCustomerPhone && !String(data.customer.phone || '').trim()) {
      return res.status(400).json({
        error: 'PHONE_REQUIRED',
        message: 'Customer mobile number is required by this shop.',
      });
    }

    const maxBytes = (shop.settings?.maxFileSizeMB || 25) * 1024 * 1024;
    const allowedTypes = new Set(
      (shop.settings?.allowedFileTypes || []).map((ext) => ext.toLowerCase())
    );

    for (const file of data.files) {
      if (file.size > maxBytes) {
        return res.status(400).json({
          error: 'FILE_TOO_LARGE',
          message: `${file.originalName} exceeds the ${shop.settings.maxFileSizeMB} MB shop limit.`,
        });
      }
      const ext = getFileExtension(file.originalName);
      if (allowedTypes.size > 0 && !allowedTypes.has(ext)) {
        return res.status(400).json({
          error: 'FILE_TYPE_NOT_ALLOWED',
          message: `File type ".${ext || 'unknown'}" is not accepted by this shop.`,
        });
      }
    }

    const sessionToken = generateOpaqueToken(32);
    const sessionTokenHash = hashToken(sessionToken);
    const now = Date.now();
    const negotiationExpiresAt = new Date(now + env.transferNegotiationTtlMs);
    const retentionDays = Math.min(7, shop.settings?.documentRetentionDays || 7);
    const expiresAt = computeExpiresAt(retentionDays);

    session = await TransferSession.create({
      shopId: shop._id,
      customerSessionId: data.customerSessionId,
      sessionTokenHash,
      customerSummary: {
        name: data.customer.name,
        phoneMasked: maskPhone(data.customer.phone),
      },
      fileSummary: data.files,
      printDetails: data.printDetails,
      status: 'requested',
      negotiationExpiresAt,
      expiresAt,
    });

    const uploadUrls = await createB2UploadUrls(String(session._id), data.files);
    for (const signed of uploadUrls) {
      const file = session.fileSummary.find((item) => item.fileId === signed.fileId);
      if (file) {
        file.objectKey = signed.objectKey;
      }
    }
    await session.save();

    const io = req.app.get('io');
    if (io) {
      io.to(`shop:${shop._id}`).emit('transfer:incoming', {
        transferId: String(session._id),
        shopId: String(shop._id),
        customerSessionId: session.customerSessionId,
        customerSummary: session.customerSummary,
        fileSummary: session.fileSummary,
        printDetails: session.printDetails,
        status: session.status,
        negotiationExpiresAt: session.negotiationExpiresAt,
        createdAt: session.createdAt,
      });
    }

    return res.status(201).json({
      transfer: {
        _id: session._id,
        shopId: session.shopId,
        customerSessionId: session.customerSessionId,
        status: session.status,
        negotiationExpiresAt: session.negotiationExpiresAt,
        expiresAt: session.expiresAt,
      },
      sessionToken,
      uploadUrls,
    });
  } catch (error) {
    if (session) {
      try {
        await TransferSession.deleteOne({ _id: session._id });
      } catch (cleanupError) {
        console.error('Failed to clean up transfer session after B2 setup error:', cleanupError);
      }
    }
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const getTransfer = async (req, res) => {
  try {
    const { shopId, id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(shopId) || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid transfer or shop ID' });
    }

    const session = await TransferSession.findOne({ _id: id, shopId });
    if (!session) {
      return res.status(404).json({ error: 'TRANSFER_NOT_FOUND', message: 'Transfer session not found' });
    }

    const actor = await getActorForTransfer(req, session);
    if (!actor) {
      return res.status(403).json({ error: 'UNAUTHORIZED_TRANSFER', message: 'Access denied' });
    }

    const now = new Date();
    if (now > session.expiresAt) {
      return res.status(410).json({ error: 'TRANSFER_EXPIRED', message: 'Transfer session has expired' });
    }

    if (
      now > session.negotiationExpiresAt &&
      ['requested', 'uploaded', 'accepted', 'connecting'].includes(session.status)
    ) {
      session.status = 'expired';
      session.failureReason = 'Transfer session negotiation timed out';
      await session.save();
    }

    return res.status(200).json({
      transfer: {
        _id: session._id,
        shopId: session.shopId,
        customerSessionId: session.customerSessionId,
        customerSummary: session.customerSummary,
        fileSummary: session.fileSummary,
        printDetails: session.printDetails,
        status: session.status,
        failureReason: session.failureReason,
        negotiationExpiresAt: session.negotiationExpiresAt,
        expiresAt: session.expiresAt,
        createdAt: session.createdAt,
      },
    });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const acceptTransfer = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid transfer ID' });
    }

    const session = await TransferSession.findById(id);
    if (!session) {
      return res.status(404).json({ error: 'TRANSFER_NOT_FOUND', message: 'Transfer session not found' });
    }

    const shop = await Shop.findById(session.shopId);
    if (!shop || String(shop.ownerId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'SHOP_ACCESS_DENIED', message: 'Not authorized for this shop' });
    }

    const now = new Date();
    if (now > session.expiresAt || now > session.negotiationExpiresAt) {
      session.status = 'expired';
      await session.save();
      return res.status(410).json({ error: 'TRANSFER_EXPIRED', message: 'Transfer session has expired' });
    }

    if (!['requested', 'uploaded'].includes(session.status)) {
      return res.status(409).json({
        error: 'INVALID_TRANSFER_STATE',
        message: `Transfer cannot be accepted in "${session.status}" state`,
      });
    }

    session.status = 'accepted';
    await session.save();

    await recordAudit({
      shopId: shop._id,
      actorUserId: req.user._id,
      action: 'TRANSFER_ACCEPT',
      targetType: 'TransferSession',
      targetId: session._id,
      ip: req.ip,
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`transfer:${session._id}`).emit('transfer:accept', {
        transferId: String(session._id),
        shopId: String(shop._id),
      });
    }

    return res.status(200).json({
      transfer: {
        _id: session._id,
        shopId: session.shopId,
        status: session.status,
      },
    });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const markTransferUploaded = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid transfer ID' });
    }

    const session = await TransferSession.findById(id);
    if (!session) {
      return res.status(404).json({ error: 'TRANSFER_NOT_FOUND', message: 'Transfer session not found' });
    }

    const actor = await getActorForTransfer(req, session);
    if (!actor || actor.type !== 'customer') {
      return res.status(403).json({ error: 'UNAUTHORIZED_TRANSFER', message: 'Access denied' });
    }

    if (new Date() > session.expiresAt) {
      return res.status(410).json({ error: 'TRANSFER_EXPIRED', message: 'Transfer session has expired' });
    }
    if (['completed', 'cancelled', 'failed', 'rejected', 'expired'].includes(session.status)) {
      return res.status(409).json({
        error: 'INVALID_TRANSFER_STATE',
        message: `Files cannot be uploaded in "${session.status}" state`,
      });
    }

    for (const file of session.fileSummary) {
      if (!file.objectKey) {
        return res.status(409).json({
          error: 'UPLOAD_NOT_READY',
          message: 'Upload object key is missing',
        });
      }
      await verifyB2Object(file, file.objectKey);
      file.uploadedAt = new Date();
    }

    if (session.status === 'requested') {
      session.status = 'uploaded';
    }
    await session.save();

    const io = req.app.get('io');
    io?.to(`shop:${session.shopId}`).emit('transfer:uploaded', {
      transferId: String(session._id),
      shopId: String(session.shopId),
      status: session.status,
    });

    return res.status(200).json({
      transfer: {
        _id: session._id,
        status: session.status,
      },
    });
  } catch (error) {
    return res.status(400).json({
      error: 'UPLOAD_VERIFICATION_FAILED',
      message: error.message,
    });
  }
};

export const getTransferDownloads = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid transfer ID' });
    }

    const session = await TransferSession.findById(id);
    if (!session) {
      return res.status(404).json({ error: 'TRANSFER_NOT_FOUND', message: 'Transfer session not found' });
    }

    const actor = await getActorForTransfer(req, session);
    if (!actor || actor.type !== 'shop_owner') {
      return res.status(403).json({ error: 'UNAUTHORIZED_TRANSFER', message: 'Access denied' });
    }
    if (session.status !== 'accepted') {
      return res.status(409).json({
        error: 'INVALID_TRANSFER_STATE',
        message: `Files are not ready in "${session.status}" state`,
      });
    }
    if (session.fileSummary.some((file) => !file.uploadedAt || !file.objectKey)) {
      return res.status(409).json({
        error: 'UPLOAD_INCOMPLETE',
        message: 'Not all files have finished uploading',
      });
    }

    const downloadUrls = await createB2DownloadUrls(String(session._id), session.fileSummary);
    return res.status(200).json({ downloadUrls });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const cancelTransfer = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid transfer ID' });
    }

    const session = await TransferSession.findById(id);
    if (!session) {
      return res.status(404).json({ error: 'TRANSFER_NOT_FOUND', message: 'Transfer session not found' });
    }

    const actor = await getActorForTransfer(req, session);
    if (!actor) {
      return res.status(403).json({ error: 'UNAUTHORIZED_TRANSFER', message: 'Access denied' });
    }

    if (session.status === 'completed') {
      return res.status(409).json({
        error: 'ALREADY_COMPLETED',
        message: 'Completed transfer cannot be cancelled',
      });
    }

    const reason = req.validatedBody?.reason || 'Cancelled';
    session.status = 'cancelled';
    session.failureReason = reason;
    await session.save();

    if (actor.type === 'shop_owner') {
      await recordAudit({
        shopId: session.shopId,
        actorUserId: actor.user._id,
        action: 'TRANSFER_REJECT',
        targetType: 'TransferSession',
        targetId: session._id,
        metadata: { reason },
        ip: req.ip,
      });
    }

    const io = req.app.get('io');
    if (io) {
      const payload = {
        transferId: String(session._id),
        shopId: String(session.shopId),
        reason,
        cancelledBy: actor.type,
      };
      io.to(`transfer:${session._id}`).emit('transfer:cancelled', payload);
      io.to(`shop:${session.shopId}`).emit('transfer:cancelled', payload);
    }

    return res.status(200).json({
      transfer: {
        _id: session._id,
        status: session.status,
      },
    });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};
