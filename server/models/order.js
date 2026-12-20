import mongoose from 'mongoose';

const orderFileMetadataSchema = new mongoose.Schema(
  {
    fileId: { type: String, required: true, trim: true, maxlength: 120 },
    originalName: { type: String, required: true, trim: true, maxlength: 260 },
    mimeType: { type: String, required: true, trim: true, maxlength: 120 },
    size: { type: Number, required: true, min: 0 },
    checksum: { type: String, required: true, trim: true, maxlength: 128 },
    localStorageKey: { type: String, required: true, trim: true, maxlength: 180 },
    verified: { type: Boolean, default: true },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    shopId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Shop',
      required: true,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true,
    },
    transferId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TransferSession',
      default: null,
    },
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    serviceName: {
      type: String,
      default: 'Document Printing',
      trim: true,
      maxlength: 120,
    },
    // Metadata only — binary document contents are NEVER stored in MongoDB or cloud storage
    files: {
      type: [orderFileMetadataSchema],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must reference at least one transferred file metadata record',
      },
    },
    printDetails: {
      copies: { type: Number, default: 1, min: 1, max: 10000 },
      colorMode: { type: String, enum: ['bw', 'color'], default: 'bw' },
      paperSize: {
        type: String,
        enum: ['A4', 'A3', 'Legal', 'Letter', 'Other'],
        default: 'A4',
      },
      sided: { type: String, enum: ['single', 'double'], default: 'single' },
      serviceKey: { type: String, default: '', trim: true, maxlength: 60 },
      instructions: { type: String, default: '', trim: true, maxlength: 1000 },
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'printing', 'completed', 'rejected', 'cancelled'],
      default: 'pending',
    },
    totalAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    priceFinalized: {
      type: Boolean,
      default: false,
    },
    priceFinalizedAt: {
      type: Date,
      default: null,
    },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'paid'],
      default: 'unpaid',
    },
    completedAt: {
      type: Date,
      default: null,
    },
    trackingTokenHash: {
      type: String,
      default: '',
      select: false,
    },
    completionNotification: {
      sent: { type: Boolean, default: false },
      message: { type: String, default: '', maxlength: 500 },
      channel: {
        type: String,
        enum: ['in_app', 'whatsapp', 'sms', 'email', 'copy', ''],
        default: '',
      },
      sentAt: { type: Date, default: null },
    },
    messages: {
      type: [
        {
          sender: { type: String, enum: ['shop'], default: 'shop' },
          text: { type: String, required: true, trim: true, maxlength: 500 },
          sentAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.index({ shopId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index({ shopId: 1, createdAt: -1 });
orderSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);

export default Order;
