import { Navigate, Outlet } from 'react-router-dom';
import useAuthStore from '../store/authStore';

const NeonSpinner = () => (
  <div style={{
    minHeight: '100dvh', background: '#08050f',
    display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', gap: '1rem',
  }}>
    <div style={{
      width: 44, height: 44, borderRadius: '50%',
      border: '3px solid rgba(168,85,247,0.15)',
      borderTopColor: '#a855f7',
      animation: 'spin 0.75s linear infinite',
    }} />
    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    <p style={{ color: 'rgba(168,85,247,0.5)', fontSize: '0.75rem', letterSpacing: '0.15em', fontWeight: 700 }}>LOADING…</p>
  </div>
);

/**
 * ProtectedRoute
 *
 * adminOnly=false (default) — requires any logged-in user.
 *   Not logged in → redirect to /auth/login.
 */
const ProtectedRoute = ({ children, adminOnly = false }) => {
  const loading = useAuthStore(s => s.loading);
  const user    = useAuthStore(s => s.user);

  // Wait for Firebase auth state to resolve
  if (loading) return <NeonSpinner />;

  // Not logged in at all → send to login
  if (!user) return <Navigate to="/auth/login" replace />;

  return children ? children : <Outlet />;
};

export default ProtectedRoute;
