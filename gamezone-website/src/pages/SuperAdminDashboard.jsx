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
import { createUserProfile, getUserProfile } from '../hooks/useUserProfile';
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

  // Monitor Firebase Auth state directly (synchronized across devices via Firebase Auth)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user?.email) {
        const email = user.email.toLowerCase().trim();
        if (SUPER_ADMIN_EMAILS.includes(email)) {
          try {
            const prof = await getUserProfile(user.uid).catch(() => null);
            if (!prof || prof.role !== 'admin') {
              await createUserProfile(user.uid, {
                email: user.email,
                name: prof?.name || user.displayName || '',
                ...(prof ? {} : { phone: '' }),
              }, 'admin');
            }
          } catch {}
          setCurrentUser(user);
          setAccessDeniedError(null);
        } else {
          // Reject anyone else
          await signOut(auth);
          setCurrentUser(null);
          setAccessDeniedError(
            `Access Denied: Account '${email}' does not have Super Admin rights. Only designated Platform Super Admins can access this console.`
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
        getStations(undefined, selectedTenantSlug || undefined).catch(() => ({ stations: [] })),
      ]);
      const tData = Array.isArray(tList) ? tList : [];
      setTenants(tData);

      // Consolidate admins: ensure all venue owners in tenants are registered in adminsList
      const adminMap = new Map();
      (Array.isArray(aList) ? aList : []).forEach(a => {
        if (a && a.email) adminMap.set(a.email.toLowerCase().trim(), a);
      });

      tData.forEach(t => {
        if (t.ownerEmail) {
          const ownerNorm = t.ownerEmail.toLowerCase().trim();
          if (!adminMap.has(ownerNorm)) {
            adminMap.set(ownerNorm, {
              id: ownerNorm,
              email: ownerNorm,
              name: t.ownerName || `${t.name} Owner`,
              role: 'client_admin',
              tenantSlug: t.slug,
              tenant: { name: t.name, slug: t.slug },
              isActive: true,
            });
          } else {
            const existing = adminMap.get(ownerNorm);
            if (!existing.tenantSlug || !existing.tenant) {
              adminMap.set(ownerNorm, {
                ...existing,
                tenantSlug: existing.tenantSlug || t.slug,
                tenant: existing.tenant || { name: t.name, slug: t.slug },
              });
            }
          }
        }
      });

      setAdminsList(Array.from(adminMap.values()));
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

  // Refetch venue-specific stations whenever Super Admin switches Selected Venue
  useEffect(() => {
    if (!currentUser || !selectedTenantSlug) return;
    getStations(undefined, selectedTenantSlug)
      .then((sList) => {
        const list = Array.isArray(sList?.stations) ? sList.stations : Array.isArray(sList) ? sList : [];
        setStationsList(list);
      })
      .catch(() => {});
  }, [currentUser, selectedTenantSlug]);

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
    const emailNorm = (email || '').toLowerCase().trim();
    const matchingTenant = tenants.find(t => t.ownerEmail && t.ownerEmail.toLowerCase().trim() === emailNorm);
    if (matchingTenant) {
      setActionError(`Cannot delete '${email}'. This account is the registered Venue Owner of '${matchingTenant.name}' (${matchingTenant.slug}). A venue owner cannot be deleted until the venue itself is deleted.`);
      return;
    }
    if (!window.confirm(`Are you sure you want to revoke admin rights for ${email}?`)) return;
    try {
      await deleteAdminUser(id, email);
      setActionSuccess(`Revoked admin rights for ${email}`);
      await loadPlatformData();
    } catch (err) {
      setActionError(err.message || 'Failed to delete admin');
    }
  };

  // Toggle Admin Active Status
  const handleToggleAdminStatus = async (admin) => {
    try {
      await updateAdminUser(admin.dbId || admin.email, {
        isActive: !admin.isActive,
        email: admin.email,
      });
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
      await updateAdminUser(editingAdmin.dbId || editingAdmin.email, {
        name: editAdminName.trim() || undefined,
        role: editAdminRole,
        tenantSlug: finalSlug,
        email: editingAdmin.email,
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
      const ownerEmail = editTenantOwner.trim().toLowerCase() || null;
      await updateTenant(editingTenant.slug, {
        name: editTenantName.trim(),
        customDomain: editTenantDomain.trim() || null,
        ownerEmail,
      });

      // Ensure Venue Owner is automatically registered as client_admin
      if (ownerEmail) {
        try {
          await createAdminUser({
            email: ownerEmail,
            name: `${editTenantName.trim()} Owner`,
            role: 'client_admin',
            tenantSlug: editingTenant.slug,
          });
        } catch {}
      }

      setActionSuccess(`Venue '${editTenantName.trim()}' updated successfully!`);
      setEditingTenant(null);
      await loadPlatformData();
    } catch (err) {
      setActionError(err.message || 'Failed to update venue');
    } finally {
      setSavingTenantEdit(false);
    }
  };

  const handleDeleteTenant = async (tenant) => {
    if (!window.confirm(`Delete venue '${tenant.name}' (${tenant.slug})? This will deactivate the venue.`)) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      await deactivateTenant(tenant.slug);
      setActionSuccess(`Venue '${tenant.name}' deleted successfully!`);
      await loadPlatformData();
    } catch (err) {
      setActionError(err.message || 'Failed to delete venue');
    }
  };

  // Create Venue / Tenant (Automatically registers Owner as Venue Admin)
  const handleCreateTenant = async (e) => {
    e.preventDefault();
    if (!newTenantSlug.trim() || !newTenantName.trim()) return;
    setCreatingTenant(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const slug = newTenantSlug.trim().toLowerCase();
      const name = newTenantName.trim();
      const domain = newTenantDomain.trim() || undefined;
      const ownerEmail = newTenantOwner.trim().toLowerCase() || undefined;

      await createTenant({
        slug,
        name,
        customDomain: domain,
        ownerEmail,
      });

      if (ownerEmail) {
        try {
          await createAdminUser({
            email: ownerEmail,
            name: `${name} Owner`,
            role: 'client_admin',
            tenantSlug: slug,
          });
        } catch {}
        setActionSuccess(`Venue '${name}' provisioned and '${ownerEmail}' automatically registered as Venue Admin!`);
      } else {
        setActionSuccess(`Venue '${name}' provisioned successfully!`);
      }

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
    const venueSlug = station?.tenantSlug || selectedTenantSlug || undefined;
    try {
      const res = await getStationSlots(station.id, slotDate, venueSlug);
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
    const venueSlug = slotStation?.tenantSlug || selectedTenantSlug || undefined;
    try {
      const res = await getStationSlots(slotStation.id, newDate, venueSlug);
      setStationSlots(res.slots || []);
    } catch (err) {
      console.error(err);
    } finally {
      setSlotsLoading(false);
    }
  };

  const handleBlockSlot = async (slot) => {
    if (!slotStation) return;
    const venueSlug = slotStation?.tenantSlug || selectedTenantSlug || undefined;
    try {
      await blockStationSlot(slotStation.id, {
        date: slotDate,
        slot,
        reason: blockReason || 'Routine Maintenance',
        adminEmail: currentUser?.email || 'superadmin@platform.internal',
      }, venueSlug);
      const res = await getStationSlots(slotStation.id, slotDate, venueSlug);
      setStationSlots(res.slots || []);
      await loadPlatformData();
    } catch (err) {
      alert(err.message || 'Failed to block slot');
    }
  };

  const handleUnblockSlot = async (slot) => {
    if (!slotStation) return;
    const venueSlug = slotStation?.tenantSlug || selectedTenantSlug || undefined;
    try {
      await unblockStationSlot(slotStation.id, {
        date: slotDate,
        slot,
      }, venueSlug);
      const res = await getStationSlots(slotStation.id, slotDate, venueSlug);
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

      <main className="adm-main" style={{ position: 'relative', zIndex: 1, maxWidth: 1280, margin: '0 auto', padding: 'clamp(70px, 8vw, 95px) clamp(10px, 2.5vw, 20px) 45px' }}>
        {/* Top Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 className="super-admin-title" style={{ fontSize: 'clamp(1.1rem, 3.5vw, 1.35rem)', fontWeight: 800, color: '#fff', margin: 0, letterSpacing: '0.02em' }}>
                SUPER ADMIN PLATFORM
              </h1>
              <span
                style={{
                  background: 'rgba(236,72,153,0.2)',
                  border: '1px solid #ec4899',
                  color: '#f472b6',
                  padding: '2px 7px',
                  borderRadius: 99,
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                }}
              >
                MASTER ACCESS
              </span>
            </div>
            <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: '0.72rem', marginTop: 3 }}>
              Master Control Console • Super Admin Session
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={loadPlatformData}
              disabled={loadingData}
              style={{
                padding: '6px 11px',
                borderRadius: 6,
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.12)',
                color: '#fff',
                fontSize: '0.72rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <RefreshCw size={12} className={loadingData ? 'adm-spin' : ''} />
              Refresh Data
            </button>
            <button
              onClick={handleLogout}
              style={{
                padding: '6px 11px',
                borderRadius: 6,
                background: 'rgba(239,68,68,0.15)',
                border: '1px solid rgba(239,68,68,0.3)',
                color: '#f87171',
                fontSize: '0.72rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <LogOut size={12} />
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
        <div className="adm-tabs-row" style={{ display: 'flex', gap: 6, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 8, marginBottom: 18, overflowX: 'auto', whiteSpace: 'nowrap' }}>
          <button
            onClick={() => setActiveTab('admins')}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: 'none',
              background: activeTab === 'admins' ? 'rgba(236,72,153,0.2)' : 'transparent',
              color: activeTab === 'admins' ? '#f472b6' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.74rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <Users size={14} />
            <span>Admins ({adminsList.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('venues')}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: 'none',
              background: activeTab === 'venues' ? 'rgba(124,58,237,0.2)' : 'transparent',
              color: activeTab === 'venues' ? '#c084fc' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.74rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <Building2 size={14} />
            <span>Venues ({tenants.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('stations')}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: 'none',
              background: activeTab === 'stations' ? 'rgba(56,189,248,0.2)' : 'transparent',
              color: activeTab === 'stations' ? '#38bdf8' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.74rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <Gamepad2 size={14} />
            <span>Stations & Slots</span>
          </button>

          <button
            onClick={() => setActiveTab('bookings')}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: 'none',
              background: activeTab === 'bookings' ? 'rgba(234,179,8,0.2)' : 'transparent',
              color: activeTab === 'bookings' ? '#fbbf24' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.74rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <Clock size={14} />
            <span>Bookings ({bookingsList.length})</span>
          </button>
        </div>

        {/* ══════════ TAB 1: MAKE & MANAGE ADMINS ══════════ */}
        {activeTab === 'admins' && (
          <div>
            {/* Create Admin Form */}
            <div
              className="adm-card-wrap"
              style={{
                padding: '14px 16px',
                borderRadius: 10,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                marginBottom: 18,
              }}
            >
              <h2 style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff', margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Plus size={15} color="#ec4899" />
                Grant New Admin Privileges
              </h2>

              <form onSubmit={handleCreateAdmin} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, alignItems: 'end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    ADMIN GOOGLE EMAIL *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="admin@example.com"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.75rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    ADMIN FULL NAME (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    placeholder="Full Name"
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.75rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    ADMIN ROLE *
                  </label>
                  <select
                    value={newAdminRole}
                    onChange={(e) => setNewAdminRole(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: '#151324',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.75rem',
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
                    <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                      ASSIGNED VENUE *
                    </label>
                    {tenants.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <select
                          value={newAdminTenant}
                          onChange={(e) => setNewAdminTenant(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '7px 10px',
                            borderRadius: 6,
                            background: '#151324',
                            border: '1px solid rgba(255,255,255,0.15)',
                            color: '#fff',
                            fontSize: '0.75rem',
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
                            placeholder="Type venue slug (e.g. arena-1)"
                            value={customTenantSlug}
                            onChange={(e) => setCustomTenantSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''))}
                            style={{
                              width: '100%',
                              padding: '7px 10px',
                              borderRadius: 6,
                              background: '#151324',
                              border: '1px solid #7c3aed',
                              color: '#fff',
                              fontSize: '0.75rem',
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
                          placeholder="Type venue slug (e.g. arena-1)"
                          value={customTenantSlug}
                          onChange={(e) => {
                            setCustomTenantSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''));
                            setNewAdminTenant('__custom__');
                          }}
                          style={{
                            width: '100%',
                            padding: '7px 10px',
                            borderRadius: 6,
                            background: '#151324',
                            border: '1px solid rgba(255,255,255,0.15)',
                            color: '#fff',
                            fontSize: '0.75rem',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        />
                        <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', marginTop: 4 }}>
                          No venues created yet. Type any venue slug here, or create a venue in the "Venues" tab.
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
                      padding: '7px 14px',
                      borderRadius: 6,
                      border: 'none',
                      background: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    {creatingAdmin ? <Loader2 size={13} className="adm-spin" /> : <ShieldCheck size={13} />}
                    Grant Privileges
                  </button>
                </div>
              </form>
            </div>

            {/* Admins Table */}
            <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.72rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.5)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <th style={{ padding: '8px 10px' }}>ADMIN EMAIL</th>
                    <th style={{ padding: '8px 10px' }}>NAME</th>
                    <th style={{ padding: '8px 10px' }}>ROLE</th>
                    <th style={{ padding: '8px 10px' }}>ASSIGNED VENUE</th>
                    <th style={{ padding: '8px 10px' }}>STATUS</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {adminsList.map((admin) => {
                    const emailNorm = (admin.email || '').toLowerCase().trim();
                    const ownerOfVenue = tenants.find(t => t.ownerEmail && t.ownerEmail.toLowerCase().trim() === emailNorm);
                    return (
                      <tr key={admin.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <td style={{ padding: '8px 10px', fontWeight: 600, color: '#fff' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <span>{admin.email}</span>
                            {ownerOfVenue && (
                              <span
                                title={`Registered Owner of '${ownerOfVenue.name}' (${ownerOfVenue.slug})`}
                                style={{
                                  fontSize: '0.6rem',
                                  background: 'rgba(234,179,8,0.15)',
                                  color: '#fbbf24',
                                  border: '1px solid rgba(234,179,8,0.3)',
                                  padding: '1px 5px',
                                  borderRadius: 4,
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 2,
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0,
                                }}
                              >
                                👑 VENUE OWNER
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '8px 10px', color: 'rgba(255,255,255,0.7)', whiteSpace: 'nowrap' }}>
                          {admin.name || '—'}
                        </td>
                        <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              padding: '2px 7px',
                              borderRadius: 5,
                              fontSize: '0.62rem',
                              fontWeight: 700,
                              background: admin.role === 'super_admin' ? 'rgba(236,72,153,0.15)' : 'rgba(56,189,248,0.15)',
                              color: admin.role === 'super_admin' ? '#f472b6' : '#38bdf8',
                              border: `1px solid ${admin.role === 'super_admin' ? 'rgba(236,72,153,0.3)' : 'rgba(56,189,248,0.3)'}`,
                              whiteSpace: 'nowrap',
                              display: 'inline-flex',
                              alignItems: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {admin.role === 'super_admin' ? 'SUPER ADMIN' : 'CLIENT ADMIN'}
                          </span>
                        </td>
                        <td style={{ padding: '8px 10px', color: '#c084fc' }}>
                          {admin.tenant?.name ? `${admin.tenant.name} (${admin.tenant.slug})` : admin.tenantSlug || 'All Venues'}
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <span style={{ color: admin.isActive ? '#4ade80' : '#f87171', fontWeight: 600 }}>
                            {admin.isActive ? '● Active' : '○ Disabled'}
                          </span>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: 5, justifyContent: 'flex-end' }}>
                            <button
                              onClick={() => handleToggleAdminStatus(admin)}
                              title={admin.isActive ? 'Disable Admin' : 'Enable Admin'}
                              style={{
                                padding: '4px 7px',
                                borderRadius: 5,
                                background: 'rgba(255,255,255,0.06)',
                                border: '1px solid rgba(255,255,255,0.1)',
                                color: '#fff',
                                fontSize: '0.68rem',
                                cursor: 'pointer',
                              }}
                            >
                              {admin.isActive ? 'Disable' : 'Enable'}
                            </button>
                            {ownerOfVenue ? (
                              <button
                                disabled
                                title={`Protected: Venue Owner of '${ownerOfVenue.name}'. To revoke, delete this venue first.`}
                                style={{
                                  padding: '4px 7px',
                                  borderRadius: 5,
                                  background: 'rgba(255,255,255,0.04)',
                                  border: '1px solid rgba(255,255,255,0.08)',
                                  color: 'rgba(255,255,255,0.35)',
                                  fontSize: '0.68rem',
                                  cursor: 'not-allowed',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 3,
                                }}
                              >
                                <Lock size={10} /> Owner
                              </button>
                            ) : (
                              <button
                                onClick={() => handleDeleteAdmin(admin.dbId || admin.id, admin.email)}
                                title="Revoke Admin"
                                style={{
                                  padding: '4px 7px',
                                  borderRadius: 5,
                                  background: 'rgba(239,68,68,0.15)',
                                  border: '1px solid rgba(239,68,68,0.3)',
                                  color: '#f87171',
                                  fontSize: '0.68rem',
                                  cursor: 'pointer',
                                }}
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {adminsList.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ padding: '20px', textAlign: 'center', color: 'rgba(255,255,255,0.4)' }}>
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
              className="adm-card-wrap"
              style={{
                padding: '14px 16px',
                borderRadius: 10,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                marginBottom: 18,
              }}
            >
              <h2 style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff', margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Plus size={15} color="#c084fc" />
                Onboard New Client Website / Venue
              </h2>

              <form onSubmit={handleCreateTenant} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, alignItems: 'end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    VENUE SLUG (URL IDENTIFIER) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="venue-slug"
                    value={newTenantSlug}
                    onChange={(e) => setNewTenantSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.75rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    VENUE NAME *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Venue Display Name"
                    value={newTenantName}
                    onChange={(e) => setNewTenantName(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.75rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    CUSTOM DOMAIN (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    placeholder="venue.example.com"
                    value={newTenantDomain}
                    onChange={(e) => setNewTenantDomain(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.75rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    OWNER GOOGLE EMAIL
                  </label>
                  <input
                    type="email"
                    placeholder="owner@example.com"
                    value={newTenantOwner}
                    onChange={(e) => setNewTenantOwner(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.75rem',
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
                      padding: '7px 14px',
                      borderRadius: 6,
                      border: 'none',
                      background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    {creatingTenant ? <Loader2 size={13} className="adm-spin" /> : <Building2 size={13} />}
                    Provision Venue
                  </button>
                </div>
              </form>
            </div>

            {/* Venues Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
              {tenants.map((t) => (
                <div
                  key={t.id || t.slug}
                  style={{
                    padding: '14px 16px',
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    position: 'relative',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff', margin: 0 }}>{t.name}</h3>
                      <div style={{ fontSize: '0.68rem', color: '#a78bfa', marginTop: 2 }}>slug: {t.slug}</div>
                    </div>
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 5,
                        fontSize: '0.6rem',
                        fontWeight: 700,
                        background: t.isActive ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                        color: t.isActive ? '#4ade80' : '#f87171',
                      }}
                    >
                      {t.isActive ? 'ACTIVE' : 'DISABLED'}
                    </span>
                  </div>

                  <div style={{ marginTop: 10, fontSize: '0.72rem', color: 'rgba(255,255,255,0.7)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div>
                      🌐 Domain: <strong>{t.customDomain || `${t.slug}.myarcade.in`}</strong>
                    </div>
                    <div>
                      👤 Owner: <strong>{t.ownerEmail || 'Unassigned'}</strong>
                    </div>
                    <div style={{ display: 'flex', gap: 12, marginTop: 2 }}>
                      <span>🎮 Stations: <strong>{t.stationsCount ?? 0}</strong></span>
                      <span>📅 Bookings: <strong>{t.bookingsCount ?? 0}</strong></span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 10 }}>
                    <button
                      onClick={() => handleStartEditTenant(t)}
                      style={{
                        flex: 1,
                        padding: '5px 8px',
                        borderRadius: 5,
                        background: 'rgba(124,58,237,0.15)',
                        border: '1px solid rgba(124,58,237,0.3)',
                        color: '#c4b5fd',
                        fontSize: '0.7rem',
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
                      onClick={() => handleDeleteTenant(t)}
                      title={`Delete venue ${t.name}`}
                      style={{
                        padding: '5px 8px',
                        borderRadius: 5,
                        background: 'rgba(239,68,68,0.15)',
                        border: '1px solid rgba(239,68,68,0.3)',
                        color: '#f87171',
                        fontSize: '0.7rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════ TAB 3: STATIONS & SLOT AVAILABILITY ══════════ */}
        {activeTab === 'stations' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '0.74rem', color: 'rgba(255,255,255,0.6)' }}>Select Venue:</span>
                <select
                  value={selectedTenantSlug}
                  onChange={(e) => setSelectedTenantSlug(e.target.value)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 6,
                    background: '#151324',
                    border: '1px solid rgba(255,255,255,0.15)',
                    color: '#fff',
                    fontSize: '0.74rem',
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
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
              {stationsList.map((st) => (
                <div
                  key={st.id}
                  style={{
                    padding: '14px 16px',
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                        {st.name || st.stationName || (typeof st.stationNumber === 'number' ? `Station ${st.stationNumber}` : 'Station')}
                      </h3>
                      <div style={{ fontSize: '0.66rem', color: '#38bdf8', marginTop: 2 }}>
                        {st.type.toUpperCase()} • ₹{st.hourlyRate}/hr
                      </div>
                    </div>
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 5,
                        fontSize: '0.6rem',
                        fontWeight: 700,
                        background: st.isActive ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                        color: st.isActive ? '#4ade80' : '#f87171',
                      }}
                    >
                      {st.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>

                  {st.specs && (
                    <div style={{ marginTop: 8, fontSize: '0.66rem', color: 'rgba(255,255,255,0.6)' }}>
                      ⚡ {st.specs}
                    </div>
                  )}

                  {st.availableGames && st.availableGames.length > 0 && (
                    <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                      {st.availableGames.slice(0, 3).map((g, i) => (
                        <span key={i} style={{ background: 'rgba(255,255,255,0.06)', padding: '2px 5px', borderRadius: 4, fontSize: '0.62rem', color: '#c4b5fd' }}>
                          🎮 {g}
                        </span>
                      ))}
                      {st.availableGames.length > 3 && (
                        <span style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.4)', padding: '2px 3px' }}>
                          +{st.availableGames.length - 3} more
                        </span>
                      )}
                    </div>
                  )}

                  <div style={{ marginTop: 12 }}>
                    <button
                      onClick={() => openSlotManagement(st)}
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        borderRadius: 6,
                        border: '1px solid rgba(56,189,248,0.3)',
                        background: 'rgba(56,189,248,0.12)',
                        color: '#38bdf8',
                        fontWeight: 700,
                        fontSize: '0.74rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                      }}
                    >
                      <Clock size={12} />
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                Platform Bookings & Ledger
              </h2>
              <button
                onClick={() => downloadReportCsv('bookings')}
                style={{
                  padding: '5px 10px',
                  borderRadius: 6,
                  background: 'rgba(34,197,94,0.15)',
                  border: '1px solid rgba(34,197,94,0.3)',
                  color: '#4ade80',
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Download size={12} />
                Export CSV
              </button>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.72rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.5)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <th style={{ padding: '8px 10px' }}>BOOKING ID</th>
                    <th style={{ padding: '8px 10px' }}>STATION</th>
                    <th style={{ padding: '8px 10px' }}>DATE & SLOT</th>
                    <th style={{ padding: '8px 10px' }}>CUSTOMER</th>
                    <th style={{ padding: '8px 10px' }}>AMOUNT</th>
                    <th style={{ padding: '8px 10px' }}>METHOD</th>
                    <th style={{ padding: '8px 10px' }}>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {bookingsList.map((b) => (
                    <tr key={b.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '8px 10px', fontWeight: 600, color: '#fff' }}>
                        GHS-{b.id.slice(0, 6).toUpperCase()}
                      </td>
                      <td style={{ padding: '8px 10px', color: '#c084fc' }}>
                        {b.station?.name || 'Station'}
                      </td>
                      <td style={{ padding: '8px 10px', color: 'rgba(255,255,255,0.8)' }}>
                        {b.date} • {b.slot}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <div>{b.customerName || 'Walk-In'}</div>
                        <div style={{ fontSize: '0.64rem', color: 'rgba(255,255,255,0.4)' }}>{b.customerEmail || b.customerPhone || '—'}</div>
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: 700, color: '#fbbf24' }}>
                        ₹{Math.round(b.amount / 100)}
                      </td>
                      <td style={{ padding: '8px 10px', fontSize: '0.66rem', color: '#38bdf8' }}>
                        {b.paymentMethod}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <span
                          style={{
                            padding: '2px 7px',
                            borderRadius: 5,
                            fontSize: '0.62rem',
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
                      <td colSpan={7} style={{ padding: '20px', textAlign: 'center', color: 'rgba(255,255,255,0.4)' }}>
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
              padding: 14,
            }}
          >
            <div
              style={{
                width: 'min(580px, 100%)',
                background: '#0d0d14',
                border: '1px solid rgba(56,189,248,0.3)',
                borderRadius: 14,
                padding: '16px 18px',
                boxShadow: '0 20px 60px rgba(0,0,0,0.9), 0 0 40px rgba(56,189,248,0.15)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div>
                  <h3 style={{ fontSize: '0.98rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                    Manage Slot Availability
                  </h3>
                  <div style={{ fontSize: '0.7rem', color: '#38bdf8', marginTop: 2 }}>
                    {slotStation.name || slotStation.stationName || (typeof slotStation.stationNumber === 'number' ? `Station ${slotStation.stationNumber}` : 'Station')} • ₹{slotStation.hourlyRate}/hr
                  </div>
                </div>
                <button
                  onClick={() => setSlotStation(null)}
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: 'none',
                    color: '#fff',
                    borderRadius: 6,
                    padding: '4px 8px',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Date & Reason controls */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.64rem', color: 'rgba(255,255,255,0.5)', marginBottom: 3 }}>
                    SELECT DATE
                  </label>
                  <input
                    type="date"
                    value={slotDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '6px 8px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.74rem',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.64rem', color: 'rgba(255,255,255,0.5)', marginBottom: 3 }}>
                    BLOCK REASON (WHEN BLOCKING)
                  </label>
                  <input
                    type="text"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="e.g. Maintenance, VIP Event"
                    style={{
                      width: '100%',
                      padding: '6px 8px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.74rem',
                    }}
                  />
                </div>
              </div>

              {/* Slots Grid */}
              <div style={{ maxHeight: 320, overflowY: 'auto', paddingRight: 4 }}>
                {slotsLoading ? (
                  <div style={{ textAlign: 'center', padding: '30px 0' }}>
                    <Loader2 size={24} color="#38bdf8" className="adm-spin" />
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(115px, 1fr))', gap: 8 }}>
                    {stationSlots.map((s) => (
                      <div
                        key={s.slot}
                        style={{
                          padding: '9px 8px',
                          borderRadius: 8,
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
                        <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#fff' }}>{s.slot}</div>
                        <div
                          style={{
                            fontSize: '0.6rem',
                            fontWeight: 700,
                            marginTop: 3,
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
                              marginTop: 6,
                              width: '100%',
                              padding: '4px',
                              borderRadius: 5,
                              border: '1px solid rgba(234,179,8,0.4)',
                              background: 'rgba(234,179,8,0.15)',
                              color: '#fbbf24',
                              fontSize: '0.64rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 3,
                            }}
                          >
                            <Lock size={10} /> Block
                          </button>
                        )}

                        {s.status === 'blocked' && (
                          <button
                            onClick={() => handleUnblockSlot(s.slot)}
                            style={{
                              marginTop: 6,
                              width: '100%',
                              padding: '4px',
                              borderRadius: 5,
                              border: '1px solid rgba(34,197,94,0.4)',
                              background: 'rgba(34,197,94,0.15)',
                              color: '#4ade80',
                              fontSize: '0.64rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 3,
                            }}
                          >
                            <Unlock size={10} /> Open
                          </button>
                        )}

                        {s.status === 'booked' && (
                          <div style={{ marginTop: 6, fontSize: '0.62rem', color: 'rgba(255,255,255,0.5)' }}>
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

        {/* ══════════ EDIT VENUE MODAL ══════════ */}
        {editingTenant && (
          <div
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0,0,0,0.75)',
              backdropFilter: 'blur(5px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              padding: 14,
            }}
          >
            <div
              style={{
                background: '#120f24',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: 14,
                padding: '16px 18px',
                width: '100%',
                maxWidth: 440,
                boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: '#fff' }}>
                    ✏️ Edit Venue: {editingTenant.name}
                  </h3>
                  <div style={{ fontSize: '0.68rem', color: '#a78bfa', marginTop: 2 }}>
                    Slug: <strong>{editingTenant.slug}</strong>
                  </div>
                </div>
                <button
                  onClick={() => setEditingTenant(null)}
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: 'rgba(255,255,255,0.7)',
                    borderRadius: 6,
                    padding: '3px 7px',
                    cursor: 'pointer',
                    fontSize: '0.78rem',
                  }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveEditTenant}>
                <div style={{ marginBottom: 10 }}>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.6)', marginBottom: 4 }}>
                    VENUE DISPLAY NAME *
                  </label>
                  <input
                    type="text"
                    required
                    value={editTenantName}
                    onChange={(e) => setEditTenantName(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.75rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div style={{ marginBottom: 10 }}>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.6)', marginBottom: 4 }}>
                    CUSTOM DOMAIN / WEBSITE URL (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    placeholder="customdomain.com"
                    value={editTenantDomain}
                    onChange={(e) => setEditTenantDomain(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.75rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.6)', marginBottom: 4 }}>
                    OWNER GOOGLE EMAIL (AUTO-REGISTERED AS VENUE ADMIN)
                  </label>
                  <input
                    type="email"
                    placeholder="owner@example.com"
                    value={editTenantOwner}
                    onChange={(e) => setEditTenantOwner(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(124,58,237,0.3)',
                      color: '#fff',
                      fontSize: '0.75rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                  <div style={{ fontSize: '0.64rem', color: 'rgba(255,255,255,0.4)', marginTop: 3 }}>
                    💡 Updating the owner automatically grants Venue Admin privileges for this venue.
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setEditingTenant(null)}
                    style={{
                      flex: 1,
                      padding: '7px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      color: 'rgba(255,255,255,0.7)',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingTenantEdit}
                    style={{
                      flex: 2,
                      padding: '7px',
                      borderRadius: 6,
                      border: 'none',
                      background: 'linear-gradient(135deg, #7c3aed 0%, #0284c7 100%)',
                      color: '#fff',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    {savingTenantEdit ? <Loader2 size={13} className="adm-spin" /> : <Save size={13} />}
                    Save Changes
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
