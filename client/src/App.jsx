import { Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import HomePage from './customer/pages/HomePage';
import AuthPage from './customer/pages/AuthPage';
import PublicShopPage from './customer/pages/PublicShopPage';
import AdminPage from './admin/AdminPage';
import DashBoard from './admin/DashBoard';
import IncomingOrders from './admin/IncomingOrders';
import Orders from './admin/Orders';
import Customers from './admin/Customers';
import BusinessProfile from './admin/BusinessProfile';
import QrCodePage from './admin/QrCodePage';
import ManageServices from './admin/ManageServices';
import StorageManagement from './admin/StorageManagement';
import SettingsPage from './admin/SettingsPage';

const App = () => {
  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <Toaster position="top-right" reverseOrder={false} />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/shop/:slug" element={<PublicShopPage />} />
        <Route path="/login" element={<AuthPage type="login" />} />
        <Route path="/register" element={<AuthPage type="register" />} />

        {/* Shop Owner Dashboard */}
        <Route path="/admin" element={<AdminPage />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<DashBoard />} />
          <Route path="incoming" element={<IncomingOrders />} />
          <Route path="orders" element={<Orders />} />
          <Route path="customers" element={<Customers />} />
          <Route path="profile" element={<BusinessProfile />} />
          <Route path="qr-code" element={<QrCodePage />} />
          <Route path="manage" element={<ManageServices />} />
          <Route path="storage" element={<StorageManagement />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        {/* Legacy single-tenant routes redirect cleanly */}
        <Route path="/cart" element={<Navigate to="/" replace />} />
        <Route path="/my-orders" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
};

export default App;
