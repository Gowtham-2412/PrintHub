import mongoose from 'mongoose';

const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
    replacedAt: { type: Date, default: null },
    userAgent: { type: String, default: '' },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      unique: true,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 180,
    },
    passwordHash: {
      type: String,
      default: '',
    },
    // Legacy field kept optional for smooth migration of existing documents
    password: {
      type: String,
      default: undefined,
    },
    role: {
      type: String,
      enum: ['shop_owner', 'customer', 'owner', 'costumer'],
      default: 'shop_owner',
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: 30,
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    refreshTokens: {
      type: [refreshTokenSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

userSchema.methods.getNormalizedRole = function getNormalizedRole() {
  if (this.role === 'owner' || this.role === 'shop_owner') return 'shop_owner';
  return 'customer';
};

userSchema.methods.getPasswordHash = function getPasswordHash() {
  return this.passwordHash || this.password || '';
};

const User = mongoose.models.User || mongoose.model('User', userSchema);

export default User;
