import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import env from './config/env.js';
import { sanitizeRequest } from './middleware/validate.js';
import { apiLimiter } from './middleware/rateLimiters.js';
import authRoutes from './routes/v1/authRoutes.js';
import shopRoutes from './routes/v1/shopRoutes.js';
import customerRoutes from './routes/v1/customerRoutes.js';
import orderRoutes from './routes/v1/orderRoutes.js';
import { shopTransferRouter, transferActionRouter } from './routes/v1/transferRoutes.js';

export const createApp = () => {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const isDevOriginAllowed = (origin = '') =>
    !env.isProd &&
    /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/i.test(
      origin
    );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin) || isDevOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '512kb' }));
  app.use(sanitizeRequest);
  app.use('/api/v1', apiLimiter);

  app.get('/api/v1/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'printhub-api-v1' });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/shops', shopRoutes);
  app.use('/api/v1/shops/:shopId/customers', customerRoutes);
  app.use('/api/v1/shops/:shopId/orders', orderRoutes);
  app.use('/api/v1/shops/:shopId/transfers', shopTransferRouter);
  app.use('/api/v1/transfers', transferActionRouter);

  app.use((err, _req, res, _next) => {
    if (err?.message?.includes('not allowed by CORS')) {
      return res.status(403).json({ error: 'CORS_BLOCKED', message: err.message });
    }
    return res.status(500).json({ error: 'SERVER_ERROR', message: 'Internal server error' });
  });

  return app;
};
