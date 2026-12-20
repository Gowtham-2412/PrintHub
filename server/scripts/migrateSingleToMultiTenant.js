import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import User from '../models/user.js';
import Shop from '../models/shop.js';
import { slugify } from '../utils/crypto.js';

/**
 * Idempotent migration script from single-tenant PrintHub to multi-tenant PrintHub v1.
 * - Normalizes User roles ('costumer' -> 'customer', 'owner' -> 'shop_owner')
 * - Copies legacy `password` hash into `passwordHash`
 * - Creates a default Shop profile for any legacy owner without a shop
 */
const migrate = async () => {
  await connectDB();

  const users = await User.find({});
  let migratedUsers = 0;
  let createdShops = 0;

  for (const user of users) {
    let changed = false;

    if (!user.passwordHash && user.password) {
      user.passwordHash = user.password;
      user.password = undefined;
      changed = true;
    }

    if (user.role === 'owner') {
      user.role = 'shop_owner';
      changed = true;
    } else if (user.role === 'costumer') {
      user.role = 'customer';
      changed = true;
    }

    if (changed) {
      await user.save();
      migratedUsers += 1;
    }

    if (user.role === 'shop_owner') {
      const existingShop = await Shop.findOne({ ownerId: user._id });
      if (!existingShop) {
        const base = slugify(`${user.name}-prints`);
        let slug = base;
        let i = 1;
        while (await Shop.exists({ slug })) {
          slug = `${base}-${i}`;
          i += 1;
        }
        await Shop.create({
          ownerId: user._id,
          businessName: `${user.name}'s Print Shop`,
          ownerName: user.name,
          slug,
          phone: user.phone || '',
          email: user.email,
        });
        createdShops += 1;
      }
    }
  }

  console.log(`Migration complete: ${migratedUsers} user(s) updated, ${createdShops} shop(s) created.`);
  await mongoose.disconnect();
};

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
