import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { z } from 'zod';
import env, { isOriginAllowed } from '../config/env.js';
import Shop from '../models/shop.js';
import User from '../models/user.js';
import Order from '../models/order.js';
import TransferSession from '../models/transferSession.js';
import { hashToken } from '../utils/crypto.js';
import { recordAudit } from '../utils/audit.js';

const sdpSchema = z.object({
  transferId: z.string().trim().min(1),
  sdp: z.object({
    type: z.enum(['offer', 'answer']),
    sdp: z.string().min(1).max(65536),
  }),
});

const iceCandidateSchema = z.object({
  transferId: z.string().trim().min(1),
  candidate: z.object({
    candidate: z.string().max(4096),
    sdpMid: z.string().nullable().optional(),
    sdpMLineIndex: z.number().int().nullable().optional(),
    usernameFragment: z.string().nullable().optional(),
  }),
});

const transferStatusEventSchema = z.object({
  transferId: z.string().trim().min(1),
  reason: z.string().trim().max(300).optional(),
  orderId: z.string().trim().max(120).optional(),
  orderNumber: z.string().trim().max(60).optional(),
  trackingToken: z.string().trim().max(120).optional(),
});

const isRelayCandidateString = (candidateStr = '') => /\btyp\s+relay\b/i.test(candidateStr);

export const attachSignallingServer = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by Socket.IO CORS`));
      },
      credentials: true,
    },
    pingInterval: 15000,
    pingTimeout: 20000,
    maxHttpBufferSize: 128 * 1024, // Signalling only — never file payloads
  });

  // Track active sockets per shopId in memory
  const shopSockets = new Map();

  const addShopSocket = (shopId, socketId) => {
    const set = shopSockets.get(shopId) || new Set();
    set.add(socketId);
    shopSockets.set(shopId, set);
    return set.size;
  };

  const removeShopSocket = (shopId, socketId) => {
    const set = shopSockets.get(shopId);
    if (!set) return 0;
    set.delete(socketId);
    if (set.size === 0) {
      shopSockets.delete(shopId);
      return 0;
    }
    return set.size;
  };

  // Authenticate every socket before allowing room membership
  io.use(async (socket, next) => {
    try {
      const { accessToken, transferId, transferToken, publicShopId, orderId, trackingToken } =
        socket.handshake.auth || {};

      if (accessToken) {
        const decoded = jwt.verify(accessToken, env.jwtSecret);
        const userId = decoded.sub || decoded._id;
        const user = await User.findById(userId).select('_id role');
        if (!user) return next(new Error('UNAUTHORIZED'));

        const shop = await Shop.findOne({ ownerId: user._id }).select('_id slug');
        if (!shop) return next(new Error('SHOP_NOT_FOUND'));

        socket.data = {
          actorType: 'shop_owner',
          userId: String(user._id),
          shopId: String(shop._id),
          rateCount: 0,
          rateResetAt: Date.now() + 10000,
        };
        return next();
      }

      if (transferId && transferToken) {
        if (!mongoose.Types.ObjectId.isValid(transferId)) {
          return next(new Error('INVALID_TRANSFER'));
        }
        const session = await TransferSession.findById(transferId);
        if (!session) return next(new Error('TRANSFER_NOT_FOUND'));
        if (hashToken(transferToken) !== session.sessionTokenHash) {
          return next(new Error('UNAUTHORIZED_TRANSFER'));
        }
        if (new Date() > session.expiresAt) {
          return next(new Error('TRANSFER_EXPIRED'));
        }

        socket.data = {
          actorType: 'customer',
          transferId: String(session._id),
          shopId: String(session.shopId),
          customerSessionId: session.customerSessionId,
          rateCount: 0,
          rateResetAt: Date.now() + 10000,
        };
        return next();
      }

      if (orderId && trackingToken && mongoose.Types.ObjectId.isValid(orderId)) {
        const order = await Order.findById(orderId).select('shopId trackingTokenHash expiresAt');
        if (
          !order ||
          !order.trackingTokenHash ||
          hashToken(trackingToken) !== order.trackingTokenHash ||
          new Date() > order.expiresAt
        ) {
          return next(new Error('UNAUTHORIZED_ORDER_TRACKER'));
        }
        socket.data = {
          actorType: 'order_tracker',
          orderId: String(order._id),
          shopId: String(order.shopId),
          rateCount: 0,
          rateResetAt: Date.now() + 10000,
        };
        return next();
      }

      if (publicShopId && mongoose.Types.ObjectId.isValid(publicShopId)) {
        socket.data = {
          actorType: 'public_viewer',
          shopId: String(publicShopId),
          rateCount: 0,
          rateResetAt: Date.now() + 10000,
        };
        return next();
      }

      return next(new Error('UNAUTHORIZED'));
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  const checkSocketRateLimit = (socket) => {
    const now = Date.now();
    if (now > socket.data.rateResetAt) {
      socket.data.rateCount = 0;
      socket.data.rateResetAt = now + 10000;
    }
    socket.data.rateCount += 1;
    return socket.data.rateCount <= 120;
  };

  const authorizeTransferAccess = async (socket, transferId) => {
    if (!mongoose.Types.ObjectId.isValid(transferId)) return null;
    const session = await TransferSession.findById(transferId);
    if (!session) return null;

    if (new Date() > session.expiresAt) {
      return null;
    }

    if (socket.data.actorType === 'shop_owner') {
      if (String(session.shopId) !== socket.data.shopId) return null;
      return session;
    }

    if (socket.data.actorType === 'customer') {
      if (String(session._id) !== socket.data.transferId) return null;
      return session;
    }

    return null;
  };

  io.on('connection', async (socket) => {
    const { actorType, shopId, transferId, orderId } = socket.data;

    if (actorType === 'order_tracker') {
      socket.join(`order:${orderId}`);
      try {
        const order = await Order.findById(orderId).select(
          'orderNumber status totalAmount priceFinalized completedAt completionNotification messages updatedAt'
        );
        if (order) {
          socket.emit('order:status', {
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
        }
      } catch {
        // Non-fatal initial snapshot error
      }
      return;
    }

    if (actorType === 'public_viewer') {
      socket.join(`public-status:${shopId}`);
      return;
    }

    if (actorType === 'shop_owner') {
      socket.join(`shop:${shopId}`);
      const count = addShopSocket(shopId, socket.id);
      await Shop.updateOne(
        { _id: shopId },
        {
          $set: {
            'presence.isOnline': true,
            'presence.lastHeartbeatAt': new Date(),
            'presence.activeSocketCount': count,
          },
        }
      );
      io.to(`public-status:${shopId}`).emit('shop:presence', { shopId, isOnline: true });

      socket.on('shop:presence', async (payload = {}) => {
        if (!checkSocketRateLimit(socket)) return;
        const online = payload?.online !== false;
        const activeCount = shopSockets.get(shopId)?.size || 0;
        await Shop.updateOne(
          { _id: shopId },
          {
            $set: {
              'presence.isOnline': online,
              'presence.lastHeartbeatAt': new Date(),
              'presence.activeSocketCount': activeCount,
            },
          }
        );
        io.to(`public-status:${shopId}`).emit('shop:presence', { shopId, isOnline: online });
      });

      socket.on('shop:heartbeat', async () => {
        if (!checkSocketRateLimit(socket)) return;
        await Shop.updateOne(
          { _id: shopId },
          {
            $set: {
              'presence.isOnline': true,
              'presence.lastHeartbeatAt': new Date(),
            },
          }
        );
      });

      socket.on('transfer:accept', async (payload) => {
        if (!checkSocketRateLimit(socket)) return;
        const parsed = transferStatusEventSchema.safeParse(payload);
        if (!parsed.success) return;

        const session = await authorizeTransferAccess(socket, parsed.data.transferId);
        if (!session) return;
        if (new Date() > session.negotiationExpiresAt) {
          session.status = 'expired';
          await session.save();
          socket.emit('transfer:failed', {
            transferId: String(session._id),
            reason: 'Transfer request expired',
          });
          return;
        }
        if (session.status !== 'requested' && session.status !== 'accepted') return;

        session.status = 'accepted';
        await session.save();
        socket.join(`transfer:${session._id}`);

        io.to(`transfer:${session._id}`).emit('transfer:accept', {
          transferId: String(session._id),
          shopId,
        });

        await recordAudit({
          shopId,
          actorUserId: socket.data.userId,
          action: 'TRANSFER_ACCEPT',
          targetType: 'TransferSession',
          targetId: session._id,
        });
      });

      socket.on('transfer:reject', async (payload) => {
        if (!checkSocketRateLimit(socket)) return;
        const parsed = transferStatusEventSchema.safeParse(payload);
        if (!parsed.success) return;

        const session = await authorizeTransferAccess(socket, parsed.data.transferId);
        if (!session || session.status === 'completed') return;

        const reason = parsed.data.reason || 'Rejected by shop owner';
        session.status = 'rejected';
        session.failureReason = reason;
        await session.save();

        await recordAudit({
          shopId,
          actorUserId: socket.data.userId,
          action: 'TRANSFER_REJECT',
          targetType: 'TransferSession',
          targetId: session._id,
          metadata: { reason },
        });

        io.to(`transfer:${session._id}`).emit('transfer:reject', {
          transferId: String(session._id),
          reason,
        });
      });

      socket.on('transfer:completed', async (payload) => {
        if (!checkSocketRateLimit(socket)) return;
        const parsed = transferStatusEventSchema.safeParse(payload);
        if (!parsed.success) return;

        const session = await authorizeTransferAccess(socket, parsed.data.transferId);
        if (!session) return;

        session.status = 'completed';
        await session.save();

        io.to(`transfer:${session._id}`).emit('transfer:completed', {
          transferId: String(session._id),
          orderId: parsed.data.orderId || '',
          orderNumber: parsed.data.orderNumber || '',
          trackingToken: parsed.data.trackingToken || '',
        });
      });

      socket.on('disconnect', async () => {
        const remaining = removeShopSocket(shopId, socket.id);
        if (remaining === 0) {
          await Shop.updateOne(
            { _id: shopId },
            {
              $set: {
                'presence.isOnline': false,
                'presence.activeSocketCount': 0,
              },
            }
          );
          io.to(`public-status:${shopId}`).emit('shop:presence', { shopId, isOnline: false });
        } else {
          await Shop.updateOne(
            { _id: shopId },
            { $set: { 'presence.activeSocketCount': remaining } }
          );
        }
      });
    }

    if (actorType === 'customer') {
      socket.join(`transfer:${transferId}`);

      const replayAcceptIfAlreadyAccepted = async () => {
        const session = await authorizeTransferAccess(socket, transferId);
        if (!session) return;
        if (['accepted', 'connecting', 'transferring', 'verifying'].includes(session.status)) {
          socket.emit('transfer:accept', {
            transferId: String(session._id),
            shopId: String(session.shopId),
          });
        }
      };

      // Register the listener before any DB await so a sync emitted immediately
      // after connect cannot be dropped.
      socket.on('transfer:sync', async (payload) => {
        if (!checkSocketRateLimit(socket)) return;
        const requestedId = payload?.transferId;
        if (requestedId && String(requestedId) !== String(transferId)) return;
        await replayAcceptIfAlreadyAccepted();
      });

      // If the shop owner accepted before this socket connected, the original
      // `transfer:accept` was emitted into an empty room and lost — replay it.
      // Fire-and-forget so the shared signalling listeners below register synchronously.
      void replayAcceptIfAlreadyAccepted();

      socket.on('transfer:request', async () => {
        if (!checkSocketRateLimit(socket)) return;
        const session = await authorizeTransferAccess(socket, transferId);
        if (!session) return;

        io.to(`shop:${session.shopId}`).emit('transfer:incoming', {
          transferId: String(session._id),
          shopId: String(session.shopId),
          customerSessionId: session.customerSessionId,
          customerSummary: session.customerSummary,
          fileSummary: session.fileSummary,
          printDetails: session.printDetails,
          status: session.status,
          negotiationExpiresAt: session.negotiationExpiresAt,
          createdAt: session.createdAt,
        });
      });
    }

    // Shared peer-to-peer signalling events (validated against session & authorization)
    socket.on('webrtc:offer', async (payload) => {
      if (!checkSocketRateLimit(socket)) return;
      const parsed = sdpSchema.safeParse(payload);
      if (!parsed.success || parsed.data.sdp.type !== 'offer') return;

      const session = await authorizeTransferAccess(socket, parsed.data.transferId);
      if (!session || new Date() > session.negotiationExpiresAt) return;
      if (!['accepted', 'connecting'].includes(session.status)) return;

      session.status = 'connecting';
      await session.save();

      socket.join(`transfer:${session._id}`);
      socket.to(`transfer:${session._id}`).emit('webrtc:offer', {
        transferId: String(session._id),
        sdp: parsed.data.sdp,
      });
    });

    socket.on('webrtc:answer', async (payload) => {
      if (!checkSocketRateLimit(socket)) return;
      const parsed = sdpSchema.safeParse(payload);
      if (!parsed.success || parsed.data.sdp.type !== 'answer') return;

      const session = await authorizeTransferAccess(socket, parsed.data.transferId);
      if (!session || new Date() > session.negotiationExpiresAt) return;

      socket.join(`transfer:${session._id}`);
      socket.to(`transfer:${session._id}`).emit('webrtc:answer', {
        transferId: String(session._id),
        sdp: parsed.data.sdp,
      });
    });

    socket.on('webrtc:ice-candidate', async (payload) => {
      if (!checkSocketRateLimit(socket)) return;
      const parsed = iceCandidateSchema.safeParse(payload);
      if (!parsed.success) return;

      // Direct-only enforcement: drop relay ICE candidates
      if (isRelayCandidateString(parsed.data.candidate.candidate)) {
        return;
      }

      const session = await authorizeTransferAccess(socket, parsed.data.transferId);
      if (!session || new Date() > session.negotiationExpiresAt) return;

      socket.join(`transfer:${session._id}`);
      socket.to(`transfer:${session._id}`).emit('webrtc:ice-candidate', {
        transferId: String(session._id),
        candidate: parsed.data.candidate,
      });
    });

    socket.on('transfer:ready', async (payload) => {
      if (!checkSocketRateLimit(socket)) return;
      const parsed = transferStatusEventSchema.safeParse(payload);
      if (!parsed.success) return;

      const session = await authorizeTransferAccess(socket, parsed.data.transferId);
      if (!session) return;

      if (session.status !== 'completed') {
        session.status = 'transferring';
        await session.save();
      }
      socket.to(`transfer:${session._id}`).emit('transfer:ready', {
        transferId: String(session._id),
      });
    });

    socket.on('transfer:failed', async (payload) => {
      if (!checkSocketRateLimit(socket)) return;
      const parsed = transferStatusEventSchema.safeParse(payload);
      if (!parsed.success) return;

      const session = await authorizeTransferAccess(socket, parsed.data.transferId);
      if (!session || session.status === 'completed') return;

      session.status = 'failed';
      session.failureReason = parsed.data.reason || 'Direct WebRTC connection failed';
      await session.save();

      io.to(`transfer:${session._id}`).emit('transfer:failed', {
        transferId: String(session._id),
        reason: session.failureReason,
      });
      io.to(`shop:${session.shopId}`).emit('transfer:failed', {
        transferId: String(session._id),
        reason: session.failureReason,
      });
    });

    socket.on('transfer:cancelled', async (payload) => {
      if (!checkSocketRateLimit(socket)) return;
      const parsed = transferStatusEventSchema.safeParse(payload);
      if (!parsed.success) return;

      const session = await authorizeTransferAccess(socket, parsed.data.transferId);
      if (!session || session.status === 'completed') return;

      session.status = 'cancelled';
      session.failureReason = parsed.data.reason || 'Transfer cancelled';
      await session.save();

      io.to(`transfer:${session._id}`).emit('transfer:cancelled', {
        transferId: String(session._id),
        reason: session.failureReason,
      });
      io.to(`shop:${session.shopId}`).emit('transfer:cancelled', {
        transferId: String(session._id),
        reason: session.failureReason,
      });
    });
  });

  // Periodic stale heartbeat sweep (every 15s) to mark shops offline if heartbeat lapses
  const heartbeatSweep = setInterval(async () => {
    try {
      const cutoff = new Date(Date.now() - env.heartbeatTimeoutMs);
      const staleShops = await Shop.find({
        'presence.isOnline': true,
        'presence.lastHeartbeatAt': { $lt: cutoff },
      }).select('_id');

      if (staleShops.length > 0) {
        const ids = staleShops.map((s) => s._id);
        await Shop.updateMany(
          { _id: { $in: ids } },
          { $set: { 'presence.isOnline': false, 'presence.activeSocketCount': 0 } }
        );
        for (const id of ids) {
          io.to(`public-status:${id}`).emit('shop:presence', {
            shopId: String(id),
            isOnline: false,
          });
        }
      }
    } catch (error) {
      console.error('Heartbeat sweep error:', error?.message || error);
    }
  }, 15000);

  if (typeof heartbeatSweep.unref === 'function') {
    heartbeatSweep.unref();
  }

  return io;
};
