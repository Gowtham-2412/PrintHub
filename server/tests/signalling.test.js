import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { io as ioClient } from 'socket.io-client';
import { createApp } from '../app.js';
import { attachSignallingServer } from '../socket/signalling.js';
import Shop from '../models/shop.js';

let mongod;
let app;
let server;
let io;
let baseUrl;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
  server = http.createServer(app);
  io = attachSignallingServer(server);
  app.set('io', io);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  if (io) {
    io.close();
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  for (const col of collections) {
    await col.deleteMany({});
  }
});

describe('Socket.IO Presence & Direct-Only WebRTC Signalling', () => {
  it('authenticates shop owner, tracks presence, relays direct SDP/ICE, and drops relay ICE candidates', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Shop Owner',
      email: 'sig@test.com',
      password: 'Password123!',
      role: 'shop_owner',
      businessName: 'Signal Print Hub',
    });

    const token = reg.body.accessToken;
    const shopId = reg.body.user.shop._id;

    // Unauthenticated socket is rejected
    await expect(
      new Promise((resolve, reject) => {
        const badSocket = ioClient(baseUrl, { auth: {}, transports: ['websocket'] });
        badSocket.on('connect', () => {
          badSocket.disconnect();
          reject(new Error('Should not connect'));
        });
        badSocket.on('connect_error', (err) => {
          badSocket.disconnect();
          resolve(err.message);
        });
      })
    ).resolves.toBe('UNAUTHORIZED');

    // Connect shop owner socket
    const shopSocket = ioClient(baseUrl, {
      auth: { accessToken: token },
      transports: ['websocket'],
    });

    await new Promise((resolve) => shopSocket.on('connect', resolve));
    await new Promise((r) => setTimeout(r, 100));

    const onlineShop = await Shop.findById(shopId);
    expect(onlineShop.presence.isOnline).toBe(true);

    // Customer creates transfer session
    const transferRes = await request(app)
      .post(`/api/v1/shops/${shopId}/transfers`)
      .send({
        customerSessionId: 'cust-session-123456',
        customer: {
          name: 'Customer One',
          phone: '9876543210',
          consentGiven: true,
        },
        files: [
          {
            fileId: 'file-1',
            originalName: 'doc.pdf',
            mimeType: 'application/pdf',
            size: 4096,
            checksum: 'e'.repeat(64),
          },
        ],
        printDetails: {
          copies: 2,
          colorMode: 'bw',
          paperSize: 'A4',
          sided: 'single',
        },
      });

    expect(transferRes.status).toBe(201);
    const { transfer, sessionToken } = transferRes.body;

    const custSocket = ioClient(baseUrl, {
      auth: { transferId: transfer._id, transferToken: sessionToken },
      transports: ['websocket'],
    });
    await new Promise((resolve) => custSocket.on('connect', resolve));

    const acceptedPromise = new Promise((resolve) =>
      custSocket.once('transfer:accept', resolve)
    );
    shopSocket.emit('transfer:accept', { transferId: transfer._id });
    await acceptedPromise;

    // Relay candidate must be dropped; host candidate must be relayed
    const receivedCandidates = [];
    shopSocket.on('webrtc:ice-candidate', (payload) => receivedCandidates.push(payload));

    custSocket.emit('webrtc:ice-candidate', {
      transferId: transfer._id,
      candidate: {
        candidate: 'candidate:1 1 UDP 2122260223 192.0.2.1 3478 typ relay raddr 0.0.0.0 rport 0',
        sdpMid: '0',
        sdpMLineIndex: 0,
      },
    });
    custSocket.emit('webrtc:ice-candidate', {
      transferId: transfer._id,
      candidate: {
        candidate: 'candidate:2 1 UDP 2122260223 192.168.1.10 51234 typ host',
        sdpMid: '0',
        sdpMLineIndex: 0,
      },
    });

    await new Promise((r) => setTimeout(r, 150));
    expect(receivedCandidates).toHaveLength(1);
    expect(receivedCandidates[0].candidate.candidate).toContain('typ host');

    custSocket.disconnect();
    shopSocket.disconnect();
    await new Promise((r) => setTimeout(r, 100));

    const offlineShop = await Shop.findById(shopId);
    expect(offlineShop.presence.isOnline).toBe(false);
  });

  it('replays transfer:accept to a customer socket that connects after the shop already accepted', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Race Owner',
      email: 'race@test.com',
      password: 'Password123!',
      role: 'shop_owner',
      businessName: 'Race Print Hub',
    });
    const token = reg.body.accessToken;
    const shopId = reg.body.user.shop._id;

    const shopSocket = ioClient(baseUrl, {
      auth: { accessToken: token },
      transports: ['websocket'],
    });
    await new Promise((resolve) => shopSocket.on('connect', resolve));
    await new Promise((r) => setTimeout(r, 100));

    const transferRes = await request(app)
      .post(`/api/v1/shops/${shopId}/transfers`)
      .send({
        customerSessionId: 'cust-race-123456',
        customer: { name: 'Customer Two', phone: '9876543210', consentGiven: true },
        files: [
          {
            fileId: 'file-1',
            originalName: 'doc.pdf',
            mimeType: 'application/pdf',
            size: 4096,
            checksum: 'e'.repeat(64),
          },
        ],
        printDetails: { copies: 1, colorMode: 'bw', paperSize: 'A4', sided: 'single' },
      });
    expect(transferRes.status).toBe(201);
    const { transfer, sessionToken } = transferRes.body;

    // Shop accepts BEFORE the customer socket has connected.
    shopSocket.emit('transfer:accept', { transferId: transfer._id });
    await new Promise((r) => setTimeout(r, 150));

    const custSocket = ioClient(baseUrl, {
      auth: { transferId: transfer._id, transferToken: sessionToken },
      transports: ['websocket'],
    });

    const replayed = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('transfer:accept was never replayed')), 3000);
      custSocket.once('transfer:accept', (payload) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
    expect(replayed.transferId).toBe(transfer._id);

    custSocket.disconnect();
    shopSocket.disconnect();
    await new Promise((r) => setTimeout(r, 100));
  });

  it('delivers direct completion message to connected customer order_tracker socket without external redirects', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Notify Owner',
      email: 'notify@test.com',
      password: 'Password123!',
      role: 'shop_owner',
      businessName: 'Notify Print Shop',
    });
    const token = reg.body.accessToken;
    const shopId = reg.body.user.shop._id;

    const orderRes = await request(app)
      .post(`/api/v1/shops/${shopId}/orders`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        customer: {
          name: 'Priya',
          phone: '9876543210',
          consent: { given: true },
        },
        serviceName: 'Colour Printing',
        files: [
          {
            fileId: 'f1',
            originalName: 'doc.pdf',
            mimeType: 'application/pdf',
            size: 2048,
            checksum: 'a'.repeat(64),
            localStorageKey: 'tr:f1',
          },
        ],
      });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.order._id;
    const trackingToken = orderRes.body.trackingToken;

    const trackerSocket = ioClient(baseUrl, {
      auth: { orderId, trackingToken },
      transports: ['websocket'],
    });
    await new Promise((resolve) => trackerSocket.on('connect', resolve));

    const statusEventPromise = new Promise((resolve) => {
      const handler = (payload) => {
        if (payload?.completionNotification?.sent) {
          trackerSocket.off('order:status', handler);
          resolve(payload);
        }
      };
      trackerSocket.on('order:status', handler);
    });

    const notifyRes = await request(app)
      .post(`/api/v1/shops/${shopId}/orders/${orderId}/notify`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'Your print order is completed and ready for pickup!',
        channel: 'in_app',
      });

    expect(notifyRes.status).toBe(200);
    expect(notifyRes.body.deliveredLive).toBe(true);
    expect(notifyRes.body.order.messages).toHaveLength(1);

    const pushed = await statusEventPromise;
    expect(pushed.completionNotification.message).toBe(
      'Your print order is completed and ready for pickup!'
    );

    trackerSocket.disconnect();
  });
});
