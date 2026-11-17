import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, UserCircle2, Coins, ChevronDown, Home, Gamepad2, Tag } from 'lucide-react';
import useAuthStore from '../store/authStore';
import WalletPassbookModal from './WalletPassbookModal';
import { getPointsBalance } from '../lib/api';
import { clientConfig, VENUE_PRESETS, switchVenue } from '../config/clientConfig';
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
  const [mobileOpen, setMobile]    = useState(false);
  const lastScrollY  = useRef(0);
  const ticking      = useRef(false);
  const location     = useLocation();
  const navigate     = useNavigate();
  const { user, role, phone, logout } = useAuthStore();
  const roleInfo = getUserRole(user?.email);
  const isAdmin = roleInfo.isSuperAdmin || roleInfo.isClientAdmin || role === 'admin';

  const [walletOpen, setWalletOpen] = useState(false);
  const [points,     setPoints]    = useState(0);
  const [venueMenuOpen, setVenueMenuOpen] = useState(false);
  const venueRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (venueRef.current && !venueRef.current.contains(e.target)) {
        setVenueMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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

  useEffect(() => { setMobile(false); }, [location.pathname]);
  useEffect(() => { if (mobileOpen) setNavHidden(false); }, [mobileOpen]);

  const isActive = (href) =>
    href === '/' ? location.pathname === '/' : location.pathname.startsWith(href);

  const goAuth = (mode) => { navigate(`/auth/${mode}`); setMobile(false); };

  const handleDashboardClick = (e) => {
    e.preventDefault();
    setMobile(false);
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

            {/* Client Venue Switcher (if presets exist) */}
            {VENUE_PRESETS.length > 0 && (
            <div ref={venueRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setVenueMenuOpen(!venueMenuOpen)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 8px',
                  borderRadius: 20,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: clientConfig.accentColor || '#c084fc',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
                title="Switch Client Venue"
              >
                <span>{clientConfig.icon}</span>
                <span className="hidden sm:inline">{clientConfig.shortName}</span>
                <ChevronDown size={11} />
              </button>

              {venueMenuOpen && (
                <div style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  left: 0,
                  minWidth: 210,
                  background: '#13111c',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: 10,
                  padding: '6px 0',
                  zIndex: 9999,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.7)',
                }}>
                  <div style={{ padding: '6px 12px 6px', fontSize: '0.62rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', textTransform: 'uppercase', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    Active Venue Website
                  </div>
                  {VENUE_PRESETS.filter(p => !roleInfo.isClientAdmin || roleInfo.isSuperAdmin || p.slug === roleInfo.allowedTenant).map((p) => (
                    <button
                      key={p.slug}
                      type="button"
                      onClick={() => {
                        setVenueMenuOpen(false);
                        switchVenue(p.slug);
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 12px',
                        border: 'none',
                        background: p.slug === clientConfig.tenantId ? 'rgba(124,58,237,0.2)' : 'transparent',
                        color: p.slug === clientConfig.tenantId ? '#c084fc' : '#fff',
                        fontSize: '0.74rem',
                        fontWeight: p.slug === clientConfig.tenantId ? 700 : 500,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ fontSize: '1rem' }}>{p.icon}</span>
                      <div>
                        <div style={{ lineHeight: 1.2 }}>{p.name}</div>
                        <div style={{ fontSize: '0.6rem', color: 'rgba(255,255,255,0.4)', marginTop: 2 }}>{p.city}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            )}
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
                {/* Points Wallet Pill */}
                <button
                  type="button"
                  onClick={() => setWalletOpen(true)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 9px',
                    borderRadius: 99,
                    background: 'rgba(234,179,8,0.12)',
                    border: '1px solid rgba(234,179,8,0.3)',
                    color: '#fbbf24',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all .2s',
                  }}
                  title="Gaming Wallet"
                >
                  <Coins size={13} color="#fbbf24" />
                  <span>{points} pts</span>
                </button>

                {/* Profile Link: Clean, NO email ID */}
                <Link to="/profile" style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '4px 9px', borderRadius: 8,
                  background: isActive('/profile') ? 'rgba(124,58,237,.15)' : 'rgba(255,255,255,.05)',
                  border: `1px solid ${isActive('/profile') ? 'rgba(124,58,237,.3)' : 'rgba(255,255,255,.08)'}`,
                  color: isActive('/profile') ? '#c4b5fd' : 'rgba(255,255,255,.75)',
                  textDecoration: 'none', fontSize: '0.74rem', fontWeight: 600,
                  whiteSpace: 'nowrap',
                  transition: 'all .2s',
                }}
                title="Profile"
                >
                  <UserCircle2 size={15} />
                  <span>Profile</span>
                  {isAdmin && (
                    <span style={{
                      fontSize: '0.55rem', fontWeight: 800, letterSpacing: '0.06em',
                      background: 'linear-gradient(90deg,#7c3aed,#a855f7)',
                      color: '#fff', padding: '1px 4px', borderRadius: 3,
                    }}>ADMIN</span>
                  )}
                </Link>
                <button
                  className="navbar-btn navbar-btn-ghost"
                  onClick={logout}
                  style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button
                  className="navbar-btn navbar-btn-ghost"
                  onClick={() => goAuth('login')}
                  style={{ padding: '4px 12px', fontSize: '0.74rem' }}
                >
                  Login
                </button>
                <button
                  className="navbar-btn navbar-btn-primary"
                  onClick={() => goAuth('register')}
                  style={{ padding: '4px 12px', fontSize: '0.74rem' }}
                >
                  <span className="navbar-btn-shine" />Register
                </button>
              </>
            )}
          </div>

          <button className="navbar-hamburger" onClick={() => setMobile(v => !v)}
            aria-expanded={mobileOpen} aria-label="Toggle navigation">
            <span className={`ham-line${mobileOpen ? ' ham-open-1' : ''}`} />
            <span className={`ham-line${mobileOpen ? ' ham-open-2' : ''}`} />
            <span className={`ham-line${mobileOpen ? ' ham-open-3' : ''}`} />
          </button>
        </div>
      </header>

      <div className={`mobile-drawer${mobileOpen ? ' drawer-open' : ''}`} aria-hidden={!mobileOpen}>
        <div className="mobile-drawer-inner">
          {PUBLIC_NAV.map(link => (
            <Link key={link.label} to={link.href}
              className={`mobile-nav-link${isActive(link.href) ? ' mobile-nav-active' : ''}`}
              onClick={() => setMobile(false)}>{link.label}</Link>
          ))}
          {/* Portal Link (Only for venue admins) */}
          {isAdmin && !roleInfo.isSuperAdmin && (
            <Link
              to="/portal"
              className={`mobile-nav-link${isActive('/portal') ? ' mobile-nav-active' : ''}`}
              onClick={() => setMobile(false)}
            >
              <LayoutDashboard size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: 'middle' }} />
              Portal
            </Link>
          )}
          {roleInfo.isSuperAdmin && (
            <Link
              to="/super-admin"
              className="mobile-nav-link mobile-nav-admin"
              onClick={() => setMobile(false)}
              style={{ color: '#ec4899' }}
            >
              <LayoutDashboard size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: 'middle' }} />
              Admin
            </Link>
          )}
          {user && (
            <>
              <button
                type="button"
                onClick={() => { setWalletOpen(true); setMobile(false); }}
                className="mobile-nav-link"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  background: 'rgba(234,179,8,0.1)',
                  border: '1px solid rgba(234,179,8,0.3)',
                  color: '#fbbf24',
                  fontWeight: 700,
                  borderRadius: 8,
                  padding: '9px 12px',
                  width: '100%',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <Coins size={15} color="#fbbf24" />
                <span>Wallet: {points} pts</span>
              </button>

              <Link to="/profile"
                className={`mobile-nav-link${isActive('/profile') ? ' mobile-nav-active' : ''}`}
                onClick={() => setMobile(false)}>
                <UserCircle2 size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: 'middle' }} />
                Profile
              </Link>
            </>
          )}
          <div className="mobile-auth-row">
            {user ? (
              <button className="navbar-btn navbar-btn-ghost w-full"
                onClick={() => { logout(); setMobile(false); }}>Sign out</button>
            ) : (
              <>
                <button className="navbar-btn navbar-btn-ghost" onClick={() => goAuth('login')}>Login</button>
                <button className="navbar-btn navbar-btn-primary" onClick={() => goAuth('register')}>Register</button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Mobile & PWA Bottom Tab Navigator ─────────────────────── */}
      <nav
        className="pwa-bottom-tabbar"
        aria-label="Mobile Navigation"
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          height: 'calc(54px + env(safe-area-inset-bottom, 0px))',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          background: 'rgba(9, 7, 18, 0.94)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderTop: '1px solid rgba(168, 85, 247, 0.22)',
          display: 'none',
          justifyContent: 'space-around',
          alignItems: 'center',
          zIndex: 1000,
          boxShadow: '0 -4px 24px rgba(0, 0, 0, 0.55)',
        }}
      >
        <Link
          to="/"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 1,
            height: '100%',
            color: isActive('/') ? '#c084fc' : 'rgba(255,255,255,0.45)',
            textDecoration: 'none',
            fontSize: '0.62rem',
            fontWeight: 700,
            gap: 3,
            transition: 'all 0.2s',
          }}
        >
          <Home size={18} color={isActive('/') ? '#c084fc' : 'rgba(255,255,255,0.45)'} />
          <span>Home</span>
        </Link>

        <Link
          to="/stations"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 1,
            height: '100%',
            color: isActive('/stations') ? '#c084fc' : 'rgba(255,255,255,0.45)',
            textDecoration: 'none',
            fontSize: '0.62rem',
            fontWeight: 700,
            gap: 3,
            transition: 'all 0.2s',
          }}
        >
          <Gamepad2 size={18} color={isActive('/stations') ? '#c084fc' : 'rgba(255,255,255,0.45)'} />
          <span>Stations</span>
        </Link>

        <Link
          to="/pricing"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 1,
            height: '100%',
            color: isActive('/pricing') ? '#c084fc' : 'rgba(255,255,255,0.45)',
            textDecoration: 'none',
            fontSize: '0.62rem',
            fontWeight: 700,
            gap: 3,
            transition: 'all 0.2s',
          }}
        >
          <Tag size={18} color={isActive('/pricing') ? '#c084fc' : 'rgba(255,255,255,0.45)'} />
          <span>Pricing</span>
        </Link>

        {isAdmin ? (
          <Link
            to={roleInfo.isSuperAdmin ? '/super-admin' : '/portal'}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 1,
              height: '100%',
              color: (isActive('/portal') || isActive('/super-admin') || isActive('/admin')) ? '#ec4899' : 'rgba(255,255,255,0.45)',
              textDecoration: 'none',
              fontSize: '0.62rem',
              fontWeight: 700,
              gap: 3,
              transition: 'all 0.2s',
            }}
          >
            <LayoutDashboard size={18} color={(isActive('/portal') || isActive('/super-admin') || isActive('/admin')) ? '#ec4899' : 'rgba(255,255,255,0.45)'} />
            <span>{roleInfo.isSuperAdmin ? 'Admin' : 'Portal'}</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setWalletOpen(true)}
            style={{
              background: 'none',
              border: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 1,
              height: '100%',
              color: walletOpen ? '#fbbf24' : 'rgba(255,255,255,0.45)',
              fontSize: '0.62rem',
              fontWeight: 700,
              gap: 3,
              cursor: 'pointer',
              transition: 'all 0.2s',
              padding: 0,
            }}
          >
            <Coins size={18} color={walletOpen ? '#fbbf24' : 'rgba(255,255,255,0.45)'} />
            <span>Wallet</span>
          </button>
        )}

        {user ? (
          <Link
            to="/profile"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 1,
              height: '100%',
              color: isActive('/profile') ? '#c084fc' : 'rgba(255,255,255,0.45)',
              textDecoration: 'none',
              fontSize: '0.62rem',
              fontWeight: 700,
              gap: 3,
              transition: 'all 0.2s',
            }}
          >
            <UserCircle2 size={18} color={isActive('/profile') ? '#c084fc' : 'rgba(255,255,255,0.45)'} />
            <span>Profile</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => goAuth('login')}
            style={{
              background: 'none',
              border: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 1,
              height: '100%',
              color: 'rgba(255,255,255,0.45)',
              fontSize: '0.62rem',
              fontWeight: 700,
              gap: 3,
              cursor: 'pointer',
              transition: 'all 0.2s',
              padding: 0,
            }}
          >
            <UserCircle2 size={18} color="rgba(255,255,255,0.45)" />
            <span>Login</span>
          </button>
        )}
      </nav>

      {/* Customer Wallet & Passbook Modal */}
      <WalletPassbookModal isOpen={walletOpen} onClose={() => setWalletOpen(false)} />
    </>
  );
}
