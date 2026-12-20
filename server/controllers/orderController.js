import mongoose from 'mongoose';
import Order from '../models/order.js';
import Shop from '../models/shop.js';
import Customer from '../models/customer.js';
import TransferSession from '../models/transferSession.js';
import {
  computeExpiresAt,
  generateOpaqueToken,
  generateOrderNumber,
  hashToken,
} from '../utils/crypto.js';
import { upsertCustomerForShop } from './customerController.js';
import { recordAudit } from '../utils/audit.js';

const emitOrderStatusUpdate = async (req, order) => {
  const io = req.app.get('io');
  if (!io || !order) return false;
  const room = `order:${order._id}`;
  io.to(room).emit('order:status', {
    orderId: String(order._id),
    orderNumber: order.orderNumber,
    status: order.status,
    totalAmount: order.totalAmount,
    priceFinalized: order.priceFinalized,
    completedAt: order.completedAt,
    completionNotification: order.completionNotification,
    messages: order.messages || [],
    updatedAt: order.updatedAt,
  });
  try {
    const sockets = await io.in(room).fetchSockets();
    return sockets.length > 0;
  } catch {
    return false;
  }
};

export const createOrder = async (req, res) => {
  try {
    const shop = req.shop;
    const data = req.validatedBody;

    let customer = null;
    if (data.customerId) {
      customer = await Customer.findOne({ _id: data.customerId, shopId: shop._id });
      if (!customer) {
        return res.status(404).json({ error: 'CUSTOMER_NOT_FOUND', message: 'Customer not found for this shop' });
      }
    } else if (data.customer) {
      customer = await upsertCustomerForShop({
        shopId: shop._id,
        ...data.customer,
      });
    } else {
      return res.status(400).json({
        error: 'CUSTOMER_REQUIRED',
        message: 'Customer ID or customer details required',
      });
    }

    if (data.transferId) {
      const existingForTransfer = await Order.findOne({
        shopId: shop._id,
        transferId: data.transferId,
      });
      if (existingForTransfer) {
        return res.status(200).json({ order: existingForTransfer });
      }
    }

    const retentionDays = shop.settings?.documentRetentionDays || 7;
    const expiresAt = computeExpiresAt(retentionDays);
    const orderNumber = generateOrderNumber();
    const trackingToken = generateOpaqueToken(24);
    const trackingTokenHash = hashToken(trackingToken);

    const order = await Order.create({
      shopId: shop._id,
      customerId: customer._id,
      transferId: data.transferId || null,
      orderNumber,
      serviceName: data.serviceName || 'Document Printing',
      files: data.files,
      printDetails: data.printDetails,
      status: 'pending',
      totalAmount: data.totalAmount || 0,
      priceFinalized: (data.totalAmount || 0) > 0,
      priceFinalizedAt: (data.totalAmount || 0) > 0 ? new Date() : null,
      trackingTokenHash,
      expiresAt,
    });

    await Customer.updateOne(
      { _id: customer._id, shopId: shop._id },
      { $inc: { totalOrders: 1 }, $set: { lastOrderAt: new Date() } }
    );

    if (data.transferId) {
      await TransferSession.updateOne(
        { _id: data.transferId, shopId: shop._id },
        { $set: { status: 'completed' } }
      );
    }

    await recordAudit({
      shopId: shop._id,
      actorUserId: req.user._id,
      action: 'ORDER_CREATE',
      targetType: 'Order',
      targetId: order._id,
      metadata: {
        orderNumber: order.orderNumber,
        fileCount: order.files.length,
      },
      ip: req.ip,
    });

    const populated = await Order.findById(order._id).populate('customerId', 'name phone email');
    return res.status(201).json({ order: populated, trackingToken });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const listOrders = async (req, res) => {
  try {
    const now = new Date();
    const query = {
      shopId: req.shop._id,
      expiresAt: { $gt: now },
    };

    const status = String(req.query.status || '').trim();
    if (status && status !== 'all') {
      query.status = status;
    }

    const orders = await Order.find(query)
      .populate('customerId', 'name phone email totalOrders')
      .sort({ createdAt: -1 })
      .limit(300);

    return res.status(200).json({ orders });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const getOrder = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid order ID' });
    }

    const order = await Order.findOne({
      _id: id,
      shopId: req.shop._id,
      expiresAt: { $gt: new Date() },
    }).populate('customerId', 'name phone email');

    if (!order) {
      return res.status(404).json({ error: 'ORDER_NOT_FOUND', message: 'Order not found or expired' });
    }

    return res.status(200).json({ order });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid order ID' });
    }

    const { status, message, notifyChannel } = req.validatedBody;
    const now = new Date();

    const order = await Order.findOne({
      _id: id,
      shopId: req.shop._id,
      expiresAt: { $gt: now },
    });

    if (!order) {
      return res.status(404).json({ error: 'ORDER_NOT_FOUND', message: 'Order not found or expired' });
    }

    order.status = status;
    if (status === 'completed') {
      order.completedAt = now;
      if (message) {
        order.completionNotification = {
          sent: true,
          message,
          channel: notifyChannel || 'in_app',
          sentAt: now,
        };
        if (!Array.isArray(order.messages)) {
          order.messages = [];
        }
        order.messages.push({ sender: 'shop', text: message, sentAt: now });
      }
    }

    await order.save({ validateModifiedOnly: true });
    await order.populate('customerId', 'name phone email');

    await recordAudit({
      shopId: req.shop._id,
      actorUserId: req.user._id,
      action: 'ORDER_STATUS_UPDATE',
      targetType: 'Order',
      targetId: order._id,
      metadata: { status, notified: Boolean(message && status === 'completed') },
      ip: req.ip,
    });

    await emitOrderStatusUpdate(req, order);

    return res.status(200).json({ order });
  } catch (error) {
    console.error('updateOrderStatus error:', error);
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const notifyCustomerOrder = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid order ID' });
    }

    const { message, channel } = req.validatedBody;
    const now = new Date();

    const order = await Order.findOne({
      _id: id,
      shopId: req.shop._id,
      expiresAt: { $gt: now },
    });

    if (!order) {
      return res.status(404).json({ error: 'ORDER_NOT_FOUND', message: 'Order not found or expired' });
    }

    order.completionNotification = {
      sent: true,
      message,
      channel: channel || 'in_app',
      sentAt: now,
    };
    if (!Array.isArray(order.messages)) {
      order.messages = [];
    }
    order.messages.push({
      sender: 'shop',
      text: message,
      sentAt: now,
    });

    await order.save({ validateModifiedOnly: true });
    await order.populate('customerId', 'name phone email');

    await recordAudit({
      shopId: req.shop._id,
      actorUserId: req.user._id,
      action: 'ORDER_CUSTOMER_NOTIFY',
      targetType: 'Order',
      targetId: order._id,
      metadata: { channel: channel || 'in_app' },
      ip: req.ip,
    });

    const deliveredLive = await emitOrderStatusUpdate(req, order);

    return res.status(200).json({ order, deliveredLive });
  } catch (error) {
    console.error('notifyCustomerOrder error:', error);
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const getPublicOrderStatus = async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const orderNumber = String(req.params.orderNumber || '').trim();
    const trackingToken = String(req.headers['x-tracking-token'] || '').trim();

    if (!trackingToken) {
      return res.status(401).json({
        error: 'TRACKING_TOKEN_REQUIRED',
        message: 'Tracking token required to view order status',
      });
    }

    const shop = await Shop.findOne({ slug }).select('_id businessName slug');
    if (!shop) {
      return res.status(404).json({ error: 'SHOP_NOT_FOUND', message: 'Shop not found' });
    }

    const order = await Order.findOne({
      shopId: shop._id,
      orderNumber,
      expiresAt: { $gt: new Date() },
    }).select(
      'orderNumber status totalAmount priceFinalized completedAt completionNotification messages trackingTokenHash updatedAt createdAt'
    );

    if (!order || !order.trackingTokenHash || hashToken(trackingToken) !== order.trackingTokenHash) {
      return res.status(403).json({
        error: 'INVALID_TRACKING_TOKEN',
        message: 'Order not found or invalid tracking token',
      });
    }

    return res.status(200).json({
      order: {
        _id: order._id,
        orderNumber: order.orderNumber,
        shopName: shop.businessName,
        shopSlug: shop.slug,
        status: order.status,
        totalAmount: order.totalAmount,
        priceFinalized: order.priceFinalized,
        completedAt: order.completedAt,
        completionNotification: order.completionNotification,
        messages: order.messages || [],
        updatedAt: order.updatedAt,
        createdAt: order.createdAt,
      },
    });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const updateOrderPricing = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid order ID' });
    }

    const { totalAmount, paymentStatus } = req.validatedBody;
    const updateFields = {
      totalAmount,
      priceFinalized: true,
      priceFinalizedAt: new Date(),
    };
    if (paymentStatus) {
      updateFields.paymentStatus = paymentStatus;
    }

    const order = await Order.findOneAndUpdate(
      { _id: id, shopId: req.shop._id, expiresAt: { $gt: new Date() } },
      { $set: updateFields },
      { returnDocument: 'after' }
    ).populate('customerId', 'name phone email');

    if (!order) {
      return res.status(404).json({ error: 'ORDER_NOT_FOUND', message: 'Order not found or expired' });
    }

    return res.status(200).json({ order });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const deleteOrder = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid order ID' });
    }

    const deleted = await Order.findOneAndDelete({ _id: id, shopId: req.shop._id });
    if (!deleted) {
      return res.status(404).json({ error: 'ORDER_NOT_FOUND', message: 'Order not found' });
    }

    await recordAudit({
      shopId: req.shop._id,
      actorUserId: req.user._id,
      action: 'ORDER_DELETE',
      targetType: 'Order',
      targetId: id,
      metadata: { orderNumber: deleted.orderNumber },
      ip: req.ip,
    });

    return res.status(200).json({ message: 'Order deleted successfully' });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};
