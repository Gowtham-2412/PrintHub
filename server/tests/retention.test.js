import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import Shop from '../models/shop.js';
import Customer from '../models/customer.js';
import Order from '../models/order.js';
import TransferSession from '../models/transferSession.js';
import { runRetentionCleanup } from '../services/retentionService.js';

let mongod;
let app;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  for (const col of collections) {
    await col.deleteMany({});
  }
});

describe('Retention & Expiry Enforcement', () => {
  it('filters expired orders at application level and removes expired metadata in cleanup', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Owner',
      email: 'ret@test.com',
      password: 'Password123!',
      role: 'shop_owner',
      businessName: 'Retention Prints',
    });
    const token = reg.body.accessToken;
    const shopId = reg.body.user.shop._id;

    const cust = await Customer.create({
      shopId,
      name: 'Tester',
      phone: '9876543210',
      normalizedPhone: '9876543210',
    });

    const pastDate = new Date(Date.now() - 60 * 60 * 1000);
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await Order.create({
      shopId,
      customerId: cust._id,
      orderNumber: 'PH-EXPIRED-1',
      files: [
        {
          fileId: 'f1',
          originalName: 'old.pdf',
          mimeType: 'application/pdf',
          size: 100,
          checksum: 'b'.repeat(64),
          localStorageKey: 'k1',
        },
      ],
      expiresAt: pastDate,
    });

    await Order.create({
      shopId,
      customerId: cust._id,
      orderNumber: 'PH-ACTIVE-1',
      files: [
        {
          fileId: 'f2',
          originalName: 'new.pdf',
          mimeType: 'application/pdf',
          size: 200,
          checksum: 'c'.repeat(64),
          localStorageKey: 'k2',
        },
      ],
      expiresAt: futureDate,
    });

    await TransferSession.create({
      shopId,
      customerSessionId: 'cust-sess-expired',
      sessionTokenHash: 'd'.repeat(64),
      status: 'requested',
      negotiationExpiresAt: pastDate,
      expiresAt: pastDate,
    });

    // Mark shop online with stale heartbeat
    await Shop.updateOne(
      { _id: shopId },
      {
        $set: {
          'presence.isOnline': true,
          'presence.lastHeartbeatAt': new Date(Date.now() - 5 * 60 * 1000),
        },
      }
    );

    // Application query immediately excludes expired order even before TTL runs
    const listRes = await request(app)
      .get(`/api/v1/shops/${shopId}/orders`)
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.orders).toHaveLength(1);
    expect(listRes.body.orders[0].orderNumber).toBe('PH-ACTIVE-1');

    // Run cleanup service
    const summary = await runRetentionCleanup();
    expect(summary.deletedOrders).toBe(1);
    expect(summary.deletedTransfers).toBe(1);
    expect(summary.markedOfflineShops).toBe(1);

    const updatedShop = await Shop.findById(shopId);
    expect(updatedShop.presence.isOnline).toBe(false);
  });
});
