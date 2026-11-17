import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, UserCircle2, Coins, Home, Gamepad2, Tag } from 'lucide-react';
import useAuthStore from '../store/authStore';
import WalletPassbookModal from './WalletPassbookModal';
import { getPointsBalance } from '../lib/api';
import { clientConfig } from '../config/clientConfig';
import { getUserRole } from '../config/rolesConfig';

const ADMIN_PATH = 'admin'; // matches <Route path="/admin" /> in App.jsx

const PUBLIC_NAV = [
  { label: 'Home',     href: '/' },
  { label: 'Stations', href: '/stations' },
  { label: 'Pricing',  href: '/pricing' },
];

const GameZoneLogo = ({ size = 36 }) => (
  <svg
    width={size} height={size} viewBox="0 0 48 48"
    fill="none" xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true" style={{ flexShrink: 0, display: 'block' }}
  >
    <defs>
      <radialGradient id="gz-bg" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#1e1040" />
        <stop offset="100%" stopColor="#0a0010" />
      </radialGradient>
      <linearGradient id="gz-ring" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#a855f7" />
        <stop offset="50%" stopColor="#7c3aed" />
        <stop offset="100%" stopColor="#c084fc" />
      </linearGradient>
      <linearGradient id="gz-btn" x1="14" y1="24" x2="34" y2="24" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#a855f7" />
        <stop offset="100%" stopColor="#7c3aed" />
      </linearGradient>
      <filter id="gz-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur in="SourceGraphic" stdDeviation="1.5" result="blur" />
        <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
    </defs>
    <circle cx="24" cy="24" r="23" fill="url(#gz-bg)" />
    <circle cx="24" cy="24" r="22" stroke="url(#gz-ring)" strokeWidth="1.5" fill="none" />
    <rect x="10" y="18" width="28" height="16" rx="7" fill="url(#gz-btn)" filter="url(#gz-glow)" />
    <rect x="14" y="23" width="6" height="2" rx="1" fill="#fff" opacity="0.9" />
    <rect x="16" y="21" width="2" height="6" rx="1" fill="#fff" opacity="0.9" />
    <circle cx="33" cy="23" r="1.4" fill="#f9a8d4" opacity="0.95" />
    <circle cx="36" cy="26" r="1.4" fill="#86efac" opacity="0.95" />
    <circle cx="30" cy="26" r="1.4" fill="#fde68a" opacity="0.95" />
    <circle cx="33" cy="29" r="1.4" fill="#93c5fd" opacity="0.95" />
    <circle cx="24" cy="26" r="2.2" fill="#fff" opacity="0.15" />
    <circle cx="24" cy="26" r="1.2" fill="#c4b5fd" opacity="0.9" />
    <path d="M19 18 Q20 14 24 14 Q28 14 29 18" stroke="#a855f7" strokeWidth="1.2" fill="none" opacity="0.6" />
    <path d="M15 31 Q17 34 20 33" stroke="#c084fc" strokeWidth="0.8" fill="none" opacity="0.5" />
    <path d="M33 31 Q31 34 28 33" stroke="#c084fc" strokeWidth="0.8" fill="none" opacity="0.5" />
    <circle cx="37" cy="13" r="2" fill="#a855f7" opacity="0.5" />
    <circle cx="37" cy="13" r="1" fill="#e879f9" opacity="0.9" />
  </svg>
);

export default function Navbar() {
  const [scrolled,   setScrolled]  = useState(false);
  const [navHidden,  setNavHidden] = useState(false);
  const lastScrollY  = useRef(0);
  const ticking      = useRef(false);
  const location     = useLocation();
  const navigate     = useNavigate();
  const { user, role, phone, logout } = useAuthStore();
  const roleInfo = getUserRole(user?.email);
  const isAdmin = roleInfo.isSuperAdmin || roleInfo.isClientAdmin || role === 'admin';

  const [walletOpen, setWalletOpen] = useState(false);
  const [points,     setPoints]    = useState(0);

  useEffect(() => {
    if (!user?.email) { setPoints(0); return; }
    getPointsBalance(user.email)
      .then(res => setPoints(res?.pointsBalance ?? res?.balance ?? 0))
      .catch(() => {});

    const handlePointsUpdated = (e) => {
      if (e.detail?.newBalance !== undefined) {
        setPoints(e.detail.newBalance);
      } else if (user?.email) {
        getPointsBalance(user.email)
          .then(res => setPoints(res?.pointsBalance ?? res?.balance ?? 0))
          .catch(() => {});
      }
    };

    window.addEventListener('points_updated', handlePointsUpdated);
    return () => window.removeEventListener('points_updated', handlePointsUpdated);
  }, [user?.email, location.pathname, walletOpen]);

  useEffect(() => {
    const HIDE_THRESHOLD = 80;
    const SCROLL_DELTA   = 6;

    const onScroll = () => {
      if (ticking.current) return;
      ticking.current = true;
      requestAnimationFrame(() => {
        const y     = window.scrollY;
        const delta = y - lastScrollY.current;
        setScrolled(y > 30);
        if (y > HIDE_THRESHOLD) {
          if (delta > SCROLL_DELTA)       setNavHidden(true);
          else if (delta < -SCROLL_DELTA) setNavHidden(false);
        } else {
          setNavHidden(false);
        }
        lastScrollY.current = y;
        ticking.current = false;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isActive = (href) =>
    href === '/' ? location.pathname === '/' : location.pathname.startsWith(href);

  const goAuth = (mode) => { navigate(`/auth/${mode}`); };

  const handleDashboardClick = (e) => {
    e.preventDefault();
    if (roleInfo.isSuperAdmin) {
      navigate('/super-admin');
    } else {
      navigate('/portal');
    }
  };

  const navClass = ['navbar-root', scrolled ? 'navbar-scrolled' : '', navHidden ? 'navbar-hidden' : ''].filter(Boolean).join(' ');
  const borderClass = ['navbar-border-light', navHidden ? 'navbar-hidden-border' : ''].filter(Boolean).join(' ');

  return (
    <>
      <div className={borderClass} />
      <header className={navClass} role="banner">
        <div className="navbar-scan" />
        <div className="navbar-inner">

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Link to="/" className="navbar-logo" aria-label="Home">
              <GameZoneLogo size={36} />
              <span className="navbar-logo-text">
                GAMEHUB<span className="navbar-logo-accent">SOFT</span>
              </span>
            </Link>
          </div>

          <nav className="navbar-links" aria-label="Primary navigation">
            {PUBLIC_NAV.map(link => (
              <Link key={link.label} to={link.href}
                className={`navbar-link${isActive(link.href) ? ' navbar-link-active' : ''}`}>
                {link.label}<span className="navbar-link-bar" />
              </Link>
            ))}

            {/* Portal Link (Only for venue admins) */}
            {isAdmin && !roleInfo.isSuperAdmin && (
              <Link
                to="/portal"
                className={`navbar-link${isActive('/portal') ? ' navbar-link-active' : ''}`}
                title="Venue Portal"
              >
                Portal<span className="navbar-link-bar" />
              </Link>
            )}

            {/* Platform Super Admin Console (Strictly for Super Admin) */}
            {roleInfo.isSuperAdmin && (
              <Link
                to="/super-admin"
                className={`navbar-link navbar-link-admin${isActive('/super-admin') || isActive('/admin') ? ' navbar-link-active' : ''}`}
                title="Super Admin Platform"
                style={{ color: '#ec4899', borderColor: 'rgba(236,72,153,0.4)' }}
              >
                Admin<span className="navbar-link-bar" />
              </Link>
            )}
          </nav>

          <div className="navbar-auth">
            {user ? (
              <>
                {/* Points Wallet Pill - Always visible on mobile & desktop */}
                <button
                  type="button"
                  onClick={() => setWalletOpen(true)}
                  className="navbar-points-pill"
                  title="Gaming Wallet"
                >
                  <Coins size={14} color="#fbbf24" />
                  <span>{points} pts</span>
                </button>

                {/* Profile Link: Clean, NO email ID (desktop only) */}
                <Link
                  to="/profile"
                  className={`navbar-profile-link${isActive('/profile') ? ' navbar-profile-active' : ''}`}
                  title="Profile"
                >
                  <UserCircle2 size={15} />
                  <span>Profile</span>
                  {isAdmin && (
                    <span className="navbar-admin-badge">ADMIN</span>
                  )}
                </Link>
                <button
                  className="navbar-btn navbar-btn-ghost navbar-signout-btn"
                  onClick={logout}
                  style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button
                  className="navbar-btn navbar-btn-ghost navbar-login-btn"
                  onClick={() => goAuth('login')}
                  style={{ padding: '4px 12px', fontSize: '0.74rem' }}
                >
                  Login
                </button>
                <button
                  className="navbar-btn navbar-btn-primary navbar-register-btn"
                  onClick={() => goAuth('register')}
                  style={{ padding: '4px 12px', fontSize: '0.74rem' }}
                >
                  <span className="navbar-btn-shine" />Register
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ── Mobile & PWA Bottom Tab Navigator ─────────────────────── */}
      <nav
        className="pwa-bottom-tabbar"
        aria-label="Mobile Navigation"
      >
        <Link
          to="/"
          className={`pwa-tab-item${isActive('/') ? ' pwa-tab-active' : ''}`}
        >
          <Home size={18} />
          <span>Home</span>
        </Link>

        <Link
          to="/stations"
          className={`pwa-tab-item${isActive('/stations') ? ' pwa-tab-active' : ''}`}
        >
          <Gamepad2 size={18} />
          <span>Stations</span>
        </Link>

        <Link
          to="/pricing"
          className={`pwa-tab-item${isActive('/pricing') ? ' pwa-tab-active' : ''}`}
        >
          <Tag size={18} />
          <span>Pricing</span>
        </Link>

        {isAdmin ? (
          <Link
            to={roleInfo.isSuperAdmin ? '/super-admin' : '/portal'}
            className={`pwa-tab-item pwa-tab-admin${(isActive('/portal') || isActive('/super-admin') || isActive('/admin')) ? ' pwa-tab-active' : ''}`}
          >
            <LayoutDashboard size={18} />
            <span>{roleInfo.isSuperAdmin ? 'Admin' : 'Portal'}</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setWalletOpen(true)}
            className={`pwa-tab-item${walletOpen ? ' pwa-tab-active' : ''}`}
          >
            <Coins size={18} />
            <span>Wallet</span>
          </button>
        )}

        {user ? (
          <Link
            to="/profile"
            className={`pwa-tab-item${isActive('/profile') ? ' pwa-tab-active' : ''}`}
          >
            <UserCircle2 size={18} />
            <span>Profile</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => goAuth('login')}
            className="pwa-tab-item"
          >
            <UserCircle2 size={18} />
            <span>Login</span>
          </button>
        )}
      </nav>

      {/* Customer Wallet & Passbook Modal */}
      <WalletPassbookModal isOpen={walletOpen} onClose={() => setWalletOpen(false)} />
    </>
  );
}
