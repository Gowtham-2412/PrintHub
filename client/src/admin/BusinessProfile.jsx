import React, { useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import api from '../services/AxiosSetup';

const BusinessProfile = () => {
  const { shop, setShop } = useContext(AuthContext);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    businessName: '',
    ownerName: '',
    description: '',
    phone: '',
    email: '',
    street: '',
    city: '',
    state: '',
    pinCode: '',
    hoursSummary: '',
    isActive: true,
  });

  useEffect(() => {
    if (!shop) return;
    setForm({
      businessName: shop.businessName || '',
      ownerName: shop.ownerName || '',
      description: shop.description || '',
      phone: shop.phone || '',
      email: shop.email || '',
      street: shop.address?.street || '',
      city: shop.address?.city || '',
      state: shop.address?.state || '',
      pinCode: shop.address?.pinCode || '',
      hoursSummary: shop.businessHours?.summary || 'Mon - Sat: 9:00 AM - 9:00 PM',
      isActive: shop.isActive !== false,
    });
  }, [shop]);

  const handleChange = (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [e.target.name]: val }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.patch('/shops/me', {
        businessName: form.businessName.trim(),
        ownerName: form.ownerName.trim(),
        description: form.description.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        isActive: form.isActive,
        address: {
          street: form.street.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          pinCode: form.pinCode.trim(),
        },
        businessHours: {
          summary: form.hoursSummary.trim(),
        },
      });
      setShop(data.shop);
      toast.success('Business profile saved (your QR code link stays the same)');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Business Profile
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Update your shop details. Renaming your business will never change or break your QR code (<code className="font-mono">/shop/{shop?.slug}</code>).
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-border bg-card p-6 sm:p-8 space-y-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Business Name *
            </label>
            <input
              type="text"
              name="businessName"
              value={form.businessName}
              onChange={handleChange}
              required
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Owner Name
            </label>
            <input
              type="text"
              name="ownerName"
              value={form.ownerName}
              onChange={handleChange}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Description
          </label>
          <textarea
            name="description"
            value={form.description}
            onChange={handleChange}
            rows={3}
            className="w-full rounded-md border border-input bg-background p-3 text-sm outline-none focus:border-primary"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Phone Number
            </label>
            <input
              type="tel"
              name="phone"
              value={form.phone}
              onChange={handleChange}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Business Email
            </label>
            <input
              type="email"
              name="email"
              value={form.email}
              onChange={handleChange}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Street Address
          </label>
          <input
            type="text"
            name="street"
            value={form.street}
            onChange={handleChange}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">City</label>
            <input
              type="text"
              name="city"
              value={form.city}
              onChange={handleChange}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">State</label>
            <input
              type="text"
              name="state"
              value={form.state}
              onChange={handleChange}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">PIN Code</label>
            <input
              type="text"
              name="pinCode"
              value={form.pinCode}
              onChange={handleChange}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Opening Hours
          </label>
          <input
            type="text"
            name="hoursSummary"
            value={form.hoursSummary}
            onChange={handleChange}
            placeholder="Mon - Sat: 9:00 AM - 9:00 PM"
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            name="isActive"
            checked={form.isActive}
            onChange={handleChange}
            className="h-4 w-4 rounded border-input text-primary"
          />
          <span className="text-sm">Shop listing active (visible on public URL)</span>
        </label>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Save size={15} />
          {saving ? 'Saving...' : 'Save Business Profile'}
        </button>
      </form>
    </div>
  );
};

export default BusinessProfile;
