import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    shopId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Shop',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },
    normalizedPhone: {
      type: String,
      required: true,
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
    totalOrders: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastOrderAt: {
      type: Date,
      default: null,
    },
    consent: {
      given: { type: Boolean, default: false },
      consentedAt: { type: Date, default: null },
      policyVersion: { type: String, default: 'v1' },
    },
    notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  }
);

customerSchema.index({ shopId: 1, normalizedPhone: 1 }, { unique: true });

const Customer = mongoose.models.Customer || mongoose.model('Customer', customerSchema);

export default Customer;
