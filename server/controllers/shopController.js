import Shop from '../models/shop.js';
import env from '../config/env.js';
import { slugify } from '../utils/crypto.js';
import { recordAudit } from '../utils/audit.js';
import { DEFAULT_SHOP_SERVICES } from '../utils/defaultServices.js';

export const computeIsShopOnline = (shop) => {
  if (!shop?.presence?.isOnline || !shop?.presence?.lastHeartbeatAt) {
    return false;
  }
  const age = Date.now() - new Date(shop.presence.lastHeartbeatAt).getTime();
  return age <= env.heartbeatTimeoutMs;
};

const buildUniqueSlug = async (preferred) => {
  const base = slugify(preferred);
  let candidate = base;
  let counter = 1;
  while (await Shop.exists({ slug: candidate })) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
};

export const createShop = async (req, res) => {
  try {
    const role = req.user.getNormalizedRole?.() || req.user.role;
    if (role !== 'shop_owner' && role !== 'owner') {
      return res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: 'Only shop owner accounts can create a shop',
      });
    }

    const existing = await Shop.findOne({ ownerId: req.user._id });
    if (existing) {
      return res.status(409).json({
        error: 'SHOP_ALREADY_EXISTS',
        message: 'You already have a registered shop profile',
        shop: existing,
      });
    }

    const data = req.validatedBody;
    const slug = await buildUniqueSlug(data.slug || data.businessName);

    const shop = await Shop.create({
      ownerId: req.user._id,
      businessName: data.businessName,
      ownerName: data.ownerName || req.user.name,
      slug,
      description: data.description || '',
      phone: data.phone || req.user.phone || '',
      email: data.email || req.user.email,
      address: data.address,
      businessHours: data.businessHours,
      services: data.services?.length ? data.services : DEFAULT_SHOP_SERVICES,
    });

    await recordAudit({
      shopId: shop._id,
      actorUserId: req.user._id,
      action: 'SHOP_CREATE',
      targetType: 'Shop',
      targetId: shop._id,
      ip: req.ip,
    });

    return res.status(201).json({ shop });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const getMyShop = async (req, res) => {
  const shopObj = req.shop.toObject();
  shopObj.presence = {
    ...shopObj.presence,
    isOnline: computeIsShopOnline(req.shop),
  };
  return res.status(200).json({ shop: shopObj });
};

export const updateMyShop = async (req, res) => {
  try {
    const updates = req.validatedBody;
    const shop = req.shop;

    // Never allow businessName edits to overwrite an existing slug (keeps QR codes permanent)
    if (updates.businessName !== undefined) shop.businessName = updates.businessName;
    if (updates.ownerName !== undefined) shop.ownerName = updates.ownerName;
    if (updates.description !== undefined) shop.description = updates.description;
    if (updates.phone !== undefined) shop.phone = updates.phone;
    if (updates.email !== undefined) shop.email = updates.email;
    if (updates.isActive !== undefined) shop.isActive = updates.isActive;

    if (updates.address) {
      shop.address = {
        ...shop.address?.toObject?.(),
        ...updates.address,
      };
    }

    if (updates.businessHours) {
      shop.businessHours = {
        ...shop.businessHours?.toObject?.(),
        ...updates.businessHours,
      };
    }

    if (Array.isArray(updates.services)) {
      shop.services = updates.services;
    }

    await shop.save();

    await recordAudit({
      shopId: shop._id,
      actorUserId: req.user._id,
      action: 'SHOP_UPDATE',
      targetType: 'Shop',
      targetId: shop._id,
      ip: req.ip,
    });

    const shopObj = shop.toObject();
    shopObj.presence = {
      ...shopObj.presence,
      isOnline: computeIsShopOnline(shop),
    };
    return res.status(200).json({ shop: shopObj });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const updateMyShopSettings = async (req, res) => {
  try {
    const updates = req.validatedBody;
    const shop = req.shop;

    shop.settings = {
      ...shop.settings?.toObject?.(),
      ...updates,
    };

    await shop.save();

    await recordAudit({
      shopId: shop._id,
      actorUserId: req.user._id,
      action: 'SHOP_SETTINGS_UPDATE',
      targetType: 'Shop',
      targetId: shop._id,
      metadata: {
        acceptOrders: shop.settings.acceptOrders,
        maxFileSizeMB: shop.settings.maxFileSizeMB,
        documentRetentionDays: shop.settings.documentRetentionDays,
      },
      ip: req.ip,
    });

    return res.status(200).json({ settings: shop.settings, shop });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const getPublicShopBySlug = async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const shop = await Shop.findOne({ slug });

    if (!shop) {
      return res.status(404).json({ error: 'SHOP_NOT_FOUND', message: 'Print shop not found' });
    }

    const isOnline = computeIsShopOnline(shop);

    // Expose only intentionally public business information
    return res.status(200).json({
      shop: {
        _id: shop._id,
        businessName: shop.businessName,
        ownerName: shop.ownerName,
        slug: shop.slug,
        description: shop.description,
        phone: shop.phone,
        email: shop.email,
        address: shop.address,
        businessHours: shop.businessHours,
        isActive: shop.isActive,
        isOnline,
        services: (shop.services || [])
          .filter((svc) => svc.enabled)
          .map((svc) => ({
            _id: svc._id,
            key: svc.key,
            name: svc.name,
            description: svc.description,
            price: svc.price,
            unit: svc.unit,
          })),
        settings: {
          acceptOrders: shop.settings?.acceptOrders ?? true,
          requireCustomerPhone: shop.settings?.requireCustomerPhone ?? true,
          maxFileSizeMB: shop.settings?.maxFileSizeMB ?? 25,
          allowedFileTypes: shop.settings?.allowedFileTypes ?? [],
        },
      },
    });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const getPublicShopDirectory = async (_req, res) => {
  try {
    const shops = await Shop.find({ isActive: true })
      .select('businessName slug description address.city address.state businessHours.summary presence services')
      .sort({ createdAt: -1 })
      .limit(24);

    return res.status(200).json({
      shops: shops.map((shop) => ({
        _id: shop._id,
        businessName: shop.businessName,
        slug: shop.slug,
        description: shop.description,
        city: shop.address?.city || '',
        state: shop.address?.state || '',
        businessHours: shop.businessHours?.summary || '',
        isOnline: computeIsShopOnline(shop),
        enabledServiceCount: (shop.services || []).filter((s) => s.enabled).length,
      })),
    });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const getMyShopQr = async (req, res) => {
  const shop = req.shop;
  const publicUrl = `${env.clientPublicUrl}/shop/${shop.slug}`;
  return res.status(200).json({
    shopId: shop._id,
    slug: shop.slug,
    businessName: shop.businessName,
    publicUrl,
  });
};
