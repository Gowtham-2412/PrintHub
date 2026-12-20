import React, { useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, Trash2, Users, Phone, Mail } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import api from '../services/AxiosSetup';
import ConfirmDialog from '../components/ConfirmDialog';

const Customers = () => {
  const { shop } = useContext(AuthContext);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const fetchCustomers = useCallback(async () => {
    if (!shop?._id) return;
    try {
      const { data } = await api.get(`/shops/${shop._id}/customers`, {
        params: search.trim() ? { q: search.trim() } : undefined,
      });
      setCustomers(Array.isArray(data?.customers) ? data.customers : []);
    } catch {
      toast.error('Failed to load customers');
    } finally {
      setLoading(false);
    }
  }, [shop?._id, search]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/shops/${shop._id}/customers/${deleteTarget._id}`);
      setCustomers((prev) => prev.filter((c) => c._id !== deleteTarget._id));
      toast.success('Customer record deleted');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete customer');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Customers</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Customers who consented and submitted print orders to {shop?.businessName}.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email..."
            className="h-9 w-full rounded-md border border-input bg-card pl-8 pr-3 text-sm outline-none focus:border-primary"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex h-44 items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : customers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card py-16 text-center space-y-2">
          <Users className="mx-auto text-muted-foreground" size={26} />
          <p className="text-sm text-muted-foreground">
            No customers recorded yet. Customers appear here after submitting an order.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {customers.map((customer) => (
            <div
              key={customer._id}
              className="flex flex-col justify-between rounded-lg border border-border bg-card p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold">{customer.name}</h3>
                  <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                    <p className="flex items-center gap-1.5 font-mono">
                      <Phone size={12} /> {customer.phone}
                    </p>
                    {customer.email && (
                      <p className="flex items-center gap-1.5 truncate">
                        <Mail size={12} /> {customer.email}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(customer)}
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  title="Delete customer"
                >
                  <Trash2 size={14} />
                </button>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                <span className="font-mono font-medium text-primary">
                  {customer.totalOrders || 0} order(s)
                </span>
                <span className="text-muted-foreground">
                  {customer.lastOrderAt
                    ? `Last: ${new Date(customer.lastOrderAt).toLocaleDateString()}`
                    : 'No orders yet'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Customer Record"
        description={`Remove "${deleteTarget?.name || ''}" from your shop customer list?`}
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default Customers;
