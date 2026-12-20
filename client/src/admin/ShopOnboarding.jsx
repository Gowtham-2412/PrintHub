import React, { useContext, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowRight } from 'lucide-react';
import api from '../services/AxiosSetup';
import { AuthContext } from '../context/AuthContext';

const ShopOnboarding = () => {
  const { user, setShop } = useContext(AuthContext);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    businessName: '',
    ownerName: user?.name || '',
    slug: '',
    phone: user?.phone || '',
    email: user?.email || '',
    city: '',
    state: '',
    street: '',
    pinCode: '',
    description: '',
  });

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.businessName.trim()) {
      toast.error('Please enter your print shop name');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        businessName: form.businessName.trim(),
        ownerName: form.ownerName.trim(),
        slug: form.slug.trim() || undefined,
        description: form.description.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: {
          street: form.street.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          pinCode: form.pinCode.trim(),
        },
      };
      const { data } = await api.post('/shops', payload);
      setShop(data.shop);
      toast.success('Your print shop profile and QR page are ready');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to create shop profile');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl py-6">
      <div className="rounded-lg border border-border bg-card p-6 sm:p-8 space-y-6">
        <div className="border-b border-border pb-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Initial Setup
          </p>
          <h1 className="mt-1 text-2xl font-semibold">Create Your Print Shop Profile</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Configure your public PrintHub URL, counter QR code, and service catalog.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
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
                placeholder="e.g. Sai Digital Prints"
                required
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Shop Web Link Code (optional)
              </label>
              <input
                type="text"
                name="slug"
                value={form.slug}
                onChange={handleChange}
                placeholder="sai-digital-prints"
                className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Shop Phone
              </label>
              <input
                type="tel"
                name="phone"
                value={form.phone}
                onChange={handleChange}
                placeholder="+91 98765 43210"
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
              />
            </div>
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
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                PIN Code
              </label>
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
              Street Address
            </label>
            <input
              type="text"
              name="street"
              value={form.street}
              onChange={handleChange}
              placeholder="Shop No, Main Road, Landmark"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Shop Description
            </label>
            <textarea
              name="description"
              value={form.description}
              onChange={handleChange}
              rows={2}
              placeholder="B/W, colour printing, lamination, and spiral binding."
              className="w-full rounded-md border border-input bg-background p-3 text-sm outline-none focus:border-primary"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Creating Shop...' : 'Create Shop Profile'}
            <ArrowRight size={15} />
          </button>
        </form>
      </div>
    </div>
  );
};

export default ShopOnboarding;
