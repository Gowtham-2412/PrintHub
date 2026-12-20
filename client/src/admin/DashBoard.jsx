import React, { useContext, useEffect, useState } from 'react';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from 'recharts';
import { Calendar } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { useShopSocket } from '../context/ShopSocketContext';
import api from '../services/AxiosSetup';
import { calculateStorageUsage } from '../lib/storage/shopStorageManager';

const COLORS = ['#2563eb', '#16a34a', '#64748b', '#475569', '#dc2626'];

const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const DashBoard = () => {
  const { user, shop } = useContext(AuthContext);
  const { isShopOnline, ordersVersion } = useShopSocket();
  const [loading, setLoading] = useState(true);
  const [storageSummary, setStorageSummary] = useState({ shopBytes: 0, shopFileCount: 0 });
  const [stats, setStats] = useState({
    totalRevenue: 0,
    totalOrders: 0,
    pendingOrders: 0,
    completedOrders: 0,
    todaysOrders: 0,
    totalCustomers: 0,
    revenueData: [],
    statusData: [],
  });

  useEffect(() => {
    if (!shop?._id) return;

    const fetchOverview = async () => {
      try {
        const [ordersRes, customersRes, storageStats] = await Promise.all([
          api.get(`/shops/${shop._id}/orders`),
          api.get(`/shops/${shop._id}/customers`),
          calculateStorageUsage(shop._id),
        ]);

        const orders = Array.isArray(ordersRes.data?.orders) ? ordersRes.data.orders : [];
        const customers = Array.isArray(customersRes.data?.customers)
          ? customersRes.data.customers
          : [];

        setStorageSummary(storageStats);

        const todayKey = new Date().toDateString();
        const totalOrders = orders.length;
        const pendingOrders = orders.filter((o) =>
          ['pending', 'accepted', 'printing'].includes(o.status)
        ).length;
        const completedOrders = orders.filter((o) => o.status === 'completed').length;
        const todaysOrders = orders.filter(
          (o) => new Date(o.createdAt).toDateString() === todayKey
        ).length;

        const totalRevenue = orders
          .filter((o) => o.status === 'completed')
          .reduce((acc, curr) => acc + (Number(curr.totalAmount) || 0), 0);

        const statusCounts = orders.reduce((acc, order) => {
          acc[order.status] = (acc[order.status] || 0) + 1;
          return acc;
        }, {});

        const statusData = Object.keys(statusCounts).map((status) => ({
          name: status.charAt(0).toUpperCase() + status.slice(1),
          value: statusCounts[status],
        }));

        const sortedOrders = [...orders].sort(
          (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
        );
        const revenueMap = new Map();

        sortedOrders.forEach((order) => {
          if (order.status === 'completed') {
            const date = new Date(order.createdAt).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            });
            revenueMap.set(date, (revenueMap.get(date) || 0) + (Number(order.totalAmount) || 0));
          }
        });

        setStats({
          totalRevenue,
          totalOrders,
          pendingOrders,
          completedOrders,
          todaysOrders,
          totalCustomers: customers.length,
          revenueData: Array.from(revenueMap, ([date, amount]) => ({ date, amount })),
          statusData,
        });
      } catch (error) {
        console.error('Error fetching dashboard overview:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchOverview();
  }, [shop?._id, ordersVersion]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-col items-start justify-between gap-4 border-b border-border pb-4 md:flex-row md:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Counter Overview
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {user?.name || 'Owner'} · {shop?.businessName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 font-medium ${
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
            {isShopOnline ? 'Online (Ready for files)' : 'Offline'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-card px-3 py-1 font-mono text-muted-foreground">
            <Calendar size={12} />
            {new Date().toLocaleDateString('en-US', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-lg border border-border bg-card" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard
              title="Total Orders"
              value={stats.totalOrders}
              subtitle={`${stats.todaysOrders} received today`}
            />
            <StatCard
              title="Pending / Active"
              value={stats.pendingOrders}
              subtitle="Awaiting print or pickup"
            />
            <StatCard
              title="Completed Jobs"
              value={stats.completedOrders}
              subtitle="Ready / delivered"
            />
            <StatCard
              title="Total Customers"
              value={stats.totalCustomers}
              subtitle="Saved for this shop"
            />
            <StatCard
              title="Completed Revenue"
              value={`Rs ${stats.totalRevenue.toLocaleString()}`}
              subtitle="Finalized completed bills"
            />
            <StatCard
              title="Local Document Storage"
              value={formatBytes(storageSummary.shopBytes)}
              subtitle={`${storageSummary.shopFileCount} file(s) saved in this browser`}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-5">
              <div className="mb-4 border-b border-border pb-3">
                <h3 className="text-sm font-semibold">Revenue Trend</h3>
                <p className="text-xs text-muted-foreground">Daily finalized revenue totals</p>
              </div>
              <div className="h-64 w-full">
                {stats.revenueData.length === 0 ? (
                  <div className="flex h-full items-center justify-center rounded-md bg-secondary text-xs text-muted-foreground">
                    No completed sales data yet
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={stats.revenueData}
                      margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b825" />
                      <XAxis
                        dataKey="date"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#71717a', fontSize: 11 }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#71717a', fontSize: 11 }}
                        tickFormatter={(val) => `Rs ${val}`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#18181b',
                          borderRadius: '6px',
                          border: 'none',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                        formatter={(value) => [`Rs ${value}`, 'Revenue']}
                      />
                      <Area
                        type="monotone"
                        dataKey="amount"
                        stroke="#2563eb"
                        strokeWidth={2}
                        fill="#2563eb"
                        fillOpacity={0.08}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="flex flex-col rounded-lg border border-border bg-card p-5">
              <div className="mb-4 border-b border-border pb-3">
                <h3 className="text-sm font-semibold">Order Status Breakdown</h3>
                <p className="text-xs text-muted-foreground">Distribution across print jobs</p>
              </div>
              <div className="relative flex min-h-[200px] flex-1 items-center justify-center">
                {stats.statusData.length === 0 ? (
                  <div className="flex h-full w-full items-center justify-center rounded-md bg-secondary text-xs text-muted-foreground">
                    No orders registered yet
                  </div>
                ) : (
                  <>
                    <ResponsiveContainer width="100%" height={200}>
                      <PieChart>
                        <Pie
                          data={stats.statusData}
                          cx="50%"
                          cy="50%"
                          innerRadius={58}
                          outerRadius={80}
                          paddingAngle={3}
                          dataKey="value"
                        >
                          {stats.statusData.map((entry, index) => (
                            <Cell
                              key={`${entry.name}-${index}`}
                              fill={COLORS[index % COLORS.length]}
                              strokeWidth={0}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#1a1917',
                            borderRadius: '6px',
                            border: 'none',
                            color: '#fff',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute text-center">
                      <p className="font-mono text-2xl font-semibold leading-none">
                        {stats.totalOrders}
                      </p>
                      <p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                        Jobs
                      </p>
                    </div>
                  </>
                )}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3">
                {stats.statusData.map((entry, index) => (
                  <div
                    key={`${entry.name}-legend`}
                    className="flex items-center justify-between px-1.5 py-1 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <div
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: COLORS[index % COLORS.length] }}
                      />
                      <span className="truncate text-muted-foreground">{entry.name}</span>
                    </div>
                    <span className="font-mono font-medium">{entry.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const StatCard = ({ title, value, subtitle }) => (
  <div className="rounded-lg border border-border bg-card p-5">
    <p className="text-xs font-medium text-muted-foreground">{title}</p>
    <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
    <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>
  </div>
);

export default DashBoard;
