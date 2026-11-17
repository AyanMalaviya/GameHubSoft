import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck, ShieldAlert, LogOut, Loader2, Building2,
  Users, Gamepad2, Clock, CheckCircle2, AlertTriangle,
  Plus, Trash2, Key, RefreshCw, Download, FileSpreadsheet,
  Lock, Unlock, Check, ChevronDown, CheckSquare, Edit3,
} from 'lucide-react';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { auth, adminGoogleProvider } from '../lib/firebase';
import {
  listTenants, createTenant, updateTenant, rotateTenantKey, deactivateTenant,
  listAdminUsers, createAdminUser, updateAdminUser, deleteAdminUser,
  getAllBookings, downloadReportCsv, getStations, createStation,
  updateStation, deleteStation, getStationSlots, blockStationSlot,
  unblockStationSlot,
} from '../lib/api';
import SuperAdminNavbar from '../components/SuperAdminNavbar';
import { registerDynamicAdmin } from '../config/rolesConfig';
import '../styles/admin.css';

const SUPER_ADMIN_EMAILS = ['ayanmalaviya111@gmail.com'];

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
  </svg>
);

const NeonBg = () => (
  <div className="adm-bg" aria-hidden="true">
    <div className="adm-orb adm-orb-1" />
    <div className="adm-orb adm-orb-2" />
    <div className="adm-orb adm-orb-3" />
    <div className="adm-scanlines" />
    <div className="adm-dotgrid" />
  </div>
);

export default function SuperAdminDashboard() {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [accessDeniedError, setAccessDeniedError] = useState(null);

  const [activeTab, setActiveTab] = useState('admins'); // 'admins' | 'venues' | 'stations' | 'bookings'

  // Data states
  const [tenants, setTenants] = useState([]);
  const [adminsList, setAdminsList] = useState([]);
  const [bookingsList, setBookingsList] = useState([]);
  const [stationsList, setStationsList] = useState([]);
  const [selectedTenantSlug, setSelectedTenantSlug] = useState('');
  const [loadingData, setLoadingData] = useState(false);
  const [actionSuccess, setActionSuccess] = useState(null);
  const [actionError, setActionError] = useState(null);

  // Admin creation form
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState('client_admin');
  const [newAdminTenant, setNewAdminTenant] = useState('');
  const [customTenantSlug, setCustomTenantSlug] = useState('');
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  // Tenant onboarding form
  const [newTenantSlug, setNewTenantSlug] = useState('');
  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantDomain, setNewTenantDomain] = useState('');
  const [newTenantOwner, setNewTenantOwner] = useState('');
  const [creatingTenant, setCreatingTenant] = useState(false);

  // Admin Edit Modal state
  const [editingAdmin, setEditingAdmin] = useState(null);
  const [editAdminName, setEditAdminName] = useState('');
  const [editAdminRole, setEditAdminRole] = useState('client_admin');
  const [editAdminTenant, setEditAdminTenant] = useState('');
  const [editCustomSlug, setEditCustomSlug] = useState('');
  const [savingAdminEdit, setSavingAdminEdit] = useState(false);

  // Tenant Edit Modal state
  const [editingTenant, setEditingTenant] = useState(null);
  const [editTenantName, setEditTenantName] = useState('');
  const [editTenantDomain, setEditTenantDomain] = useState('');
  const [editTenantOwner, setEditTenantOwner] = useState('');
  const [savingTenantEdit, setSavingTenantEdit] = useState(false);

  // Slot Management Modal state
  const [slotStation, setSlotStation] = useState(null);
  const [slotDate, setSlotDate] = useState(new Date().toISOString().split('T')[0]);
  const [stationSlots, setStationSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [blockReason, setBlockReason] = useState('Routine Maintenance');

  // Monitor Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user?.email) {
        const email = user.email.toLowerCase().trim();
        if (SUPER_ADMIN_EMAILS.includes(email)) {
          setCurrentUser(user);
          setAccessDeniedError(null);
        } else {
          // Reject anyone else
          await signOut(auth);
          setCurrentUser(null);
          setAccessDeniedError(
            `Access Denied: Account '${email}' does not have Super Admin rights. Only Platform Super Admin (ayanmalaviya111@gmail.com) can enter this console.`
          );
        }
      } else {
        setCurrentUser(null);
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  // Fetch initial data when authenticated
  const loadPlatformData = async () => {
    if (!currentUser) return;
    setLoadingData(true);
    setActionError(null);
    try {
      const [tList, aList, bList, sList] = await Promise.all([
        listTenants().catch(() => []),
        listAdminUsers().catch(() => []),
        getAllBookings().catch(() => []),
        getStations().catch(() => ({ stations: [] })),
      ]);
      const tData = Array.isArray(tList) ? tList : [];
      setTenants(tData);
      setAdminsList(Array.isArray(aList) ? aList : []);
      setBookingsList(Array.isArray(bList) ? bList : []);
      setStationsList(Array.isArray(sList?.stations) ? sList.stations : Array.isArray(sList) ? sList : []);
      if (tData.length > 0) {
        setSelectedTenantSlug(prev => prev || tData[0].slug);
        setNewAdminTenant(prev => prev || tData[0].slug);
      }
    } catch (err) {
      setActionError(err.message || 'Failed to load platform data');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      loadPlatformData();
    }
  }, [currentUser]);

  // Google Login Handler
  const handleGoogleLogin = async () => {
    setAuthBusy(true);
    setAccessDeniedError(null);
    try {
      const result = await signInWithPopup(auth, adminGoogleProvider);
      const email = result.user?.email ? result.user.email.toLowerCase().trim() : '';

      if (!SUPER_ADMIN_EMAILS.includes(email)) {
        await signOut(auth);
        setCurrentUser(null);
        setAccessDeniedError(
          `Access Denied: Account '${email}' is not a Super Admin. Client venue owners must use the venue portal on their website.`
        );
      } else {
        setCurrentUser(result.user);
      }
    } catch (err) {
      setAccessDeniedError(err.message || 'Google sign-in failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setCurrentUser(null);
    navigate('/');
  };

  // Create Admin
  const handleCreateAdmin = async (e) => {
    e.preventDefault();
    if (!newAdminEmail.trim()) return;

    let assignedSlug = undefined;
    if (newAdminRole === 'client_admin') {
      assignedSlug = (newAdminTenant === '__custom__' ? customTenantSlug : newAdminTenant).trim().toLowerCase();
      if (!assignedSlug) {
        setActionError('Please specify an assigned venue slug for this venue admin.');
        return;
      }
    }

    setCreatingAdmin(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await createAdminUser({
        email: newAdminEmail.trim().toLowerCase(),
        name: newAdminName.trim() || undefined,
        role: newAdminRole,
        tenantSlug: assignedSlug,
      });
      setActionSuccess(`Successfully granted ${newAdminRole === 'super_admin' ? 'Super Admin' : `Admin for ${assignedSlug}`} to ${newAdminEmail}`);
      setNewAdminEmail('');
      setNewAdminName('');
      setCustomTenantSlug('');
      await loadPlatformData();
    } catch (err) {
      setActionError(err.message || 'Failed to create admin');
    } finally {
      setCreatingAdmin(false);
    }
  };

  // Delete Admin
  const handleDeleteAdmin = async (id, email) => {
    if (!window.confirm(`Are you sure you want to revoke admin rights for ${email}?`)) return;
    try {
      await deleteAdminUser(id);
      setActionSuccess(`Revoked admin rights for ${email}`);
      await loadPlatformData();
    } catch (err) {
      setActionError(err.message || 'Failed to delete admin');
    }
  };

  // Toggle Admin Active Status
  const handleToggleAdminStatus = async (admin) => {
    try {
      await updateAdminUser(admin.id, { isActive: !admin.isActive });
      await loadPlatformData();
    } catch (err) {
      setActionError(err.message || 'Failed to update admin');
    }
  };

  // Edit Admin Handlers
  const handleStartEditAdmin = (admin) => {
    setEditingAdmin(admin);
    setEditAdminName(admin.name || '');
    setEditAdminRole(admin.role || 'client_admin');
    const slug = admin.tenantSlug || admin.tenant?.slug || '';
    setEditAdminTenant(slug);
    setEditCustomSlug(slug);
  };

  const handleSaveEditAdmin = async (e) => {
    e.preventDefault();
    if (!editingAdmin) return;
    setSavingAdminEdit(true);
    setActionError(null);
    try {
      let finalSlug = undefined;
      if (editAdminRole === 'client_admin') {
        finalSlug = (editAdminTenant === '__custom__' || !editAdminTenant ? editCustomSlug : editAdminTenant).trim().toLowerCase();
        if (!finalSlug) {
          setActionError('Please specify an assigned venue slug.');
          setSavingAdminEdit(false);
          return;
        }
      }
      await updateAdminUser(editingAdmin.id || editingAdmin.email, {
        name: editAdminName.trim() || undefined,
        role: editAdminRole,
        tenantSlug: finalSlug,
      });
      registerDynamicAdmin(editingAdmin.email, editAdminRole, finalSlug, editAdminName.trim());
      setActionSuccess(`Updated permissions for ${editingAdmin.email}`);
      setEditingAdmin(null);
      await loadPlatformData();
    } catch (err) {
      setActionError(err.message || 'Failed to update admin');
    } finally {
      setSavingAdminEdit(false);
    }
  };

  // Edit Tenant Handlers
  const handleStartEditTenant = (tenant) => {
    setEditingTenant(tenant);
    setEditTenantName(tenant.name || '');
    setEditTenantDomain(tenant.customDomain || '');
    setEditTenantOwner(tenant.ownerEmail || '');
  };

  const handleSaveEditTenant = async (e) => {
    e.preventDefault();
    if (!editingTenant) return;
    setSavingTenantEdit(true);
    setActionError(null);
    try {
      await updateTenant(editingTenant.slug, {
        name: editTenantName.trim(),
        customDomain: editTenantDomain.trim() || null,
        ownerEmail: editTenantOwner.trim().toLowerCase() || null,
      });
      setActionSuccess(`Venue '${editingTenant.name}' updated successfully!`);
      setEditingTenant(null);
      await loadPlatformData();
    } catch (err) {
      setActionError(err.message || 'Failed to update venue');
    } finally {
      setSavingTenantEdit(false);
    }
  };

  // Create Venue / Tenant
  const handleCreateTenant = async (e) => {
    e.preventDefault();
    if (!newTenantSlug.trim() || !newTenantName.trim()) return;
    setCreatingTenant(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await createTenant({
        slug: newTenantSlug.trim().toLowerCase(),
        name: newTenantName.trim(),
        customDomain: newTenantDomain.trim() || undefined,
        ownerEmail: newTenantOwner.trim() || undefined,
      });
      setActionSuccess(`Venue '${newTenantName}' provisioned successfully!`);
      setNewTenantSlug('');
      setNewTenantName('');
      setNewTenantDomain('');
      setNewTenantOwner('');
      await loadPlatformData();
    } catch (err) {
      setActionError(err.message || 'Failed to provision venue');
    } finally {
      setCreatingTenant(false);
    }
  };

  // Load slots for selected station and date
  const openSlotManagement = async (station) => {
    setSlotStation(station);
    setSlotsLoading(true);
    try {
      const res = await getStationSlots(station.id, slotDate);
      setStationSlots(res.slots || []);
    } catch (err) {
      console.error(err);
    } finally {
      setSlotsLoading(false);
    }
  };

  const handleDateChange = async (newDate) => {
    setSlotDate(newDate);
    if (!slotStation) return;
    setSlotsLoading(true);
    try {
      const res = await getStationSlots(slotStation.id, newDate);
      setStationSlots(res.slots || []);
    } catch (err) {
      console.error(err);
    } finally {
      setSlotsLoading(false);
    }
  };

  const handleBlockSlot = async (slot) => {
    if (!slotStation) return;
    try {
      await blockStationSlot(slotStation.id, {
        date: slotDate,
        slot,
        reason: blockReason || 'Routine Maintenance',
        adminEmail: currentUser?.email || 'ayanmalaviya111@gmail.com',
      });
      const res = await getStationSlots(slotStation.id, slotDate);
      setStationSlots(res.slots || []);
      await loadPlatformData();
    } catch (err) {
      alert(err.message || 'Failed to block slot');
    }
  };

  const handleUnblockSlot = async (slot) => {
    if (!slotStation) return;
    try {
      await unblockStationSlot(slotStation.id, {
        date: slotDate,
        slot,
      });
      const res = await getStationSlots(slotStation.id, slotDate);
      setStationSlots(res.slots || []);
      await loadPlatformData();
    } catch (err) {
      alert(err.message || 'Failed to unblock slot');
    }
  };

  // If checking authentication
  if (authLoading) {
    return (
      <div className="adm-login-wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 size={36} color="#ec4899" className="adm-spin" />
      </div>
    );
  }

  // If NOT authenticated as Super Admin, show strict isolated login
  if (!currentUser) {
    return (
      <div className="adm-login-wrap">
        <NeonBg />
        <SuperAdminNavbar currentUser={currentUser} onLogout={handleLogout} />
        <div className="login-center">
          <div className="login-card" style={{ maxWidth: 440, border: '1px solid rgba(236,72,153,0.35)', boxShadow: '0 0 60px rgba(236,72,153,0.15)' }}>
            <span className="lc-edge lc-top" />
            <span className="lc-edge lc-right" />
            <span className="lc-edge lc-bottom" />
            <span className="lc-edge lc-left" />

            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <img
                src="/logos/logo-nexus-hex.svg"
                alt="GameHubSoft"
                style={{
                  width: 88,
                  height: 88,
                  borderRadius: 18,
                  boxShadow: '0 0 30px rgba(139, 92, 246, 0.45)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                }}
              />
            </div>

            <h1 className="login-title" style={{ color: '#fff', letterSpacing: '0.08em' }}>SUPER ADMIN CONSOLE</h1>
            <p className="login-sub" style={{ color: 'rgba(255,255,255,0.6)', lineHeight: 1.5 }}>
              Platform Super Admin console is strictly restricted. Only platform owner accounts may sign in.
            </p>

            {accessDeniedError && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: 'rgba(239,68,68,0.12)',
                  border: '1px solid rgba(239,68,68,0.35)',
                  color: '#f87171',
                  fontSize: '0.8rem',
                  lineHeight: 1.4,
                  textAlign: 'left',
                  margin: '16px 0',
                  display: 'flex',
                  gap: 10,
                }}
              >
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{accessDeniedError}</span>
              </div>
            )}

            <div className="login-divider" style={{ margin: '20px 0 16px' }}>
              <span>AUTHORIZED GOOGLE AUTH</span>
            </div>

            <button
              onClick={handleGoogleLogin}
              disabled={authBusy}
              className="login-btn"
              style={{
                background: 'linear-gradient(135deg, #db2777 0%, #be185d 100%)',
                borderColor: '#f472b6',
                color: '#fff',
                fontWeight: 700,
              }}
            >
              {authBusy ? <Loader2 size={18} className="adm-spin" /> : <GoogleIcon />}
              <span>{authBusy ? 'Verifying Super Admin…' : 'Sign in as Super Admin'}</span>
            </button>

            <div style={{ marginTop: 20, textAlign: 'center' }}>
              <a
                href="/"
                style={{
                  color: 'rgba(255,255,255,0.4)',
                  fontSize: '0.75rem',
                  textDecoration: 'none',
                }}
              >
                ← Return to Public Website
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Super Admin Authenticated View
  return (
    <div className="adm-wrap">
      <NeonBg />
      <SuperAdminNavbar currentUser={currentUser} onLogout={handleLogout} />

      <main className="adm-main" style={{ position: 'relative', zIndex: 1, maxWidth: 1280, margin: '0 auto', padding: '100px 20px 60px' }}>
        {/* Top Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28, flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h1 style={{ fontSize: '1.8rem', fontWeight: 800, color: '#fff', margin: 0, letterSpacing: '0.02em' }}>
                SUPER ADMIN PLATFORM
              </h1>
              <span
                style={{
                  background: 'rgba(236,72,153,0.2)',
                  border: '1px solid #ec4899',
                  color: '#f472b6',
                  padding: '3px 10px',
                  borderRadius: 99,
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                }}
              >
                MASTER ACCESS
              </span>
            </div>
            <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.82rem', marginTop: 4 }}>
              Signed in as <strong>{currentUser.email}</strong> • Global Multi-Tenant Control
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={loadPlatformData}
              disabled={loadingData}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.12)',
                color: '#fff',
                fontSize: '0.8rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={14} className={loadingData ? 'adm-spin' : ''} />
              Refresh Data
            </button>
            <button
              onClick={handleLogout}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                background: 'rgba(239,68,68,0.15)',
                border: '1px solid rgba(239,68,68,0.3)',
                color: '#f87171',
                fontSize: '0.8rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <LogOut size={14} />
              Sign Out
            </button>
          </div>
        </div>

        {/* Global Notifications */}
        {actionSuccess && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: 10,
              background: 'rgba(34,197,94,0.12)',
              border: '1px solid rgba(34,197,94,0.35)',
              color: '#4ade80',
              fontSize: '0.82rem',
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <CheckCircle2 size={16} />
            <span>{actionSuccess}</span>
          </div>
        )}

        {actionError && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: 10,
              background: 'rgba(239,68,68,0.12)',
              border: '1px solid rgba(239,68,68,0.35)',
              color: '#f87171',
              fontSize: '0.82rem',
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertTriangle size={16} />
            <span>{actionError}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 12, marginBottom: 24, overflowX: 'auto' }}>
          <button
            onClick={() => setActiveTab('admins')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: activeTab === 'admins' ? 'rgba(236,72,153,0.2)' : 'transparent',
              color: activeTab === 'admins' ? '#f472b6' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Users size={16} />
            <span>Make & Manage Admins ({adminsList.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('venues')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: activeTab === 'venues' ? 'rgba(124,58,237,0.2)' : 'transparent',
              color: activeTab === 'venues' ? '#c084fc' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Building2 size={16} />
            <span>Venues & Domains ({tenants.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('stations')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: activeTab === 'stations' ? 'rgba(56,189,248,0.2)' : 'transparent',
              color: activeTab === 'stations' ? '#38bdf8' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Gamepad2 size={16} />
            <span>All Stations & Slot Availability</span>
          </button>

          <button
            onClick={() => setActiveTab('bookings')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: activeTab === 'bookings' ? 'rgba(234,179,8,0.2)' : 'transparent',
              color: activeTab === 'bookings' ? '#fbbf24' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Clock size={16} />
            <span>Global Bookings ({bookingsList.length})</span>
          </button>
        </div>

        {/* ══════════ TAB 1: MAKE & MANAGE ADMINS ══════════ */}
        {activeTab === 'admins' && (
          <div>
            {/* Create Admin Form */}
            <div
              style={{
                padding: '20px 24px',
                borderRadius: 14,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                marginBottom: 28,
              }}
            >
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff', margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Plus size={18} color="#ec4899" />
                Grant New Admin Privileges
              </h2>

              <form onSubmit={handleCreateAdmin} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, alignItems: 'end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                    ADMIN GOOGLE EMAIL *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. admin@venue.com"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                    ADMIN FULL NAME (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Mitesh Pujara"
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                    ADMIN ROLE *
                  </label>
                  <select
                    value={newAdminRole}
                    onChange={(e) => setNewAdminRole(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: '#151324',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  >
                    <option value="client_admin">Client Admin (Venue Owner)</option>
                    <option value="super_admin">Platform Super Admin</option>
                  </select>
                </div>

                {newAdminRole === 'client_admin' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                      ASSIGNED VENUE *
                    </label>
                    {tenants.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <select
                          value={newAdminTenant}
                          onChange={(e) => setNewAdminTenant(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: 8,
                            background: '#151324',
                            border: '1px solid rgba(255,255,255,0.15)',
                            color: '#fff',
                            fontSize: '0.85rem',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        >
                          <option value="">-- Select Created Venue --</option>
                          {tenants.map((t) => (
                            <option key={t.id || t.slug} value={t.slug}>
                              {t.name} ({t.slug})
                            </option>
                          ))}
                          <option value="__custom__">+ Enter Custom Venue Slug...</option>
                        </select>
                        {newAdminTenant === '__custom__' && (
                          <input
                            type="text"
                            placeholder="Type venue slug (e.g. gamezone)"
                            value={customTenantSlug}
                            onChange={(e) => setCustomTenantSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''))}
                            style={{
                              width: '100%',
                              padding: '10px 12px',
                              borderRadius: 8,
                              background: '#151324',
                              border: '1px solid #7c3aed',
                              color: '#fff',
                              fontSize: '0.85rem',
                              outline: 'none',
                              boxSizing: 'border-box',
                            }}
                          />
                        )}
                      </div>
                    ) : (
                      <div>
                        <input
                          type="text"
                          placeholder="Type venue slug (e.g. gamezone)"
                          value={customTenantSlug}
                          onChange={(e) => {
                            setCustomTenantSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''));
                            setNewAdminTenant('__custom__');
                          }}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: 8,
                            background: '#151324',
                            border: '1px solid rgba(255,255,255,0.15)',
                            color: '#fff',
                            fontSize: '0.85rem',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        />
                        <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.4)', marginTop: 5 }}>
                          No venues created yet. Type any venue slug here, or create a venue in the "Platform Venues" tab.
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <button
                    type="submit"
                    disabled={creatingAdmin}
                    style={{
                      width: '100%',
                      padding: '10px 16px',
                      borderRadius: 8,
                      border: 'none',
                      background: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    {creatingAdmin ? <Loader2 size={16} className="adm-spin" /> : <ShieldCheck size={16} />}
                    Grant Privileges
                  </button>
                </div>
              </form>
            </div>

            {/* Admins Table */}
            <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.06)', overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.5)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <th style={{ padding: '12px 16px' }}>ADMIN EMAIL</th>
                    <th style={{ padding: '12px 16px' }}>NAME</th>
                    <th style={{ padding: '12px 16px' }}>ROLE</th>
                    <th style={{ padding: '12px 16px' }}>ASSIGNED VENUE</th>
                    <th style={{ padding: '12px 16px' }}>STATUS</th>
                    <th style={{ padding: '12px 16px', textAlign: 'right' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {adminsList.map((admin) => (
                    <tr key={admin.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '12px 16px', fontWeight: 600, color: '#fff' }}>
                        {admin.email}
                      </td>
                      <td style={{ padding: '12px 16px', color: 'rgba(255,255,255,0.7)' }}>
                        {admin.name || '—'}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            background: admin.role === 'super_admin' ? 'rgba(236,72,153,0.15)' : 'rgba(56,189,248,0.15)',
                            color: admin.role === 'super_admin' ? '#f472b6' : '#38bdf8',
                            border: `1px solid ${admin.role === 'super_admin' ? 'rgba(236,72,153,0.3)' : 'rgba(56,189,248,0.3)'}`,
                          }}
                        >
                          {admin.role === 'super_admin' ? 'SUPER ADMIN' : 'CLIENT ADMIN'}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', color: '#c084fc' }}>
                        {admin.tenant?.name ? `${admin.tenant.name} (${admin.tenant.slug})` : admin.tenantSlug || 'All Venues'}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span style={{ color: admin.isActive ? '#4ade80' : '#f87171', fontWeight: 600 }}>
                          {admin.isActive ? '● Active' : '○ Disabled'}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => handleStartEditAdmin(admin)}
                            title="Edit Admin Permissions"
                            style={{
                              padding: '5px 8px',
                              borderRadius: 6,
                              background: 'rgba(56,189,248,0.15)',
                              border: '1px solid rgba(56,189,248,0.3)',
                              color: '#38bdf8',
                              fontSize: '0.72rem',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            onClick={() => handleToggleAdminStatus(admin)}
                            title={admin.isActive ? 'Disable Admin' : 'Enable Admin'}
                            style={{
                              padding: '5px 8px',
                              borderRadius: 6,
                              background: 'rgba(255,255,255,0.06)',
                              border: '1px solid rgba(255,255,255,0.1)',
                              color: '#fff',
                              fontSize: '0.72rem',
                              cursor: 'pointer',
                            }}
                          >
                            {admin.isActive ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            onClick={() => handleDeleteAdmin(admin.id, admin.email)}
                            title="Revoke Admin"
                            style={{
                              padding: '5px 8px',
                              borderRadius: 6,
                              background: 'rgba(239,68,68,0.15)',
                              border: '1px solid rgba(239,68,68,0.3)',
                              color: '#f87171',
                              fontSize: '0.72rem',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {adminsList.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ padding: '28px', textAlign: 'center', color: 'rgba(255,255,255,0.4)' }}>
                        No admins in database yet. Use the form above to grant admin rights.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ══════════ TAB 2: MULTI-TENANT VENUES ══════════ */}
        {activeTab === 'venues' && (
          <div>
            {/* Onboard Venue Form */}
            <div
              style={{
                padding: '20px 24px',
                borderRadius: 14,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                marginBottom: 28,
              }}
            >
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff', margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Plus size={18} color="#c084fc" />
                Onboard New Client Website / Venue
              </h2>

              <form onSubmit={handleCreateTenant} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, alignItems: 'end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                    VENUE SLUG (URL IDENTIFIER) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. apex-racing"
                    value={newTenantSlug}
                    onChange={(e) => setNewTenantSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                    VENUE NAME *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Apex Racing Simulators"
                    value={newTenantName}
                    onChange={(e) => setNewTenantName(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                    CUSTOM DOMAIN (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. apexsims.com"
                    value={newTenantDomain}
                    onChange={(e) => setNewTenantDomain(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                    OWNER GOOGLE EMAIL
                  </label>
                  <input
                    type="email"
                    placeholder="e.g. admin@venue.com"
                    value={newTenantOwner}
                    onChange={(e) => setNewTenantOwner(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <button
                    type="submit"
                    disabled={creatingTenant}
                    style={{
                      width: '100%',
                      padding: '10px 16px',
                      borderRadius: 8,
                      border: 'none',
                      background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    {creatingTenant ? <Loader2 size={16} className="adm-spin" /> : <Building2 size={16} />}
                    Provision Venue
                  </button>
                </div>
              </form>
            </div>

            {/* Venues Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
              {tenants.map((t) => (
                <div
                  key={t.id || t.slug}
                  style={{
                    padding: '20px',
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    position: 'relative',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', margin: 0 }}>{t.name}</h3>
                      <div style={{ fontSize: '0.75rem', color: '#a78bfa', marginTop: 2 }}>slug: {t.slug}</div>
                    </div>
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: 6,
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        background: t.isActive ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                        color: t.isActive ? '#4ade80' : '#f87171',
                      }}
                    >
                      {t.isActive ? 'ACTIVE' : 'DISABLED'}
                    </span>
                  </div>

                  <div style={{ marginTop: 14, fontSize: '0.78rem', color: 'rgba(255,255,255,0.7)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div>
                      🌐 Domain: <strong>{t.customDomain || `${t.slug}.myarcade.in`}</strong>
                    </div>
                    <div>
                      👤 Owner: <strong>{t.ownerEmail || 'Unassigned'}</strong>
                    </div>
                    <div style={{ display: 'flex', gap: 16, marginTop: 4 }}>
                      <span>🎮 Stations: <strong>{t.stationsCount ?? 0}</strong></span>
                      <span>📅 Bookings: <strong>{t.bookingsCount ?? 0}</strong></span>
                    </div>

                    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                      <button
                        onClick={() => handleStartEditTenant(t)}
                        style={{
                          flex: 1,
                          padding: '6px 10px',
                          borderRadius: 6,
                          background: 'rgba(168,85,247,0.15)',
                          border: '1px solid rgba(168,85,247,0.3)',
                          color: '#c084fc',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                        }}
                      >
                        <Edit3 size={12} /> Edit Venue
                      </button>
                      <button
                        onClick={() => handleRotateTenantKey(t.slug)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 6,
                          background: 'rgba(255,255,255,0.06)',
                          border: '1px solid rgba(255,255,255,0.1)',
                          color: '#fff',
                          fontSize: '0.72rem',
                          cursor: 'pointer',
                        }}
                      >
                        Rotate Key
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════ TAB 3: STATIONS & SLOT AVAILABILITY ══════════ */}
        {activeTab === 'stations' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: '0.82rem', color: 'rgba(255,255,255,0.6)' }}>Select Venue:</span>
                <select
                  value={selectedTenantSlug}
                  onChange={(e) => setSelectedTenantSlug(e.target.value)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    background: '#151324',
                    border: '1px solid rgba(255,255,255,0.15)',
                    color: '#fff',
                    fontSize: '0.82rem',
                  }}
                >
                  {tenants.map((t) => (
                    <option key={t.id || t.slug} value={t.slug}>
                      {t.name} ({t.slug})
                    </option>
                  ))}
                  {tenants.length === 0 && <option value="" disabled>No venues created yet</option>}
                </select>
              </div>
            </div>

            {/* Stations Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
              {stationsList.map((st) => (
                <div
                  key={st.id}
                  style={{
                    padding: '20px',
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                        {st.name}
                      </h3>
                      <div style={{ fontSize: '0.72rem', color: '#38bdf8', marginTop: 2 }}>
                        {st.type.toUpperCase()} • ₹{st.hourlyRate}/hr
                      </div>
                    </div>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 6,
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        background: st.isActive ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                        color: st.isActive ? '#4ade80' : '#f87171',
                      }}
                    >
                      {st.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>

                  {st.specs && (
                    <div style={{ marginTop: 10, fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)' }}>
                      ⚡ {st.specs}
                    </div>
                  )}

                  {st.availableGames && st.availableGames.length > 0 && (
                    <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {st.availableGames.slice(0, 3).map((g, i) => (
                        <span key={i} style={{ background: 'rgba(255,255,255,0.06)', padding: '2px 6px', borderRadius: 4, fontSize: '0.65rem', color: '#c4b5fd' }}>
                          🎮 {g}
                        </span>
                      ))}
                      {st.availableGames.length > 3 && (
                        <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', padding: '2px 4px' }}>
                          +{st.availableGames.length - 3} more
                        </span>
                      )}
                    </div>
                  )}

                  <div style={{ marginTop: 16 }}>
                    <button
                      onClick={() => openSlotManagement(st)}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(56,189,248,0.3)',
                        background: 'rgba(56,189,248,0.12)',
                        color: '#38bdf8',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                    >
                      <Clock size={14} />
                      Manage Slot Availability
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════ TAB 4: GLOBAL BOOKINGS ══════════ */}
        {activeTab === 'bookings' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                Platform Bookings & Ledger
              </h2>
              <button
                onClick={() => downloadReportCsv('bookings')}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  background: 'rgba(34,197,94,0.15)',
                  border: '1px solid rgba(34,197,94,0.3)',
                  color: '#4ade80',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Download size={14} />
                Export CSV
              </button>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.06)', overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.5)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <th style={{ padding: '12px 16px' }}>BOOKING ID</th>
                    <th style={{ padding: '12px 16px' }}>STATION</th>
                    <th style={{ padding: '12px 16px' }}>DATE & SLOT</th>
                    <th style={{ padding: '12px 16px' }}>CUSTOMER</th>
                    <th style={{ padding: '12px 16px' }}>AMOUNT</th>
                    <th style={{ padding: '12px 16px' }}>METHOD</th>
                    <th style={{ padding: '12px 16px' }}>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {bookingsList.map((b) => (
                    <tr key={b.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '12px 16px', fontWeight: 600, color: '#fff' }}>
                        GHS-{b.id.slice(0, 6).toUpperCase()}
                      </td>
                      <td style={{ padding: '12px 16px', color: '#c084fc' }}>
                        {b.station?.name || 'Station'}
                      </td>
                      <td style={{ padding: '12px 16px', color: 'rgba(255,255,255,0.8)' }}>
                        {b.date} • {b.slot}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <div>{b.customerName || 'Walk-In'}</div>
                        <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.4)' }}>{b.customerEmail || b.customerPhone || '—'}</div>
                      </td>
                      <td style={{ padding: '12px 16px', fontWeight: 700, color: '#fbbf24' }}>
                        ₹{Math.round(b.amount / 100)}
                      </td>
                      <td style={{ padding: '12px 16px', fontSize: '0.72rem', color: '#38bdf8' }}>
                        {b.paymentMethod}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            background: b.status === 'CONFIRMED' ? 'rgba(34,197,94,0.15)' : 'rgba(234,179,8,0.15)',
                            color: b.status === 'CONFIRMED' ? '#4ade80' : '#fbbf24',
                          }}
                        >
                          {b.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {bookingsList.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ padding: '28px', textAlign: 'center', color: 'rgba(255,255,255,0.4)' }}>
                        No bookings found on the platform yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ══════════ SLOT AVAILABILITY MODAL ══════════ */}
        {slotStation && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.8)',
              backdropFilter: 'blur(6px)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
            }}
          >
            <div
              style={{
                width: 'min(640px, 100%)',
                background: '#0d0d14',
                border: '1px solid rgba(56,189,248,0.3)',
                borderRadius: 18,
                padding: '24px',
                boxShadow: '0 20px 60px rgba(0,0,0,0.9), 0 0 40px rgba(56,189,248,0.15)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                    Manage Slot Availability
                  </h3>
                  <div style={{ fontSize: '0.78rem', color: '#38bdf8', marginTop: 2 }}>
                    {slotStation.name} • ₹{slotStation.hourlyRate}/hr
                  </div>
                </div>
                <button
                  onClick={() => setSlotStation(null)}
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: 'none',
                    color: '#fff',
                    borderRadius: 8,
                    padding: '6px 10px',
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Date & Reason controls */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    SELECT DATE
                  </label>
                  <input
                    type="date"
                    value={slotDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.82rem',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    BLOCK REASON (WHEN BLOCKING)
                  </label>
                  <input
                    type="text"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="e.g. Maintenance, VIP Event"
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.82rem',
                    }}
                  />
                </div>
              </div>

              {/* Slots Grid */}
              <div style={{ maxHeight: 360, overflowY: 'auto', paddingRight: 4 }}>
                {slotsLoading ? (
                  <div style={{ textAlign: 'center', padding: '40px 0' }}>
                    <Loader2 size={32} color="#38bdf8" className="adm-spin" />
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 }}>
                    {stationSlots.map((s) => (
                      <div
                        key={s.slot}
                        style={{
                          padding: '12px 10px',
                          borderRadius: 10,
                          textAlign: 'center',
                          border: `1px solid ${
                            s.status === 'blocked'
                              ? 'rgba(234,179,8,0.4)'
                              : s.status === 'booked'
                              ? 'rgba(56,189,248,0.4)'
                              : 'rgba(34,197,94,0.3)'
                          }`,
                          background:
                            s.status === 'blocked'
                              ? 'rgba(234,179,8,0.08)'
                              : s.status === 'booked'
                              ? 'rgba(56,189,248,0.08)'
                              : 'rgba(34,197,94,0.08)',
                        }}
                      >
                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff' }}>{s.slot}</div>
                        <div
                          style={{
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            marginTop: 4,
                            color:
                              s.status === 'blocked'
                                ? '#fbbf24'
                                : s.status === 'booked'
                                ? '#38bdf8'
                                : '#4ade80',
                          }}
                        >
                          {s.status.toUpperCase()}
                        </div>

                        {s.status === 'available' && (
                          <button
                            onClick={() => handleBlockSlot(s.slot)}
                            style={{
                              marginTop: 8,
                              width: '100%',
                              padding: '5px',
                              borderRadius: 6,
                              border: '1px solid rgba(234,179,8,0.4)',
                              background: 'rgba(234,179,8,0.15)',
                              color: '#fbbf24',
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 4,
                            }}
                          >
                            <Lock size={11} /> Block
                          </button>
                        )}

                        {s.status === 'blocked' && (
                          <button
                            onClick={() => handleUnblockSlot(s.slot)}
                            style={{
                              marginTop: 8,
                              width: '100%',
                              padding: '5px',
                              borderRadius: 6,
                              border: '1px solid rgba(34,197,94,0.4)',
                              background: 'rgba(34,197,94,0.15)',
                              color: '#4ade80',
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 4,
                            }}
                          >
                            <Unlock size={11} /> Open
                          </button>
                        )}

                        {s.status === 'booked' && (
                          <div style={{ marginTop: 8, fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)' }}>
                            {s.customerName || 'Customer'}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Edit Admin Permissions Modal */}
        {editingAdmin && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.85)',
              backdropFilter: 'blur(8px)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
          >
            <div
              style={{
                width: 'min(500px, 100%)',
                background: '#0d0d14',
                border: '1px solid rgba(56,189,248,0.3)',
                borderRadius: 18,
                padding: '24px',
                boxShadow: '0 20px 60px rgba(0,0,0,0.9), 0 0 40px rgba(56,189,248,0.15)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                    Edit Admin Permissions
                  </h3>
                  <div style={{ fontSize: '0.78rem', color: '#38bdf8', marginTop: 2 }}>
                    {editingAdmin.email}
                  </div>
                </div>
                <button
                  onClick={() => setEditingAdmin(null)}
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: 'none',
                    color: '#fff',
                    borderRadius: 8,
                    padding: '6px 10px',
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveEditAdmin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    ADMIN FULL NAME
                  </label>
                  <input
                    type="text"
                    value={editAdminName}
                    onChange={(e) => setEditAdminName(e.target.value)}
                    placeholder="e.g. John Doe"
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    ROLE LEVEL
                  </label>
                  <select
                    value={editAdminRole}
                    onChange={(e) => setEditAdminRole(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: '#13131f',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      boxSizing: 'border-box',
                    }}
                  >
                    <option value="client_admin">Client Admin (Single Venue Owner)</option>
                    <option value="super_admin">Platform Super Admin (Cross-Venue)</option>
                  </select>
                </div>

                {editAdminRole === 'client_admin' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                      ASSIGNED VENUE
                    </label>
                    <select
                      value={editAdminTenant}
                      onChange={(e) => setEditAdminTenant(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: 8,
                        background: '#13131f',
                        border: '1px solid rgba(255,255,255,0.15)',
                        color: '#fff',
                        fontSize: '0.85rem',
                        boxSizing: 'border-box',
                        marginBottom: editAdminTenant === '__custom__' || !editAdminTenant ? 8 : 0,
                      }}
                    >
                      {tenants.map(t => (
                        <option key={t.slug} value={t.slug}>{t.name} ({t.slug})</option>
                      ))}
                      <option value="__custom__">+ Custom Venue Slug...</option>
                    </select>

                    {(editAdminTenant === '__custom__' || !tenants.some(t => t.slug === editAdminTenant)) && (
                      <input
                        type="text"
                        placeholder="Enter custom venue slug (e.g. gamezone)"
                        value={editCustomSlug}
                        onChange={(e) => setEditCustomSlug(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          borderRadius: 8,
                          background: 'rgba(255,255,255,0.06)',
                          border: '1px solid rgba(56,189,248,0.4)',
                          color: '#fff',
                          fontSize: '0.85rem',
                          boxSizing: 'border-box',
                          marginTop: 6,
                        }}
                      />
                    )}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                  <button
                    type="button"
                    onClick={() => setEditingAdmin(null)}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#fff',
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingAdminEdit}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: 8,
                      border: 'none',
                      background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: savingAdminEdit ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    {savingAdminEdit ? <Loader2 size={14} className="adm-spin" /> : <Check size={14} />}
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Tenant / Venue Modal */}
        {editingTenant && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.85)',
              backdropFilter: 'blur(8px)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
          >
            <div
              style={{
                width: 'min(500px, 100%)',
                background: '#0d0d14',
                border: '1px solid rgba(168,85,247,0.3)',
                borderRadius: 18,
                padding: '24px',
                boxShadow: '0 20px 60px rgba(0,0,0,0.9), 0 0 40px rgba(168,85,247,0.15)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                    Edit Venue Settings
                  </h3>
                  <div style={{ fontSize: '0.78rem', color: '#c084fc', marginTop: 2 }}>
                    Slug: {editingTenant.slug}
                  </div>
                </div>
                <button
                  onClick={() => setEditingTenant(null)}
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: 'none',
                    color: '#fff',
                    borderRadius: 8,
                    padding: '6px 10px',
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveEditTenant} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    VENUE NAME *
                  </label>
                  <input
                    type="text"
                    required
                    value={editTenantName}
                    onChange={(e) => setEditTenantName(e.target.value)}
                    placeholder="e.g. GameZone Indore"
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    LINKED WEBSITE / CUSTOM DOMAIN
                  </label>
                  <input
                    type="text"
                    value={editTenantDomain}
                    onChange={(e) => setEditTenantDomain(e.target.value)}
                    placeholder="e.g. gamezoneayan.vercel.app or gamezone.in"
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    PRIMARY OWNER EMAIL
                  </label>
                  <input
                    type="email"
                    value={editTenantOwner}
                    onChange={(e) => setEditTenantOwner(e.target.value)}
                    placeholder="e.g. ayanmalaviya10@gmail.com"
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                  <button
                    type="button"
                    onClick={() => setEditingTenant(null)}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#fff',
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingTenantEdit}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: 8,
                      border: 'none',
                      background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: savingTenantEdit ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    {savingTenantEdit ? <Loader2 size={14} className="adm-spin" /> : <Check size={14} />}
                    Save Venue
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
