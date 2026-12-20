import React, { useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Pencil, Trash2, X, Check } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import api from '../services/AxiosSetup';

const emptyDraft = {
  key: '',
  name: '',
  description: '',
  price: 0,
  unit: 'per page',
  enabled: true,
  isCustom: true,
};

const ManageServices = () => {
  const { shop, setShop } = useContext(AuthContext);
  const [services, setServices] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editIndex, setEditIndex] = useState(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setServices(Array.isArray(shop?.services) ? shop.services : []);
  }, [shop]);

  const persistServices = async (nextServices, successMessage) => {
    setSaving(true);
    try {
      const sanitized = nextServices.map((s) => ({
        ...(s._id ? { _id: s._id } : {}),
        key: s.key,
        name: s.name,
        description: s.description || '',
        price: Number(s.price) || 0,
        unit: s.unit || 'per page',
        enabled: Boolean(s.enabled),
        isCustom: Boolean(s.isCustom),
      }));
      const { data } = await api.patch('/shops/me', { services: sanitized });
      setShop(data.shop);
      toast.success(successMessage);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update services');
    } finally {
      setSaving(false);
    }
  };

  const toggleService = async (index) => {
    const next = services.map((s, i) => (i === index ? { ...s, enabled: !s.enabled } : s));
    setServices(next);
    await persistServices(next, `Service ${next[index].enabled ? 'enabled' : 'disabled'}`);
  };

  const openAdd = () => {
    setEditIndex(null);
    setDraft(emptyDraft);
    setShowModal(true);
  };

  const openEdit = (svc, index) => {
    setEditIndex(index);
    setDraft({
      key: svc.key,
      name: svc.name,
      description: svc.description || '',
      price: svc.price ?? 0,
      unit: svc.unit || 'per page',
      enabled: svc.enabled !== false,
      isCustom: Boolean(svc.isCustom),
    });
    setShowModal(true);
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      toast.error('Service name is required');
      return;
    }

    const key =
      draft.key?.trim() ||
      draft.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') ||
      `custom_${Date.now()}`;

    const entry = {
      ...draft,
      key,
      name: draft.name.trim(),
      description: draft.description.trim(),
      price: Math.max(0, Number(draft.price) || 0),
    };

    const next =
      editIndex !== null
        ? services.map((s, i) => (i === editIndex ? { ...s, ...entry } : s))
        : [...services, { ...entry, isCustom: true }];

    await persistServices(next, editIndex !== null ? 'Service updated' : 'Custom service added');
    setShowModal(false);
  };

  const handleDeleteCustom = async (index) => {
    const target = services[index];
    if (!target?.isCustom) return;
    const next = services.filter((_, i) => i !== index);
    await persistServices(next, 'Custom service removed');
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Services &amp; Rates
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Toggle available services, set prices, or add custom services shown on your public page.
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          <Plus size={15} /> Add Custom Service
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {services.map((service, index) => (
          <div
            key={service._id || service.key || index}
            className="flex flex-col justify-between rounded-lg border border-border bg-card p-5 space-y-4"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">{service.name}</h2>
                  {service.isCustom && (
                    <span className="font-mono text-[10px] uppercase tracking-wider text-primary">
                      Custom
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => toggleService(index)}
                  className={`inline-flex items-center gap-1 rounded-sm border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                    service.enabled
                      ? 'border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : 'border-border bg-muted text-muted-foreground'
                  }`}
                >
                  {service.enabled && <Check size={11} />}
                  {service.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                {service.description || 'No description provided.'}
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-border pt-3.5">
              <span className="font-mono text-base font-semibold text-primary">
                Rs {Number(service.price || 0).toLocaleString()}{' '}
                <span className="text-xs font-normal text-muted-foreground">/ {service.unit}</span>
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(service, index)}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  <Pencil size={12} /> Edit
                </button>
                {service.isCustom && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustom(index)}
                    className="inline-flex items-center gap-1 rounded-md border border-destructive/25 bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive hover:bg-destructive hover:text-white"
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="relative w-full max-w-lg rounded-lg border border-border bg-card p-6 shadow-md">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="absolute right-4 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-muted"
              aria-label="Close service modal"
            >
              <X size={16} />
            </button>

            <h2 className="mb-4 text-lg font-semibold">
              {editIndex !== null ? 'Edit Service' : 'Add Custom Service'}
            </h2>

            <form onSubmit={handleSaveModal} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Service Name *
                </label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                  required
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Description
                </label>
                <textarea
                  value={draft.description}
                  onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                  rows={3}
                  className="w-full rounded-md border border-input bg-background p-3 text-sm outline-none focus:border-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Price (Rs)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={draft.price}
                    onChange={(e) => setDraft((p) => ({ ...p, price: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Unit
                  </label>
                  <select
                    value={draft.unit}
                    onChange={(e) => setDraft((p) => ({ ...p, unit: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
                  >
                    <option value="per page">Per Page</option>
                    <option value="per set">Per Set</option>
                    <option value="fixed">Fixed</option>
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => setDraft((p) => ({ ...p, enabled: e.target.checked }))}
                  className="h-4 w-4 rounded border-input text-primary"
                />
                <span className="text-sm">Enabled on public shop page</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-md bg-primary py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Service'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManageServices;
