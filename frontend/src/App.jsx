import { Routes, Route, Navigate } from 'react-router-dom';
import SuperAdminDashboard from './pages/SuperAdminDashboard';
import ClientVenuePortal from './pages/ClientVenuePortal';
import ProfilePage from './pages/ProfilePage';
import AuthPage from './pages/AuthPage';
import TransactionsPage from './pages/TransactionsPage';
import ProtectedRoute from './components/ProtectedRoute';
import ScrollToTop from './components/ScrollToTop';
import { useAuthListener } from './hooks/useAuth';

export default function App() {
  useAuthListener();

  return (
    <>
      <ScrollToTop />
      <Routes>
        {/* Super Admin Platform */}
        <Route path="/"            element={<SuperAdminDashboard />} />
        <Route path="/admin"       element={<SuperAdminDashboard />} />
        <Route path="/super-admin" element={<SuperAdminDashboard />} />
        <Route path="/portal"      element={<ClientVenuePortal />} />
        <Route path="/venue-admin" element={<ClientVenuePortal />} />
        <Route path="/auth/:mode"  element={<AuthPage />} />

        {/* Protected routes */}
        <Route element={<ProtectedRoute />}>
          <Route path="/profile"      element={<ProfilePage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
        </Route>

        <Route path="*"            element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
