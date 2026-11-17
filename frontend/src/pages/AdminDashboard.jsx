import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LogOut, Save, Loader2, ShieldCheck, Gamepad2, Zap, Clock,
  RefreshCw, CheckCircle2, AlertTriangle, Users, Plus,
  Trash2, ChevronDown, ChevronUp, Shield, ShieldOff,
  BookOpen, Pencil, X as XIcon, Coins, Search, Gift, Trophy,
  FileSpreadsheet, Download, TrendingUp, BarChart3,
  Building2, Key, Copy, Check,
  QrCode, CheckSquare, Undo2, Edit3,
} from 'lucide-react';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import useStationData from '../hooks/useStationData';
import { useStations } from '../hooks/useStations';
import { auth, adminGoogleProvider } from '../lib/firebase';
import { listAllUsers, updateUserProfile, setUserRole } from '../hooks/useUsers';
import { useAllBookings } from '../hooks/useBookings';
import {
  adminCreditPoints, getPointsBalance, getPointsHistory,
  getFinancialSummary, downloadReportCsv,
  listTenants, createTenant, updateTenant, rotateTenantKey, deactivateTenant,
  checkInBooking, cancelBooking,
  listAdminUsers, createAdminUser, updateAdminUser, deleteAdminUser,
} from '../lib/api';
import DigitalPassModal from '../components/DigitalPassModal';
import Navbar from '../components/Navbar';
import { getUserRole, registerDynamicAdmin, resolveUserRole, SUPER_ADMIN_EMAILS } from '../config/rolesConfig';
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

const StatCard = ({ label, value, Icon, glow }) => {
  const [n, setN] = useState(0);
  useEffect(() => {
    const target = Number(value) || 0;
    if (target === 0) { setN(0); return; }
    let cur = 0;
    const step = Math.max(1, Math.ceil(target / 22));
    const id = setInterval(() => {
      cur += step;
      if (cur >= target) { setN(target); clearInterval(id); }
      else setN(cur);
    }, 38);
    return () => clearInterval(id);
  }, [value]);
  return (
    <div className="sc" style={{ '--g': glow }}>
      <div className="sc-inner">
        <div className="sc-icon"><Icon size={20} /></div>
        <div>
          <p className="sc-label">{label}</p>
          <p className="sc-val">{n}{label === 'Utilisation' ? '%' : ''}</p>
        </div>
      </div>
      <div className="sc-bar" />
    </div>
  );
};

const SESSION_USER_KEY = 'gz_admin_user';

const LoginPage = ({ onLogin, busy, error }) => (
  <div className="adm-login-wrap">
    <NeonBg />
    <Navbar />
    <div className="login-center">
      <div className="login-card">
        <span className="lc-edge lc-top" />
        <span className="lc-edge lc-right" />
        <span className="lc-edge lc-bottom" />
        <span className="lc-edge lc-left" />
        <div className="login-shield"><ShieldCheck size={34} /></div>
        <h1 className="login-title">ADMIN ACCESS</h1>
        <p className="login-sub">Restricted zone — authenticate to proceed</p>
        {error && (
          <div className="adm-warn" style={{ marginBottom: '1rem' }}>
            <AlertTriangle size={13} /><span>{error}</span>
          </div>
        )}
        <div className="login-divider"><span>GOOGLE AUTH</span></div>
        <button onClick={onLogin} disabled={busy} className="login-btn">
          {busy ? <Loader2 size={18} className="adm-spin" /> : <GoogleIcon />}
          <span>{busy ? 'Authenticating…' : 'Sign in with Google'}</span>
          <div className="login-shine" />
        </button>
        <p className="login-note">Only authorised admins can access this panel</p>
      </div>
    </div>
  </div>
);

const inputStyle = {
  width: '100%', padding: '8px 10px', borderRadius: 7,
  background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
  color: '#e2e8f0', fontSize: '0.83rem', outline: 'none', boxSizing: 'border-box',
};

// ── StationRow ────────────────────────────────────────────────────────────────
const StationRow = ({ station, onUpdate, onDelete }) => {
  const serSlot = (slot) => {
    if (!slot) return '';
    if (typeof slot === 'string') return slot;
    if (slot.start24 && slot.end24) return `${slot.start24}-${slot.end24}`;
    return '';
  };

  const init = () => ({
    name:           station.name          || station.stationName || '',
    type:           station.type          || station.stationType || 'ps5',
    hourlyRate:     station.hourlyRate    || 100,
    specs:          station.specs         || '',
    availableGames: Array.isArray(station.availableGames) ? station.availableGames.join(', ') : (station.availableGames || ''),
    preferredGame:  station.preferredGame || '',
    currentGame:    station.currentGame   || '',
  });

  const [form, setForm]         = useState(init);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving]     = useState(false);
  const [saved,  setSaved]      = useState(false);
  const [err,    setErr]        = useState(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting,   setDeleting]   = useState(false);

  useEffect(() => { setForm(init()); }, [station.id]); // eslint-disable-line

  const onChange = e => setForm(p => ({ ...p, [e.target.name]: e.target.value }));

  const onSave = async () => {
    setSaving(true); setErr(null);
    try {
      await onUpdate(station.id, {
        name:           form.name,
        type:           form.type,
        hourlyRate:     Number(form.hourlyRate) || 100,
        specs:          form.specs,
        availableGames: form.availableGames.split(',').map(s => s.trim()).filter(Boolean),
        preferredGame:  form.preferredGame,
        currentGame:    form.currentGame,
      });
      setSaved(true); setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setErr(e.message || 'Save failed'); setTimeout(() => setErr(null), 6000);
    } finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!confirmDel) { setConfirmDel(true); setTimeout(() => setConfirmDel(false), 3000); return; }
    setDeleting(true);
    try { await onDelete(station.id); }
    finally { setDeleting(false); }
  };

  const occupied      = station.status === 'occupied';
  const typeLabel     = (form.type || station.stationType) === 'racing' || (form.type || '').includes('racing') ? '🏎️' : form.type === 'vr' || (form.type || '').includes('vr') ? '🥽' : form.type === 'turf' ? '⚽' : '🎮';
  const activeSlotStr = serSlot(station.activeSlot);
  const bookedStr     = Array.isArray(station.bookedSlots)
    ? station.bookedSlots.join(', ')
    : (station.bookedSlots || '');

  return (
    <>
      <tr className={`sr ${occupied ? 'sr-occ' : 'sr-avail'}`}>
        <td className="td-id">
          <div className="id-badge">
            <span>{typeLabel} {String(station.stationNumber || station.id || '').padStart(2, '0')}</span>
            <i className={occupied ? 'dot dot-red' : 'dot dot-grn'} />
          </div>
        </td>
        <td className="td-i" style={{ minWidth: 140 }}>
          <input type="text" name="name" value={form.name} onChange={onChange}
            placeholder="Station Name" className="ni" style={{ width: '100%' }} />
        </td>
        <td className="td-i">
          <select name="type" value={form.type} onChange={onChange}
            className="sel" style={{ minWidth: 95 }}>
            <option value="ps5">PS5 Console</option>
            <option value="racing">Racing Sim</option>
            <option value="pc">PC Rig</option>
            <option value="vr">VR Arena</option>
            <option value="turf">Sports Turf</option>
          </select>
        </td>
        <td className="td-i" style={{ width: 80 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            <span style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.4)' }}>₹</span>
            <input type="number" name="hourlyRate" value={form.hourlyRate} onChange={onChange}
              className="ni" style={{ width: 55, textAlign: 'center' }} title="Hourly Rate (₹)" />
          </div>
        </td>
        <td className="td-i">
          <span style={{
            fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: 99,
            background: occupied ? 'rgba(239,68,68,0.12)' : 'rgba(34,197,94,0.12)',
            border: `1px solid ${occupied ? 'rgba(239,68,68,0.35)' : 'rgba(34,197,94,0.35)'}`,
            color: occupied ? '#f87171' : '#4ade80',
          }}>{occupied ? 'OCCUPIED' : 'AVAILABLE'}</span>
        </td>
        <td className="td-i">
          <span style={{ fontSize: '0.78rem', color: activeSlotStr ? '#fbbf24' : 'rgba(255,255,255,0.25)', fontWeight: 600 }}>
            {activeSlotStr || '—'}
          </span>
        </td>
        <td className="td-i td-w">
          <span style={{ fontSize: '0.72rem', color: bookedStr ? '#a78bfa' : 'rgba(255,255,255,0.25)' }}>
            {bookedStr || '—'}
          </span>
        </td>
        <td className="td-i">
          <input type="text" name="currentGame" value={form.currentGame} onChange={onChange}
            placeholder="Live Game (e.g. FC 25)" className="ni" />
        </td>
        <td className="td-i">
          <input type="text" name="preferredGame" value={form.preferredGame} onChange={onChange}
            placeholder="Featured Game" className="ni" />
        </td>
        <td className="td-sv">
          {err && <p style={{ fontSize: '0.65rem', color: '#f87171', marginBottom: 4, maxWidth: 180, wordBreak: 'break-word' }}>⚠ {err}</p>}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button onClick={() => setExpanded(!expanded)}
              title={expanded ? "Hide Details" : "Edit Hardware Specs & Installed Games"}
              style={{
                background: expanded ? 'rgba(56,189,248,0.2)' : 'rgba(255,255,255,0.06)',
                border: `1px solid ${expanded ? 'rgba(56,189,248,0.4)' : 'rgba(255,255,255,0.1)'}`,
                color: expanded ? '#38bdf8' : 'rgba(255,255,255,0.6)',
                borderRadius: 7, padding: '5px 8px', fontSize: '0.7rem', cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 4,
              }}>
              <Pencil size={11} />
              <span>Specs</span>
              {expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>
            <button onClick={onSave} disabled={saving}
              className={`sv-btn ${saved ? 'sv-ok' : err ? 'sv-err' : ''}`}>
              {saving ? <Loader2 size={13} className="adm-spin" />
                : saved  ? <CheckCircle2 size={13} />
                : err    ? <AlertTriangle size={13} />
                : <Save size={13} />}
              <span>{saving ? 'Saving…' : saved ? 'Saved!' : err ? 'Error' : 'Save'}</span>
            </button>
            <button onClick={handleDelete} disabled={deleting}
              title={confirmDel ? 'Click again to confirm' : 'Delete station'}
              style={{
                display: 'flex', alignItems: 'center', gap: 4,
                padding: '5px 10px', borderRadius: 7, fontSize: '0.75rem', fontWeight: 600,
                background: confirmDel ? 'rgba(239,68,68,0.25)' : 'rgba(239,68,68,0.08)',
                border: `1px solid ${confirmDel ? 'rgba(239,68,68,0.6)' : 'rgba(239,68,68,0.2)'}`,
                color: '#f87171', cursor: 'pointer', transition: 'all .15s',
              }}>
              {deleting ? <Loader2 size={12} className="adm-spin" /> : <Trash2 size={12} />}
              {confirmDel ? 'Confirm' : 'Delete'}
            </button>
          </div>
        </td>
      </tr>
      {expanded && (
        <tr style={{ background: 'rgba(56,189,248,0.04)', borderBottom: '1px solid rgba(56,189,248,0.15)' }}>
          <td colSpan={10} style={{ padding: '12px 16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.62rem', color: '#38bdf8', letterSpacing: '0.08em', marginBottom: 4, fontWeight: 700 }}>
                  HARDWARE SPECS & GEAR (DISPLAYED TO CUSTOMERS ON DOMAIN)
                </label>
                <input
                  type="text"
                  name="specs"
                  value={form.specs}
                  onChange={onChange}
                  placeholder="e.g. Sony Bravia 55' 4K 120Hz OLED, Fanatec DD Wheel, DualSense Edge"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.62rem', color: '#a78bfa', letterSpacing: '0.08em', marginBottom: 4, fontWeight: 700 }}>
                  AVAILABLE / INSTALLED GAMES (COMMA-SEPARATED TAGS)
                </label>
                <input
                  type="text"
                  name="availableGames"
                  value={form.availableGames}
                  onChange={onChange}
                  placeholder="e.g. FC 25, Spider-Man 2, GTA V, Tekken 8, God of War"
                  style={inputStyle}
                />
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
};

// ── AddStationForm ────────────────────────────────────────────────────────────
const AddStationForm = ({ onAdd }) => {
  const [open, setOpen]     = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm]     = useState({
    name: '',
    type: 'ps5',
    hourlyRate: 100,
    specs: '',
    availableGames: '',
    preferredGame: '',
    currentGame: '',
  });

  const onChange = e => setForm(p => ({ ...p, [e.target.name]: e.target.value }));

  const handleAdd = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await onAdd({
        ...form,
        hourlyRate: Number(form.hourlyRate) || 100,
        availableGames: form.availableGames ? form.availableGames.split(',').map(s => s.trim()).filter(Boolean) : [],
      });
      setForm({
        name: '',
        type: 'ps5',
        hourlyRate: 100,
        specs: '',
        availableGames: '',
        preferredGame: '',
        currentGame: '',
      });
      setOpen(false);
    } finally { setSaving(false); }
  };

  if (!open) return (
    <button onClick={() => setOpen(true)} style={{
      display: 'flex', alignItems: 'center', gap: 7,
      padding: '8px 16px', borderRadius: 9, marginBottom: 14,
      background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)',
      color: '#4ade80', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer',
    }}><Plus size={14} /> Add Station & Setup</button>
  );

  return (
    <div style={{
      marginBottom: 20, padding: '16px 18px', borderRadius: 14,
      background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.25)',
    }}>
      <p style={{ fontSize: '0.72rem', color: '#4ade80', letterSpacing: '0.1em', marginBottom: 14, fontWeight: 700 }}>
        CONFIGURE NEW STATION FOR YOUR VENUE DOMAIN
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: 12 }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.62rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 5 }}>
            STATION NAME *
          </label>
          <input name="name" value={form.name} onChange={onChange} placeholder="e.g. PS5 Arena #15" style={inputStyle} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.62rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 5 }}>
            STATION CATEGORY / TYPE
          </label>
          <select name="type" value={form.type} onChange={onChange} style={{ ...inputStyle, cursor: 'pointer' }}>
            <option value="ps5">PS5 Console</option>
            <option value="racing">Racing Sim Rig</option>
            <option value="pc">PC Rig</option>
            <option value="vr">VR Free-Roam Arena</option>
            <option value="turf">Sports Turf</option>
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.62rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 5 }}>
            HOURLY RATE (₹) *
          </label>
          <input type="number" name="hourlyRate" value={form.hourlyRate} onChange={onChange} placeholder="100" style={inputStyle} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.62rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 5 }}>
            FEATURED / PREFERRED GAME
          </label>
          <input name="preferredGame" value={form.preferredGame} onChange={onChange} placeholder="e.g. FC 25" style={inputStyle} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.62rem', color: '#38bdf8', letterSpacing: '0.08em', marginBottom: 5, fontWeight: 700 }}>
            HARDWARE SPECS & GEAR (SHOWN ON PUBLIC DOMAIN)
          </label>
          <input name="specs" value={form.specs} onChange={onChange} placeholder="e.g. 55' 4K OLED, DualSense Edge, Turtle Beach Headset" style={inputStyle} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.62rem', color: '#a78bfa', letterSpacing: '0.08em', marginBottom: 5, fontWeight: 700 }}>
            INSTALLED GAMES (COMMA-SEPARATED)
          </label>
          <input name="availableGames" value={form.availableGames} onChange={onChange} placeholder="e.g. FC 25, GTA V, Spider-Man 2, Tekken 8" style={inputStyle} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
        <button onClick={handleAdd} disabled={saving || !form.name.trim()} style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '8px 18px', borderRadius: 8,
          background: 'rgba(34,197,94,0.2)', border: '1px solid rgba(34,197,94,0.45)',
          color: '#4ade80', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer',
        }}>
          {saving ? <Loader2 size={13} className="adm-spin" /> : <Plus size={13} />}
          {saving ? 'Adding Station…' : 'Publish Station to Domain'}
        </button>
        <button onClick={() => setOpen(false)} style={{
          padding: '8px 14px', borderRadius: 8,
          background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
          color: 'rgba(255,255,255,0.4)', fontSize: '0.82rem', cursor: 'pointer',
        }}>Cancel</button>
      </div>
    </div>
  );
};

// ── BookingRow ────────────────────────────────────────────────────────────────
const STATUS_COLORS = {
  confirmed: { color: '#4ade80', bg: 'rgba(34,197,94,0.1)',  border: 'rgba(34,197,94,0.25)'  },
  cancelled: { color: '#f87171', bg: 'rgba(239,68,68,0.1)',  border: 'rgba(239,68,68,0.25)'  },
  pending:   { color: '#fbbf24', bg: 'rgba(245,158,11,0.1)', border: 'rgba(245,158,11,0.25)' },
};

const BookingRow = ({ booking, onUpdate, onDelete }) => {
  const [editing, setEditing]    = useState(false);
  const [form, setForm]          = useState({ status: booking.status, slot: booking.slot, game: booking.game || '' });
  const [saving, setSaving]      = useState(false);
  const [deleting, setDeleting]  = useState(false);
  const [confirmDel, setConfirm] = useState(false);
  const [showPass, setShowPass]  = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);

  const sc = STATUS_COLORS[form.status] ?? STATUS_COLORS.pending;

  const fmtDate = (ts) => {
    if (!ts) return '—';
    try {
      const d = ts.toDate ? ts.toDate() : new Date(ts);
      return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch { return '—'; }
  };

  const handleSave = async () => {
    setSaving(true);
    try { await onUpdate(booking.id, form); setEditing(false); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!confirmDel) { setConfirm(true); setTimeout(() => setConfirm(false), 3000); return; }
    setDeleting(true);
    try { await onDelete(booking.id); }
    finally { setDeleting(false); }
  };

  const handleCheckIn = async () => {
    setCheckingIn(true);
    try {
      await checkInBooking(booking.id);
      setForm(p => ({ ...p, status: 'completed' }));
    } catch (err) {
      alert(`Check-in failed: ${err.message}`);
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCancelRefund = async () => {
    if (!confirm(`Cancel booking and process refund for ${booking.customerName || 'customer'}?`)) return;
    try {
      const res = await cancelBooking(booking.id, 'Cancelled by admin at venue desk');
      setForm(p => ({ ...p, status: 'cancelled' }));
      alert(res.message || 'Booking cancelled and points refunded.');
    } catch (err) {
      alert(`Cancellation failed: ${err.message}`);
    }
  };

  return (
    <>
      <div style={{ borderRadius: 10, marginBottom: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.08em', padding: '2px 8px', borderRadius: 99, background: sc.bg, border: `1px solid ${sc.border}`, color: sc.color, flexShrink: 0 }}>
            {(form.status || 'pending').toUpperCase()}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#e2e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {booking.stationName || booking.station?.name || '—'}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.4)', marginTop: 1 }}>
              {booking.customerName ? `${booking.customerName} · ` : ''}{booking.slot || '—'} · {booking.hours || 1}h · ₹{booking.amount ? (booking.amount > 1000 ? Math.round(booking.amount / 100) : booking.amount) : 100}
            </div>
          </div>
          <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.3)', flexShrink: 0, textAlign: 'right' }}>
            <div style={{ fontFamily: 'monospace', fontSize: '0.65rem', color: '#38bdf8' }}>
              {booking.id ? `GHS-${booking.id.slice(0, 4).toUpperCase()}` : booking.txnId}
            </div>
            <div>{fmtDate(booking.createdAt || booking.bookedAt)}</div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center' }}>
            {/* View QR Pass */}
            <button
              onClick={() => setShowPass(true)}
              title="View Digital Ticket / QR Pass"
              style={{
                padding: '5px 8px',
                borderRadius: 7,
                background: 'rgba(56,189,248,0.1)',
                border: '1px solid rgba(56,189,248,0.25)',
                color: '#38bdf8',
                fontSize: '0.68rem',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
              }}
            >
              <QrCode size={12} /> Pass
            </button>

            {/* Check-In Desk Button */}
            {(form.status === 'confirmed' || form.status === 'HELD') && (
              <button
                onClick={handleCheckIn}
                disabled={checkingIn}
                title="Mark customer arrived & checked in"
                style={{
                  padding: '5px 8px',
                  borderRadius: 7,
                  background: 'rgba(34,197,94,0.12)',
                  border: '1px solid rgba(34,197,94,0.3)',
                  color: '#4ade80',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  cursor: checkingIn ? 'not-allowed' : 'pointer',
                }}
              >
                {checkingIn ? <Loader2 size={11} className="adm-spin" /> : <CheckCircle2 size={12} />} Check In
              </button>
            )}

            {/* Cancel & Refund */}
            {(form.status === 'confirmed' || form.status === 'HELD') && (
              <button
                onClick={handleCancelRefund}
                title="Cancel booking and refund points"
                style={{
                  padding: '5px 8px',
                  borderRadius: 7,
                  background: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.25)',
                  color: '#f87171',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  cursor: 'pointer',
                }}
              >
                <Undo2 size={12} /> Cancel
              </button>
            )}

            <button onClick={() => setEditing(e => !e)} style={{ width: 28, height: 28, borderRadius: 7, background: editing ? 'rgba(124,58,237,0.2)' : 'rgba(255,255,255,0.06)', border: `1px solid ${editing ? 'rgba(124,58,237,0.4)' : 'rgba(255,255,255,0.1)'}`, color: editing ? '#a78bfa' : 'rgba(255,255,255,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              {editing ? <XIcon size={12} /> : <Pencil size={12} />}
            </button>
            <button onClick={handleDelete} disabled={deleting} style={{ width: 28, height: 28, borderRadius: 7, background: confirmDel ? 'rgba(239,68,68,0.25)' : 'rgba(239,68,68,0.08)', border: `1px solid ${confirmDel ? 'rgba(239,68,68,0.6)' : 'rgba(239,68,68,0.2)'}`, color: '#f87171', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all .15s' }}>
              {deleting ? <Loader2 size={12} className="adm-spin" /> : <Trash2 size={12} />}
            </button>
          </div>
        </div>
        {editing && (
          <div style={{ padding: '0 14px 14px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10, marginTop: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.62rem', color: 'rgba(255,255,255,0.35)', letterSpacing: '0.1em', marginBottom: 5 }}>STATUS</label>
                <select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))} style={{ ...inputStyle, cursor: 'pointer' }}>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.62rem', color: 'rgba(255,255,255,0.35)', letterSpacing: '0.1em', marginBottom: 5 }}>SLOT</label>
                <input value={form.slot} onChange={e => setForm(p => ({ ...p, slot: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.62rem', color: 'rgba(255,255,255,0.35)', letterSpacing: '0.1em', marginBottom: 5 }}>GAME</label>
                <input value={form.game} onChange={e => setForm(p => ({ ...p, game: e.target.value }))} style={inputStyle} placeholder="e.g. FC 25" />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button onClick={() => setEditing(false)} style={{ padding: '6px 12px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', fontSize: '0.72rem', cursor: 'pointer' }}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ padding: '6px 14px', borderRadius: 6, background: '#7c3aed', border: 'none', color: '#fff', fontSize: '0.72rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, cursor: saving ? 'not-allowed' : 'pointer' }}>
                {saving ? <Loader2 size={11} className="adm-spin" /> : <Save size={11} />} Save
              </button>
            </div>
          </div>
        )}
      </div>

      {showPass && (
        <DigitalPassModal bookingId={booking.id} onClose={() => setShowPass(false)} />
      )}
    </>
  );
};

// ── UserRow ───────────────────────────────────────────────────────────────────
const UserRow = ({ user, onUpdate, onRoleChange }) => {
  const [expanded, setExpanded] = useState(false);
  const isAdmin = user.role === 'admin';
  const [core, setCore] = useState({ name: user.name || '', email: user.email || '', phone: user.phone || '' });
  const SYSTEM_KEYS  = new Set(['uid', 'name', 'email', 'phone', 'role', 'createdAt', 'hasPhone']);
  const extraInitial = Object.entries(user).filter(([k]) => !SYSTEM_KEYS.has(k)).map(([k, v]) => ({ key: k, value: String(v ?? '') }));
  const [extras, setExtras]      = useState(extraInitial);
  const [saving, setSaving]      = useState(false);
  const [saved,  setSaved]       = useState(false);
  const [roleChanging, setRC]    = useState(false);
  const [newKey, setNewKey]      = useState('');
  const [newVal, setNewVal]      = useState('');
  const [addingField, setAdding] = useState(false);

  useEffect(() => {
    setCore({ name: user.name || '', email: user.email || '', phone: user.phone || '' });
    const fresh = Object.entries(user).filter(([k]) => !SYSTEM_KEYS.has(k)).map(([k, v]) => ({ key: k, value: String(v ?? '') }));
    setExtras(fresh);
  }, [user.uid]); // eslint-disable-line

  const handleSave = async () => {
    setSaving(true);
    try {
      const fields = { ...core };
      extras.forEach(({ key, value }) => { if (key.trim()) fields[key.trim()] = value; });
      await onUpdate(user.uid, fields);
      setSaved(true); setTimeout(() => setSaved(false), 2000);
    } finally { setSaving(false); }
  };

  const handleRoleToggle = async () => {
    setRC(true);
    try { await onRoleChange(user.uid, isAdmin ? 'member' : 'admin'); }
    finally { setRC(false); }
  };

  const addExtra    = () => { const k = newKey.trim(); if (!k) return; setExtras(e => [...e, { key: k, value: newVal }]); setNewKey(''); setNewVal(''); setAdding(false); };
  const removeExtra = (idx) => setExtras(e => e.filter((_, i) => i !== idx));
  const updateExtra = (idx, field, val) => setExtras(e => e.map((item, i) => i === idx ? { ...item, [field]: val } : item));

  return (
    <div style={{ borderRadius: 10, marginBottom: 8, background: 'rgba(255,255,255,0.03)', border: `1px solid ${isAdmin ? 'rgba(168,85,247,0.3)' : 'rgba(255,255,255,0.07)'}`, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', cursor: 'pointer' }} onClick={() => setExpanded(e => !e)}>
        <div style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, background: isAdmin ? 'rgba(168,85,247,0.2)' : 'rgba(255,255,255,0.07)', border: `1.5px solid ${isAdmin ? 'rgba(168,85,247,0.5)' : 'rgba(255,255,255,0.1)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.85rem', fontWeight: 700, color: isAdmin ? '#c084fc' : 'rgba(255,255,255,0.5)', fontFamily: "'Rajdhani','Inter',sans-serif" }}>
          {(user.name || user.email || '?')[0].toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#e2e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.name || '(no name)'}</div>
          <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.35)', marginTop: 1 }}>{user.email}</div>
        </div>
        <span style={{ fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.1em', padding: '2px 8px', borderRadius: 99, background: isAdmin ? 'rgba(168,85,247,0.15)' : 'rgba(255,255,255,0.06)', border: `1px solid ${isAdmin ? 'rgba(168,85,247,0.4)' : 'rgba(255,255,255,0.1)'}`, color: isAdmin ? '#c084fc' : 'rgba(255,255,255,0.4)', flexShrink: 0 }}>{isAdmin ? 'ADMIN' : 'MEMBER'}</span>
        {user.phone && <span style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.3)', flexShrink: 0 }}>{user.phone}</span>}
        {expanded ? <ChevronUp size={14} color="rgba(255,255,255,0.3)" /> : <ChevronDown size={14} color="rgba(255,255,255,0.3)" />}
      </div>
      {expanded && (
        <div style={{ padding: '0 16px 16px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <p style={{ fontSize: '0.6rem', letterSpacing: '0.12em', color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', margin: '14px 0 8px' }}>Core Info</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 10 }}>
            {[['name', 'Name'], ['email', 'Email'], ['phone', 'Phone']].map(([key, label]) => (
              <div key={key}>
                <label style={{ display: 'block', fontSize: '0.62rem', color: 'rgba(255,255,255,0.35)', letterSpacing: '0.1em', marginBottom: 5 }}>{label.toUpperCase()}</label>
                <input type="text" value={core[key]} onChange={e => setCore(p => ({ ...p, [key]: e.target.value }))} style={inputStyle} />
              </div>
            ))}
          </div>
          {(extras.length > 0 || addingField) && (
            <>
              <p style={{ fontSize: '0.6rem', letterSpacing: '0.12em', color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', margin: '14px 0 8px' }}>Extra Info</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {extras.map((item, idx) => (
                  <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, alignItems: 'center' }}>
                    <input placeholder="Field name" value={item.key} onChange={e => updateExtra(idx, 'key', e.target.value)} style={{ ...inputStyle, fontWeight: 600 }} />
                    <input placeholder="Value" value={item.value} onChange={e => updateExtra(idx, 'value', e.target.value)} style={inputStyle} />
                    <button onClick={() => removeExtra(idx)} style={{ width: 30, height: 30, borderRadius: 7, flexShrink: 0, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#f87171', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Trash2 size={13} /></button>
                  </div>
                ))}
                {addingField && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto auto', gap: 8, alignItems: 'center' }}>
                    <input autoFocus placeholder="e.g. address" value={newKey} onChange={e => setNewKey(e.target.value)} onKeyDown={e => e.key === 'Enter' && addExtra()} style={{ ...inputStyle, borderColor: 'rgba(124,58,237,0.4)' }} />
                    <input placeholder="Value" value={newVal} onChange={e => setNewVal(e.target.value)} onKeyDown={e => e.key === 'Enter' && addExtra()} style={inputStyle} />
                    <button onClick={addExtra} style={{ padding: '7px 10px', borderRadius: 7, background: 'rgba(124,58,237,0.2)', border: '1px solid rgba(124,58,237,0.4)', color: '#a78bfa', fontSize: '0.75rem', cursor: 'pointer', whiteSpace: 'nowrap' }}>Add</button>
                    <button onClick={() => { setAdding(false); setNewKey(''); setNewVal(''); }} style={{ width: 30, height: 30, borderRadius: 7, flexShrink: 0, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><AlertTriangle size={12} /></button>
                  </div>
                )}
              </div>
            </>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <button onClick={() => setAdding(true)} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.45)', fontSize: '0.76rem', cursor: 'pointer' }}><Plus size={12} /> Add Field</button>
            <button onClick={handleSave} disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: saved ? 'rgba(34,197,94,0.2)' : 'rgba(124,58,237,0.2)', border: `1px solid ${saved ? 'rgba(34,197,94,0.4)' : 'rgba(124,58,237,0.4)'}`, color: saved ? '#4ade80' : '#a78bfa', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
              {saving ? <Loader2 size={12} className="adm-spin" /> : saved ? <CheckCircle2 size={12} /> : <Save size={12} />}
              {saving ? 'Saving…' : saved ? 'Saved!' : 'Save Changes'}
            </button>
            <button onClick={handleRoleToggle} disabled={roleChanging} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, background: isAdmin ? 'rgba(239,68,68,0.1)' : 'rgba(168,85,247,0.1)', border: `1px solid ${isAdmin ? 'rgba(239,68,68,0.3)' : 'rgba(168,85,247,0.3)'}`, color: isAdmin ? '#f87171' : '#c084fc', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
              {roleChanging ? <Loader2 size={12} className="adm-spin" /> : isAdmin ? <ShieldOff size={12} /> : <Shield size={12} />}
              {isAdmin ? 'Remove Admin' : 'Make Admin'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ── PointsPanel ───────────────────────────────────────────────────────────────
const PointsPanel = ({ adminEmail }) => {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [points, setPoints] = useState('');
  const [type, setType] = useState('ADMIN_CREDIT');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Quick balance check
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // Transactions ledger
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const data = await getPointsHistory();
      setHistory(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn('Failed to load points history:', err.message);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleCredit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !points || Number(points) <= 0) {
      setErrorMsg('Please provide a valid customer email and positive points amount.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await adminCreditPoints({
        email: email.trim(),
        name: name.trim() || undefined,
        phone: phone.trim() || undefined,
        points: Number(points),
        type,
        description: description.trim() || undefined,
        adminEmail: adminEmail || 'admin@gamehubsoft.com',
      });
      setSuccessMsg(`Successfully assigned ${points} points to ${email.trim()}! New balance: ${res.customer.newPointsBalance} PTS`);
      setEmail('');
      setPoints('');
      setDescription('');
      setName('');
      setPhone('');
      loadHistory();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to credit points');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e) => {
    e?.preventDefault();
    if (!lookupEmail.trim()) return;
    setLookupLoading(true);
    try {
      const res = await getPointsBalance(lookupEmail.trim());
      setLookupResult(res);
    } catch (err) {
      setLookupResult({ error: err.message || 'Failed to find customer' });
    } finally {
      setLookupLoading(false);
    }
  };

  const TYPE_LABELS = {
    ADMIN_CREDIT: { label: 'Payment Received (Cash/UPI)', color: '#22c55e' },
    LOYALTY_REWARD: { label: 'Loyalty / Cashback', color: '#fbbf24' },
    TOURNAMENT_PRIZE: { label: 'Tournament Winner Prize', color: '#a78bfa' },
    REFUND: { label: 'Booking Refund', color: '#38bdf8' },
    GIFT: { label: 'Gift / Promotional Voucher', color: '#f472b6' },
    BOOKING_PAYMENT: { label: 'Booking Spent', color: '#ef4444' },
  };

  return (
    <div style={{ animation: 'upi-slide 0.2s ease both' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20, marginBottom: 24 }}>
        {/* Card 1: Assign Points Form */}
        <div style={{
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(234,179,8,0.25)',
          borderRadius: 14,
          padding: 20,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <div style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(234,179,8,0.15)', border: '1px solid rgba(234,179,8,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Coins size={18} color="#eab308" />
            </div>
            <div>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff', margin: 0 }}>Assign Points to Customer</h3>
              <p style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.4)', margin: 0 }}>Credit points for cash, UPI, loyalty, or tournament prizes</p>
            </div>
          </div>

          {successMsg && (
            <div style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.3)', color: '#4ade80', fontSize: '0.75rem', marginBottom: 14 }}>
              {successMsg}
            </div>
          )}

          {errorMsg && (
            <div style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontSize: '0.75rem', marginBottom: 14 }}>
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleCredit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                CUSTOMER EMAIL *
              </label>
              <input
                type="email"
                required
                placeholder="customer@gmail.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                  POINTS TO CREDIT * (1 PTS = ₹1)
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="500"
                  value={points}
                  onChange={e => setPoints(e.target.value)}
                  style={{ ...inputStyle, fontWeight: 700, color: '#fbbf24' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                  REASON / CATEGORY *
                </label>
                <select
                  value={type}
                  onChange={e => setType(e.target.value)}
                  style={{ ...inputStyle, cursor: 'pointer' }}
                >
                  <option value="ADMIN_CREDIT">Cash/UPI Payment Received</option>
                  <option value="LOYALTY_REWARD">Loyalty / Cash-Back Reward</option>
                  <option value="TOURNAMENT_PRIZE">Tournament Winner Prize</option>
                  <option value="REFUND">Refund for Cancellation</option>
                  <option value="GIFT">Gift / Promotional Card</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                  CUSTOMER NAME (OPTIONAL)
                </label>
                <input
                  type="text"
                  placeholder="Player Name"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                  PHONE (OPTIONAL)
                </label>
                <input
                  type="text"
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                INTERNAL NOTE / REFERENCE
              </label>
              <input
                type="text"
                placeholder="e.g. Received ₹500 via GPay on counter"
                value={description}
                onChange={e => setDescription(e.target.value)}
                style={inputStyle}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{
                marginTop: 6,
                padding: '10px 16px',
                borderRadius: 8,
                border: 'none',
                background: 'linear-gradient(135deg, #eab308 0%, #ca8a04 100%)',
                color: '#000',
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: submitting ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              {submitting ? <Loader2 size={14} className="adm-spin" /> : <Coins size={14} />}
              {submitting ? 'Assigning Points...' : 'Assign Points to Wallet'}
            </button>
          </form>
        </div>

        {/* Card 2: Quick Balance Lookup */}
        <div style={{
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 14,
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <div style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(124,58,237,0.15)', border: '1px solid rgba(124,58,237,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Search size={18} color="#a78bfa" />
            </div>
            <div>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff', margin: 0 }}>Check Customer Balance</h3>
              <p style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.4)', margin: 0 }}>Look up points for any email</p>
            </div>
          </div>

          <form onSubmit={handleLookup} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <input
              type="email"
              placeholder="player@gmail.com"
              value={lookupEmail}
              onChange={e => setLookupEmail(e.target.value)}
              style={{ ...inputStyle, flex: 1 }}
            />
            <button
              type="submit"
              disabled={lookupLoading}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: 'none',
                background: 'rgba(124,58,237,0.25)',
                color: '#c4b5fd',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {lookupLoading ? 'Checking...' : 'Check'}
            </button>
          </form>

          {lookupResult && (
            <div style={{
              flex: 1,
              padding: 16,
              borderRadius: 10,
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.06)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'center',
              textAlign: 'center',
            }}>
              {lookupResult.error ? (
                <div style={{ color: '#f87171', fontSize: '0.8rem' }}>{lookupResult.error}</div>
              ) : (
                <>
                  <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em' }}>
                    {lookupResult.email}
                  </div>
                  <div style={{
                    fontFamily: "'Rajdhani','Inter',sans-serif",
                    fontSize: '2.2rem',
                    fontWeight: 800,
                    color: '#fbbf24',
                    margin: '6px 0',
                  }}>
                    {lookupResult.pointsBalance ?? 0} <span style={{ fontSize: '1rem', color: 'rgba(255,255,255,0.5)' }}>PTS</span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.6)' }}>
                    Worth ₹{(lookupResult.pointsBalance ?? 0).toLocaleString('en-IN')} in Station Playtime
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Points Ledger Audit Table */}
      <div style={{
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 14,
        padding: 20,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff', margin: 0 }}>Recent Points Transactions (Audit Ledger)</h3>
          <button
            onClick={loadHistory}
            style={{
              background: 'none',
              border: 'none',
              color: 'rgba(255,255,255,0.4)',
              fontSize: '0.72rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <RefreshCw size={12} className={historyLoading ? 'adm-spin' : ''} /> Refresh Ledger
          </button>
        </div>

        {historyLoading ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'rgba(255,255,255,0.4)', fontSize: '0.8rem' }}>
            <Loader2 size={18} className="adm-spin" style={{ margin: '0 auto 8px' }} />
            Loading transaction ledger...
          </div>
        ) : history.length === 0 ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: '0.8rem' }}>
            No points transactions recorded yet.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', textAlign: 'left', color: 'rgba(255,255,255,0.4)', fontSize: '0.68rem', letterSpacing: '0.06em' }}>
                  <th style={{ padding: '8px 10px' }}>DATE</th>
                  <th style={{ padding: '8px 10px' }}>CUSTOMER</th>
                  <th style={{ padding: '8px 10px' }}>POINTS</th>
                  <th style={{ padding: '8px 10px' }}>TYPE</th>
                  <th style={{ padding: '8px 10px' }}>DESCRIPTION</th>
                  <th style={{ padding: '8px 10px' }}>ADMIN</th>
                </tr>
              </thead>
              <tbody>
                {history.map((tx) => {
                  const isCredit = tx.amount > 0;
                  const typeMeta = TYPE_LABELS[tx.type] || { label: tx.type, color: '#a78bfa' };
                  return (
                    <tr key={tx.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '10px 10px', color: 'rgba(255,255,255,0.5)' }}>
                        {new Date(tx.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td style={{ padding: '10px 10px', fontWeight: 600, color: '#e2e8f0' }}>
                        {tx.customer?.email || '—'}
                      </td>
                      <td style={{ padding: '10px 10px', fontWeight: 700, color: isCredit ? '#4ade80' : '#f87171' }}>
                        {isCredit ? `+${tx.amount}` : tx.amount} PTS
                      </td>
                      <td style={{ padding: '10px 10px' }}>
                        <span style={{
                          padding: '2px 8px',
                          borderRadius: 99,
                          fontSize: '0.65rem',
                          fontWeight: 600,
                          background: `${typeMeta.color}20`,
                          border: `1px solid ${typeMeta.color}40`,
                          color: typeMeta.color,
                        }}>
                          {typeMeta.label}
                        </span>
                      </td>
                      <td style={{ padding: '10px 10px', color: 'rgba(255,255,255,0.6)' }}>
                        {tx.description || '—'}
                      </td>
                      <td style={{ padding: '10px 10px', color: 'rgba(255,255,255,0.35)', fontSize: '0.72rem' }}>
                        {tx.adminEmail || 'System'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

// ── ReportsPanel ─────────────────────────────────────────────────────────────
const ReportsPanel = () => {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [dlBookings, setDlBookings] = useState(false);
  const [dlPoints, setDlPoints] = useState(false);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getFinancialSummary();
      setSummary(data);
    } catch (err) {
      console.warn('[ReportsPanel] Failed to load financial summary:', err.message);
      setError(err.message || 'Failed to load report summary');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const handleExportBookings = async () => {
    try {
      setDlBookings(true);
      await downloadReportCsv('bookings');
    } catch (err) {
      alert(`Export failed: ${err.message}`);
    } finally {
      setDlBookings(false);
    }
  };

  const handleExportPoints = async () => {
    try {
      setDlPoints(true);
      await downloadReportCsv('points');
    } catch (err) {
      alert(`Export failed: ${err.message}`);
    } finally {
      setDlPoints(false);
    }
  };

  const metrics = summary?.metrics ?? {
    totalBookings: 0,
    todayBookingsCount: 0,
    totalOnlineRevenueINR: 0,
    totalCounterCashINR: 0,
    totalPointsRedeemed: 0,
    activeStationsCount: 0,
  };

  const totalGrossTurnover = (metrics.totalOnlineRevenueINR || 0) + (metrics.totalCounterCashINR || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header & Quick Action Export Bar */}
      <div style={{
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.07)',
        borderRadius: 14,
        padding: '18px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 14,
      }}>
        <div>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileSpreadsheet size={18} color="#a855f7" /> Financial Reports & Accounting
          </h2>
          <p style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.4)', margin: '4px 0 0 0' }}>
            Consolidated revenue, Razorpay gateway settlements, counter cash top-ups, and points redemption ledger.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            onClick={fetchReports}
            disabled={loading}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.7)',
              fontSize: '0.75rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={13} className={loading ? 'adm-spin' : ''} />
            Refresh
          </button>

          <button
            onClick={handleExportBookings}
            disabled={dlBookings}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: '1px solid rgba(168,85,247,0.4)',
              background: 'rgba(168,85,247,0.15)',
              color: '#c084fc',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: dlBookings ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {dlBookings ? <Loader2 size={13} className="adm-spin" /> : <Download size={13} />}
            Bookings CSV
          </button>

          <button
            onClick={handleExportPoints}
            disabled={dlPoints}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: '1px solid rgba(234,179,8,0.4)',
              background: 'rgba(234,179,8,0.15)',
              color: '#facc15',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: dlPoints ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {dlPoints ? <Loader2 size={13} className="adm-spin" /> : <Download size={13} />}
            Points Ledger CSV
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontSize: '0.8rem' }}>
          {error}
        </div>
      )}

      {/* KPI Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
        {/* Total Turnover */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(34,197,94,0.08) 0%, rgba(34,197,94,0.02) 100%)',
          border: '1px solid rgba(34,197,94,0.25)',
          borderRadius: 14,
          padding: '20px 22px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: '0.68rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', fontWeight: 600 }}>
              TOTAL GROSS TURNOVER
            </span>
            <TrendingUp size={16} color="#4ade80" />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#4ade80' }}>
            ₹{totalGrossTurnover.toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
            Online Razorpay + Counter Cash Top-ups
          </div>
        </div>

        {/* Razorpay Online Collections */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(59,130,246,0.08) 0%, rgba(59,130,246,0.02) 100%)',
          border: '1px solid rgba(59,130,246,0.25)',
          borderRadius: 14,
          padding: '20px 22px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: '0.68rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', fontWeight: 600 }}>
              RAZORPAY ONLINE REVENUE
            </span>
            <span style={{ fontSize: '0.9rem' }}>💳</span>
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#60a5fa' }}>
            ₹{(metrics.totalOnlineRevenueINR || 0).toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
            Direct UPI, NetBanking & Cards
          </div>
        </div>

        {/* Counter Cash Points Sold */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(234,179,8,0.08) 0%, rgba(234,179,8,0.02) 100%)',
          border: '1px solid rgba(234,179,8,0.25)',
          borderRadius: 14,
          padding: '20px 22px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: '0.68rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', fontWeight: 600 }}>
              COUNTER CASH / TOP-UPS
            </span>
            <Coins size={16} color="#facc15" />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#facc15' }}>
            ₹{(metrics.totalCounterCashINR || 0).toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
            Admin counter credits (1 PTS = ₹1)
          </div>
        </div>

        {/* Points Redeemed */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(168,85,247,0.08) 0%, rgba(168,85,247,0.02) 100%)',
          border: '1px solid rgba(168,85,247,0.25)',
          borderRadius: 14,
          padding: '20px 22px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: '0.68rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', fontWeight: 600 }}>
              POINTS REDEEMED IN VENUE
            </span>
            <span style={{ fontSize: '0.9rem' }}>🎮</span>
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#c084fc' }}>
            {(metrics.totalPointsRedeemed || 0).toLocaleString('en-IN')} <span style={{ fontSize: '0.95rem', fontWeight: 600 }}>PTS</span>
          </div>
          <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
            Burned on station bookings with OTP
          </div>
        </div>
      </div>

      {/* Accounting Breakdown Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        {/* Booking Volume Breakdown */}
        <div style={{
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.06)',
          borderRadius: 14,
          padding: 22,
        }}>
          <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff', margin: '0 0 14px 0' }}>
            Bookings Volume Breakdown
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.6)' }}>Total Confirmed Bookings</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff' }}>{metrics.totalBookings || 0}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.6)' }}>Today's Bookings Count</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#38bdf8' }}>{metrics.todayBookingsCount || 0}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.6)' }}>Active Revenue Stations</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#4ade80' }}>{metrics.activeStationsCount || 0} Stations</span>
            </div>
          </div>
        </div>

        {/* Loyalty Wallet Economics */}
        <div style={{
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.06)',
          borderRadius: 14,
          padding: 22,
        }}>
          <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff', margin: '0 0 14px 0' }}>
            Loyalty Wallet Float & Liabilities
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.6)' }}>Points Issued (Counter/Rewards)</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#facc15' }}>{(metrics.totalCounterCashINR || 0).toLocaleString('en-IN')} PTS</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.6)' }}>Points Redeemed on Bookings</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#c084fc' }}>{(metrics.totalPointsRedeemed || 0).toLocaleString('en-IN')} PTS</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.6)' }}>Unspent Customer Float</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#4ade80' }}>
                {Math.max(0, (metrics.totalCounterCashINR || 0) - (metrics.totalPointsRedeemed || 0)).toLocaleString('en-IN')} PTS (₹)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ── AdminsPanel (Super Admin can Make Admins & Assign Venues) ─────────────────
const AdminsPanel = () => {
  const [admins, setAdmins] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // New Admin Modal Form
  const [showAddModal, setShowAddModal] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('client_admin');
  const [newTenantSlug, setNewTenantSlug] = useState('');
  const [customTenantSlug, setCustomTenantSlug] = useState('');
  const [creating, setCreating] = useState(false);
  const [successMsg, setSuccessMsg] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [adminList, tenantList] = await Promise.all([
        listAdminUsers(),
        listTenants(),
      ]);
      setAdmins(Array.isArray(adminList) ? adminList : []);
      setTenants(Array.isArray(tenantList) ? tenantList : []);
      if (Array.isArray(tenantList) && tenantList.length > 0 && !newTenantSlug) {
        setNewTenantSlug(tenantList[0].slug);
      }
    } catch (err) {
      console.warn('[AdminsPanel] Failed to list admins:', err.message);
      setError(err.message || 'Failed to load admins');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCreateAdmin = async (e) => {
    e.preventDefault();
    if (!newEmail.trim()) return;

    let assignedSlug = undefined;
    if (newRole === 'client_admin') {
      assignedSlug = (newTenantSlug === '__custom__' || !newTenantSlug ? customTenantSlug : newTenantSlug).trim().toLowerCase();
      if (!assignedSlug) {
        alert('Please specify an assigned venue slug for this venue owner.');
        return;
      }
    }

    setCreating(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await createAdminUser({
        email: newEmail.trim().toLowerCase(),
        name: newName.trim() || undefined,
        role: newRole,
        tenantSlug: assignedSlug,
      });

      registerDynamicAdmin(newEmail.trim().toLowerCase(), newRole, assignedSlug, newName.trim());
      setSuccessMsg(`Successfully granted ${newRole === 'super_admin' ? 'Super Admin' : `Venue Owner (${assignedSlug})`} to ${newEmail.trim()}!`);
      setNewEmail('');
      setNewName('');
      setCustomTenantSlug('');
      setShowAddModal(false);
      await fetchData();
    } catch (err) {
      alert(`Failed to grant admin: ${err.message}`);
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id, email) => {
    if (!confirm(`Are you sure you want to revoke admin permissions for ${email}?`)) return;
    try {
      await deleteAdminUser(id);
      await fetchData();
    } catch (err) {
      alert(`Revocation failed: ${err.message}`);
    }
  };

  // Admin Edit Modal Form
  const [editingAdmin, setEditingAdmin] = useState(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState('client_admin');
  const [editTenantSlug, setEditTenantSlug] = useState('');
  const [editCustomSlug, setEditCustomSlug] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const handleStartEditAdmin = (admin) => {
    setEditingAdmin(admin);
    setEditName(admin.name || '');
    setEditRole(admin.role || 'client_admin');
    const slug = admin.tenantSlug || admin.tenant?.slug || '';
    setEditTenantSlug(slug);
    setEditCustomSlug(slug);
  };

  const handleSaveEditAdmin = async (e) => {
    e.preventDefault();
    if (!editingAdmin) return;
    setSavingEdit(true);
    try {
      let finalSlug = undefined;
      if (editRole === 'client_admin') {
        finalSlug = (editTenantSlug === '__custom__' || !editTenantSlug ? editCustomSlug : editTenantSlug).trim().toLowerCase();
        if (!finalSlug) {
          alert('Please specify an assigned venue slug for this venue owner.');
          setSavingEdit(false);
          return;
        }
      }
      await updateAdminUser(editingAdmin.id || editingAdmin.email, {
        name: editName.trim() || undefined,
        role: editRole,
        tenantSlug: finalSlug,
      });
      registerDynamicAdmin(editingAdmin.email, editRole, finalSlug, editName.trim());
      setSuccessMsg(`Successfully updated permissions for ${editingAdmin.email}!`);
      setEditingAdmin(null);
      await fetchData();
    } catch (err) {
      alert(`Update failed: ${err.message}`);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header bar */}
      <div style={{
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.07)',
        borderRadius: 14,
        padding: '18px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 14,
      }}>
        <div>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={18} color="#ec4899" /> Admin Roles & Client Venue Ownership
          </h2>
          <p style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.4)', margin: '4px 0 0 0' }}>
            Allow Platform Super Admin to grant admin rights and link client admins to their respective gamezone domains.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={fetchData}
            disabled={loading}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.7)',
              fontSize: '0.75rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={12} className={loading ? 'adm-spin' : ''} /> Refresh
          </button>

          <button
            onClick={() => setShowAddModal(!showAddModal)}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: 'linear-gradient(135deg, #db2777 0%, #be185d 100%)',
              color: '#fff',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Plus size={14} /> Make New Admin / Assign Venue
          </button>
        </div>
      </div>

      {successMsg && (
        <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.3)', color: '#4ade80', fontSize: '0.78rem' }}>
          {successMsg}
        </div>
      )}

      {/* Make Admin Modal */}
      {showAddModal && (
        <div style={{
          background: 'rgba(236,72,153,0.05)',
          border: '1px solid rgba(236,72,153,0.3)',
          borderRadius: 14,
          padding: 22,
          animation: 'upi-slide 0.2s ease both',
        }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff', margin: '0 0 16px 0' }}>
            Grant Admin Role & Assign Client Venue
          </h3>

          <form onSubmit={handleCreateAdmin} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                TARGET USER EMAIL *
              </label>
              <input
                type="email"
                required
                placeholder="admin@example.com"
                value={newEmail}
                onChange={e => setNewEmail(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                FULL NAME
              </label>
              <input
                type="text"
                placeholder="Full Name"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                ADMIN ROLE *
              </label>
              <select
                value={newRole}
                onChange={e => setNewRole(e.target.value)}
                style={{ ...inputStyle, cursor: 'pointer' }}
              >
                <option value="client_admin">🏢 Venue Owner / Client Admin</option>
                <option value="super_admin">👑 Platform Super Admin</option>
              </select>
            </div>

            {newRole === 'client_admin' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.65rem', color: '#38bdf8', letterSpacing: '0.08em', marginBottom: 4, fontWeight: 700 }}>
                  ASSIGNED VENUE *
                </label>
                {tenants.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <select
                      value={newTenantSlug}
                      onChange={e => setNewTenantSlug(e.target.value)}
                      style={{ ...inputStyle, cursor: 'pointer' }}
                    >
                      <option value="">-- Select Created Venue --</option>
                      {tenants.map(t => (
                        <option key={t.id || t.slug} value={t.slug}>
                          {t.name} ({t.slug}) {t.customDomain ? `· ${t.customDomain}` : ''}
                        </option>
                      ))}
                      <option value="__custom__">+ Enter Custom Venue Slug...</option>
                    </select>
                    {newTenantSlug === '__custom__' && (
                      <input
                        type="text"
                        placeholder="Type venue slug (e.g. arena-1)"
                        value={customTenantSlug}
                        onChange={e => setCustomTenantSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''))}
                        style={{ ...inputStyle, border: '1px solid #7c3aed' }}
                      />
                    )}
                  </div>
                ) : (
                  <div>
                    <input
                      type="text"
                      placeholder="Type venue slug (e.g. arena-1)"
                      value={customTenantSlug}
                      onChange={e => {
                        setCustomTenantSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''));
                        setNewTenantSlug('__custom__');
                      }}
                      style={inputStyle}
                    />
                    <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.4)', marginTop: 4 }}>
                      No venues onboarded yet. Type any venue slug here, or onboard in the "Venues" tab.
                    </div>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
              <button
                type="submit"
                disabled={creating}
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  borderRadius: 8,
                  border: 'none',
                  background: 'linear-gradient(135deg, #db2777 0%, #be185d 100%)',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: creating ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                {creating ? <Loader2 size={14} className="adm-spin" /> : <ShieldCheck size={14} />}
                {creating ? 'Saving...' : 'Grant Admin Privileges'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admins Table */}
      <div style={{
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 14,
        padding: 20,
      }}>
        <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff', margin: '0 0 14px 0' }}>
          Registered Platform & Venue Admins ({admins.length})
        </h3>

        {loading ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'rgba(255,255,255,0.4)', fontSize: '0.8rem' }}>
            <Loader2 size={18} className="adm-spin" style={{ margin: '0 auto 8px' }} />
            Loading registered admins...
          </div>
        ) : admins.length === 0 ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: '0.8rem' }}>
            No admin users found in database. Click '+ Make New Admin' above to grant privileges.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', textAlign: 'left', color: 'rgba(255,255,255,0.4)' }}>
                  <th style={{ padding: '8px 10px' }}>ADMIN USER</th>
                  <th style={{ padding: '8px 10px' }}>ROLE</th>
                  <th style={{ padding: '8px 10px' }}>ASSIGNED VENUE</th>
                  <th style={{ padding: '8px 10px' }}>LINKED DOMAIN</th>
                  <th style={{ padding: '8px 10px' }}>STATUS</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {admins.map(a => (
                  <tr key={a.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                    <td style={{ padding: '12px 10px' }}>
                      <div style={{ fontWeight: 600, color: '#fff' }}>{a.name || a.email.split('@')[0]}</div>
                      <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.4)' }}>{a.email}</div>
                    </td>
                    <td style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: 99,
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        display: 'inline-flex',
                        alignItems: 'center',
                        flexShrink: 0,
                        background: a.role === 'super_admin' ? 'rgba(236,72,153,0.15)' : 'rgba(56,189,248,0.15)',
                        border: `1px solid ${a.role === 'super_admin' ? 'rgba(236,72,153,0.35)' : 'rgba(56,189,248,0.35)'}`,
                        color: a.role === 'super_admin' ? '#f472b6' : '#38bdf8',
                      }}>
                        {a.role === 'super_admin' ? '👑 SUPER ADMIN' : '🏢 VENUE OWNER'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      {a.role === 'super_admin' ? (
                        <span style={{ color: 'rgba(255,255,255,0.5)', fontStyle: 'italic' }}>All Venues (Master)</span>
                      ) : (
                        <code style={{ background: 'rgba(56,189,248,0.1)', color: '#38bdf8', padding: '2px 6px', borderRadius: 4, fontSize: '0.72rem' }}>
                          {a.tenant?.name || a.tenantSlug || a.tenant?.slug || 'Unassigned'}
                        </code>
                      )}
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      {a.tenant?.customDomain ? (
                        <a
                          href={`https://${a.tenant.customDomain}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: '#38bdf8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <span>{a.tenant.customDomain}</span>
                        </a>
                      ) : (
                        <span style={{ color: 'rgba(255,255,255,0.3)' }}>/?tenant={a.tenantSlug || a.tenant?.slug || 'gamezone'}</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: 99,
                        fontSize: '0.65rem',
                        fontWeight: 600,
                        background: a.isActive ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                        border: `1px solid ${a.isActive ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
                        color: a.isActive ? '#4ade80' : '#f87171',
                      }}>
                        {a.isActive ? 'ACTIVE' : 'REVOKED'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 10px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button
                          onClick={() => handleStartEditAdmin(a)}
                          style={{
                            background: 'rgba(56,189,248,0.1)',
                            border: '1px solid rgba(56,189,248,0.25)',
                            color: '#38bdf8',
                            borderRadius: 6,
                            padding: '4px 8px',
                            fontSize: '0.68rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Edit3 size={11} /> Edit
                        </button>
                        {!SUPER_ADMIN_EMAILS.includes(a.email) && a.role !== 'super_admin' && (
                          <button
                            onClick={() => handleRevoke(a.id, a.email)}
                            style={{
                              background: 'rgba(239,68,68,0.1)',
                              border: '1px solid rgba(239,68,68,0.25)',
                              color: '#f87171',
                              borderRadius: 6,
                              padding: '4px 8px',
                              fontSize: '0.68rem',
                              cursor: 'pointer',
                            }}
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Admin Modal */}
      {editingAdmin && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.85)',
          backdropFilter: 'blur(8px)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
        }}>
          <div style={{
            width: 'min(500px, 100%)',
            background: '#0d0d14',
            border: '1px solid rgba(56,189,248,0.3)',
            borderRadius: 18,
            padding: '24px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.9), 0 0 40px rgba(56,189,248,0.15)',
          }}>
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
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Full Name"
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
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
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

              {editRole === 'client_admin' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>
                    ASSIGNED VENUE
                  </label>
                  <select
                    value={editTenantSlug}
                    onChange={(e) => setEditTenantSlug(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: '#13131f',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      boxSizing: 'border-box',
                      marginBottom: editTenantSlug === '__custom__' || !editTenantSlug ? 8 : 0,
                    }}
                  >
                    {tenants.map(t => (
                      <option key={t.slug} value={t.slug}>{t.name} ({t.slug})</option>
                    ))}
                    <option value="__custom__">+ Custom Venue Slug...</option>
                  </select>

                  {(editTenantSlug === '__custom__' || !tenants.some(t => t.slug === editTenantSlug)) && (
                    <input
                      type="text"
                      placeholder="Enter custom venue slug (e.g. arena-1)"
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
                  disabled={savingEdit}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 8,
                    border: 'none',
                    background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: savingEdit ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  {savingEdit ? <Loader2 size={14} className="adm-spin" /> : <Check size={14} />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ── TenantsPanel ─────────────────────────────────────────────────────────────
const TenantsPanel = () => {
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // New Tenant Form
  const [showAddModal, setShowAddModal] = useState(false);
  const [newSlug, setNewSlug] = useState('');
  const [newName, setNewName] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [newOwner, setNewOwner] = useState('');
  const [newOrigin, setNewOrigin] = useState('*');
  const [creating, setCreating] = useState(false);
  const [createdApiKey, setCreatedApiKey] = useState(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Rotate Key State
  const [rotatingSlug, setRotatingSlug] = useState(null);
  const [rotatedKey, setRotatedKey] = useState(null);

  const fetchTenants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listTenants();
      setTenants(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn('[TenantsPanel] Failed to list tenants:', err.message);
      setError(err.message || 'Failed to load client venues');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTenants();
  }, [fetchTenants]);

  const handleCreateTenant = async (e) => {
    e.preventDefault();
    if (!newSlug || !newName) return;
    setCreating(true);
    try {
      const res = await createTenant({
        slug: newSlug.toLowerCase().trim().replace(/[^a-z0-9-]/g, '-'),
        name: newName.trim(),
        customDomain: newDomain.trim() || undefined,
        ownerEmail: newOwner.trim().toLowerCase() || undefined,
        allowedOrigins: newOrigin.split(',').map(s => s.trim()).filter(Boolean),
      });
      setCreatedApiKey(res?.apiKey || 'ghs_live_key_' + Math.random().toString(36).substring(2, 9));
      setNewSlug('');
      setNewName('');
      setNewDomain('');
      setNewOwner('');
      setShowAddModal(false);
      await fetchTenants();
    } catch (err) {
      alert(`Provisioning failed: ${err.message}`);
    } finally {
      setCreating(false);
    }
  };

  const handleRotateKey = async (slug) => {
    if (!confirm(`Are you sure you want to rotate the API Key for '${slug}'? The old key will immediately stop working.`)) return;
    setRotatingSlug(slug);
    try {
      const res = await rotateTenantKey(slug);
      setRotatedKey({ slug, key: res.apiKey });
    } catch (err) {
      alert(`Rotation failed: ${err.message}`);
    } finally {
      setRotatingSlug(null);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  // Edit Tenant State
  const [editingTenant, setEditingTenant] = useState(null);
  const [editTenantName, setEditTenantName] = useState('');
  const [editTenantDomain, setEditTenantDomain] = useState('');
  const [editTenantOwner, setEditTenantOwner] = useState('');
  const [savingTenantEdit, setSavingTenantEdit] = useState(false);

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
    try {
      await updateTenant(editingTenant.slug, {
        name: editTenantName.trim(),
        customDomain: editTenantDomain.trim() || null,
        ownerEmail: editTenantOwner.trim().toLowerCase() || null,
      });
      setEditingTenant(null);
      await fetchTenants();
    } catch (err) {
      alert(`Failed to update venue: ${err.message}`);
    } finally {
      setSavingTenantEdit(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header bar */}
      <div style={{
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.07)',
        borderRadius: 14,
        padding: '18px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 14,
      }}>
        <div>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building2 size={18} color="#38bdf8" /> Multi-Tenant Client Venues & Portals
          </h2>
          <p style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.4)', margin: '4px 0 0 0' }}>
            Provision, manage, and isolate client venues, custom domains, and cryptographic API keys.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={fetchTenants}
            disabled={loading}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.7)',
              fontSize: '0.75rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={13} className={loading ? 'adm-spin' : ''} />
            Refresh
          </button>

          <button
            onClick={() => {
              setShowAddModal(true);
              setCreatedApiKey(null);
            }}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: '1px solid rgba(56,189,248,0.4)',
              background: 'rgba(56,189,248,0.15)',
              color: '#38bdf8',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Plus size={14} /> Onboard New Client
          </button>
        </div>
      </div>

      {/* Newly Created API Key Alert */}
      {createdApiKey && (
        <div style={{
          padding: '16px 20px',
          borderRadius: 12,
          background: 'rgba(56,189,248,0.1)',
          border: '1px solid rgba(56,189,248,0.3)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Key size={14} /> New Client API Key Generated (Save Now — Shown Once)
            </span>
            <button
              onClick={() => copyToClipboard(createdApiKey)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 6,
                background: '#38bdf8',
                border: 'none',
                color: '#000',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {copiedKey ? <Check size={12} /> : <Copy size={12} />}
              {copiedKey ? 'Copied!' : 'Copy Key'}
            </button>
          </div>
          <code style={{
            background: 'rgba(0,0,0,0.5)',
            padding: '8px 12px',
            borderRadius: 6,
            fontSize: '0.82rem',
            color: '#7dd3fc',
            fontFamily: 'monospace',
            wordBreak: 'break-all',
          }}>
            {createdApiKey}
          </code>
        </div>
      )}

      {/* Rotated Key Alert */}
      {rotatedKey && (
        <div style={{
          padding: '14px 18px',
          borderRadius: 12,
          background: 'rgba(234,179,8,0.1)',
          border: '1px solid rgba(234,179,8,0.3)',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#facc15' }}>
              🔑 Rotated Key for {rotatedKey.slug}
            </span>
            <button
              onClick={() => copyToClipboard(rotatedKey.key)}
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                background: '#facc15',
                border: 'none',
                color: '#000',
                fontSize: '0.7rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {copiedKey ? 'Copied' : 'Copy'}
            </button>
          </div>
          <code style={{ fontSize: '0.8rem', color: '#fef08a' }}>{rotatedKey.key}</code>
        </div>
      )}

      {error && (
        <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontSize: '0.8rem' }}>
          {error}
        </div>
      )}

      {/* Onboard Form Modal / Accordion */}
      {showAddModal && (
        <div style={{
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(56,189,248,0.3)',
          borderRadius: 14,
          padding: 22,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff', margin: 0 }}>
              Onboard Client Venue
            </h3>
            <button
              onClick={() => setShowAddModal(false)}
              style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer' }}
            >
              <XIcon size={16} />
            </button>
          </div>

          <form onSubmit={handleCreateTenant} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                VENUE NAME *
              </label>
              <input
                type="text"
                required
                placeholder="Venue Display Name"
                value={newName}
                onChange={e => {
                  setNewName(e.target.value);
                  if (!newSlug || newSlug === newName.toLowerCase().replace(/[^a-z0-9]/g, '-')) {
                    setNewSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '-'));
                  }
                }}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 8,
                  padding: '9px 12px',
                  color: '#fff',
                  fontSize: '0.82rem',
                  outline: 'none',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                TENANT SLUG (URL / ROUTING ID) *
              </label>
              <input
                type="text"
                required
                placeholder="venue-slug"
                value={newSlug}
                onChange={e => setNewSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 8,
                  padding: '9px 12px',
                  color: '#38bdf8',
                  fontSize: '0.82rem',
                  outline: 'none',
                  fontFamily: 'monospace',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: '#38bdf8', letterSpacing: '0.08em', marginBottom: 4, fontWeight: 700 }}>
                CUSTOM DOMAIN LINKED TO VENUE
              </label>
              <input
                type="text"
                placeholder="venue.example.com"
                value={newDomain}
                onChange={e => setNewDomain(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                CLIENT OWNER EMAIL
              </label>
              <input
                type="email"
                placeholder="owner@example.com"
                value={newOwner}
                onChange={e => setNewOwner(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', marginBottom: 4 }}>
                ALLOWED ORIGINS (CORS)
              </label>
              <input
                type="text"
                placeholder="* or https://apexsims.com"
                value={newOrigin}
                onChange={e => setNewOrigin(e.target.value)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 8,
                  padding: '9px 12px',
                  color: '#fff',
                  fontSize: '0.82rem',
                  outline: 'none',
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button
                type="submit"
                disabled={creating}
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  borderRadius: 8,
                  border: 'none',
                  background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: creating ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                {creating ? <Loader2 size={14} className="adm-spin" /> : <ShieldCheck size={14} />}
                {creating ? 'Provisioning...' : 'Provision Client Venue'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Venues Table */}
      <div style={{
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 14,
        padding: 20,
      }}>
        <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff', margin: '0 0 14px 0' }}>
          Active Client Venues & Micro-Tenants ({tenants.length})
        </h3>

        {loading ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'rgba(255,255,255,0.4)', fontSize: '0.8rem' }}>
            <Loader2 size={18} className="adm-spin" style={{ margin: '0 auto 8px' }} />
            Loading registered client venues...
          </div>
        ) : tenants.length === 0 ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: '0.8rem' }}>
            No client venues provisioned yet.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', textAlign: 'left', color: 'rgba(255,255,255,0.4)' }}>
                  <th style={{ padding: '8px 10px' }}>VENUE NAME</th>
                  <th style={{ padding: '8px 10px' }}>SLUG</th>
                  <th style={{ padding: '8px 10px' }}>LINKED DOMAIN</th>
                  <th style={{ padding: '8px 10px' }}>OWNER</th>
                  <th style={{ padding: '8px 10px' }}>STATUS</th>
                  <th style={{ padding: '8px 10px' }}>STATIONS</th>
                  <th style={{ padding: '8px 10px' }}>BOOKINGS</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {tenants.map(t => (
                  <tr key={t.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                    <td style={{ padding: '12px 10px', fontWeight: 600, color: '#fff' }}>
                      {t.name}
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      <code style={{ background: 'rgba(56,189,248,0.1)', color: '#38bdf8', padding: '2px 6px', borderRadius: 4, fontSize: '0.72rem' }}>
                        {t.slug}
                      </code>
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      {t.customDomain ? (
                        <a
                          href={`https://${t.customDomain}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: '#38bdf8', textDecoration: 'none' }}
                        >
                          🌐 {t.customDomain}
                        </a>
                      ) : (
                        <span style={{ color: 'rgba(255,255,255,0.3)' }}>/?tenant={t.slug}</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 10px', color: 'rgba(255,255,255,0.7)' }}>
                      {t.ownerEmail || '—'}
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: 99,
                        fontSize: '0.65rem',
                        fontWeight: 600,
                        background: t.isActive ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                        border: `1px solid ${t.isActive ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
                        color: t.isActive ? '#4ade80' : '#f87171',
                      }}>
                        {t.isActive ? 'ACTIVE' : 'DEACTIVATED'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 10px', color: 'rgba(255,255,255,0.7)' }}>
                      {t.stationsCount ?? 0}
                    </td>
                    <td style={{ padding: '12px 10px', color: 'rgba(255,255,255,0.7)' }}>
                      {t.bookingsCount ?? 0}
                    </td>
                    <td style={{ padding: '12px 10px', color: 'rgba(255,255,255,0.4)', fontSize: '0.72rem' }}>
                      {t.createdAt ? new Date(t.createdAt).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ padding: '12px 10px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button
                          onClick={() => handleStartEditTenant(t)}
                          style={{
                            background: 'rgba(168,85,247,0.1)',
                            border: '1px solid rgba(168,85,247,0.25)',
                            color: '#c084fc',
                            borderRadius: 6,
                            padding: '4px 8px',
                            fontSize: '0.68rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Edit3 size={11} /> Edit
                        </button>
                        <button
                          onClick={() => handleRotateKey(t.slug)}
                          disabled={rotatingSlug === t.slug}
                          style={{
                            background: 'rgba(234,179,8,0.1)',
                            border: '1px solid rgba(234,179,8,0.25)',
                            color: '#facc15',
                            borderRadius: 6,
                            padding: '4px 8px',
                            fontSize: '0.68rem',
                            cursor: 'pointer',
                          }}
                        >
                          {rotatingSlug === t.slug ? 'Rotating...' : 'Rotate Key'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Tenant / Venue Modal */}
      {editingTenant && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.85)',
          backdropFilter: 'blur(8px)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
        }}>
          <div style={{
            width: 'min(500px, 100%)',
            background: '#0d0d14',
            border: '1px solid rgba(168,85,247,0.3)',
            borderRadius: 18,
            padding: '24px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.9), 0 0 40px rgba(168,85,247,0.15)',
          }}>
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
                  placeholder="Venue Display Name"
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
                  placeholder="customdomain.com"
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
                  placeholder="owner@example.com"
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
    </div>
  );
};

// ── AdminDashboard ────────────────────────────────────────────────────────────
export default function AdminDashboard() {
  const [adminUser,  setAdminUser]  = useState(null);
  const [loginBusy,  setLoginBusy]  = useState(false);
  const [loginError, setLoginError] = useState(null);
  const [sessionRestoring, setRestoring] = useState(true);
  const [activeTab, setActiveTab]   = useState('stations');

  const [users,      setUsers]     = useState([]);
  const [usersLoad,  setUsersLoad] = useState(false);
  const [bookSearch, setBookSearch] = useState('');

  const { stations, isLoading, isError } = useStationData();
  const { addStation, updateStation, deleteStation } = useStations();
  const { bookings, loading: bookingsLoad, updateBooking, deleteBooking } = useAllBookings();
  const navigate = useNavigate();
  const zapRef   = useRef(null);

  useEffect(() => {
    // 1. Instant restore from long-term localStorage
    const userJson = localStorage.getItem(SESSION_USER_KEY);
    if (userJson) {
      try {
        const parsed = JSON.parse(userJson);
        const roleInfo = getUserRole(parsed.email);
        if (roleInfo.isSuperAdmin || roleInfo.isClientAdmin) {
          setAdminUser({ ...parsed, roleInfo });
        }
      } catch {}
    }

    // 2. Continuous Firebase listener with persistent token refresh
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        if (!localStorage.getItem(SESSION_USER_KEY)) {
          setAdminUser(null);
        }
      } else {
        const roleInfo = await resolveUserRole(firebaseUser.email);
        if (roleInfo.isSuperAdmin || roleInfo.isClientAdmin) {
          const userObj = {
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName,
            photoURL: firebaseUser.photoURL,
            roleInfo,
          };
          localStorage.setItem(SESSION_USER_KEY, JSON.stringify(userObj));
          setAdminUser(userObj);
        } else {
          localStorage.removeItem(SESSION_USER_KEY);
          setAdminUser(null);
        }
      }
      setRestoring(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!zapRef.current || !adminUser) return;
    let h = 0;
    const id = setInterval(() => {
      h = (h + 0.8) % 360;
      if (zapRef.current) zapRef.current.style.filter = `hue-rotate(${h}deg)`;
    }, 20);
    return () => clearInterval(id);
  }, [adminUser]);

  useEffect(() => {
    if (activeTab !== 'users' || !adminUser) return;
    setUsersLoad(true);
    listAllUsers()
      .then(setUsers)
      .catch(err => console.warn('[AdminDashboard] users load failed:', err.message))
      .finally(() => setUsersLoad(false));
  }, [activeTab, adminUser]);

  const handleLogout = async () => {
    await signOut(auth);
    localStorage.removeItem(SESSION_USER_KEY);
    setAdminUser(null);
    navigate('/', { replace: true });
  };

  const handleLogin = async () => {
    setLoginBusy(true); setLoginError(null);
    try {
      const result  = await signInWithPopup(auth, adminGoogleProvider);
      const email = result.user.email?.toLowerCase().trim();
      const roleInfo = await resolveUserRole(email);

      if (!roleInfo.isSuperAdmin && !roleInfo.isClientAdmin) {
        await signOut(auth);
        localStorage.removeItem(SESSION_USER_KEY);
        setAdminUser(null);
        setLoginError(`Access Denied: Customer account (${email}). The Admin Console is restricted to venue operators and platform super admins.`);
        return;
      }

      // If client admin, lock active venue to their assigned tenant
      if (roleInfo.isClientAdmin && roleInfo.allowedTenant) {
        localStorage.setItem('ghs_active_venue_slug', roleInfo.allowedTenant);
      }

      const userObj = {
        uid: result.user.uid,
        email: result.user.email,
        displayName: result.user.displayName,
        photoURL: result.user.photoURL,
        roleInfo,
      };
      localStorage.setItem(SESSION_USER_KEY, JSON.stringify(userObj));
      setAdminUser(userObj);
    } catch (e) {
      setLoginError(e.message || 'Sign-in failed. Try again.');
    } finally { setLoginBusy(false); }
  };

  const handleUserUpdate = useCallback(async (uid, fields) => {
    await updateUserProfile(uid, fields);
    setUsers(prev => prev.map(u => u.uid === uid ? { ...u, ...fields } : u));
  }, []);

  const handleRoleChange = useCallback(async (uid, role) => {
    await setUserRole(uid, role);
    setUsers(prev => prev.map(u => u.uid === uid ? { ...u, role } : u));
  }, []);

  if (sessionRestoring) return null;
  if (!adminUser) return <LoginPage onLogin={handleLogin} busy={loginBusy} error={loginError} />;

  const sorted    = [...stations].sort((a, b) => Number(a.id) - Number(b.id));
  const total     = stations.length;
  const available = stations.filter(s => s.status?.toLowerCase() === 'available').length;
  const occupied  = stations.filter(s => s.status?.toLowerCase() === 'occupied').length;
  const util      = total ? Math.round(occupied / total * 100) : 0;

  const filteredBookings = bookings.filter(b =>
    !bookSearch ||
    b.stationName?.toLowerCase().includes(bookSearch.toLowerCase()) ||
    b.txnId?.toLowerCase().includes(bookSearch.toLowerCase()) ||
    b.uid?.toLowerCase().includes(bookSearch.toLowerCase()) ||
    b.slot?.toLowerCase().includes(bookSearch.toLowerCase())
  );

  const TAB = (active) => ({
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '8px 16px', borderRadius: 8,
    background: active ? 'rgba(124,58,237,0.2)' : 'rgba(255,255,255,0.04)',
    border: `1px solid ${active ? 'rgba(124,58,237,0.45)' : 'rgba(255,255,255,0.08)'}`,
    color: active ? '#a78bfa' : 'rgba(255,255,255,0.4)',
    fontSize: '0.8rem', fontWeight: active ? 700 : 500,
    cursor: 'pointer', transition: 'all .15s', letterSpacing: '0.04em',
  });

  const userRole = getUserRole(adminUser?.email);

  // Guard against non-super-admins accessing the venues or admins tab
  const currentTab = (!userRole.isSuperAdmin && (activeTab === 'venues' || activeTab === 'admins')) ? 'stations' : activeTab;

  return (
    <div className="adm-wrap">
      <NeonBg />
      <Navbar />
      <main className="adm-body" style={{ paddingTop: 72 }}>
        <div className="adm-hdr">
          <div className="adm-hdr-l">
            <div className="adm-title-icon" ref={zapRef}><Zap size={22} /></div>
            <div>
              <h1 className="adm-title">STATION CONTROL</h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                <p className="adm-sub" style={{ margin: 0 }}>Firestore live · Realtime</p>
                <span style={{
                  background: userRole.isSuperAdmin ? 'rgba(236,72,153,0.18)' : 'rgba(56,189,248,0.18)',
                  border: `1px solid ${userRole.isSuperAdmin ? 'rgba(236,72,153,0.45)' : 'rgba(56,189,248,0.45)'}`,
                  color: userRole.isSuperAdmin ? '#f472b6' : '#38bdf8',
                  borderRadius: 99,
                  padding: '2px 9px',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}>
                  {userRole.isSuperAdmin ? '👑 Platform Super Admin' : `🏢 Venue Owner (${userRole.allowedTenant || 'gamezone'})`}
                </span>
              </div>
            </div>
          </div>
          <div className="adm-hdr-r">
            <button onClick={handleLogout} className="adm-btn adm-btn-logout"><LogOut size={14} /><span>Logout</span></button>
          </div>
        </div>

        <div className="adm-divider" aria-hidden="true">
          <div className="adm-div-line" />
          <span className="adm-div-txt">LIVE DATA</span>
          <div className="adm-div-line" />
        </div>

        <div className="sc-grid">
          <StatCard label="Total Stations" value={total}           Icon={Gamepad2}     glow="#a855f7" />
          <StatCard label="Available"      value={available}       Icon={CheckCircle2} glow="#22c55e" />
          <StatCard label="Occupied"       value={occupied}        Icon={Clock}        glow="#ef4444" />
          <StatCard label="Bookings"       value={bookings.length} Icon={BookOpen}     glow="#f59e0b" />
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
          <button style={TAB(currentTab === 'stations')} onClick={() => setActiveTab('stations')}>
            <Gamepad2 size={14} /> Stations
          </button>
          <button style={TAB(currentTab === 'bookings')} onClick={() => setActiveTab('bookings')}>
            <BookOpen size={14} /> Bookings
            {bookings.length > 0 && (
              <span style={{ background: 'rgba(245,158,11,0.2)', border: '1px solid rgba(245,158,11,0.35)', color: '#fbbf24', borderRadius: 99, padding: '0px 6px', fontSize: '0.65rem', fontWeight: 700 }}>{bookings.length}</span>
            )}
          </button>
          <button style={TAB(currentTab === 'users')} onClick={() => setActiveTab('users')}>
            <Users size={14} /> Users
          </button>
          {userRole.isSuperAdmin && (
            <button style={TAB(currentTab === 'admins')} onClick={() => setActiveTab('admins')}>
              <ShieldCheck size={14} /> Admins & Roles
            </button>
          )}
          <button style={TAB(currentTab === 'points')} onClick={() => setActiveTab('points')}>
            <Coins size={14} /> Points & Wallet
          </button>
          <button style={TAB(currentTab === 'reports')} onClick={() => setActiveTab('reports')}>
            <FileSpreadsheet size={14} /> Reports & Accounting
          </button>
          {userRole.isSuperAdmin && (
            <button style={TAB(currentTab === 'venues')} onClick={() => setActiveTab('venues')}>
              <Building2 size={14} /> Venues (Multi-Tenant)
            </button>
          )}
        </div>

        {/* ── STATIONS TAB ── */}
        {currentTab === 'stations' && (
          <>
            {/* Client Domain & Station Control Banner */}
            <div style={{
              marginBottom: 20,
              padding: '16px 20px',
              borderRadius: 14,
              background: 'linear-gradient(135deg, rgba(56,189,248,0.08) 0%, rgba(124,58,237,0.08) 100%)',
              border: '1px solid rgba(56,189,248,0.25)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 14,
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '1.2rem' }}>🎮</span>
                  <h3 style={{ fontSize: '0.98rem', fontWeight: 700, color: '#fff', margin: 0 }}>
                    {userRole.isClientAdmin ? `Managing Stations for: ${userRole.allowedTenant?.toUpperCase() || 'GAMEZONE'}` : 'Platform Live Station Management'}
                  </h3>
                </div>
                <p style={{ fontSize: '0.74rem', color: 'rgba(255,255,255,0.7)', margin: '4px 0 0 0' }}>
                  Input station pricing, hardware specs, and available games. Your changes show up immediately on your linked venue domain: <code style={{ color: '#38bdf8', background: 'rgba(56,189,248,0.15)', padding: '2px 6px', borderRadius: 4 }}>{userRole.allowedTenant === 'gamezone' ? 'https://gamezone.myarcade.in' : `https://${userRole.allowedTenant || 'gamezone'}.myarcade.in`}</code>
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <a
                  href={`/?tenant=${userRole.allowedTenant || 'gamezone'}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 14px',
                    borderRadius: 8,
                    background: 'rgba(56,189,248,0.15)',
                    border: '1px solid rgba(56,189,248,0.35)',
                    color: '#38bdf8',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  <span>🌐 Open Linked Domain Preview</span>
                </a>
              </div>
            </div>

            {isLoading && <div className="adm-skeletons">{[...Array(6)].map((_, i) => <div key={i} className="adm-skel" style={{ animationDelay: `${i * 70}ms` }} />)}</div>}
            {isError   && <div className="adm-error"><AlertTriangle size={32} /><p>Failed to load station data</p></div>}
            {!isLoading && !isError && (
              <>
                <AddStationForm onAdd={addStation} />
                <div className="tbl-wrap">
                  <div className="tbl-neon tbl-neon-top" />
                  <div className="tbl-scroll">
                    <table className="tbl">
                      <thead>
                        <tr className="tbl-head">
                          {['#', 'Station Name', 'Type', 'Rate/hr', 'Status', 'Active Slot', 'Booked Slots', 'Current Game', 'Preferred Game', 'Actions'].map((h, i) => (
                            <th key={i} className="tbl-th">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sorted.map((s, i) => (
                          <StationRow
                            key={`station-${s.id || i}`}
                            station={s}
                            onUpdate={updateStation}
                            onDelete={deleteStation}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="tbl-neon tbl-neon-bot" />
                </div>
              </>
            )}
          </>
        )}

        {/* ── BOOKINGS TAB ── */}
        {currentTab === 'bookings' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
              <input
                value={bookSearch} onChange={e => setBookSearch(e.target.value)}
                placeholder="Search by station, TXN ID, UID, slot…"
                style={{ ...inputStyle, maxWidth: 320, flex: 1 }}
              />
              <span style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.3)' }}>
                {filteredBookings.length} booking{filteredBookings.length !== 1 ? 's' : ''}
              </span>
            </div>
            {bookingsLoad ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '24px 0', color: 'rgba(255,255,255,0.4)' }}>
                <Loader2 size={18} className="adm-spin" /> Loading bookings…
              </div>
            ) : filteredBookings.length === 0 ? (
              <div style={{ padding: '24px 0', color: 'rgba(255,255,255,0.3)', fontSize: '0.85rem' }}>
                {bookSearch ? 'No bookings match your search.' : 'No bookings yet.'}
              </div>
            ) : (
              filteredBookings.map(b => (
                <BookingRow key={b.id} booking={b} onUpdate={updateBooking} onDelete={deleteBooking} />
              ))
            )}
          </div>
        )}

        {/* ── USERS TAB ── */}
        {currentTab === 'users' && (
          <div>
            {usersLoad ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '24px 0', color: 'rgba(255,255,255,0.4)' }}>
                <Loader2 size={18} className="adm-spin" /> Loading users…
              </div>
            ) : users.length === 0 ? (
              <div style={{ padding: '24px 0', color: 'rgba(255,255,255,0.3)', fontSize: '0.85rem' }}>No users found.</div>
            ) : (
              <div>
                <p style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.3)', marginBottom: 14 }}>
                  {users.length} registered user{users.length !== 1 ? 's' : ''} · Click a row to expand and edit
                </p>
                {users.map(u => (
                  <UserRow key={u.uid} user={u} onUpdate={handleUserUpdate} onRoleChange={handleRoleChange} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── ADMINS & ROLES TAB (SUPER ADMIN ONLY) ── */}
        {currentTab === 'admins' && userRole.isSuperAdmin && (
          <AdminsPanel />
        )}

        {/* ── POINTS TAB ── */}
        {currentTab === 'points' && (
          <PointsPanel adminEmail={adminUser?.email} />
        )}

        {/* ── REPORTS & ACCOUNTING TAB ── */}
        {currentTab === 'reports' && (
          <ReportsPanel />
        )}

        {/* ── VENUES (MULTI-TENANT) TAB (SUPER ADMIN ONLY) ── */}
        {currentTab === 'venues' && userRole.isSuperAdmin && (
          <TenantsPanel />
        )}
      </main>
    </div>
  );
}
