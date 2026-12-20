import mongoose from 'mongoose';
import { DEFAULT_ALLOWED_FILE_TYPES, DEFAULT_SHOP_SERVICES } from '../utils/defaultServices.js';

const shopServiceSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true, maxlength: 60 },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: '', trim: true, maxlength: 400 },
    price: { type: Number, default: 0, min: 0 },
    unit: {
      type: String,
      enum: ['per page', 'per set', 'fixed'],
      default: 'per page',
    },
    enabled: { type: Boolean, default: true },
    isCustom: { type: Boolean, default: false },
  },
  { _id: true }
);

const shopSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    businessName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    ownerName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 80,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 600,
    },
    logoUrl: {
      type: String,
      default: '',
      trim: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: 30,
    },
    email: {
      type: String,
      default: '',
      lowercase: true,
      trim: true,
      maxlength: 180,
    },
    address: {
      street: { type: String, default: '', trim: true, maxlength: 240 },
      city: { type: String, default: '', trim: true, maxlength: 100 },
      state: { type: String, default: '', trim: true, maxlength: 100 },
      pinCode: { type: String, default: '', trim: true, maxlength: 20 },
    },
    businessHours: {
      summary: { type: String, default: 'Mon - Sat: 9:00 AM - 9:00 PM', trim: true, maxlength: 200 },
      openTime: { type: String, default: '09:00', trim: true, maxlength: 10 },
      closeTime: { type: String, default: '21:00', trim: true, maxlength: 10 },
      daysOpen: {
        type: [String],
        default: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      },
    },
    services: {
      type: [shopServiceSchema],
      default: () => DEFAULT_SHOP_SERVICES.map((s) => ({ ...s })),
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    presence: {
      isOnline: { type: Boolean, default: false },
      lastHeartbeatAt: { type: Date, default: null },
      activeSocketCount: { type: Number, default: 0 },
    },
    settings: {
      acceptOrders: { type: Boolean, default: true },
      requireCustomerPhone: { type: Boolean, default: true },
      maxFileSizeMB: { type: Number, default: 25, min: 1, max: 100 },
      allowedFileTypes: {
        type: [String],
        default: () => [...DEFAULT_ALLOWED_FILE_TYPES],
      },
      documentRetentionDays: { type: Number, default: 7, min: 1, max: 90 },
    },
  },
  {
    timestamps: true,
  }
);

const Shop = mongoose.models.Shop || mongoose.model('Shop', shopSchema);

export default Shop;
