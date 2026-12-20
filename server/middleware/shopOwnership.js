import mongoose from 'mongoose';
import Shop from '../models/shop.js';

/**
 * Verifies the authenticated user is a shop owner and owns the requested shopId.
 * Also supports /shops/me routes by resolving req.user's shop.
 */
export const requireShopOwner = async (req, res, next) => {
  try {
    const role = req.user?.getNormalizedRole?.() || req.user?.role;
    if (role !== 'shop_owner' && role !== 'owner') {
      return res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: 'Only shop owner accounts can access this resource',
      });
    }

    const { shopId } = req.params;
    if (shopId) {
      if (!mongoose.Types.ObjectId.isValid(shopId)) {
        return res.status(400).json({ error: 'INVALID_SHOP_ID', message: 'Invalid shop ID' });
      }
      const shop = await Shop.findById(shopId);
      if (!shop) {
        return res.status(404).json({ error: 'SHOP_NOT_FOUND', message: 'Shop not found' });
      }
      if (String(shop.ownerId) !== String(req.user._id)) {
        return res.status(403).json({
          error: 'SHOP_ACCESS_DENIED',
          message: 'You do not have permission to access this shop',
        });
      }
      req.shop = shop;
      return next();
    }

    const shop = await Shop.findOne({ ownerId: req.user._id });
    if (!shop) {
      return res.status(404).json({
        error: 'SHOP_NOT_FOUND',
        message: 'No shop profile found for this account',
      });
    }
    req.shop = shop;
    return next();
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};
