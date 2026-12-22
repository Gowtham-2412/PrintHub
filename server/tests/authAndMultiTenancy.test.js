import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import env from '../config/env.js';
import Shop from '../models/shop.js';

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

const registerOwner = async (name, email, businessName) => {
  const res = await request(app).post('/api/v1/auth/register').send({
    name,
    email,
    password: 'StrongPassword123!',
    phone: '9876543210',
    role: 'shop_owner',
    businessName,
  });
  return res;
};

describe('Authentication & Multi-Tenancy Isolation', () => {
  it('registers, logs in, refreshes cookie session, and rejects expired/unauthenticated requests', async () => {
    const reg = await registerOwner('Owner One', 'owner1@printhub.test', 'Sai Digital Prints');
    expect(reg.status).toBe(201);
    expect(reg.body.accessToken).toBeTruthy();
    expect(reg.body.user.shop.slug).toBe('sai-digital-prints');
    expect(reg.headers['set-cookie']?.some((c) => c.includes('printhub_rt='))).toBe(true);

    // Unauthorized access without token
    const unauth = await request(app).get('/api/v1/shops/me');
    expect(unauth.status).toBe(401);

    // Expired access token returns TOKEN_EXPIRED
    const expiredToken = jwt.sign(
      { sub: reg.body.user._id, role: 'shop_owner' },
      env.jwtSecret,
      { expiresIn: -10 }
    );
    const expiredRes = await request(app)
      .get('/api/v1/shops/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error).toBe('TOKEN_EXPIRED');

    // Login works and sets refresh cookie
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'owner1@printhub.test',
      password: 'StrongPassword123!',
    }).set('x-forwarded-proto', 'https');
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.accessToken).toBeTruthy();
    expect(
      loginRes.headers['set-cookie']?.some(
        (cookie) => cookie.includes('Secure') && cookie.includes('SameSite=None')
      )
    ).toBe(true);

    // Refresh cookie rotates token
    const cookies = loginRes.headers['set-cookie'];
    const refreshRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookies);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();

    // Concurrent / StrictMode duplicate refresh with same cookie within grace window stays logged in
    const [concurrent1, concurrent2] = await Promise.all([
      request(app).post('/api/v1/auth/refresh').set('Cookie', cookies),
      request(app).post('/api/v1/auth/refresh').set('Cookie', cookies),
    ]);
    expect(concurrent1.status).toBe(200);
    expect(concurrent2.status).toBe(200);
    expect(concurrent1.body.accessToken).toBeTruthy();
    expect(concurrent2.body.accessToken).toBeTruthy();

    // Rotated cookie from first refresh continues working
    const rotatedCookies = refreshRes.headers['set-cookie'];
    const nextRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', rotatedCookies);
    expect(nextRefresh.status).toBe(200);
  });

  it('prevents Shop A from accessing or mutating Shop B orders and customers', async () => {
    const shopARes = await registerOwner('Alice', 'alice@test.com', 'Alice Prints');
    const shopBRes = await registerOwner('Bob', 'bob@test.com', 'Bob Prints');

    const tokenA = shopARes.body.accessToken;
    const tokenB = shopBRes.body.accessToken;
    const shopAId = shopARes.body.user.shop._id;
    const shopBId = shopBRes.body.user.shop._id;

    // Shop B creates a customer and order
    const orderCreate = await request(app)
      .post(`/api/v1/shops/${shopBId}/orders`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        customer: {
          name: 'Bob Customer',
          phone: '9998887776',
          email: 'cust@example.com',
          consent: { given: true },
        },
        serviceName: 'Colour Printing',
        files: [
          {
            fileId: 'f1',
            originalName: 'brochure.pdf',
            mimeType: 'application/pdf',
            size: 10240,
            checksum: 'a'.repeat(64),
            localStorageKey: 'tr1:f1',
          },
        ],
      });

    expect(orderCreate.status).toBe(201);
    const shopBOrderId = orderCreate.body.order._id;
    const shopBCustomerId = orderCreate.body.order.customerId._id;

    // Shop A cannot list Shop B orders
    const listBAsA = await request(app)
      .get(`/api/v1/shops/${shopBId}/orders`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listBAsA.status).toBe(403);

    // Shop A cannot update Shop B order status
    const patchBAsA = await request(app)
      .patch(`/api/v1/shops/${shopBId}/orders/${shopBOrderId}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'completed' });
    expect(patchBAsA.status).toBe(403);

    // Shop A cannot read or delete Shop B customer
    const custBAsA = await request(app)
      .get(`/api/v1/shops/${shopBId}/customers/${shopBCustomerId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(custBAsA.status).toBe(403);

    // Shop A's own order list remains empty
    const listA = await request(app)
      .get(`/api/v1/shops/${shopAId}/orders`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listA.status).toBe(200);
    expect(listA.body.orders).toHaveLength(0);

    // Shop B marks order complete and sends completion message; Shop A cannot notify Shop B's order
    const forbiddenNotify = await request(app)
      .post(`/api/v1/shops/${shopBId}/orders/${shopBOrderId}/notify`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'Unauthorized', channel: 'in_app' });
    expect(forbiddenNotify.status).toBe(403);

    const completeRes = await request(app)
      .patch(`/api/v1/shops/${shopBId}/orders/${shopBOrderId}/status`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        status: 'completed',
        message: 'Your print order is ready for pickup!',
        notifyChannel: 'whatsapp',
      });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.order.status).toBe('completed');
    expect(completeRes.body.order.completionNotification.sent).toBe(true);
    expect(completeRes.body.order.completionNotification.message).toBe(
      'Your print order is ready for pickup!'
    );

    // Public order status requires valid trackingToken and exposes zero customer PII
    const trackingToken = orderCreate.body.trackingToken;
    const orderNumber = orderCreate.body.order.orderNumber;
    const shopBSlug = shopBRes.body.user.shop.slug;

    const badTrack = await request(app)
      .get(`/api/v1/shops/${shopBSlug}/orders/${orderNumber}/status`)
      .set('x-tracking-token', 'wrong-token');
    expect(badTrack.status).toBe(403);

    const okTrack = await request(app)
      .get(`/api/v1/shops/${shopBSlug}/orders/${orderNumber}/status`)
      .set('x-tracking-token', trackingToken);
    expect(okTrack.status).toBe(200);
    expect(okTrack.body.order.status).toBe('completed');
    expect(okTrack.body.order.completionNotification.message).toBe(
      'Your print order is ready for pickup!'
    );
    expect(okTrack.body.order.customerId).toBeUndefined();
  });

  it('exposes only public fields on public shop endpoint and preserves slug on name change', async () => {
    const reg = await registerOwner('Ravi', 'ravi@test.com', 'ABC Printing');
    const token = reg.body.accessToken;
    const originalSlug = reg.body.user.shop.slug;

    // Rename shop
    const rename = await request(app)
      .patch('/api/v1/shops/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ businessName: 'ABC Super Prints Pvt Ltd' });

    expect(rename.status).toBe(200);
    expect(rename.body.shop.slug).toBe(originalSlug);

    // Fetch public endpoint
    const pub = await request(app).get(`/api/v1/shops/${originalSlug}/public`);
    expect(pub.status).toBe(200);
    expect(pub.body.shop.businessName).toBe('ABC Super Prints Pvt Ltd');
    expect(pub.body.shop.ownerId).toBeUndefined();
    expect(pub.body.shop.settings.documentRetentionDays).toBeUndefined();

    // QR endpoint returns public URL without any JWT/tokens
    const qr = await request(app)
      .get('/api/v1/shops/me/qr')
      .set('Authorization', `Bearer ${token}`);
    expect(qr.status).toBe(200);
    expect(qr.body.publicUrl).toContain(`/shop/${originalSlug}`);
    expect(qr.body.publicUrl).not.toContain('token');

    // Public directory only lists active shops
    await Shop.updateOne({ slug: originalSlug }, { $set: { isActive: false } });
    const dir = await request(app).get('/api/v1/shops/public');
    expect(dir.status).toBe(200);
    expect(dir.body.shops).toHaveLength(0);
  });
});
