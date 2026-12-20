import crypto from 'node:crypto';

export const hashToken = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');

export const generateOpaqueToken = (bytes = 32) =>
  crypto.randomBytes(bytes).toString('hex');

export const normalizePhone = (phone = '') => {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits;
};

export const maskPhone = (phone = '') => {
  const clean = String(phone).trim();
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(0, clean.length - 4))}${clean.slice(-4)}`;
};

export const slugify = (input = '') => {
  const base = String(input)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `shop-${crypto.randomBytes(3).toString('hex')}`;
};

export const generateOrderNumber = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PH-${y}${m}${d}-${rand}`;
};

export const computeExpiresAt = (days = 7) => {
  const safeDays = Math.max(1, Math.min(90, Number(days) || 7));
  return new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000);
};
