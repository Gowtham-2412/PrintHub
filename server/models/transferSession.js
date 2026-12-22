import mongoose from 'mongoose';

const transferFileSummarySchema = new mongoose.Schema(
  {
    fileId: { type: String, required: true, trim: true, maxlength: 120 },
    originalName: { type: String, required: true, trim: true, maxlength: 260 },
    mimeType: { type: String, required: true, trim: true, maxlength: 120 },
    size: { type: Number, required: true, min: 0 },
    checksum: { type: String, default: '', trim: true, maxlength: 128 },
    objectKey: { type: String, default: '', trim: true, maxlength: 500 },
    uploadedAt: { type: Date, default: null },
  },
  { _id: false }
);

const transferSessionSchema = new mongoose.Schema(
  {
    shopId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Shop',
      required: true,
      index: true,
    },
    customerSessionId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      index: true,
    },
    sessionTokenHash: {
      type: String,
      required: true,
      trim: true,
    },
    customerSummary: {
      name: { type: String, default: '', trim: true, maxlength: 120 },
      phoneMasked: { type: String, default: '', trim: true, maxlength: 40 },
    },
    fileSummary: {
      type: [transferFileSummarySchema],
      default: [],
    },
    printDetails: {
      copies: { type: Number, default: 1, min: 1 },
      colorMode: { type: String, enum: ['bw', 'color'], default: 'bw' },
      paperSize: { type: String, default: 'A4' },
      sided: { type: String, enum: ['single', 'double'], default: 'single' },
      serviceName: { type: String, default: 'Document Printing' },
      instructions: { type: String, default: '', maxlength: 1000 },
    },
    status: {
      type: String,
      enum: [
        'requested',
        'accepted',
        'uploaded',
        'rejected',
        'connecting',
        'transferring',
        'verifying',
        'completed',
        'failed',
        'cancelled',
        'expired',
      ],
      default: 'requested',
    },
    failureReason: {
      type: String,
      default: '',
      maxlength: 300,
    },
    completedOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    completedOrderNumber: {
      type: String,
      default: '',
      trim: true,
      maxlength: 40,
    },
    completedTrackingToken: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    negotiationExpiresAt: {
      type: Date,
      required: true,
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

// MongoDB TTL index deletes session records automatically after expiresAt (max 7 days)
transferSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const TransferSession =
  mongoose.models.TransferSession || mongoose.model('TransferSession', transferSessionSchema);

export default TransferSession;
