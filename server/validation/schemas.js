import { z } from 'zod';
import mongoose from 'mongoose';

export const objectIdSchema = z
  .string()
  .trim()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid identifier format');

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Invalid email address').max(180),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  phone: z.string().trim().max(30).optional().default(''),
  role: z.enum(['shop_owner', 'customer']).optional().default('shop_owner'),
  businessName: z.string().trim().min(2).max(140).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address').max(180),
  password: z.string().min(1, 'Password is required').max(128),
});

const shopServiceItemSchema = z.object({
  _id: objectIdSchema.optional(),
  key: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(400).optional().default(''),
  price: z.number().min(0).max(100000),
  unit: z.enum(['per page', 'per set', 'fixed']).default('per page'),
  enabled: z.boolean().default(true),
  isCustom: z.boolean().optional().default(false),
});

export const createShopSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name is required').max(140),
  ownerName: z.string().trim().max(120).optional().default(''),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/i, 'Slug may only contain letters, numbers, and hyphens')
    .optional(),
  description: z.string().trim().max(600).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  email: z.string().trim().email().max(180).or(z.literal('')).optional().default(''),
  address: z
    .object({
      street: z.string().trim().max(240).optional().default(''),
      city: z.string().trim().max(100).optional().default(''),
      state: z.string().trim().max(100).optional().default(''),
      pinCode: z.string().trim().max(20).optional().default(''),
    })
    .optional()
    .default({ street: '', city: '', state: '', pinCode: '' }),
  businessHours: z
    .object({
      summary: z.string().trim().max(200).optional().default('Mon - Sat: 9:00 AM - 9:00 PM'),
      openTime: z.string().trim().max(10).optional().default('09:00'),
      closeTime: z.string().trim().max(10).optional().default('21:00'),
      daysOpen: z.array(z.string().trim().max(16)).max(7).optional(),
    })
    .optional(),
  services: z.array(shopServiceItemSchema).max(50).optional(),
});

export const updateShopSchema = createShopSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const updateShopSettingsSchema = z.object({
  acceptOrders: z.boolean().optional(),
  requireCustomerPhone: z.boolean().optional(),
  maxFileSizeMB: z.number().int().min(1).max(100).optional(),
  allowedFileTypes: z
    .array(z.string().trim().toLowerCase().min(1).max(12))
    .min(1)
    .max(30)
    .optional(),
  documentRetentionDays: z.number().int().min(1).max(90).optional(),
});

export const upsertCustomerSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required').max(120),
  phone: z.string().trim().min(5, 'Valid phone number is required').max(30),
  email: z.string().trim().email().max(180).or(z.literal('')).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  consent: z
    .object({
      given: z.boolean(),
      consentedAt: z.string().datetime().optional(),
      policyVersion: z.string().trim().max(20).optional().default('v1'),
    })
    .optional(),
});

export const updateCustomerSchema = upsertCustomerSchema.partial();

const orderFileMetadataSchema = z.object({
  fileId: z.string().trim().min(1).max(120),
  originalName: z.string().trim().min(1).max(260),
  mimeType: z.string().trim().min(1).max(120),
  size: z.number().int().min(1).max(200 * 1024 * 1024),
  checksum: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'Valid SHA-256 checksum required'),
  localStorageKey: z.string().trim().min(1).max(180),
  verified: z.boolean().optional().default(true),
});

export const printDetailsSchema = z.object({
  copies: z.number().int().min(1).max(10000).default(1),
  colorMode: z.enum(['bw', 'color']).default('bw'),
  paperSize: z.enum(['A4', 'A3', 'Legal', 'Letter', 'Other']).default('A4'),
  sided: z.enum(['single', 'double']).default('single'),
  serviceKey: z.string().trim().max(60).optional().default(''),
  instructions: z.string().trim().max(1000).optional().default(''),
});

export const createOrderSchema = z.object({
  transferId: objectIdSchema.optional().nullable(),
  customerId: objectIdSchema.optional(),
  customer: upsertCustomerSchema.optional(),
  serviceName: z.string().trim().min(1).max(120).optional().default('Document Printing'),
  files: z.array(orderFileMetadataSchema).min(1).max(25),
  printDetails: printDetailsSchema.optional().default({
    copies: 1,
    colorMode: 'bw',
    paperSize: 'A4',
    sided: 'single',
    serviceKey: '',
    instructions: '',
  }),
  totalAmount: z.number().min(0).max(1000000).optional().default(0),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(['pending', 'accepted', 'printing', 'completed', 'rejected', 'cancelled']),
  message: z.string().trim().max(500).optional(),
  notifyChannel: z.enum(['in_app', 'whatsapp', 'sms', 'email', 'copy']).optional(),
});

export const notifyOrderSchema = z.object({
  message: z.string().trim().min(1, 'Notification message is required').max(500),
  channel: z.enum(['in_app', 'whatsapp', 'sms', 'email', 'copy']).optional().default('in_app'),
});

export const updateOrderPricingSchema = z.object({
  totalAmount: z.number().min(0).max(1000000),
  paymentStatus: z.enum(['unpaid', 'paid']).optional(),
});

export const createTransferSchema = z.object({
  customerSessionId: z.string().trim().min(6).max(120),
  customer: z.object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().max(30).optional().default(''),
    email: z.string().trim().email().max(180).or(z.literal('')).optional().default(''),
    consentGiven: z.literal(true, {
      error: 'Explicit customer consent is required before initiating transfer',
    }),
  }),
  files: z
    .array(
      z.object({
        fileId: z.string().trim().min(1).max(120),
        originalName: z.string().trim().min(1).max(260),
        mimeType: z.string().trim().min(1).max(120),
        size: z.number().int().min(1),
        checksum: z.string().trim().max(128).optional().default(''),
      })
    )
    .min(1)
    .max(25),
  printDetails: printDetailsSchema.extend({
    serviceName: z.string().trim().max(120).optional().default('Document Printing'),
  }),
});

export const cancelTransferSchema = z.object({
  reason: z.string().trim().max(300).optional().default('Cancelled by user'),
});
