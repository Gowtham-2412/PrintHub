import React, { useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Save, ShieldCheck } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import api from '../services/AxiosSetup';
import { DEFAULT_ALLOWED_EXTENSIONS } from '../lib/validation/fileValidator';

const SettingsPage = () => {
  const { shop, setShop } = useContext(AuthContext);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState({
    acceptOrders: true,
    requireCustomerPhone: true,
    maxFileSizeMB: 25,
    allowedFileTypes: DEFAULT_ALLOWED_EXTENSIONS,
    documentRetentionDays: 7,
  });

  useEffect(() => {
    if (!shop?.settings) return;
    setSettings({
      acceptOrders: shop.settings.acceptOrders !== false,
      requireCustomerPhone: shop.settings.requireCustomerPhone !== false,
      maxFileSizeMB: shop.settings.maxFileSizeMB || 25,
      allowedFileTypes: shop.settings.allowedFileTypes?.length
        ? shop.settings.allowedFileTypes
        : DEFAULT_ALLOWED_EXTENSIONS,
      documentRetentionDays: shop.settings.documentRetentionDays || 7,
    });
  }, [shop]);

  const toggleExtension = (ext) => {
    setSettings((prev) => {
      const exists = prev.allowedFileTypes.includes(ext);
      const next = exists
        ? prev.allowedFileTypes.filter((item) => item !== ext)
        : [...prev.allowedFileTypes, ext];
      if (next.length === 0) {
        toast.error('At least one file type must remain enabled');
        return prev;
      }
      return { ...prev, allowedFileTypes: next };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.patch('/shops/me/settings', {
        acceptOrders: Boolean(settings.acceptOrders),
        requireCustomerPhone: Boolean(settings.requireCustomerPhone),
        maxFileSizeMB: Number(settings.maxFileSizeMB),
        allowedFileTypes: settings.allowedFileTypes,
        documentRetentionDays: Number(settings.documentRetentionDays),
      });
      setShop(data.shop);
      toast.success('Shop settings updated');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Shop Settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure order intake, file size limits, verified extensions, and retention period.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-lg border border-border bg-card p-6 sm:p-8 space-y-6"
      >
        <div className="space-y-3">
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-md border border-border bg-background p-4">
            <div>
              <p className="text-sm font-medium">Accept Incoming Orders</p>
              <p className="text-xs text-muted-foreground">
                Pause or resume new customer document submissions on your public counter.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.acceptOrders}
              onChange={(e) => setSettings((p) => ({ ...p, acceptOrders: e.target.checked }))}
              className="h-4 w-4 rounded border-input text-primary"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-md border border-border bg-background p-4">
            <div>
              <p className="text-sm font-medium">Require Customer Mobile Number</p>
              <p className="text-xs text-muted-foreground">
                Ask customers for their phone number before they can send files.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.requireCustomerPhone}
              onChange={(e) =>
                setSettings((p) => ({ ...p, requireCustomerPhone: e.target.checked }))
              }
              className="h-4 w-4 rounded border-input text-primary"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Max File Size (MB)
            </label>
            <input
              type="number"
              min="1"
              max="100"
              value={settings.maxFileSizeMB}
              onChange={(e) =>
                setSettings((p) => ({ ...p, maxFileSizeMB: Number(e.target.value) || 25 }))
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm outline-none focus:border-primary"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">Default: 25 MB</p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Document &amp; Order Retention (Days)
            </label>
            <input
              type="number"
              min="1"
              max="90"
              value={settings.documentRetentionDays}
              onChange={(e) =>
                setSettings((p) => ({ ...p, documentRetentionDays: Number(e.target.value) || 7 }))
              }
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm outline-none focus:border-primary"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Default: 7 days for order records and saved files on this device.
            </p>
          </div>
        </div>

        <div>
          <label className="mb-2 block text-xs font-medium text-muted-foreground">
            Allowed File Types (Verified Automatically)
          </label>
          <div className="flex flex-wrap gap-2">
            {DEFAULT_ALLOWED_EXTENSIONS.map((ext) => {
              const active = settings.allowedFileTypes.includes(ext);
              return (
                <button
                  key={ext}
                  type="button"
                  onClick={() => toggleExtension(ext)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs uppercase transition-colors ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-muted-foreground hover:bg-muted'
                  }`}
                >
                  .{ext}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-md border border-border bg-secondary p-3.5 text-xs text-muted-foreground">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-primary" />
          <p>
            Server order records and files saved in this browser are cleaned up separately. Expired files are removed automatically when you open this dashboard.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          <Save size={15} />
          {saving ? 'Saving Settings...' : 'Save Settings'}
        </button>
      </form>
    </div>
  );
};

export default SettingsPage;
