import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/user.js';
import Shop from '../models/shop.js';
import env from '../config/env.js';
import { generateOpaqueToken, hashToken, slugify } from '../utils/crypto.js';
import { recordAudit } from '../utils/audit.js';

const REFRESH_COOKIE_NAME = 'printhub_rt';
const LEGACY_REFRESH_COOKIE_NAME = 'printhub_refresh';
const REFRESH_GRACE_WINDOW_MS = 30 * 1000;

const signAccessToken = (user) => {
  const role = user.getNormalizedRole();
  return jwt.sign(
    { sub: String(user._id), role, email: user.email },
    env.jwtSecret,
    { expiresIn: env.accessTokenTtl }
  );
};

const signRefreshToken = (user, tokenId) =>
  jwt.sign(
    { sub: String(user._id), jti: tokenId },
    env.jwtRefreshSecret,
    { expiresIn: `${env.refreshTokenTtlDays}d` }
  );

const getCookieOptions = (req) => {
  const isHttps = Boolean(
    req?.secure || req?.headers?.['x-forwarded-proto'] === 'https'
  );
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    maxAge: env.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    path: '/',
  };
};

const getClearCookieOptions = (req, overridePath) => {
  const opts = getCookieOptions(req);
  delete opts.maxAge;
  if (overridePath) opts.path = overridePath;
  return opts;
};

const clearLegacyRefreshCookies = (req, res) => {
  res.clearCookie(LEGACY_REFRESH_COOKIE_NAME, getClearCookieOptions(req, '/api/v1/auth'));
  res.clearCookie(LEGACY_REFRESH_COOKIE_NAME, getClearCookieOptions(req, '/'));
};

const sanitizeUser = (user, shop = null) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || '',
  role: user.getNormalizedRole(),
  isEmailVerified: Boolean(user.isEmailVerified),
  shop: shop
    ? {
        _id: shop._id,
        businessName: shop.businessName,
        slug: shop.slug,
        isActive: shop.isActive,
      }
    : null,
});

const issueAuthSession = async (req, res, user) => {
  const rawTokenId = generateOpaqueToken(24);
  const refreshJwt = signRefreshToken(user, rawTokenId);
  const tokenHash = hashToken(refreshJwt);
  const expiresAt = new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);

  const now = Date.now();
  const activeTokens = (user.refreshTokens || [])
    .filter((rt) => {
      if (rt.expiresAt <= new Date(now)) return false;
      // Keep recently rotated tokens for a short grace window to tolerate concurrent tab refreshes
      if (rt.replacedAt && now - new Date(rt.replacedAt).getTime() > REFRESH_GRACE_WINDOW_MS) {
        return false;
      }
      return true;
    })
    .slice(-8);

  activeTokens.push({
    tokenHash,
    expiresAt,
    replacedAt: null,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 180),
  });
  user.refreshTokens = activeTokens;
  await user.save();

  clearLegacyRefreshCookies(req, res);
  res.cookie(REFRESH_COOKIE_NAME, refreshJwt, getCookieOptions(req));

  const accessToken = signAccessToken(user);
  const shop = await Shop.findOne({ ownerId: user._id }).select('_id businessName slug isActive');

  return {
    accessToken,
    user: sanitizeUser(user, shop),
  };
};

const createUniqueSlug = async (baseName) => {
  const base = slugify(baseName);
  let candidate = base;
  let counter = 1;
  while (await Shop.exists({ slug: candidate })) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
};

export const register = async (req, res) => {
  try {
    const { name, email, password, phone, role, businessName } = req.validatedBody;
    const normalizedEmail = email.toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({
        error: 'USER_EXISTS',
        message: 'An account with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email: normalizedEmail,
      passwordHash,
      phone: phone || '',
      role: role || 'shop_owner',
      isEmailVerified: false,
    });

    if (businessName && user.getNormalizedRole() === 'shop_owner') {
      const slug = await createUniqueSlug(businessName);
      await Shop.create({
        ownerId: user._id,
        businessName,
        ownerName: name,
        slug,
        phone: phone || '',
        email: normalizedEmail,
      });
    }

    const session = await issueAuthSession(req, res, user);

    await recordAudit({
      shopId: session.user.shop?._id || null,
      actorUserId: user._id,
      action: 'AUTH_REGISTER',
      targetType: 'User',
      targetId: user._id,
      ip: req.ip,
    });

    return res.status(201).json(session);
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.validatedBody;
    const user = await User.findOne({ email: email.toLowerCase() });

    if (!user) {
      return res.status(401).json({
        error: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    const currentHash = user.getPasswordHash();
    const isMatch = currentHash ? await bcrypt.compare(password, currentHash) : false;
    if (!isMatch) {
      return res.status(401).json({
        error: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    // Migrate legacy `password` field to `passwordHash` seamlessly
    if (!user.passwordHash && user.password) {
      user.passwordHash = user.password;
      user.password = undefined;
    }

    const session = await issueAuthSession(req, res, user);

    await recordAudit({
      shopId: session.user.shop?._id || null,
      actorUserId: user._id,
      action: 'AUTH_LOGIN',
      targetType: 'User',
      targetId: user._id,
      ip: req.ip,
    });

    return res.status(200).json(session);
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const refresh = async (req, res) => {
  try {
    const refreshJwt = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!refreshJwt) {
      if (!env.isProd) {
        console.warn('[auth/refresh] NO_REFRESH_TOKEN cookie missing');
      }
      return res.status(401).json({
        error: 'NO_REFRESH_TOKEN',
        message: 'Session expired. Please log in again.',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshJwt, env.jwtRefreshSecret);
    } catch {
      if (!env.isProd) {
        console.warn('[auth/refresh] INVALID_REFRESH_TOKEN jwt verify failed');
      }
      res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions(req));
      return res.status(401).json({
        error: 'INVALID_REFRESH_TOKEN',
        message: 'Session expired. Please log in again.',
      });
    }

    const user = await User.findById(decoded.sub);
    if (!user) {
      if (!env.isProd) {
        console.warn('[auth/refresh] USER_NOT_FOUND');
      }
      res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions(req));
      return res.status(401).json({ error: 'USER_NOT_FOUND', message: 'User not found' });
    }

    const presentedHash = hashToken(refreshJwt);
    const now = new Date();
    const matchedToken = (user.refreshTokens || []).find(
      (rt) => rt.tokenHash === presentedHash && rt.expiresAt > now
    );

    if (!matchedToken) {
      if (!env.isProd) {
        console.warn('[auth/refresh] REFRESH_TOKEN_REVOKED token hash not in active list');
      }
      // Possible token reuse outside grace window: clear active refresh tokens
      user.refreshTokens = [];
      await user.save();
      res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions(req));
      return res.status(401).json({
        error: 'REFRESH_TOKEN_REVOKED',
        message: 'Session revoked. Please log in again.',
      });
    }

    // Concurrent refresh within short grace window: issue new access token without rotating again
    if (
      matchedToken.replacedAt &&
      Date.now() - new Date(matchedToken.replacedAt).getTime() <= REFRESH_GRACE_WINDOW_MS
    ) {
      const accessToken = signAccessToken(user);
      const shop = await Shop.findOne({ ownerId: user._id }).select(
        '_id businessName slug isActive'
      );
      return res.status(200).json({
        accessToken,
        user: sanitizeUser(user, shop),
      });
    }

    // Atomically claim rotation so concurrent refresh requests cannot overwrite each other's tokens
    const claim = await User.updateOne(
      {
        _id: user._id,
        refreshTokens: {
          $elemMatch: { tokenHash: presentedHash, replacedAt: null },
        },
      },
      {
        $set: { 'refreshTokens.$.replacedAt': now },
      }
    );

    if (claim.modifiedCount === 0) {
      const accessToken = signAccessToken(user);
      const shop = await Shop.findOne({ ownerId: user._id }).select(
        '_id businessName slug isActive'
      );
      return res.status(200).json({
        accessToken,
        user: sanitizeUser(user, shop),
      });
    }

    const freshUser = await User.findById(user._id);
    const session = await issueAuthSession(req, res, freshUser || user);

    return res.status(200).json(session);
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const logout = async (req, res) => {
  try {
    const refreshJwt = req.cookies?.[REFRESH_COOKIE_NAME];
    if (refreshJwt) {
      const presentedHash = hashToken(refreshJwt);
      await User.updateOne(
        { 'refreshTokens.tokenHash': presentedHash },
        { $pull: { refreshTokens: { tokenHash: presentedHash } } }
      );
    }
    clearLegacyRefreshCookies(req, res);
    res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions(req));
    return res.status(200).json({ message: 'Logged out successfully' });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const me = async (req, res) => {
  try {
    const shop = await Shop.findOne({ ownerId: req.user._id }).select(
      '_id businessName slug isActive settings presence'
    );
    return res.status(200).json({
      user: {
        _id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        phone: req.user.phone || '',
        role: req.user.getNormalizedRole?.() || req.user.role,
        isEmailVerified: Boolean(req.user.isEmailVerified),
        shop: shop || null,
      },
    });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};
