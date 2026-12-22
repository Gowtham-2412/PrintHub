import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import {
  MapPin,
  Clock,
  Phone,
  Upload,
  FileText,
  Trash2,
  ShieldCheck,
  Send,
  XCircle,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Minus,
  Plus,
  Moon,
  Sun,
  BellRing,
} from 'lucide-react';
import api, { SOCKET_BASE_URL } from '../../services/AxiosSetup';
import { useTheme } from '../../context/ThemeContext';
import BrandMark from '../../components/BrandMark';
import {
  clearCustomerPassport,
  getCustomerPassport,
  saveCustomerPassport,
  setPassportEnabled,
} from '../../lib/storage/customerPassport';
import { validateDocumentFile } from '../../lib/validation/fileValidator';
import { uploadFileToB2 } from '../../lib/storage/b2Transfer';

const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const STATE_LABELS = {
  waiting_for_shop: 'Waiting for shop to accept...',
  connecting: 'Uploading documents securely...',
  connected: 'Shop accepted the upload',
  transferring: 'Uploading documents securely...',
  verifying: 'Verifying uploaded files...',
  completed: 'Documents uploaded and verified by shop',
  failed: 'Secure upload failed',
  cancelled: 'Transfer cancelled',
};

const PublicShopPage = () => {
  const { slug } = useParams();
  const { theme, toggleTheme } = useTheme();

  const [shop, setShop] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [passportEnabled, setPassportEnabledState] = useState(true);
  const [passportLoaded, setPassportLoaded] = useState(false);
  const [customer, setCustomer] = useState({ name: '', phone: '', email: '' });
  const [consentGiven, setConsentGiven] = useState(false);

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [validatingFiles, setValidatingFiles] = useState(false);
  const [printPrefs, setPrintPrefs] = useState({
    serviceName: 'Black & White Printing',
    copies: 1,
    colorMode: 'bw',
    paperSize: 'A4',
    sided: 'single',
    instructions: '',
  });

  const [transferProgress, setTransferProgress] = useState(null);
  const [completedOrderNumber, setCompletedOrderNumber] = useState('');
  const [trackedOrder, setTrackedOrder] = useState(null);
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [transferError, setTransferError] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);

  const transferIdRef = useRef(null);
  const transferTokenRef = useRef(null);
  const cancelRejectRef = useRef(null);
  const uploadAbortRef = useRef(null);
  const cancelledByUserRef = useRef(false);
  const transferSocketRef = useRef(null);
  const orderTrackerRef = useRef(null);
  const lastSeenSentAtRef = useRef(null);

  useEffect(() => {
    let active = true;
    const fetchShop = async () => {
      setLoading(true);
      setNotFound(false);
      try {
        const { data } = await api.get(`/shops/${slug}/public`);
        if (!active) return;
        setShop(data.shop);
        if (data.shop?.services?.length > 0) {
          setPrintPrefs((prev) => ({ ...prev, serviceName: data.shop.services[0].name }));
        }
      } catch (err) {
        if (!active) return;
        if (err.response?.status === 404) {
          setNotFound(true);
        } else {
          toast.error('Unable to load shop details');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchShop();
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!shop?._id) return undefined;
    const viewerSocket = io(SOCKET_BASE_URL, {
      auth: { publicShopId: shop._id },
      transports: ['websocket', 'polling'],
    });

    viewerSocket.on('shop:presence', (payload) => {
      if (payload?.shopId === shop._id) {
        setShop((prev) => (prev ? { ...prev, isOnline: Boolean(payload.isOnline) } : prev));
      }
    });

    return () => {
      viewerSocket.disconnect();
    };
  }, [shop?._id]);

  const announceOrderUpdate = useCallback(
    (payload) => {
      if (!payload) return;
      const latestSentAt = payload.completionNotification?.sentAt || null;
      const msgText = payload.completionNotification?.message;
      const isNewNotification =
        Boolean(payload.completionNotification?.sent && msgText) &&
        latestSentAt !== lastSeenSentAtRef.current;

      if (isNewNotification) {
        lastSeenSentAtRef.current = latestSentAt;
        toast.success(msgText, { duration: 8000 });
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(`${shop?.businessName || 'PrintHub'} — Order ${payload.orderNumber}`, {
            body: msgText,
          });
        }
      } else if (payload.status === 'completed' && !lastSeenSentAtRef.current) {
        lastSeenSentAtRef.current = payload.completedAt || 'completed';
        const readyText = `Order ${payload.orderNumber} is completed and ready for pickup!`;
        toast.success(readyText, { duration: 6000 });
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(`${shop?.businessName || 'PrintHub'} — Order Ready`, {
            body: readyText,
          });
        }
      }
    },
    [shop?.businessName]
  );

  const saveTrackedOrderLocally = useCallback(
    (orderData) => {
      if (!slug || !orderData?.orderId || !orderData?.orderNumber || !orderData?.trackingToken) {
        return;
      }
      try {
        localStorage.setItem(`printhub_track_${slug}`, JSON.stringify(orderData));
      } catch {
        // Ignore storage failures
      }
    },
    [slug]
  );

  useEffect(() => {
    if (!slug) return;
    try {
      const raw =
        localStorage.getItem(`printhub_track_${slug}`) ||
        sessionStorage.getItem(`printhub_track_${slug}`);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved?.orderId || !saved?.orderNumber || !saved?.trackingToken) return;

      lastSeenSentAtRef.current = saved.completionNotification?.sentAt || null;
      setTrackedOrder(saved);
      setCompletedOrderNumber(saved.orderNumber);

      api
        .get(`/shops/${slug}/orders/${saved.orderNumber}/status`, {
          headers: { 'x-tracking-token': saved.trackingToken },
        })
        .then(({ data }) => {
          if (data?.order) {
            const merged = {
              ...saved,
              ...data.order,
              orderId: data.order._id || saved.orderId,
            };
            setTrackedOrder(merged);
            saveTrackedOrderLocally(merged);
            announceOrderUpdate(merged);
          }
        })
        .catch(() => {});
    } catch {
      // Ignore storage parsing issues
    }
  }, [slug, saveTrackedOrderLocally, announceOrderUpdate]);

  useEffect(() => {
    if (!slug || !trackedOrder?.orderId || !trackedOrder?.trackingToken || !trackedOrder?.orderNumber) {
      return undefined;
    }

    const syncStatusFromApi = () => {
      api
        .get(`/shops/${slug}/orders/${trackedOrder.orderNumber}/status`, {
          headers: { 'x-tracking-token': trackedOrder.trackingToken },
        })
        .then(({ data }) => {
          if (!data?.order) return;
          setTrackedOrder((prev) => {
            const next = {
              ...(prev || {}),
              ...data.order,
              orderId: data.order._id || prev?.orderId || trackedOrder.orderId,
            };
            saveTrackedOrderLocally(next);
            return next;
          });
          announceOrderUpdate(data.order);
        })
        .catch(() => {});
    };

    const trackerSocket = io(SOCKET_BASE_URL, {
      auth: {
        orderId: trackedOrder.orderId,
        trackingToken: trackedOrder.trackingToken,
      },
      transports: ['websocket', 'polling'],
    });

    trackerSocket.on('connect', syncStatusFromApi);

    trackerSocket.on('order:status', (payload) => {
      if (!payload || payload.orderId !== trackedOrder.orderId) return;
      setTrackedOrder((prev) => {
        const next = { ...(prev || {}), ...payload };
        saveTrackedOrderLocally(next);
        return next;
      });
      announceOrderUpdate(payload);
    });

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncStatusFromApi();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const pollTimer = setInterval(syncStatusFromApi, 5000);

    return () => {
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      trackerSocket.disconnect();
    };
  }, [
    slug,
    trackedOrder?.orderId,
    trackedOrder?.orderNumber,
    trackedOrder?.trackingToken,
    saveTrackedOrderLocally,
    announceOrderUpdate,
  ]);

  const handleEnableNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        toast.success('Browser pickup notifications enabled');
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    const loadPassport = async () => {
      const record = await getCustomerPassport();
      if (record) {
        setPassportEnabledState(record.enabled !== false);
        if (record.enabled !== false && (record.name || record.phone)) {
          setCustomer({
            name: record.name || '',
            phone: record.phone || '',
            email: record.email || '',
          });
          setPassportLoaded(true);
        }
      }
    };
    loadPassport();
  }, []);

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
      transferSocketRef.current?.disconnect();
    };
  }, []);

  const handleTogglePassport = async (enabled) => {
    setPassportEnabledState(enabled);
    await setPassportEnabled(enabled);
    if (!enabled) {
      setPassportLoaded(false);
      toast('Saved profile disabled & cleared from this browser');
    } else {
      toast.success('Customer Passport enabled for faster return visits');
    }
  };

  const handleClearPassport = async () => {
    await clearCustomerPassport();
    setCustomer({ name: '', phone: '', email: '' });
    setPassportLoaded(false);
    toast.success('Saved profile cleared');
  };

  const handleFileSelection = async (e) => {
    const rawFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (rawFiles.length === 0) return;

    setValidatingFiles(true);
    const maxFileSizeMB = shop?.settings?.maxFileSizeMB || 25;
    const allowedExtensions = shop?.settings?.allowedFileTypes || [];

    const accepted = [];
    for (const file of rawFiles) {
      try {
        const validated = await validateDocumentFile(file, { maxFileSizeMB, allowedExtensions });
        accepted.push(validated);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : `Rejected ${file.name}`);
      }
    }

    if (accepted.length > 0) {
      setSelectedFiles((prev) => [...prev, ...accepted]);
      toast.success(`Verified ${accepted.length} file(s)`);
    }
    setValidatingFiles(false);
  };

  const removeFile = (fileId) => {
    setSelectedFiles((prev) => prev.filter((f) => f.fileId !== fileId));
  };

  const totalSizeBytes = useMemo(
    () => selectedFiles.reduce((sum, f) => sum + f.size, 0),
    [selectedFiles]
  );

  const canSubmit =
    Boolean(shop?.isActive) &&
    Boolean(shop?.settings?.acceptOrders) &&
    selectedFiles.length > 0 &&
    customer.name.trim().length > 0 &&
    (!shop?.settings?.requireCustomerPhone || customer.phone.trim().length >= 5) &&
    consentGiven &&
    !isTransferring;

  const startTransfer = async () => {
    if (!canSubmit) {
      if (!consentGiven) {
        toast.error('Please confirm explicit consent before sharing your information.');
      } else if (selectedFiles.length === 0) {
        toast.error('Please select at least one valid document.');
      }
      return;
    }

    setTransferError('');
    cancelledByUserRef.current = false;
    setCompletedOrderNumber('');
    setIsTransferring(true);
    setTransferProgress({
      state: 'waiting_for_shop',
      bytesTransferred: 0,
      totalBytes: totalSizeBytes,
      percent: 0,
      currentFileIndex: 0,
      totalFiles: selectedFiles.length,
      currentFileName: selectedFiles[0]?.originalName || '',
      message: 'Requesting secure upload session...',
    });

    try {
      if (passportEnabled) {
        await saveCustomerPassport(customer);
      }

      const customerSessionId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `cust_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

      const { data } = await api.post(`/shops/${shop._id}/transfers`, {
        customerSessionId,
        customer: {
          name: customer.name.trim(),
          phone: customer.phone.trim(),
          email: customer.email.trim(),
          consentGiven: true,
        },
        files: selectedFiles.map((f) => ({
          fileId: f.fileId,
          originalName: f.originalName,
          mimeType: f.canonicalMimeType,
          size: f.size,
          checksum: f.checksum,
        })),
        printDetails: {
          copies: Number(printPrefs.copies) || 1,
          colorMode: printPrefs.colorMode,
          paperSize: printPrefs.paperSize,
          sided: printPrefs.sided,
          serviceName: printPrefs.serviceName,
          instructions: printPrefs.instructions.trim(),
        },
      });

      const transferId = data.transfer._id;
      const transferToken = data.sessionToken;
      transferIdRef.current = transferId;
      transferTokenRef.current = transferToken;
      uploadAbortRef.current = new AbortController();

      const uploadUrls = Array.isArray(data.uploadUrls) ? data.uploadUrls : [];
      let uploadedBytes = 0;
      for (const file of selectedFiles) {
        const signedUpload = uploadUrls.find((item) => item.fileId === file.fileId);
        if (!signedUpload) {
          throw new Error(`Upload URL missing for ${file.originalName}`);
        }

        setTransferProgress({
          state: 'transferring',
          bytesTransferred: uploadedBytes,
          totalBytes: totalSizeBytes,
          percent:
            totalSizeBytes > 0 ? Math.round((uploadedBytes / totalSizeBytes) * 100) : 0,
          currentFileIndex: selectedFiles.indexOf(file) + 1,
          totalFiles: selectedFiles.length,
          currentFileName: file.originalName,
          message: `Uploading ${file.originalName}...`,
        });

        await uploadFileToB2(signedUpload, file.file, (filePercent) => {
          const currentBytes = uploadedBytes + (file.size * filePercent) / 100;
          setTransferProgress({
            state: 'transferring',
            bytesTransferred: Math.round(currentBytes),
            totalBytes: totalSizeBytes,
            percent:
              totalSizeBytes > 0
                ? Math.min(99, Math.round((currentBytes / totalSizeBytes) * 100))
                : 0,
            currentFileIndex: selectedFiles.indexOf(file) + 1,
            totalFiles: selectedFiles.length,
            currentFileName: file.originalName,
            message: `Uploading ${file.originalName}...`,
          });
        }, uploadAbortRef.current?.signal);
        uploadedBytes += file.size;
      }

      setTransferProgress({
        state: 'verifying',
        bytesTransferred: totalSizeBytes,
        totalBytes: totalSizeBytes,
        percent: 99,
        currentFileIndex: selectedFiles.length,
        totalFiles: selectedFiles.length,
        currentFileName: '',
        message: 'Verifying uploaded files...',
      });

      await api.post(
        `/transfers/${transferId}/uploaded`,
        {},
        { headers: { 'x-transfer-token': transferToken } }
      );

      const socket = io(SOCKET_BASE_URL, {
        auth: { transferId, transferToken },
        transports: ['websocket', 'polling'],
      });
      transferSocketRef.current = socket;

      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Signalling connection timed out')), 10000);
        socket.once('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        socket.once('connect_error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      setTransferProgress({
        state: 'waiting_for_shop',
        bytesTransferred: totalSizeBytes,
        totalBytes: totalSizeBytes,
        percent: 100,
        currentFileIndex: selectedFiles.length,
        totalFiles: selectedFiles.length,
        currentFileName: '',
        message: 'Upload complete. Waiting for the shop to accept...',
      });

      const orderInfo = await new Promise((resolve, reject) => {
        cancelRejectRef.current = reject;
        const timer = setTimeout(
          () => reject(new Error('Shop transfer completion timed out')),
          15 * 60 * 1000
        );
        socket.once('transfer:accept', () => {
          setTransferProgress({
            state: 'connected',
            bytesTransferred: totalSizeBytes,
            totalBytes: totalSizeBytes,
            percent: 100,
            currentFileIndex: selectedFiles.length,
            totalFiles: selectedFiles.length,
            currentFileName: '',
            message: 'Shop accepted. Preparing your print order...',
          });
        });
        socket.once('transfer:completed', (payload) => {
          clearTimeout(timer);
          resolve(payload);
        });
        socket.once('transfer:failed', (payload) => {
          clearTimeout(timer);
          reject(new Error(payload?.reason || 'Transfer failed'));
        });
        socket.once('transfer:cancelled', (payload) => {
          clearTimeout(timer);
          reject(new Error(payload?.reason || 'Transfer cancelled'));
        });
        socket.emit('transfer:sync', { transferId });
      });

      if (orderInfo?.orderNumber) {
        setCompletedOrderNumber(orderInfo.orderNumber);
      }
      if (orderInfo?.orderId && orderInfo?.orderNumber && orderInfo?.trackingToken) {
        const nextTracked = {
          orderId: orderInfo.orderId,
          orderNumber: orderInfo.orderNumber,
          trackingToken: orderInfo.trackingToken,
          status: 'pending',
          completionNotification: null,
          messages: [],
        };
        setTrackedOrder(nextTracked);
        saveTrackedOrderLocally(nextTracked);
      }
      setTransferError('');
      toast.success('Documents uploaded and delivered to the shop');
      setSelectedFiles([]);
      setTimeout(() => {
        orderTrackerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    } catch (err) {
      if (cancelledByUserRef.current) return;
      const msg =
        err?.response?.data?.message ||
        (err instanceof Error ? err.message : 'Secure upload failed');
      setTransferError(msg);
      toast.error(msg);
    } finally {
      setIsTransferring(false);
      transferIdRef.current = null;
      transferTokenRef.current = null;
      cancelRejectRef.current = null;
      uploadAbortRef.current = null;
      cancelledByUserRef.current = false;
      if (transferSocketRef.current) {
        transferSocketRef.current.disconnect();
        transferSocketRef.current = null;
      }
    }
  };

  const handleCancelTransfer = () => {
    cancelledByUserRef.current = true;
    const transferId = transferIdRef.current;
    if (transferId) {
      api
        .post(
          `/transfers/${transferId}/cancel`,
          { reason: 'Cancelled by customer' },
          { headers: { 'x-transfer-token': transferTokenRef.current } }
        )
        .catch(() => {});
    }
    transferSocketRef.current?.disconnect();
    uploadAbortRef.current?.abort();
    cancelRejectRef.current?.(new Error('Transfer cancelled by customer'));
    setIsTransferring(false);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (notFound || !shop) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-center space-y-4">
        <h1 className="text-2xl font-semibold">Print Shop Not Found</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          No print shop matched <code className="font-mono">/shop/{slug}</code>. Please check the QR code or URL.
        </p>
        <Link
          to="/"
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Back to PrintHub
        </Link>
      </div>
    );
  }

  const addressLine = [
    shop.address?.street,
    shop.address?.city,
    shop.address?.state,
    shop.address?.pinCode,
  ]
    .filter(Boolean)
    .join(', ');

  const accepting = shop.isActive && shop.isOnline && shop.settings?.acceptOrders;

  return (
    <div className="min-h-screen bg-background text-foreground pb-16">
      {/* Slim Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-background">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <BrandMark size={26} />
            <span className="hidden text-sm font-semibold sm:inline">PrintHub</span>
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-[11px] font-medium ${
                shop.isOnline
                  ? 'border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : 'border-rose-600/25 bg-rose-500/10 text-rose-700 dark:text-rose-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  shop.isOnline ? 'bg-emerald-600' : 'bg-rose-600'
                }`}
              />
              <span className="hidden sm:inline">Counter</span>
              {shop.isOnline ? 'Online' : 'Offline'}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-md border border-border bg-background p-1.5 text-muted-foreground hover:text-foreground"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 pt-6">
        {/* Shop Masthead */}
        <section className="rounded-lg border border-border bg-card p-5 space-y-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Print Counter · /{shop.slug}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              {shop.businessName}
            </h1>
            {shop.description && (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {shop.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
            {addressLine && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={12} className="shrink-0" /> {addressLine}
              </span>
            )}
            {shop.businessHours?.summary && (
              <span className="inline-flex items-center gap-1.5">
                <Clock size={12} className="shrink-0" /> {shop.businessHours.summary}
              </span>
            )}
            {shop.phone && (
              <a href={`tel:${shop.phone}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
                <Phone size={12} className="shrink-0" /> {shop.phone}
              </a>
            )}
          </div>

          {shop.services?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-t border-dashed border-border pt-3">
              {shop.services.map((svc) => (
                <span
                  key={svc._id || svc.key}
                  className="rounded-sm border border-border bg-secondary px-2 py-0.5 text-[11px] text-foreground"
                >
                  {svc.name}{' '}
                  <span className="font-mono text-muted-foreground">
                    Rs {svc.price}/{svc.unit}
                  </span>
                </span>
              ))}
            </div>
          )}

          {!accepting && (
            <div className="flex items-start gap-2 rounded-md border border-amber-600/40 bg-amber-500/10 p-3 text-xs text-foreground">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" />
              <p>
                {!shop.isActive
                  ? 'This shop is currently inactive.'
                  : !shop.settings?.acceptOrders
                    ? 'This shop has temporarily paused new print orders.'
                    : 'The shop counter dashboard is currently offline. You can upload now; the shop will process the files when it returns.'}
              </p>
            </div>
          )}
        </section>

        {/* Live Order Receipt & Shop Messages */}
        {(transferProgress?.state === 'completed' || trackedOrder) && (
          <section
            ref={orderTrackerRef}
            className="rounded-lg border border-emerald-600/35 bg-card p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-border pb-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 size={20} className="shrink-0 text-emerald-600" />
                <div>
                  <h2 className="text-base font-semibold">
                    {trackedOrder?.status === 'completed'
                      ? 'Order Completed — Ready for Pickup'
                      : 'Order Delivered to Shop'}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Sent directly to {shop.businessName} with private, encrypted transfer.
                  </p>
                </div>
              </div>

              {(completedOrderNumber || trackedOrder?.orderNumber) && (
                <span className="rounded-sm border border-border bg-muted px-2.5 py-1 font-mono text-xs font-medium">
                  {trackedOrder?.orderNumber || completedOrderNumber}
                </span>
              )}
            </div>

            {trackedOrder && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-muted-foreground">Live Status</span>
                  <div className="flex items-center gap-2">
                    {notifPermission === 'default' && (
                      <button
                        type="button"
                        onClick={handleEnableNotifications}
                        className="inline-flex items-center gap-1 rounded-sm border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/15"
                      >
                        <BellRing size={11} /> Enable Pickup Alerts
                      </button>
                    )}
                    <span className="rounded-sm border border-border bg-muted px-2 py-0.5 font-mono text-[11px] uppercase">
                      {trackedOrder.status}
                    </span>
                  </div>
                </div>

                {Array.isArray(trackedOrder.messages) && trackedOrder.messages.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Messages from {shop.businessName}
                    </p>
                    {trackedOrder.messages.map((msg, idx) => (
                      <div
                        key={msg._id || idx}
                        className="flex items-start justify-between gap-3 rounded-md border border-emerald-600/25 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-900 dark:text-emerald-200"
                      >
                        <span className="leading-relaxed">{msg.text}</span>
                        {msg.sentAt && (
                          <span className="shrink-0 font-mono text-[10px] opacity-75">
                            {new Date(msg.sentAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  trackedOrder.completionNotification?.sent &&
                  trackedOrder.completionNotification?.message && (
                    <div className="rounded-md border border-emerald-600/25 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                      <p className="font-semibold">{shop.businessName}</p>
                      <p className="mt-0.5 leading-relaxed">
                        {trackedOrder.completionNotification.message}
                      </p>
                    </div>
                  )
                )}
              </div>
            )}
          </section>
        )}

        {/* Step 1: Select Documents */}
        <section className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-2.5">
            <h2 className="text-sm font-semibold">1. Documents</h2>
            <span className="font-mono text-[11px] text-muted-foreground">
              Max {shop.settings?.maxFileSizeMB || 25} MB/file
            </span>
          </div>

          <label className="block cursor-pointer rounded-md border border-dashed border-input bg-secondary p-5 text-center transition-colors hover:border-primary">
            <Upload size={22} className="mx-auto text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">
              {validatingFiles ? 'Checking files...' : 'Choose documents to print'}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, JPG, PNG, WEBP
            </p>
            <input
              type="file"
              multiple
              accept={(shop.settings?.allowedFileTypes || []).map((e) => `.${e}`).join(',')}
              onChange={handleFileSelection}
              disabled={isTransferring || validatingFiles}
              className="hidden"
            />
          </label>

          {selectedFiles.length > 0 && (
            <div className="divide-y divide-border rounded-md border border-border bg-background">
              {selectedFiles.map((file) => (
                <div
                  key={file.fileId}
                  className="flex items-center justify-between gap-3 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText size={15} className="shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium">{file.originalName}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {formatBytes(file.size)} · Ready to send
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isTransferring}
                    onClick={() => removeFile(file.fileId)}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                    aria-label={`Remove ${file.originalName}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Step 2: Customer Passport */}
        <section className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">2. Customer Details</h2>
              {passportLoaded && (
                <span className="rounded-sm border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                  Saved on this device
                </span>
              )}
            </div>

            {(customer.name || customer.phone) && (
              <button
                type="button"
                onClick={handleClearPassport}
                className="text-xs font-medium text-destructive hover:underline"
              >
                Clear saved details
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Full Name *
              </label>
              <input
                type="text"
                value={customer.name}
                onChange={(e) => setCustomer((p) => ({ ...p, name: e.target.value }))}
                placeholder="Your full name"
                disabled={isTransferring}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Mobile Number {shop.settings?.requireCustomerPhone ? '*' : '(Optional)'}
              </label>
              <input
                type="tel"
                value={customer.phone}
                onChange={(e) => setCustomer((p) => ({ ...p, phone: e.target.value }))}
                placeholder="10-digit mobile number"
                disabled={isTransferring}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Email (Optional)
            </label>
            <input
              type="email"
              value={customer.email}
              onChange={(e) => setCustomer((p) => ({ ...p, email: e.target.value }))}
              placeholder="you@example.com"
              disabled={isTransferring}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-2.5 border-t border-border pt-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={passportEnabled}
                onChange={(e) => handleTogglePassport(e.target.checked)}
                className="h-4 w-4 rounded border-input text-primary"
              />
              <span>Remember my name and phone in this browser for future shop visits</span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-secondary p-3 text-xs">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-input text-primary"
              />
              <span className="leading-relaxed">
                <strong>Consent:</strong> Share my details and selected documents directly with{' '}
                <strong>{shop.businessName}</strong> for this print job.
              </span>
            </label>
          </div>
        </section>

        {/* Step 3: Print Specifications */}
        <section className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="border-b border-border pb-2.5">
            <h2 className="text-sm font-semibold">3. Print Specifications</h2>
          </div>

          {shop.services?.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Service Type
              </label>
              <select
                value={printPrefs.serviceName}
                onChange={(e) => setPrintPrefs((p) => ({ ...p, serviceName: e.target.value }))}
                disabled={isTransferring}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
              >
                {shop.services.map((svc) => (
                  <option key={svc._id || svc.key} value={svc.name}>
                    {svc.name} (Rs {svc.price} / {svc.unit})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Copies</label>
              <div className="flex h-10 items-center rounded-md border border-input bg-background">
                <button
                  type="button"
                  disabled={isTransferring}
                  onClick={() =>
                    setPrintPrefs((p) => ({ ...p, copies: Math.max(1, p.copies - 1) }))
                  }
                  className="px-2.5 text-muted-foreground hover:text-foreground"
                >
                  <Minus size={13} />
                </button>
                <input
                  type="number"
                  min="1"
                  value={printPrefs.copies}
                  onChange={(e) =>
                    setPrintPrefs((p) => ({
                      ...p,
                      copies: Math.max(1, parseInt(e.target.value, 10) || 1),
                    }))
                  }
                  className="w-full bg-transparent text-center font-mono text-sm font-medium outline-none"
                />
                <button
                  type="button"
                  disabled={isTransferring}
                  onClick={() => setPrintPrefs((p) => ({ ...p, copies: p.copies + 1 }))}
                  className="px-2.5 text-muted-foreground hover:text-foreground"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Colour</label>
              <select
                value={printPrefs.colorMode}
                onChange={(e) => setPrintPrefs((p) => ({ ...p, colorMode: e.target.value }))}
                disabled={isTransferring}
                className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none"
              >
                <option value="bw">Black &amp; White</option>
                <option value="color">Colour</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Paper</label>
              <select
                value={printPrefs.paperSize}
                onChange={(e) => setPrintPrefs((p) => ({ ...p, paperSize: e.target.value }))}
                disabled={isTransferring}
                className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none"
              >
                <option value="A4">A4</option>
                <option value="A3">A3</option>
                <option value="Legal">Legal</option>
                <option value="Letter">Letter</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Sides</label>
              <select
                value={printPrefs.sided}
                onChange={(e) => setPrintPrefs((p) => ({ ...p, sided: e.target.value }))}
                disabled={isTransferring}
                className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none"
              >
                <option value="single">Single-sided</option>
                <option value="double">Double-sided</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Additional Instructions
            </label>
            <input
              type="text"
              value={printPrefs.instructions}
              onChange={(e) => setPrintPrefs((p) => ({ ...p, instructions: e.target.value }))}
              placeholder="e.g. Spiral binding with clear cover, print pages 1-10"
              disabled={isTransferring}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            />
          </div>
        </section>

        {/* Live Transfer Progress */}
        {transferProgress && transferProgress.state !== 'completed' && (
          <section className="rounded-lg border border-border bg-card p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium">
                {STATE_LABELS[transferProgress.state] || transferProgress.state}
              </span>
              <span className="font-mono font-medium text-primary">{transferProgress.percent}%</span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-sm bg-muted">
              <div
                className={`h-full transition-all duration-200 ${
                  transferProgress.state === 'failed' || transferProgress.state === 'cancelled'
                    ? 'bg-destructive'
                    : 'bg-primary'
                }`}
                style={{ width: `${transferProgress.percent}%` }}
              />
            </div>

            <p className="text-xs text-muted-foreground">{transferProgress.message}</p>

            {isTransferring && (
              <button
                type="button"
                onClick={handleCancelTransfer}
                className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive hover:text-white"
              >
                <XCircle size={13} /> Cancel Transfer
              </button>
            )}
          </section>
        )}

        {transferError && (
          <section className="rounded-lg border border-destructive/35 bg-destructive/10 p-4 space-y-2.5 text-xs text-destructive">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">Secure Upload Error</p>
                <p className="leading-relaxed">{transferError}</p>
                <p className="opacity-90">
                  Files are uploaded to temporary encrypted cloud storage and automatically deleted after 7 days. Retry if the upload was interrupted.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={startTransfer}
              disabled={!canSubmit}
              className="inline-flex items-center gap-1.5 rounded-md bg-destructive px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              <RefreshCw size={13} /> Retry Secure Upload
            </button>
          </section>
        )}

        {/* Submit Action */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={startTransfer}
            disabled={!canSubmit}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Send size={16} />
            {isTransferring
              ? 'Uploading Securely...'
              : `Upload ${selectedFiles.length || ''} Document${selectedFiles.length === 1 ? '' : 's'} Securely`}
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck size={13} className="text-emerald-600" />
            Temporary encrypted cloud upload · Automatically deleted after 7 days
          </p>
        </div>
      </main>
    </div>
  );
};

export default PublicShopPage;
