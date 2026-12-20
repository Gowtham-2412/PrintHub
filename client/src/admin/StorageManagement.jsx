import React, { useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { HardDrive, ShieldAlert, Trash2, RefreshCw, Eye, CheckCircle2, FileText } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import {
  calculateStorageUsage,
  cleanupExpiredDocuments,
  clearAllShopDocuments,
  deleteDocument,
  listShopDocuments,
  requestPersistentStorage,
} from '../lib/storage/shopStorageManager';
import DocumentViewerModal from '../components/DocumentViewerModal';
import ConfirmDialog from '../components/ConfirmDialog';

const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const StorageManagement = () => {
  const { shop } = useContext(AuthContext);
  const [usage, setUsage] = useState({
    shopBytes: 0,
    shopFileCount: 0,
    browserUsageBytes: null,
    browserQuotaBytes: null,
    persisted: null,
  });
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [previewFile, setPreviewFile] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const loadStorageData = useCallback(async () => {
    if (!shop?._id) return;
    setLoading(true);
    try {
      const [summary, fileList] = await Promise.all([
        calculateStorageUsage(shop._id),
        listShopDocuments(shop._id),
      ]);
      setUsage(summary);
      setDocs(fileList);
    } catch {
      toast.error('Failed to check browser storage');
    } finally {
      setLoading(false);
    }
  }, [shop?._id]);

  useEffect(() => {
    loadStorageData();
  }, [loadStorageData]);

  const handleRequestPersistence = async () => {
    const res = await requestPersistentStorage();
    if (!res.supported) {
      toast.error('Browser does not support persistent storage API');
    } else if (res.persisted) {
      toast.success('Persistent storage permission granted');
    } else {
      toast('Browser declined silent persistence; storage remains best-effort.');
    }
    loadStorageData();
  };

  const handleCleanupExpired = async () => {
    const res = await cleanupExpiredDocuments(shop._id);
    toast.success(
      `Removed ${res.deletedDocuments} expired document(s) and ${res.deletedOrders} cached order(s).`
    );
    loadStorageData();
  };

  const handleDeleteSingle = async (doc) => {
    await deleteDocument(doc.localStorageKey);
    toast.success(`Deleted ${doc.originalName}`);
    loadStorageData();
  };

  const handleClearAll = async () => {
    const count = await clearAllShopDocuments(shop._id);
    setConfirmClearAll(false);
    toast.success(`Cleared ${count} local document(s)`);
    loadStorageData();
  };

  const usagePercent =
    usage.browserUsageBytes && usage.browserQuotaBytes
      ? Math.min(100, Math.round((usage.browserUsageBytes / usage.browserQuotaBytes) * 100))
      : 0;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Local Document Storage
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Customer files are saved only in this browser — never on cloud servers.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCleanupExpired}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3.5 py-2 text-xs font-medium hover:bg-muted"
          >
            <RefreshCw size={13} /> Run Expired Cleanup
          </button>
          {docs.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive hover:bg-destructive hover:text-white"
            >
              <Trash2 size={13} /> Clear All Local Files
            </button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-md border border-amber-600/40 bg-amber-500/10 p-4 text-xs leading-relaxed text-foreground">
        <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-600" />
        <div>
          <p className="font-semibold">Browser Storage Notice</p>
          <p className="mt-0.5">
            Browser storage is not a permanent backup if you clear browser data, use private windows, or run low on disk space. Files expire automatically after{' '}
            <strong>{shop?.settings?.documentRetentionDays || 7} day(s)</strong> whenever the dashboard opens or accesses a file.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-border bg-card p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Shop Documents</span>
            <HardDrive size={15} className="text-primary" />
          </div>
          <p className="font-mono text-2xl font-semibold">{formatBytes(usage.shopBytes)}</p>
          <p className="text-xs text-muted-foreground">{usage.shopFileCount} local file(s)</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Browser Quota</span>
            <span className="font-mono">{usagePercent}% used</span>
          </div>
          <p className="font-mono text-2xl font-semibold">
            {usage.browserQuotaBytes ? formatBytes(usage.browserQuotaBytes) : 'Unavailable'}
          </p>
          <div className="h-1.5 w-full overflow-hidden rounded-sm bg-muted">
            <div className="h-full bg-primary" style={{ width: `${usagePercent}%` }} />
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-5 space-y-3">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Persistence Mode</span>
            {usage.persisted ? (
              <CheckCircle2 size={15} className="text-emerald-600" />
            ) : (
              <ShieldAlert size={15} className="text-amber-600" />
            )}
          </div>
          <p className="text-sm font-medium">
            {usage.persisted === true ? 'Protected Storage Enabled' : 'Standard Browser Storage'}
          </p>
          {usage.persisted !== true && (
            <button
              type="button"
              onClick={handleRequestPersistence}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              Request Persistent Storage
            </button>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-card p-5 space-y-3">
        <h2 className="text-sm font-semibold">Stored Files ({docs.length})</h2>

        {loading ? (
          <div className="flex h-32 items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : docs.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No files currently saved in this browser.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {docs.map((doc) => (
              <div
                key={doc.localStorageKey}
                className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText size={16} className="shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{doc.originalName}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {formatBytes(doc.size)} · Saved {new Date(doc.createdAt).toLocaleDateString()} ·
                      Expires {new Date(doc.expiresAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewFile(doc)}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
                  >
                    <Eye size={13} /> Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSingle(doc)}
                    className="inline-flex items-center gap-1 rounded-md border border-destructive/25 bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive hover:bg-destructive hover:text-white"
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <DocumentViewerModal fileMeta={previewFile} onClose={() => setPreviewFile(null)} />
      <ConfirmDialog
        open={confirmClearAll}
        title="Delete All Local Documents"
        description="Permanently remove all saved customer files from this browser? Your order list and customer history will not be affected."
        confirmLabel="Clear All Files"
        onConfirm={handleClearAll}
        onCancel={() => setConfirmClearAll(false)}
      />
    </div>
  );
};

export default StorageManagement;
