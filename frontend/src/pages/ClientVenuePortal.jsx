import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck, ShieldAlert, LogOut, Loader2,
  Gamepad2, Clock, CheckCircle2, AlertTriangle,
  Plus, Trash2, Edit3, Save, RefreshCw, Download,
  Lock, Unlock, QrCode, Coins, UserCheck, XCircle, Search,
  Sparkles, LayoutGrid, MessageSquare, Send, Check,
} from 'lucide-react';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { auth, adminGoogleProvider } from '../lib/firebase';
import {
  getStations, createStation, updateStation, deleteStation,
  getStationSlots, blockStationSlot, unblockStationSlot,
  getAllBookings, checkInBooking, cancelBooking,
  adminCreditPoints, getPointsBalance, downloadReportCsv,
  createCounterBooking,
} from '../lib/api';
import Navbar from '../components/Navbar';
import { clientConfig, getStoredVenueSlug } from '../config/clientConfig';
import { CLIENT_ADMINS, SUPER_ADMIN_EMAILS, getUserRole, resolveUserRole } from '../config/rolesConfig';
import DigitalPassModal from '../components/DigitalPassModal';
import '../styles/admin.css';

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

export default function ClientVenuePortal() {
  const navigate = useNavigate();
  const currentVenueSlug = getStoredVenueSlug();
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState(null);

  const [activeTab, setActiveTab] = useState('stations'); // 'stations' | 'slots' | 'frontdesk' | 'points' | 'reports'

  // Data states
  const [stations, setStations] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [actionSuccess, setActionSuccess] = useState(null);
  const [actionError, setActionError] = useState(null);

  // Station Form (Create / Edit)
  const [editingStationId, setEditingStationId] = useState(null);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState('ps5');
  const [formRate, setFormRate] = useState(100);
  const [formSpecs, setFormSpecs] = useState('');
  const [formGamesText, setFormGamesText] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [savingStation, setSavingStation] = useState(false);

  // Live Busy Session Modal State
  const [busyModalStation, setBusyModalStation] = useState(null);
  const [busyCustomerName, setBusyCustomerName] = useState('');
  const [busyCustomerPhone, setBusyCustomerPhone] = useState('');
  const [busyCurrentGame, setBusyCurrentGame] = useState('');
  const [busyDuration, setBusyDuration] = useState('1 hour');
  const [savingBusySession, setSavingBusySession] = useState(false);

  // Slot Management State
  const [selectedStation, setSelectedStation] = useState(null);
  const [slotDate, setSlotDate] = useState(new Date().toISOString().split('T')[0]);
  const [stationSlots, setStationSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [blockReason, setBlockReason] = useState('Routine Maintenance');

  // Front Desk Check-in / QR modal
  const [viewPassId, setViewPassId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Points Credit Form
  const [creditEmail, setCreditEmail] = useState('');
  const [creditPointsVal, setCreditPointsVal] = useState(500);
  const [creditType, setCreditType] = useState('ADMIN_CREDIT');
  const [creditReason, setCreditReason] = useState('Cash counter payment');
  const [creditingPoints, setCreditingPoints] = useState(false);

  // Ask Developer State
  const [showDevModal, setShowDevModal] = useState(false);
  const [devMessage, setDevMessage] = useState('');
  const [devSent, setDevSent] = useState(false);

  // Validate authorization for this specific venue
  const isAuthorizedClientAdmin = (email) => {
    if (!email) return false;
    const normalized = email.toLowerCase().trim();
    // Super admin can access any venue portal
    if (SUPER_ADMIN_EMAILS.includes(normalized)) return true;
    const role = getUserRole(normalized);
    if (role.isSuperAdmin) return true;
    if (role.isClientAdmin) {
      if (!role.allowedTenant || role.allowedTenant === currentVenueSlug || role.allowedTenant === 'gamezone' || currentVenueSlug === 'gamezone') {
        return true;
      }
    }
    // Client admin must match this venue's assigned slug
    const assigned = CLIENT_ADMINS[normalized];
    return assigned === currentVenueSlug || assigned === 'gamezone';
  };

  useEffect(() => {
    try {
      const cached = localStorage.getItem('ghs_portal_user');
      if (cached) {
        const parsed = JSON.parse(cached);
        setCurrentUser(parsed);
      }
    } catch {}

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user?.email) {
        setAuthLoading(true);
        const role = await resolveUserRole(user.email);
        if (isAuthorizedClientAdmin(user.email) || role.isSuperAdmin || (role.isClientAdmin && (!role.allowedTenant || role.allowedTenant === currentVenueSlug || role.allowedTenant === 'gamezone' || currentVenueSlug === 'gamezone'))) {
          setCurrentUser(user);
          setAuthError(null);
          localStorage.setItem('ghs_portal_user', JSON.stringify({
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL,
          }));
        } else {
          await signOut(auth);
          localStorage.removeItem('ghs_portal_user');
          setCurrentUser(null);
          setAuthError(
            `Unauthorized: Google account '${user.email}' is not registered as an administrator for ${clientConfig.brandName}.`
          );
        }
      } else {
        localStorage.removeItem('ghs_portal_user');
        setCurrentUser(null);
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, [currentVenueSlug]);

  const loadVenueData = async () => {
    if (!currentUser) return;
    setLoadingData(true);
    setActionError(null);
    try {
      const [stResp, bkResp] = await Promise.all([
        getStations().catch(() => ({ stations: [] })),
        getAllBookings().catch(() => []),
      ]);
      const stList = Array.isArray(stResp?.stations) ? stResp.stations : Array.isArray(stResp) ? stResp : [];
      setStations(stList);
      setBookings(Array.isArray(bkResp) ? bkResp : []);
      if (stList.length > 0 && !selectedStation) {
        setSelectedStation(stList[0]);
      }
    } catch (err) {
      setActionError(err.message || 'Failed to load venue data');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      loadVenueData();
    }
  }, [currentUser]);

  // Google Login Handler
  const handleGoogleLogin = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, adminGoogleProvider);
      const email = result.user?.email || '';
      const role = await resolveUserRole(email);
      if (isAuthorizedClientAdmin(email) || role.isSuperAdmin || (role.isClientAdmin && (!role.allowedTenant || role.allowedTenant === currentVenueSlug || role.allowedTenant === 'gamezone' || currentVenueSlug === 'gamezone'))) {
        setCurrentUser(result.user);
        setAuthError(null);
      } else {
        await signOut(auth);
        setCurrentUser(null);
        setAuthError(
          `Unauthorized: Google account '${email}' is not an admin for ${clientConfig.brandName}.`
        );
      }
    } catch (err) {
      setAuthError(err.message || 'Login failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    localStorage.removeItem('ghs_portal_user');
    setCurrentUser(null);
    navigate('/');
  };

  // Station Form: Save (Create or Update)
  const handleSaveStation = async (e) => {
    e.preventDefault();
    if (!formName.trim()) return;
    setSavingStation(true);
    setActionError(null);
    setActionSuccess(null);

    const availableGames = formGamesText
      ? formGamesText.split(',').map((g) => g.trim()).filter(Boolean)
      : [];

    try {
      if (editingStationId) {
        await updateStation(editingStationId, {
          name: formName.trim(),
          type: formType,
          hourlyRate: Number(formRate),
          specs: formSpecs.trim() || null,
          availableGames,
          isActive: formActive,
        });
        setActionSuccess(`Station '${formName}' updated successfully!`);
      } else {
        await createStation({
          name: formName.trim(),
          type: formType,
          hourlyRate: Number(formRate),
          specs: formSpecs.trim() || null,
          availableGames,
        });
        setActionSuccess(`Station '${formName}' created and added to venue!`);
      }

      // Reset form
      setEditingStationId(null);
      setFormName('');
      setFormType('ps5');
      setFormRate(100);
      setFormSpecs('');
      setFormGamesText('');
      setFormActive(true);

      await loadVenueData();
    } catch (err) {
      setActionError(err.message || 'Failed to save station');
    } finally {
      setSavingStation(false);
    }
  };

  // Station Form: Start Editing
  const startEditStation = (st) => {
    setEditingStationId(st.id);
    setFormName(st.name);
    setFormType(st.type);
    setFormRate(st.hourlyRate);
    setFormSpecs(st.specs || '');
    setFormGamesText(Array.isArray(st.availableGames) ? st.availableGames.join(', ') : '');
    setFormActive(st.isActive);
    window.scrollTo({ top: 300, behavior: 'smooth' });
  };

  // Live Busy Session Handlers (Set Current Game + Player Details when Made Busy)
  const openBusyModal = (st) => {
    setBusyModalStation(st);
    setBusyCustomerName('');
    setBusyCustomerPhone('');
    const defaultGame = st.preferredGame || (Array.isArray(st.availableGames) && st.availableGames.length > 0 ? st.availableGames[0] : '');
    setBusyCurrentGame(defaultGame);
    setBusyDuration('1 hour');
  };

  const handleConfirmMakeBusy = async (e) => {
    e.preventDefault();
    if (!busyModalStation) return;
    setSavingBusySession(true);
    setActionError(null);
    try {
      const gameName = busyCurrentGame.trim() || 'Custom Session';
      const customer = busyCustomerName.trim() || 'Walk-in Guest';
      const startTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      await updateStation(busyModalStation.id, {
        status: 'occupied',
        currentGame: gameName,
        currentCustomer: customer,
        customerPhone: busyCustomerPhone.trim() || undefined,
        sessionStartTime: startTime,
        sessionDuration: busyDuration,
      });

      setActionSuccess(`Station '${busyModalStation.name}' is now OCCUPIED (${gameName} - ${customer})!`);
      setBusyModalStation(null);
      await loadVenueData();
    } catch (err) {
      setActionError(err.message || 'Failed to start session');
    } finally {
      setSavingBusySession(false);
    }
  };

  const handleEndSession = async (st) => {
    if (!window.confirm(`End live session for '${st.name}' and mark it AVAILABLE?`)) return;
    setActionError(null);
    try {
      await updateStation(st.id, {
        status: 'available',
        currentGame: null,
        currentCustomer: null,
        customerPhone: null,
        sessionStartTime: null,
        sessionDuration: null,
      });
      setActionSuccess(`Station '${st.name}' is now marked AVAILABLE!`);
      await loadVenueData();
    } catch (err) {
      setActionError(err.message || 'Failed to end session');
    }
  };

  // Station Form: Delete
  const handleDeleteStation = async (id, name) => {
    if (!window.confirm(`Delete station '${name}'? This cannot be undone.`)) return;
    try {
      await deleteStation(id);
      setActionSuccess(`Deleted station '${name}'`);
      await loadVenueData();
    } catch (err) {
      setActionError(err.message || 'Failed to delete station');
    }
  };

  // Slot Management: Load slots for selected station and date
  const loadSlots = async (stId, dt) => {
    if (!stId) return;
    setSlotsLoading(true);
    try {
      const res = await getStationSlots(stId, dt);
      setStationSlots(res.slots || []);
    } catch (err) {
      console.error(err);
    } finally {
      setSlotsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedStation) {
      loadSlots(selectedStation.id, slotDate);
    }
  }, [selectedStation, slotDate]);

  // Block Slot
  const handleBlockSlot = async (slot) => {
    if (!selectedStation) return;
    try {
      await blockStationSlot(selectedStation.id, {
        date: slotDate,
        slot,
        reason: blockReason || 'Routine Maintenance',
        adminEmail: currentUser?.email || 'admin@gamezone.com',
      });
      await loadSlots(selectedStation.id, slotDate);
      await loadVenueData();
    } catch (err) {
      alert(err.message || 'Failed to block slot');
    }
  };

  // Unblock Slot
  const handleUnblockSlot = async (slot) => {
    if (!selectedStation) return;
    try {
      await unblockStationSlot(selectedStation.id, {
        date: slotDate,
        slot,
      });
      await loadSlots(selectedStation.id, slotDate);
      await loadVenueData();
    } catch (err) {
      alert(err.message || 'Failed to unblock slot');
    }
  };

  // Check In Booking
  const handleCheckIn = async (bookingId) => {
    try {
      await checkInBooking(bookingId);
      setActionSuccess('Customer marked checked in!');
      await loadVenueData();
    } catch (err) {
      setActionError(err.message || 'Failed to check in');
    }
  };

  // Cancel Booking
  const handleCancelBooking = async (bookingId) => {
    if (!window.confirm('Cancel this booking and refund points to customer?')) return;
    try {
      const res = await cancelBooking(bookingId, 'Admin counter cancellation');
      setActionSuccess(res.message || 'Booking cancelled');
      await loadVenueData();
    } catch (err) {
      setActionError(err.message || 'Failed to cancel booking');
    }
  };

  // Issue Points at Counter
  const handleCreditPoints = async (e) => {
    e.preventDefault();
    if (!creditEmail.trim() || Number(creditPointsVal) <= 0) return;
    setCreditingPoints(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await adminCreditPoints({
        email: creditEmail.trim().toLowerCase(),
        points: Number(creditPointsVal),
        type: creditType,
        description: creditReason || 'Counter cash top-up',
        adminEmail: currentUser?.email || 'venue-admin',
      });
      setActionSuccess(`Successfully credited ${creditPointsVal} PTS to ${creditEmail}`);
      setCreditEmail('');
      setCreditPointsVal(500);
    } catch (err) {
      setActionError(err.message || 'Failed to credit points');
    } finally {
      setCreditingPoints(false);
    }
  };

  // If loading auth state
  if (authLoading) {
    return (
      <div className="adm-login-wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 size={36} color="#38bdf8" className="adm-spin" />
      </div>
    );
  }

  // If not logged in as Client Admin, show clean venue login
  if (!currentUser) {
    return (
      <div className="adm-login-wrap">
        <NeonBg />
        <Navbar />
        <div className="login-center">
          <div className="login-card" style={{ maxWidth: 440, border: '1px solid rgba(56,189,248,0.3)', boxShadow: '0 0 60px rgba(56,189,248,0.12)' }}>
            <span className="lc-edge lc-top" />
            <span className="lc-edge lc-right" />
            <span className="lc-edge lc-bottom" />
            <span className="lc-edge lc-left" />

            <div className="login-shield" style={{ background: 'rgba(56,189,248,0.15)', borderColor: 'rgba(56,189,248,0.4)', color: '#38bdf8' }}>
              <ShieldCheck size={36} />
            </div>

            <h1 className="login-title" style={{ color: '#fff', fontSize: '1.4rem' }}>{clientConfig.brandName.toUpperCase()}</h1>
            <p className="login-sub" style={{ color: 'rgba(255,255,255,0.6)', lineHeight: 1.5 }}>
              Staff & Venue Admin Portal. Authenticate with your authorized venue Google account to proceed.
            </p>

            {authError && (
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
                <span>{authError}</span>
              </div>
            )}

            <div className="login-divider" style={{ margin: '20px 0 16px' }}>
              <span>VENUE OWNER AUTH</span>
            </div>

            <button
              onClick={handleGoogleLogin}
              disabled={authBusy}
              className="login-btn"
              style={{
                background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                borderColor: '#38bdf8',
                color: '#fff',
                fontWeight: 700,
              }}
            >
              {authBusy ? <Loader2 size={18} className="adm-spin" /> : <GoogleIcon />}
              <span>{authBusy ? 'Authenticating…' : 'Sign in with Venue Admin Google'}</span>
            </button>

            <div style={{ marginTop: 20, textAlign: 'center' }}>
              <a href="/" style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.75rem', textDecoration: 'none' }}>
                ← Return to Venue Homepage
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Filter bookings by search query
  const filteredBookings = bookings.filter((b) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      b.id.toLowerCase().includes(q) ||
      (b.customerName && b.customerName.toLowerCase().includes(q)) ||
      (b.customerEmail && b.customerEmail.toLowerCase().includes(q)) ||
      (b.slot && b.slot.toLowerCase().includes(q))
    );
  });

  return (
    <div className="adm-wrap">
      <NeonBg />
      <Navbar />

      <main className="adm-main" style={{ position: 'relative', zIndex: 1, maxWidth: 1280, margin: '0 auto', padding: 'clamp(70px, 8vw, 95px) clamp(10px, 2.5vw, 20px) 45px' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: 'clamp(1.1rem, 3.5vw, 1.35rem)', fontWeight: 800, color: '#fff', margin: 0, letterSpacing: '0.02em' }}>
                {clientConfig.brandName.toUpperCase()}
              </h1>
              <span
                style={{
                  background: 'rgba(56,189,248,0.2)',
                  border: '1px solid #38bdf8',
                  color: '#38bdf8',
                  padding: '2px 7px',
                  borderRadius: 99,
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  whiteSpace: 'nowrap',
                  display: 'inline-flex',
                  alignItems: 'center',
                  flexShrink: 0,
                }}
              >
                VENUE ADMIN
              </span>
            </div>
            <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: '0.72rem', marginTop: 3 }}>
              Venue: <strong>{clientConfig.brandName}</strong> • ID: <strong>{currentVenueSlug}</strong>
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={loadVenueData}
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
              Refresh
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
              padding: '8px 12px',
              borderRadius: 8,
              background: 'rgba(34,197,94,0.12)',
              border: '1px solid rgba(34,197,94,0.35)',
              color: '#4ade80',
              fontSize: '0.74rem',
              marginBottom: 14,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <CheckCircle2 size={14} />
            <span>{actionSuccess}</span>
          </div>
        )}

        {actionError && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              background: 'rgba(239,68,68,0.12)',
              border: '1px solid rgba(239,68,68,0.35)',
              color: '#f87171',
              fontSize: '0.74rem',
              marginBottom: 14,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <AlertTriangle size={14} />
            <span>{actionError}</span>
          </div>
        )}

        {/* Tabs */}
        <div className="adm-tabs-row" style={{ display: 'flex', gap: 6, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 8, marginBottom: 18, overflowX: 'auto', whiteSpace: 'nowrap' }}>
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
            <span>Station Setup ({stations.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('slots')}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: 'none',
              background: activeTab === 'slots' ? 'rgba(234,179,8,0.2)' : 'transparent',
              color: activeTab === 'slots' ? '#fbbf24' : 'rgba(255,255,255,0.6)',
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
            <span>Manage Slots</span>
          </button>

          <button
            onClick={() => setActiveTab('frontdesk')}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: 'none',
              background: activeTab === 'frontdesk' ? 'rgba(124,58,237,0.2)' : 'transparent',
              color: activeTab === 'frontdesk' ? '#c084fc' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.74rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <UserCheck size={14} />
            <span>Front Desk ({bookings.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('points')}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: 'none',
              background: activeTab === 'points' ? 'rgba(236,72,153,0.2)' : 'transparent',
              color: activeTab === 'points' ? '#f472b6' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.74rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <Coins size={14} />
            <span>Issue Points / Cash</span>
          </button>

          <button
            onClick={() => setActiveTab('reports')}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: 'none',
              background: activeTab === 'reports' ? 'rgba(34,197,94,0.2)' : 'transparent',
              color: activeTab === 'reports' ? '#4ade80' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.74rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <Download size={14} />
            <span>Reports & CSV</span>
          </button>

          <button
            onClick={() => setActiveTab('customization')}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: 'none',
              background: activeTab === 'customization' ? 'rgba(168,85,247,0.2)' : 'transparent',
              color: activeTab === 'customization' ? '#c084fc' : 'rgba(255,255,255,0.6)',
              fontWeight: 700,
              fontSize: '0.74rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexShrink: 0,
            }}
          >
            <Sparkles size={14} />
            <span>3D Customization</span>
          </button>
        </div>

        {/* ══════════ TAB 1: STATION SETUP & INFORMATION ══════════ */}
        {activeTab === 'stations' && (
          <div>
            {/* Station Input Form */}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2 style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {editingStationId ? <Edit3 size={15} color="#38bdf8" /> : <Plus size={15} color="#38bdf8" />}
                  {editingStationId ? 'Edit Station Information' : 'Add New Gaming Station'}
                </h2>
                {editingStationId && (
                  <button
                    onClick={() => {
                      setEditingStationId(null);
                      setFormName('');
                      setFormType('ps5');
                      setFormRate(100);
                      setFormSpecs('');
                      setFormGamesText('');
                      setFormActive(true);
                    }}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 5,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#fff',
                      fontSize: '0.68rem',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel Editing
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveStation} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, alignItems: 'end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    STATION NAME *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Station Name"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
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
                    STATION TYPE *
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value)}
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
                    <option value="ps5">PS5 Console</option>
                    <option value="pc_gaming">High-End PC Gaming</option>
                    <option value="racing_sim">Motion Racing Simulator</option>
                    <option value="vr_arena">Virtual Reality (VR) Arena</option>
                    <option value="turf">Sports Turf / Box Cricket</option>
                    <option value="snooker">Snooker & Pool Table</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    HOURLY RATE (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={formRate}
                    onChange={(e) => setFormRate(e.target.value)}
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
                    HARDWARE SPECS (TV, GEAR, GRAPHICS)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 4K 144Hz OLED, RTX 4090, Fanatec DD"
                    value={formSpecs}
                    onChange={(e) => setFormSpecs(e.target.value)}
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
                    AVAILABLE / INSTALLED GAMES (COMMA SEPARATED)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. FC 25, GTA V, Tekken 8, F1 24, Spider-Man 2"
                    value={formGamesText}
                    onChange={(e) => setFormGamesText(e.target.value)}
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
                    disabled={savingStation}
                    style={{
                      width: '100%',
                      padding: '7px 14px',
                      borderRadius: 6,
                      border: 'none',
                      background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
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
                    {savingStation ? <Loader2 size={13} className="adm-spin" /> : <Save size={13} />}
                    {editingStationId ? 'Save Changes' : 'Add Station'}
                  </button>
                </div>
              </form>
            </div>

            {/* Stations Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
              {stations.map((st) => (
                <div
                  key={st.id}
                  style={{
                    padding: '14px 16px',
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.03)',
                    border: st.status === 'occupied' ? '1px solid rgba(239,68,68,0.35)' : '1px solid rgba(255,255,255,0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                          {st.name || st.stationName || (typeof st.stationNumber === 'number' ? `Station ${st.stationNumber}` : 'Station')}
                        </h3>
                        <div style={{ fontSize: '0.66rem', color: '#38bdf8', marginTop: 2 }}>
                          {(st.type || 'ps5').toUpperCase()} • ₹{st.hourlyRate}/hr
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                        <span
                          style={{
                            padding: '2px 7px',
                            borderRadius: 5,
                            fontSize: '0.6rem',
                            fontWeight: 700,
                            letterSpacing: '0.5px',
                            background: st.status === 'occupied' ? 'rgba(239,68,68,0.2)' : 'rgba(34,197,94,0.18)',
                            color: st.status === 'occupied' ? '#f87171' : '#4ade80',
                            border: `1px solid ${st.status === 'occupied' ? 'rgba(239,68,68,0.4)' : 'rgba(34,197,94,0.3)'}`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <span style={{ width: 5, height: 5, borderRadius: '50%', background: st.status === 'occupied' ? '#ef4444' : '#22c55e' }} />
                          {st.status === 'occupied' ? 'OCCUPIED' : 'AVAILABLE'}
                        </span>
                        {!st.isActive && (
                          <span style={{ fontSize: '0.6rem', color: '#94a3b8' }}>(Disabled)</span>
                        )}
                      </div>
                    </div>

                    {/* Live Occupied Status Box */}
                    {st.status === 'occupied' ? (
                      <div
                        style={{
                          marginTop: 10,
                          padding: '8px 10px',
                          borderRadius: 6,
                          background: 'rgba(239, 68, 68, 0.08)',
                          border: '1px solid rgba(239, 68, 68, 0.25)',
                        }}
                      >
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#fca5a5' }}>
                          🎮 Now Playing: <span style={{ color: '#fff' }}>{st.currentGame || 'Custom Session'}</span>
                        </div>
                        <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.7)', marginTop: 3, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 3 }}>
                          <span>👤 {st.currentCustomer || 'Walk-in Guest'} {st.customerPhone ? `(${st.customerPhone})` : ''}</span>
                          <span>⏱️ {st.sessionStartTime || 'Active'} {st.sessionDuration ? `(${st.sessionDuration})` : ''}</span>
                        </div>

                        <button
                          onClick={() => handleEndSession(st)}
                          style={{
                            marginTop: 8,
                            width: '100%',
                            padding: '5px 8px',
                            borderRadius: 5,
                            border: '1px solid rgba(239, 68, 68, 0.4)',
                            background: 'rgba(239, 68, 68, 0.2)',
                            color: '#fca5a5',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                          }}
                        >
                          <CheckCircle2 size={12} /> End Session & Free Station
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => openBusyModal(st)}
                        style={{
                          marginTop: 10,
                          width: '100%',
                          padding: '5px 8px',
                          borderRadius: 5,
                          border: '1px solid rgba(34, 197, 94, 0.35)',
                          background: 'rgba(34, 197, 94, 0.12)',
                          color: '#4ade80',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 4,
                        }}
                      >
                        <Gamepad2 size={12} /> Make Busy with Player Details
                      </button>
                    )}

                    {st.specs && (
                      <div style={{ marginTop: 8, fontSize: '0.66rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.4 }}>
                        ⚡ {st.specs}
                      </div>
                    )}

                    {st.availableGames && st.availableGames.length > 0 && (
                      <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                        {st.availableGames.map((g, idx) => (
                          <span
                            key={idx}
                            style={{
                              background: 'rgba(255,255,255,0.06)',
                              padding: '2px 5px',
                              borderRadius: 4,
                              fontSize: '0.62rem',
                              color: '#c4b5fd',
                            }}
                          >
                            🎮 {g}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 10 }}>
                    <button
                      onClick={() => startEditStation(st)}
                      style={{
                        flex: 1,
                        padding: '5px 8px',
                        borderRadius: 5,
                        border: '1px solid rgba(56,189,248,0.3)',
                        background: 'rgba(56,189,248,0.1)',
                        color: '#38bdf8',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 3,
                      }}
                    >
                      <Edit3 size={12} /> Edit
                    </button>
                    <button
                      onClick={() => {
                        setSelectedStation(st);
                        setActiveTab('slots');
                      }}
                      style={{
                        flex: 1,
                        padding: '5px 8px',
                        borderRadius: 5,
                        border: '1px solid rgba(234,179,8,0.3)',
                        background: 'rgba(234,179,8,0.1)',
                        color: '#fbbf24',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 3,
                      }}
                    >
                      <Clock size={12} /> Slots
                    </button>
                    <button
                      onClick={() => handleDeleteStation(st.id, st.name)}
                      style={{
                        padding: '5px 8px',
                        borderRadius: 5,
                        border: '1px solid rgba(239,68,68,0.3)',
                        background: 'rgba(239,68,68,0.1)',
                        color: '#f87171',
                        fontSize: '0.7rem',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════ TAB 2: SLOT AVAILABILITY MANAGEMENT ══════════ */}
        {activeTab === 'slots' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.64rem', color: 'rgba(255,255,255,0.5)', marginBottom: 3 }}>
                    SELECT STATION
                  </label>
                  <select
                    value={selectedStation?.id || ''}
                    onChange={(e) => {
                      const found = stations.find((s) => s.id === e.target.value);
                      if (found) setSelectedStation(found);
                    }}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 6,
                      background: '#151324',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.74rem',
                    }}
                  >
                    {stations.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name || s.stationName || (typeof s.stationNumber === 'number' ? `Station ${s.stationNumber}` : 'Station')} ({(s.type || 'ps5').toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.64rem', color: 'rgba(255,255,255,0.5)', marginBottom: 3 }}>
                    SELECT DATE
                  </label>
                  <input
                    type="date"
                    value={slotDate}
                    onChange={(e) => setSlotDate(e.target.value)}
                    style={{
                      padding: '6px 10px',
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
                    BLOCK REASON (FOR MAINTENANCE/EVENT)
                  </label>
                  <input
                    type="text"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="e.g. Routine Maintenance"
                    style={{
                      padding: '6px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.74rem',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Slots Grid */}
            {slotsLoading ? (
              <div style={{ textAlign: 'center', padding: '40px 0' }}>
                <Loader2 size={28} color="#38bdf8" className="adm-spin" />
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 10 }}>
                {stationSlots.map((s) => (
                  <div
                    key={s.slot}
                    style={{
                      padding: '10px 8px',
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
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#fff' }}>{s.slot}</div>
                    <div
                      style={{
                        fontSize: '0.62rem',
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
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 3,
                        }}
                      >
                        <Lock size={10} /> Block Slot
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
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 3,
                        }}
                      >
                        <Unlock size={10} /> Open Slot
                      </button>
                    )}

                    {s.status === 'booked' && (
                      <div style={{ marginTop: 6, fontSize: '0.64rem', color: 'rgba(255,255,255,0.6)' }}>
                        👤 {s.customerName || 'Customer'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ══════════ TAB 3: FRONT DESK & CHECK-IN ══════════ */}
        {activeTab === 'frontdesk' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.06)', padding: '5px 10px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.12)' }}>
                <Search size={12} color="rgba(255,255,255,0.5)" />
                <input
                  type="text"
                  placeholder="Search customer, ID, slot..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#fff',
                    outline: 'none',
                    fontSize: '0.74rem',
                    width: 200,
                  }}
                />
              </div>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.72rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.5)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <th style={{ padding: '8px 10px' }}>CODE</th>
                    <th style={{ padding: '8px 10px' }}>STATION</th>
                    <th style={{ padding: '8px 10px' }}>DATE & TIME</th>
                    <th style={{ padding: '8px 10px' }}>CUSTOMER</th>
                    <th style={{ padding: '8px 10px' }}>AMOUNT</th>
                    <th style={{ padding: '8px 10px' }}>STATUS</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right' }}>CHECK-IN</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBookings.map((b) => (
                    <tr key={b.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '8px 10px', fontWeight: 600, color: '#38bdf8' }}>
                        GHS-{b.id.slice(0, 6).toUpperCase()}
                      </td>
                      <td style={{ padding: '8px 10px', color: '#fff' }}>
                        {b.station?.name || 'Station'}
                      </td>
                      <td style={{ padding: '8px 10px', color: 'rgba(255,255,255,0.8)' }}>
                        {b.date} • {b.slot}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <div>{b.customerName || 'Walk-In Customer'}</div>
                        <div style={{ fontSize: '0.64rem', color: 'rgba(255,255,255,0.4)' }}>
                          {b.customerEmail || b.customerPhone || '—'}
                        </div>
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: 700, color: '#fbbf24' }}>
                        ₹{Math.round(b.amount / 100)} ({b.paymentMethod})
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <span
                          style={{
                            padding: '2px 7px',
                            borderRadius: 5,
                            fontSize: '0.62rem',
                            fontWeight: 700,
                            background:
                              b.status === 'COMPLETED'
                                ? 'rgba(34,197,94,0.15)'
                                : b.status === 'CONFIRMED'
                                ? 'rgba(56,189,248,0.15)'
                                : 'rgba(234,179,8,0.15)',
                            color:
                              b.status === 'COMPLETED'
                                ? '#4ade80'
                                : b.status === 'CONFIRMED'
                                ? '#38bdf8'
                                : '#fbbf24',
                          }}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 5, justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => setViewPassId(b.id)}
                            title="View QR Entry Pass"
                            style={{
                              padding: '4px 7px',
                              borderRadius: 5,
                              background: 'rgba(255,255,255,0.06)',
                              border: '1px solid rgba(255,255,255,0.1)',
                              color: '#fff',
                              fontSize: '0.68rem',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 3,
                            }}
                          >
                            <QrCode size={11} /> Pass
                          </button>

                          {b.status === 'CONFIRMED' && (
                            <button
                              onClick={() => handleCheckIn(b.id)}
                              style={{
                                padding: '4px 8px',
                                borderRadius: 5,
                                border: 'none',
                                background: '#22c55e',
                                color: '#000',
                                fontWeight: 700,
                                fontSize: '0.68rem',
                                cursor: 'pointer',
                              }}
                            >
                              Check In
                            </button>
                          )}

                          {b.status !== 'CANCELLED' && b.status !== 'COMPLETED' && (
                            <button
                              onClick={() => handleCancelBooking(b.id)}
                              title="Cancel & Refund"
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
                              <XCircle size={11} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredBookings.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ padding: '20px', textAlign: 'center', color: 'rgba(255,255,255,0.4)' }}>
                        No bookings matching criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ══════════ TAB 4: ISSUE POINTS (CASH COUNTER) ══════════ */}
        {activeTab === 'points' && (
          <div style={{ maxWidth: 480 }}>
            <div
              className="adm-card-wrap"
              style={{
                padding: '16px 18px',
                borderRadius: 12,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Coins size={16} color="#fbbf24" />
                Issue Points (Cash / UPI Counter Top-Up)
              </h2>
              <p style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)', marginBottom: 14 }}>
                Credit points to a customer's wallet upon receiving cash or direct counter UPI payment. 1 Point = ₹1.
              </p>

              <form onSubmit={handleCreditPoints} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    CUSTOMER EMAIL ADDRESS *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="customer@example.com"
                    value={creditEmail}
                    onChange={(e) => setCreditEmail(e.target.value)}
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
                    POINTS AMOUNT (1 POINT = ₹1) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={creditPointsVal}
                    onChange={(e) => setCreditPointsVal(e.target.value)}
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
                    CREDIT REASON
                  </label>
                  <input
                    type="text"
                    value={creditReason}
                    onChange={(e) => setCreditReason(e.target.value)}
                    placeholder="e.g. Cash counter payment, tournament prize"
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

                <button
                  type="submit"
                  disabled={creditingPoints}
                  style={{
                    marginTop: 4,
                    padding: '8px 14px',
                    borderRadius: 6,
                    border: 'none',
                    background: 'linear-gradient(135deg, #eab308 0%, #ca8a04 100%)',
                    color: '#000',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  {creditingPoints ? <Loader2 size={13} className="adm-spin" /> : <Coins size={13} />}
                  Credit {creditPointsVal} Points to Wallet
                </button>
              </form>
            </div>
          </div>
        )}

        {/* ══════════ TAB 5: REPORTS & EXPORT ══════════ */}
        {activeTab === 'reports' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                Venue Accounting & Audit Reports
              </h2>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff', margin: '0 0 6px' }}>
                  Bookings Report (CSV)
                </h3>
                <p style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.5)', marginBottom: 12 }}>
                  Export all reservations, station names, customer details, and payment methods.
                </p>
                <button
                  onClick={() => downloadReportCsv('bookings')}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    background: 'rgba(56,189,248,0.15)',
                    border: '1px solid rgba(56,189,248,0.3)',
                    color: '#38bdf8',
                    fontWeight: 700,
                    fontSize: '0.72rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Download size={12} /> Download Bookings CSV
                </button>
              </div>

              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff', margin: '0 0 6px' }}>
                  Points Ledger (CSV)
                </h3>
                <p style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.5)', marginBottom: 12 }}>
                  Export all wallet credit & debit transactions for accounting audits.
                </p>
                <button
                  onClick={() => downloadReportCsv('points')}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    background: 'rgba(234,179,8,0.15)',
                    border: '1px solid rgba(234,179,8,0.3)',
                    color: '#fbbf24',
                    fontWeight: 700,
                    fontSize: '0.72rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Download size={12} /> Download Points CSV
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ══════════ TAB 6: LAYOUT CUSTOMIZATION & 3D MAPS ══════════ */}
        {activeTab === 'customization' && (
          <div>
            <div style={{ marginBottom: 18 }}>
              <h2 style={{ fontSize: '0.98rem', fontWeight: 800, color: '#fff', margin: '0 0 4px' }}>
                Customer Layout Styles & Customization
              </h2>
              <p style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)', margin: 0 }}>
                Choose how customers view and interact with your gaming stations on your website ({clientConfig.brandName}).
              </p>
            </div>

            {/* Layout Style Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 22 }}>
              <div style={{ padding: '12px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(56,189,248,0.3)' }}>
                <div style={{ fontSize: '1.1rem', marginBottom: 6 }}>🔲</div>
                <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff', margin: '0 0 4px' }}>3D Cyber Cards Grid</h3>
                <p style={{ fontSize: '0.66rem', color: 'rgba(255,255,255,0.6)', lineHeight: 1.4, margin: 0 }}>
                  High-energy cards with animated glowing borders, live in-game status, hardware specs badges, and installed games tags.
                </p>
              </div>

              <div style={{ padding: '12px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(168,85,247,0.3)' }}>
                <div style={{ fontSize: '1.1rem', marginBottom: 6 }}>📦</div>
                <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff', margin: '0 0 4px' }}>Arena Pods & Zones</h3>
                <p style={{ fontSize: '0.66rem', color: 'rgba(255,255,255,0.6)', lineHeight: 1.4, margin: 0 }}>
                  Groups your stations by physical zone (e.g., PC Master Race Arena, PS5 VIP Booths, Motion Simulators, VR Cage).
                </p>
              </div>

              <div style={{ padding: '12px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(34,197,94,0.3)' }}>
                <div style={{ fontSize: '1.1rem', marginBottom: 6 }}>📋</div>
                <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff', margin: '0 0 4px' }}>Competitive Table List</h3>
                <p style={{ fontSize: '0.66rem', color: 'rgba(255,255,255,0.6)', lineHeight: 1.4, margin: 0 }}>
                  High-density tabular list designed for competitive esports gamers who want fast filtering and 1-click booking.
                </p>
              </div>

              <div style={{ padding: '12px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(234,179,8,0.3)' }}>
                <div style={{ fontSize: '1.1rem', marginBottom: 6 }}>🗺️</div>
                <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff', margin: '0 0 4px' }}>Interactive Floor Plan</h3>
                <p style={{ fontSize: '0.66rem', color: 'rgba(255,255,255,0.6)', lineHeight: 1.4, margin: 0 }}>
                  Top-down visual station bays with live pulsing green/red indicators reflecting real-time occupancy.
                </p>
              </div>
            </div>

            {/* Ask Developer for Custom Layout Card */}
            <div
              style={{
                padding: '16px 18px',
                borderRadius: 12,
                background: 'linear-gradient(135deg, rgba(124,58,237,0.12) 0%, rgba(2,132,199,0.1) 100%)',
                border: '1px solid rgba(124,58,237,0.3)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 14,
              }}
            >
              <div style={{ maxWidth: 540 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <Sparkles size={15} color="#c084fc" />
                  <h3 style={{ fontSize: '0.92rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                    Need a Bespoke Venue Layout or Interactive 3D Arena Map?
                  </h3>
                </div>
                <p style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.7)', margin: 0, lineHeight: 1.4 }}>
                  Have multiple floors, sponsor logo placements, custom table configurations, or want a custom 3D isometric model of your actual gaming center? Request custom engineering directly from our platform developer.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowDevModal(true)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 8,
                  border: 'none',
                  background: 'linear-gradient(135deg, #7c3aed 0%, #0284c7 100%)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '0.76rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  boxShadow: '0 4px 14px rgba(124,58,237,0.35)',
                }}
              >
                <MessageSquare size={14} />
                Ask Developer for Custom Layout
              </button>
            </div>
          </div>
        )}

        {/* Developer Inquiry Modal */}
        {showDevModal && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.85)',
              backdropFilter: 'blur(6px)',
              zIndex: 10002,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 14,
            }}
          >
            <div
              style={{
                width: 'min(440px, 100%)',
                background: '#0e0b1a',
                border: '1px solid rgba(124,58,237,0.4)',
                borderRadius: 14,
                padding: '16px 18px',
                boxShadow: '0 24px 80px rgba(0,0,0,0.9), 0 0 50px rgba(124,58,237,0.2)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Sparkles size={16} color="#c084fc" />
                  <h3 style={{ fontSize: '0.96rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                    Custom Layout Request
                  </h3>
                </div>
                <button
                  onClick={() => setShowDevModal(false)}
                  style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', fontSize: '1rem', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>

              {devSent ? (
                <div style={{ textAlign: 'center', padding: '20px 0' }}>
                  <CheckCircle2 size={36} color="#22c55e" style={{ margin: '0 auto 10px' }} />
                  <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#fff' }}>Request Dispatched!</div>
                  <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)', marginTop: 4 }}>
                    Platform Developer has received your custom layout inquiry.
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => {
                  e.preventDefault();
                  setDevSent(true);
                  setTimeout(() => {
                    setShowDevModal(false);
                    setDevSent(false);
                    setDevMessage('');
                  }, 2400);
                }}>
                  <p style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.65)', lineHeight: 1.4, marginBottom: 12 }}>
                    Describe your venue layout, floor zoning, preferred 3D camera angles, or sponsor branding specifications.
                  </p>

                  <div style={{ marginBottom: 10 }}>
                    <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                      VENUE & OWNER
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={`${clientConfig.brandName} (${currentUser?.email || 'Owner'})`}
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        borderRadius: 6,
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        color: 'rgba(255,255,255,0.7)',
                        fontSize: '0.75rem',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div style={{ marginBottom: 14 }}>
                    <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                      DESCRIBE YOUR CUSTOM LAYOUT REQUIREMENTS *
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="e.g. We have 10 PCs facing each other in 2 rows, 2 racing rigs at the front, and 4 PS5 VIP couch booths along the back wall..."
                      value={devMessage}
                      onChange={(e) => setDevMessage(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        borderRadius: 6,
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(124,58,237,0.3)',
                        color: '#fff',
                        fontSize: '0.75rem',
                        outline: 'none',
                        resize: 'none',
                        boxSizing: 'border-box',
                        lineHeight: 1.4,
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    style={{
                      width: '100%',
                      padding: '8px 14px',
                      borderRadius: 8,
                      border: 'none',
                      background: 'linear-gradient(135deg, #7c3aed 0%, #0284c7 100%)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <Send size={13} /> Submit Request to Lead Developer
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
        {viewPassId && (
          <DigitalPassModal
            bookingId={viewPassId}
            onClose={() => setViewPassId(null)}
          />
        )}

        {/* Live Make Busy & Player Session Modal */}
        {busyModalStation && (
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: '#fff' }}>
                    🎮 Start Live Session & Make Busy
                  </h3>
                  <div style={{ fontSize: '0.68rem', color: '#38bdf8', marginTop: 3 }}>
                    Station: <strong>{busyModalStation.name}</strong> ({busyModalStation.type.toUpperCase()}) • ₹{busyModalStation.hourlyRate}/hr
                  </div>
                </div>
                <button
                  onClick={() => setBusyModalStation(null)}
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

              <form onSubmit={handleConfirmMakeBusy}>
                <div style={{ marginBottom: 10 }}>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.6)', marginBottom: 4 }}>
                    PLAYER / CUSTOMER NAME (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    placeholder="Player Name (or leave blank for Walk-in)"
                    value={busyCustomerName}
                    onChange={(e) => setBusyCustomerName(e.target.value)}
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
                    PLAYER PHONE (OPTIONAL)
                  </label>
                  <input
                    type="tel"
                    placeholder="+91 98765 00000"
                    value={busyCustomerPhone}
                    onChange={(e) => setBusyCustomerPhone(e.target.value)}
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
                    CURRENT GAME BEING PLAYED *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. EA Sports FC 25, GTA V, Valorant..."
                    value={busyCurrentGame}
                    onChange={(e) => setBusyCurrentGame(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(56,189,248,0.3)',
                      color: '#fff',
                      fontSize: '0.75rem',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                  {Array.isArray(busyModalStation.availableGames) && busyModalStation.availableGames.length > 0 && (
                    <div style={{ marginTop: 6 }}>
                      <span style={{ fontSize: '0.64rem', color: 'rgba(255,255,255,0.5)', display: 'block', marginBottom: 3 }}>
                        Quick-pick from installed games:
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {busyModalStation.availableGames.map((g, idx) => (
                          <button
                            type="button"
                            key={idx}
                            onClick={() => setBusyCurrentGame(g)}
                            style={{
                              background: busyCurrentGame === g ? 'rgba(56,189,248,0.25)' : 'rgba(255,255,255,0.06)',
                              border: `1px solid ${busyCurrentGame === g ? '#38bdf8' : 'rgba(255,255,255,0.12)'}`,
                              color: busyCurrentGame === g ? '#38bdf8' : 'rgba(255,255,255,0.8)',
                              borderRadius: 5,
                              padding: '2px 6px',
                              fontSize: '0.64rem',
                              cursor: 'pointer',
                            }}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.6)', marginBottom: 4 }}>
                    SESSION DURATION
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                    {['30 mins', '1 hour', '2 hours', 'Open'].map((dur) => (
                      <button
                        type="button"
                        key={dur}
                        onClick={() => setBusyDuration(dur)}
                        style={{
                          padding: '5px 4px',
                          borderRadius: 5,
                          border: `1px solid ${busyDuration === dur ? '#7c3aed' : 'rgba(255,255,255,0.12)'}`,
                          background: busyDuration === dur ? 'rgba(124,58,237,0.25)' : 'rgba(255,255,255,0.04)',
                          color: busyDuration === dur ? '#c4b5fd' : 'rgba(255,255,255,0.7)',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {dur}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setBusyModalStation(null)}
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
                    disabled={savingBusySession}
                    style={{
                      flex: 2,
                      padding: '7px',
                      borderRadius: 6,
                      border: 'none',
                      background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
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
                    {savingBusySession ? <Loader2 size={13} className="adm-spin" /> : <Gamepad2 size={13} />}
                    Confirm & Make Busy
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
