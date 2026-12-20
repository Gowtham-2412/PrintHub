import React from 'react';
import {
  LayoutDashboard,
  Inbox,
  ListChecks,
  Users,
  Store,
  QrCode,
  Printer,
  HardDrive,
  Settings,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useShopSocket } from '../context/ShopSocketContext';

const navItems = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/incoming', label: 'Incoming Orders', icon: Inbox, showBadge: true },
  { to: '/admin/orders', label: 'All Orders', icon: ListChecks },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/admin/profile', label: 'Business Profile', icon: Store },
  { to: '/admin/qr-code', label: 'QR Code', icon: QrCode },
  { to: '/admin/manage', label: 'Services', icon: Printer },
  { to: '/admin/storage', label: 'Storage Management', icon: HardDrive },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

const Navigation = ({ onNavigate }) => {
  const { incomingTransfers } = useShopSocket();
  const activeCount = incomingTransfers.filter((t) =>
    ['requested', 'connecting', 'transferring', 'verifying'].includes(t.status)
  ).length;

  return (
    <nav className="space-y-0.5">
      {navItems.map((item) => {
        const Icon = item.icon;

        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              [
                'flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              ].join(' ')
            }
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Icon size={16} className="shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {item.showBadge && activeCount > 0 && (
              <span className="ml-2 rounded-sm bg-primary px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary-foreground">
                {activeCount}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );
};

export default Navigation;
