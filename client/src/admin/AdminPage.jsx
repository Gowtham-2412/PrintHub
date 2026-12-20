import React, { useContext, useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Menu, X, ArrowRight, Inbox } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { useShopSocket } from '../context/ShopSocketContext';
import SideBar from './SideBar';
import ShopOnboarding from './ShopOnboarding';
import BrandMark from '../components/BrandMark';

const AdminPage = () => {
  const { user, shop, loading, logout } = useContext(AuthContext);
  const { isShopOnline, incomingTransfers } = useShopSocket();
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const seenTransferIdsRef = useRef(new Set());

  const pendingRequests = incomingTransfers.filter((t) => t.status === 'requested');
  const isOnIncomingPage = location.pathname.startsWith('/admin/incoming');

  useEffect(() => {
    for (const transfer of pendingRequests) {
      if (seenTransferIdsRef.current.has(transfer.transferId)) continue;
      seenTransferIdsRef.current.add(transfer.transferId);

      toast(
        (t) => (
          <div className="flex items-center gap-3 text-xs">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">
                New print request from {transfer.customerSummary?.name || 'Customer'}
              </p>
              <p className="text-slate-500">
                {transfer.fileSummary?.length || 0} file(s) awaiting acceptance
              </p>
            </div>
            {!location.pathname.startsWith('/admin/incoming') && (
              <button
                type="button"
                onClick={() => {
                  toast.dismiss(t.id);
                  navigate('/admin/incoming');
                }}
                className="shrink-0 rounded-md bg-blue-700 px-2.5 py-1.5 font-medium text-white hover:bg-blue-800"
              >
                View
              </button>
            )}
          </div>
        ),
        { duration: 6000 }
      );
    }
  }, [pendingRequests, location.pathname, navigate]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  const isOwner = user.role === 'shop_owner' || user.role === 'owner';
  if (!isOwner) return <Navigate to="/" replace />;

  const handleLogout = () => {
    setSidebarOpen(false);
    logout();
  };

  if (!shop) {
    return (
      <div className="min-h-screen bg-background p-4 text-foreground md:p-8">
        <div className="mx-auto mb-4 flex max-w-2xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandMark size={28} />
            <span className="text-lg font-bold tracking-tight">PrintHub</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="text-xs font-medium text-destructive hover:underline"
          >
            Sign out
          </button>
        </div>
        <ShopOnboarding />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="hidden w-64 shrink-0 md:sticky md:top-0 md:flex md:h-screen">
        <SideBar user={user} shop={shop} onLogout={handleLogout} />
      </aside>

      {isSidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar backdrop"
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={[
          'fixed inset-y-0 left-0 z-40 w-64 transform shadow-lg transition-transform duration-200 md:hidden',
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
      >
        <SideBar
          user={user}
          shop={shop}
          onNavigate={() => setSidebarOpen(false)}
          onLogout={handleLogout}
        />
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-card px-4 md:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              className="shrink-0 rounded-md p-1.5 text-foreground hover:bg-muted"
              aria-label={isSidebarOpen ? 'Close menu' : 'Open menu'}
            >
              {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <BrandMark size={26} />
            <h1 className="truncate text-sm font-semibold">{shop.businessName}</h1>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-medium ${
              isShopOnline
                ? 'border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : 'border-rose-600/25 bg-rose-500/10 text-rose-700 dark:text-rose-400'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isShopOnline ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
            />
            {isShopOnline ? 'Online' : 'Offline'}
          </span>
        </header>

        {pendingRequests.length > 0 && !isOnIncomingPage && (
          <div className="border-b border-primary/25 bg-primary px-4 py-2.5 text-primary-foreground">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-medium">
                <Inbox size={15} className="shrink-0" />
                <span>
                  {pendingRequests.length === 1
                    ? `New print request from ${pendingRequests[0].customerSummary?.name || 'Customer'} (${pendingRequests[0].fileSummary?.length || 0} file(s))`
                    : `${pendingRequests.length} incoming print requests waiting for acceptance`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin/incoming')}
                className="inline-flex items-center gap-1.5 rounded-md bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-opacity hover:opacity-90"
              >
                Go to Incoming Orders <ArrowRight size={13} />
              </button>
            </div>
          </div>
        )}

        <section className="flex-1 p-4 md:p-8">
          <Outlet />
        </section>
      </main>
    </div>
  );
};

export default AdminPage;
