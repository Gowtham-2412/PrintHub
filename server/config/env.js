import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = (raw = '') => {
  const defaults = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'https://printhub-sigma.vercel.app',
  ];
  const fromEnv = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return Array.from(new Set([...defaults, ...fromEnv]));
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGO_URI || '',
  jwtSecret: process.env.JWT_SECRET || 'dev_access_secret_change_me',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ||
    `${process.env.JWT_SECRET || 'dev_refresh_secret_change_me'}_refresh`,
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 7),
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS || process.env.CLIENT_URL || ''),
  clientPublicUrl: (process.env.CLIENT_PUBLIC_URL || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  heartbeatTimeoutMs: Number(process.env.HEARTBEAT_TIMEOUT_MS || 45000),
  transferNegotiationTtlMs: Number(process.env.TRANSFER_NEGOTIATION_TTL_MS || 15 * 60 * 1000),
  defaultRetentionDays: Number(process.env.DEFAULT_RETENTION_DAYS || 7),
  b2: {
    endpoint: process.env.B2_ENDPOINT || '',
    region: process.env.B2_REGION || 'us-west-004',
    accessKeyId: process.env.B2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.B2_SECRET_ACCESS_KEY || '',
    bucket: process.env.B2_BUCKET || '',
    signedUrlTtlSeconds: Number(process.env.B2_SIGNED_URL_TTL_SECONDS || 900),
  },
};

export const isDevOriginAllowed = (origin = '') =>
  !env.isProd &&
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/i.test(
    origin
  );

export const isOriginAllowed = (origin = '') => {
  if (!origin) return true;
  if (env.corsOrigins.includes(origin) || isDevOriginAllowed(origin)) {
    return true;
  }
  return false;
};

export default env;
