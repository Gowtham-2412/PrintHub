import Order from '../models/order.js';
import TransferSession from '../models/transferSession.js';
import Shop from '../models/shop.js';
import env from '../config/env.js';
import { recordAudit } from '../utils/audit.js';

/**
 * Application-level retention cleanup complementing MongoDB TTL indexes.
 * MongoDB TTL runs asynchronously (~60s background task), so we also enforce
 * expiration explicitly on queries and via this periodic cleanup runner.
 */
export const runRetentionCleanup = async () => {
  const now = new Date();
  const heartbeatCutoff = new Date(now.getTime() - env.heartbeatTimeoutMs);

  const [expiredOrdersResult, expiredTransfersResult, staleShopsResult] = await Promise.all([
    Order.deleteMany({ expiresAt: { $lte: now } }),
    TransferSession.deleteMany({ expiresAt: { $lte: now } }),
    Shop.updateMany(
      {
        'presence.isOnline': true,
        'presence.lastHeartbeatAt': { $lt: heartbeatCutoff },
      },
      {
        $set: {
          'presence.isOnline': false,
          'presence.activeSocketCount': 0,
        },
      }
    ),
  ]);

  // Mark any still-active negotiation sessions whose short negotiation window lapsed
  const staleNegotiationResult = await TransferSession.updateMany(
    {
      status: { $in: ['requested', 'accepted', 'connecting'] },
      negotiationExpiresAt: { $lte: now },
    },
    {
      $set: { status: 'expired', failureReason: 'Transfer session negotiation timed out' },
    }
  );

  const summary = {
    deletedOrders: expiredOrdersResult.deletedCount || 0,
    deletedTransfers: expiredTransfersResult.deletedCount || 0,
    markedOfflineShops: staleShopsResult.modifiedCount || 0,
    expiredNegotiations: staleNegotiationResult.modifiedCount || 0,
  };

  if (summary.deletedOrders > 0 || summary.deletedTransfers > 0) {
    await recordAudit({
      action: 'RETENTION_CLEANUP',
      targetType: 'System',
      metadata: summary,
    });
  }

  return summary;
};

export const startRetentionScheduler = (intervalMs = 5 * 60 * 1000) => {
  const timer = setInterval(() => {
    runRetentionCleanup().catch((err) => {
      console.error('Retention cleanup error:', err?.message || err);
    });
  }, intervalMs);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  return timer;
};
