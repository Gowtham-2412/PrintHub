import mongoose from 'mongoose';
import Customer from '../models/customer.js';
import { normalizePhone } from '../utils/crypto.js';
import { recordAudit } from '../utils/audit.js';

export const upsertCustomerForShop = async ({ shopId, name, phone, email = '', consent, notes = '' }) => {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    throw new Error('Valid customer phone number is required');
  }

  const update = {
    $set: {
      name: String(name).trim(),
      phone: String(phone).trim(),
      normalizedPhone,
      email: String(email || '').trim().toLowerCase(),
    },
    $setOnInsert: {
      shopId,
      totalOrders: 0,
    },
  };

  if (notes !== undefined && notes !== '') {
    update.$set.notes = notes;
  }

  if (consent?.given) {
    update.$set.consent = {
      given: true,
      consentedAt: consent.consentedAt ? new Date(consent.consentedAt) : new Date(),
      policyVersion: consent.policyVersion || 'v1',
    };
  }

  return Customer.findOneAndUpdate(
    { shopId, normalizedPhone },
    update,
    { returnDocument: 'after', upsert: true, runValidators: true }
  );
};

export const createOrUpdateCustomer = async (req, res) => {
  try {
    const data = req.validatedBody;
    const customer = await upsertCustomerForShop({
      shopId: req.shop._id,
      ...data,
    });

    return res.status(201).json({ customer });
  } catch (error) {
    return res.status(400).json({ error: 'CUSTOMER_ERROR', message: error.message });
  }
};

export const listCustomers = async (req, res) => {
  try {
    const search = String(req.query.q || '').trim();
    const query = { shopId: req.shop._id };

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } },
      ];
    }

    const customers = await Customer.find(query)
      .sort({ lastOrderAt: -1, createdAt: -1 })
      .limit(200);

    return res.status(200).json({ customers });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const getCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid customer ID' });
    }

    const customer = await Customer.findOne({ _id: id, shopId: req.shop._id });
    if (!customer) {
      return res.status(404).json({ error: 'CUSTOMER_NOT_FOUND', message: 'Customer not found' });
    }

    return res.status(200).json({ customer });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const updateCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid customer ID' });
    }

    const data = req.validatedBody;
    const customer = await Customer.findOne({ _id: id, shopId: req.shop._id });
    if (!customer) {
      return res.status(404).json({ error: 'CUSTOMER_NOT_FOUND', message: 'Customer not found' });
    }

    if (data.name !== undefined) customer.name = data.name;
    if (data.phone !== undefined) {
      customer.phone = data.phone;
      customer.normalizedPhone = normalizePhone(data.phone);
    }
    if (data.email !== undefined) customer.email = data.email;
    if (data.notes !== undefined) customer.notes = data.notes;

    await customer.save();
    return res.status(200).json({ customer });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        error: 'DUPLICATE_CUSTOMER',
        message: 'Another customer with this phone number already exists in your shop',
      });
    }
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};

export const deleteCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'INVALID_ID', message: 'Invalid customer ID' });
    }

    const deleted = await Customer.findOneAndDelete({ _id: id, shopId: req.shop._id });
    if (!deleted) {
      return res.status(404).json({ error: 'CUSTOMER_NOT_FOUND', message: 'Customer not found' });
    }

    await recordAudit({
      shopId: req.shop._id,
      actorUserId: req.user._id,
      action: 'CUSTOMER_DELETE',
      targetType: 'Customer',
      targetId: id,
      ip: req.ip,
    });

    return res.status(200).json({ message: 'Customer deleted successfully' });
  } catch (error) {
    return res.status(500).json({ error: 'SERVER_ERROR', message: error.message });
  }
};
