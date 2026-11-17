import { ShieldCheck, ShieldAlert, LogOut, Terminal, Layers } from 'lucide-react';

export default function SuperAdminNavbar({ currentUser, onLogout }) {
  return (
    <header
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 64,
        background: 'rgba(10, 8, 18, 0.85)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid rgba(236, 72, 153, 0.25)',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        padding: '0 clamp(16px, 3vw, 32px)',
        boxShadow: '0 4px 30px rgba(0, 0, 0, 0.5), 0 0 20px rgba(236, 72, 153, 0.1)',
      }}
    >
      <div style={{ maxWidth: 1280, width: '100%', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'linear-gradient(135deg, rgba(236,72,153,0.2) 0%, rgba(168,85,247,0.2) 100%)',
              border: '1px solid rgba(236,72,153,0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ec4899',
              boxShadow: '0 0 15px rgba(236,72,153,0.3)',
            }}
          >
            <ShieldCheck size={22} />
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontFamily: "'Rajdhani', sans-serif", fontSize: '1.25rem', fontWeight: 800, color: '#fff', letterSpacing: '0.04em' }}>
                GAMEHUBSOFT
              </span>
              <span
                style={{
                  background: 'rgba(236,72,153,0.15)',
                  border: '1px solid #ec4899',
                  color: '#f472b6',
                  padding: '1px 7px',
                  borderRadius: 99,
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                }}
              >
                SUPER ADMIN
              </span>
            </div>
            <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.45)', letterSpacing: '0.06em' }}>
              Multi-Tenant Cloud Control Tower
            </div>
          </div>
        </div>

        {/* Right side status / auth */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {currentUser ? (
            <>
              <div
                style={{
                  padding: '5px 12px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 6px #22c55e' }} />
                <span style={{ fontSize: '0.75rem', color: '#fff', fontWeight: 600 }}>
                  {currentUser.email}
                </span>
              </div>

              <button
                type="button"
                onClick={onLogout}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(239,68,68,0.3)',
                  background: 'rgba(239,68,68,0.12)',
                  color: '#f87171',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  transition: 'all 0.15s ease',
                }}
              >
                <LogOut size={13} />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                background: 'rgba(236,72,153,0.1)',
                border: '1px solid rgba(236,72,153,0.3)',
                color: '#f472b6',
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.08em',
              }}
            >
              🔒 RESTRICTED PORTAL
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
