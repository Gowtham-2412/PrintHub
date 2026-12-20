import React from 'react';
import { LogOut, Moon, Sun, ExternalLink } from 'lucide-react';
import Navigation from './Navigation';
import { useTheme } from '../context/ThemeContext';
import { useShopSocket } from '../context/ShopSocketContext';
import BrandMark from '../components/BrandMark';

const SideBar = ({ user, shop, onNavigate, onLogout }) => {
  const { theme, toggleTheme } = useTheme();
  const { isShopOnline } = useShopSocket();

  return (
    <aside className="flex h-full w-full flex-col border-r border-border bg-card p-4 text-card-foreground">
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-border pb-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandMark size={30} />
          <div className="min-w-0">
            <span className="block truncate text-base font-bold leading-tight tracking-tight">
              PrintHub
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">
              Shop Dashboard
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="shrink-0 rounded-md border border-border bg-background p-1.5 text-muted-foreground transition-colors hover:text-foreground"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>

      <div className="mb-4 rounded-md border border-border bg-secondary p-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-semibold">{shop?.businessName || user?.name}</p>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[10px] font-medium ${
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
        </div>
        <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
        {shop?.slug && (
          <a
            href={`/shop/${shop.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-mono text-[11px] text-primary hover:underline"
          >
            /shop/{shop.slug} <ExternalLink size={10} />
          </a>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        <Navigation onNavigate={onNavigate} />
      </div>

      <button
        type="button"
        onClick={onLogout}
        className="mt-4 inline-flex items-center justify-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
      >
        <LogOut size={14} />
        Sign Out
      </button>
    </aside>
  );
};

export default SideBar;
