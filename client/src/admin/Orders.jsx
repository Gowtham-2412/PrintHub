import React, { useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  FileText,
  Calendar,
  User,
  Eye,
  Download,
  Trash2,
  Search,
  BellRing,
  CheckCircle2,
} from 'lucide-react';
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

const Orders = () => {
  const { shop } = useContext(AuthContext);
  const { ordersVersion, bumpOrdersVersion } = useShopSocket();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pricingDrafts, setPricingDrafts] = useState({});
  const [previewFile, setPreviewFile] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [notifyOrder, setNotifyOrder] = useState(null);

  const fetchOrders = useCallback(async () => {
    if (!shop?._id) return;
    try {
      const { data } = await api.get(`/shops/${shop._id}/orders`, {
        params: statusFilter !== 'all' ? { status: statusFilter } : undefined,
      });
      const list = Array.isArray(data?.orders) ? data.orders : [];
      setOrders(list);
      setPricingDrafts(
        list.reduce((acc, o) => {
          acc[o._id] = String(o.totalAmount || 0);
          return acc;
        }, {})
      );
    } catch (error) {
      console.error(error);
      toast.error('Failed to fetch orders');
    } finally {
      setLoading(false);
    }
  }, [shop?._id, statusFilter]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders, ordersVersion]);

  const handleStatusUpdate = async (orderId, newStatus) => {
    try {
      const { data } = await api.patch(`/shops/${shop._id}/orders/${orderId}/status`, {
        status: newStatus,
      });
      toast.success(`Order status updated to ${newStatus}`);
      setOrders((prev) => prev.map((o) => (o._id === orderId ? data.order : o)));
      if (newStatus === 'completed') {
        setNotifyOrder(data.order);
      }
      bumpOrdersVersion();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update status');
    }
  };

  const handlePricingUpdate = async (orderId) => {
    const amount = Number(pricingDrafts[orderId]);
    if (!Number.isFinite(amount) || amount < 0) {
      toast.error('Enter a valid total amount');
      return;
    }

    try {
      const { data } = await api.patch(`/shops/${shop._id}/orders/${orderId}/pricing`, {
        totalAmount: amount,
      });
      toast.success('Final amount saved');
      setOrders((prev) => prev.map((o) => (o._id === orderId ? data.order : o)));
      bumpOrdersVersion();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update amount');
    }
  };

  const handleDownload = async (fileMeta) => {
    try {
      const record = await getDocument(fileMeta.localStorageKey);
      if (!record) {
        toast.error('Document is missing or expired in local browser storage');
        return;
      }
      const url = URL.createObjectURL(record.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileMeta.originalName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/shops/${shop._id}/orders/${deleteTarget._id}`);
      await deleteDocumentsForOrder(shop._id, deleteTarget._id);
      setOrders((prev) => prev.filter((o) => o._id !== deleteTarget._id));
      bumpOrdersVersion();
      toast.success('Order deleted');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete order');
    } finally {
      setDeleteTarget(null);
    }
  };

  const filtered = orders.filter((o) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      o.orderNumber?.toLowerCase().includes(q) ||
      o.customerId?.name?.toLowerCase().includes(q) ||
      o.customerId?.phone?.toLowerCase().includes(q) ||
      o.serviceName?.toLowerCase().includes(q)
    );
  });

  const badgeClass = (status) => {
    switch (status) {
      case 'pending':
        return 'border-amber-600/25 bg-amber-500/10 text-amber-800 dark:text-amber-400';
      case 'accepted':
      case 'printing':
        return 'border-primary/25 bg-primary/10 text-primary';
      case 'completed':
        return 'border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
      default:
        return 'border-destructive/25 bg-destructive/10 text-destructive';
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 md:flex-row md:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            All Orders
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage print job status, preview locally stored files, finalize bills, and message customers.
          </p>
        </div>

        <div className="flex w-full flex-wrap gap-2.5 md:w-auto">
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order # or customer..."
              className="h-9 w-full rounded-md border border-input bg-card pl-8 pr-3 text-sm outline-none focus:border-primary"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm outline-none focus:border-primary sm:w-auto"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="accepted">Accepted</option>
            <option value="printing">Printing</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <p className="text-sm text-muted-foreground">No orders match the current filter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => (
            <div key={order._id} className="rounded-lg border border-border bg-card p-5">
              <div className="flex flex-col justify-between gap-6 lg:flex-row">
                <div className="flex-1 space-y-3.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-xs font-medium text-primary">
                      {order.orderNumber}
                    </span>
                    <span
                      className={`rounded-sm border px-2 py-0.5 font-mono text-[10px] uppercase ${badgeClass(
                        order.status
                      )}`}
                    >
                      {order.status}
                    </span>
                    {order.completionNotification?.sent && (
                      <span className="inline-flex items-center gap-1 rounded-sm border border-emerald-600/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 size={10} /> Customer Notified
                      </span>
                    )}
                    <span className="text-sm font-semibold text-foreground">{order.serviceName}</span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 border-t border-border pt-3 text-xs sm:grid-cols-3">
                    <div className="flex items-center gap-1.5">
                      <User size={13} className="text-muted-foreground" />
                      <span className="font-medium">{order.customerId?.name || 'Customer'}</span>
                      <span className="font-mono text-muted-foreground">
                        {order.customerId?.phone}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Calendar size={13} />
                      <span>{new Date(order.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {order.printDetails?.copies || 1} copy(s) ·{' '}
                      {order.printDetails?.colorMode === 'color' ? 'Colour' : 'B/W'} ·{' '}
                      {order.printDetails?.paperSize} · {order.printDetails?.sided}
                    </div>
                  </div>

                  {order.printDetails?.instructions && (
                    <div className="rounded-md bg-secondary px-3 py-2 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">Instructions:</span>{' '}
                      {order.printDetails.instructions}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(order.files || []).map((f) => (
                      <div
                        key={f.fileId}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText size={13} className="shrink-0 text-primary" />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{f.originalName}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {formatBytes(f.size)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewFile(f)}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            title="Preview"
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload(f)}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            title="Download"
                          >
                            <Download size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="w-full shrink-0 space-y-3 rounded-md border border-border bg-secondary p-4 lg:w-72">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                      Status
                    </label>
                    <select
                      value={order.status}
                      onChange={(e) => handleStatusUpdate(order._id, e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-xs font-medium outline-none"
                    >
                      <option value="pending">Pending</option>
                      <option value="accepted">Accepted</option>
                      <option value="printing">Printing</option>
                      <option value="completed">Completed</option>
                      <option value="rejected">Rejected</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                      Final Bill (Rs)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="0"
                        value={pricingDrafts[order._id] ?? ''}
                        onChange={(e) =>
                          setPricingDrafts((prev) => ({ ...prev, [order._id]: e.target.value }))
                        }
                        className="h-9 w-full rounded-md border border-input bg-card px-2.5 font-mono text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handlePricingUpdate(order._id)}
                        className="h-9 shrink-0 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setNotifyOrder(order)}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium ${
                      order.status === 'completed'
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                        : 'border border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    <BellRing size={13} />{' '}
                    {order.completionNotification?.sent ? 'Send Another Message' : 'Message Customer'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(order)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-card py-1.5 text-xs font-medium text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                  >
                    <Trash2 size={13} /> Delete Order &amp; Files
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <DocumentViewerModal fileMeta={previewFile} onClose={() => setPreviewFile(null)} />
      <NotifyCustomerModal
        order={notifyOrder}
        shop={shop}
        onClose={() => setNotifyOrder(null)}
        onNotified={(updated) => {
          setOrders((prev) => prev.map((o) => (o._id === updated._id ? updated : o)));
          bumpOrdersVersion();
        }}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Order"
        description={`Delete order ${deleteTarget?.orderNumber || ''} from shop history and remove its locally stored files?`}
        confirmLabel="Delete Order"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default Orders;
