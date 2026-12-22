import React, { useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, X, FileText, Download, Eye, Printer, CheckCircle2, Trash2 } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { useShopSocket } from '../context/ShopSocketContext';
import api from '../services/AxiosSetup';
import { deleteDocumentsForOrder, getDocument } from '../lib/storage/shopStorageManager';
import DocumentViewerModal from '../components/DocumentViewerModal';
import ConfirmDialog from '../components/ConfirmDialog';
import NotifyCustomerModal from '../components/NotifyCustomerModal';

const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const IncomingOrders = () => {
  const { shop } = useContext(AuthContext);
  const {
    isShopOnline,
    incomingTransfers,
    activeTransferProgress,
    acceptIncomingTransfer,
    rejectIncomingTransfer,
    ordersVersion,
    bumpOrdersVersion,
  } = useShopSocket();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [previewFile, setPreviewFile] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [notifyOrder, setNotifyOrder] = useState(null);

  const fetchIncomingOrders = useCallback(async () => {
    if (!shop?._id) return;
    try {
      const { data } = await api.get(`/shops/${shop._id}/orders`);
      const all = Array.isArray(data?.orders) ? data.orders : [];
      setOrders(all.filter((o) => ['pending', 'accepted', 'printing'].includes(o.status)));
    } catch (error) {
      console.error(error);
      toast.error('Failed to load incoming orders');
    } finally {
      setLoading(false);
    }
  }, [shop?._id]);

  useEffect(() => {
    fetchIncomingOrders();
  }, [fetchIncomingOrders, ordersVersion]);

  const handleStatusChange = async (orderId, status) => {
    try {
      const { data } = await api.patch(`/shops/${shop._id}/orders/${orderId}/status`, { status });
      toast.success(`Order updated to ${status}`);
      if (status === 'completed') {
        setNotifyOrder(data.order);
      }
      if (['completed', 'rejected', 'cancelled'].includes(status)) {
        setOrders((prev) => prev.filter((o) => o._id !== orderId));
      } else {
        setOrders((prev) => prev.map((o) => (o._id === orderId ? data.order : o)));
      }
      bumpOrdersVersion();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update order status');
    }
  };

  const handleDownloadFile = async (fileMeta) => {
    try {
      const record = await getDocument(fileMeta.localStorageKey);
      if (!record) {
        toast.error('File is no longer available in this browser');
        return;
      }
      const url = URL.createObjectURL(record.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileMeta.originalName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const confirmDeleteOrder = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/shops/${shop._id}/orders/${deleteTarget._id}`);
      await deleteDocumentsForOrder(shop._id, deleteTarget._id);
      setOrders((prev) => prev.filter((o) => o._id !== deleteTarget._id));
      bumpOrdersVersion();
      toast.success('Order and local files deleted');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete order');
    } finally {
      setDeleteTarget(null);
    }
  };

  const pendingLiveTransfers = incomingTransfers.filter((t) =>
    ['requested', 'uploaded', 'connecting', 'transferring', 'verifying'].includes(t.status)
  );

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Incoming Orders
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Accept secure document uploads and process active print jobs.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-medium ${
            isShopOnline
              ? 'border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
              : 'border-amber-600/25 bg-amber-500/10 text-amber-700 dark:text-amber-400'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isShopOnline ? 'bg-emerald-600' : 'bg-amber-600'
            }`}
          />
          {isShopOnline ? 'Listening for Transfers' : 'Reconnecting...'}
        </span>
      </div>

      {/* Live Secure Upload Queue */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Live Transfer Requests ({pendingLiveTransfers.length})
        </h2>

        {pendingLiveTransfers.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center">
            <p className="text-sm text-muted-foreground">
              No incoming transfer requests right now. Keep this console open to accept files directly from customers.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {pendingLiveTransfers.map((transfer) => {
              const progress = activeTransferProgress[transfer.transferId];
              const isRequested = transfer.status === 'uploaded';

              return (
                <div
                  key={transfer.transferId}
                  className="rounded-lg border border-primary/35 bg-card p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
                    <div>
                      <span className="rounded-sm border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[10px] uppercase text-primary">
                        {progress?.state || transfer.status}
                      </span>
                      <h3 className="mt-1.5 text-base font-semibold">
                        {transfer.customerSummary?.name || 'Customer'}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {transfer.customerSummary?.phoneMasked || 'Provided'} ·{' '}
                        {transfer.fileSummary?.length || 0} file(s)
                      </p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-muted-foreground">
                      <p>{transfer.printDetails?.copies || 1} copy(s)</p>
                      <p className="uppercase">
                        {transfer.printDetails?.colorMode === 'color' ? 'Colour' : 'B/W'} ·{' '}
                        {transfer.printDetails?.paperSize || 'A4'} ·{' '}
                        {transfer.printDetails?.sided || 'single'}
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-border rounded-md border border-border bg-secondary">
                    {(transfer.fileSummary || []).map((f) => (
                      <div
                        key={f.fileId}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <span className="min-w-0 truncate font-medium">{f.originalName}</span>
                        <span className="shrink-0 font-mono text-muted-foreground">
                          {formatBytes(f.size)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {progress && (
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">
                          {progress.message || 'Transferring...'}
                        </span>
                        <span className="font-mono font-medium">{progress.percent}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-sm bg-muted">
                        <div
                          className="h-full bg-primary transition-all duration-200"
                          style={{ width: `${progress.percent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {isRequested && (
                    <div className="flex gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => acceptIncomingTransfer(transfer)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
                      >
                        <Check size={14} /> Accept &amp; Receive
                      </button>
                      <button
                        type="button"
                        onClick={() => rejectIncomingTransfer(transfer.transferId)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive hover:bg-destructive hover:text-white"
                      >
                        <X size={14} /> Reject
                      </button>
                    </div>
                  )}

                  {transfer.status === 'requested' && (
                    <p className="rounded-md border border-border bg-secondary px-3 py-2 text-xs text-muted-foreground">
                      Waiting for the customer to finish uploading files...
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active Print Queue */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Active Print Queue ({orders.length})
        </h2>

        {loading ? (
          <div className="flex h-36 items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center">
            <p className="text-sm text-muted-foreground">No pending or active orders in queue.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <div
                key={order._id}
                className="rounded-lg border border-border bg-card p-5 space-y-4"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-medium text-primary">
                        {order.orderNumber}
                      </span>
                      <span
                        className={`rounded-sm border px-2 py-0.5 font-mono text-[10px] uppercase ${
                          order.status === 'pending'
                            ? 'border-amber-600/25 bg-amber-500/10 text-amber-800 dark:text-amber-400'
                            : order.status === 'completed'
                              ? 'border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : ['accepted', 'printing'].includes(order.status)
                                ? 'border-primary/25 bg-primary/10 text-primary'
                                : 'border-destructive/25 bg-destructive/10 text-destructive'
                        }`}
                      >
                        {order.status}
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-semibold">
                      {order.customerId?.name || 'Customer'}{' '}
                      <span className="font-mono text-xs font-normal text-muted-foreground">
                        {order.customerId?.phone}
                      </span>
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {new Date(order.createdAt).toLocaleString()} ·{' '}
                      {order.printDetails?.copies || 1} copy(s) ·{' '}
                      {order.printDetails?.colorMode === 'color' ? 'Colour' : 'B/W'} ·{' '}
                      {order.printDetails?.paperSize} · {order.printDetails?.sided}-sided
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {order.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(order._id, 'accepted')}
                          className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                        >
                          <Check size={13} /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(order._id, 'rejected')}
                          className="inline-flex items-center gap-1 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive"
                        >
                          <X size={13} /> Reject
                        </button>
                      </>
                    )}
                    {order.status !== 'printing' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(order._id, 'printing')}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                      >
                        <Printer size={13} /> Mark Printing
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleStatusChange(order._id, 'completed')}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 size={13} /> Complete
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(order)}
                      className="inline-flex items-center rounded-md border border-border p-1.5 text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                      title="Delete Order"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {order.printDetails?.instructions && (
                  <p className="rounded-md bg-secondary px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Notes:</span>{' '}
                    {order.printDetails.instructions}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(order.files || []).map((fileMeta) => (
                    <div
                      key={fileMeta.fileId}
                      className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText size={14} className="shrink-0 text-primary" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium">{fileMeta.originalName}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {formatBytes(fileMeta.size)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewFile(fileMeta)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                          title="Preview"
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadFile(fileMeta)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                          title="Download"
                        >
                          <Download size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <DocumentViewerModal fileMeta={previewFile} onClose={() => setPreviewFile(null)} />
      <NotifyCustomerModal
        order={notifyOrder}
        shop={shop}
        onClose={() => setNotifyOrder(null)}
        onNotified={() => bumpOrdersVersion()}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Order & Local Documents"
        description={`Permanently delete order ${deleteTarget?.orderNumber || ''} and its locally stored documents?`}
        confirmLabel="Delete Order"
        onConfirm={confirmDeleteOrder}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default IncomingOrders;
