import { Routes, Route, Navigate } from 'react-router-dom';
import SuperAdminDashboard from './pages/SuperAdminDashboard';
import ScrollToTop from './components/ScrollToTop';
import { useAuthListener } from './hooks/useAuth';

export default function App() {
  useAuthListener();

  return (
    <>
      <ScrollToTop />
      <Routes>
        {/* The entire website is strictly the Super Admin Platform */}
        <Route path="/"            element={<SuperAdminDashboard />} />
        <Route path="/admin"       element={<SuperAdminDashboard />} />
        <Route path="/super-admin" element={<SuperAdminDashboard />} />
        <Route path="*"            element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
