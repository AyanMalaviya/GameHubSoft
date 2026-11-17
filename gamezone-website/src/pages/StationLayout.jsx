import { useState, useMemo } from 'react';
import {
  LayoutGrid, Grid3X3, List, MapPin, Sparkles,
  Zap, Gamepad2, Shield, Clock, Flame, ChevronRight,
  Filter, Cpu, CheckCircle2, XCircle, Search, HelpCircle,
  MessageSquare, Send, Check,
} from 'lucide-react';
import useStationsApi from '../hooks/useStationsApi';
import StationCircle from '../components/StationCircle';
import StationModal from '../components/StationModal';
import Navbar from '../components/Navbar';
import { clientConfig } from '../config/clientConfig';
import useAuthStore from '../store/authStore';

const TYPE_CONFIG = {
  all: { label: 'All Units', icon: '⚡' },
  pc_gaming: { label: 'PC Battlestations', icon: '🖥️' },
  ps5: { label: 'PS5 Consoles', icon: '🎮' },
  racing_sim: { label: 'Racing Simulators', icon: '🏁' },
  racing: { label: 'Racing Simulators', icon: '🏁' },
  vr_arena: { label: 'VR Arena', icon: '🥽' },
  turf: { label: 'Sports Turf', icon: '⚽' },
  snooker: { label: 'Snooker & Pool', icon: '🎱' },
};

export default function StationLayout() {
  const { stations, isLoading, isError, isLiveConnected } = useStationsApi();
  const [selected, setSelected] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // ── Layout View Options ──
  // 'grid' (3D Cyber Cards) | 'zones' (Arena Pods) | 'table' (Competitive List) | 'bay' (Floor Plan)
  const [layoutView, setLayoutView] = useState('grid');

  // Custom Theme Accent
  const [themeAccent, setThemeAccent] = useState(clientConfig.accentColor || '#7c3aed');

  // Ask Developer Modal
  const [showDeveloperModal, setShowDeveloperModal] = useState(false);
  const [devRequestSent, setDevRequestSent] = useState(false);
  const [devMessage, setDevMessage] = useState('');
  const user = useAuthStore(s => s.user);

  const sorted = useMemo(() => {
    return [...stations].sort((a, b) => Number(a.stationNumber ?? a.id) - Number(b.stationNumber ?? b.id));
  }, [stations]);

  // Extract distinct station types present in the venue
  const stationTypes = useMemo(() => {
    const types = new Set();
    stations.forEach(s => {
      const t = (s.type || s.stationType || 'ps5').toLowerCase();
      types.add(t);
    });
    return Array.from(types);
  }, [stations]);

  // Filter & Search
  const filteredStations = useMemo(() => {
    return sorted.filter(s => {
      const type = (s.type || s.stationType || '').toLowerCase();
      const matchesFilter = activeFilter === 'all' || type === activeFilter || (activeFilter === 'racing_sim' && type === 'racing');
      const matchesSearch = !searchQuery ||
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.specs && s.specs.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.currentGame && s.currentGame.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.availableGames && s.availableGames.some(g => g.toLowerCase().includes(searchQuery.toLowerCase())));
      return matchesFilter && matchesSearch;
    });
  }, [sorted, activeFilter, searchQuery]);

  // Group by Zones (for 'zones' view)
  const groupedZones = useMemo(() => {
    const groups = {};
    filteredStations.forEach(s => {
      const t = (s.type || s.stationType || 'other').toLowerCase();
      const key = t.includes('racing') ? 'racing_sim' : t;
      if (!groups[key]) groups[key] = [];
      groups[key].push(s);
    });
    return groups;
  }, [filteredStations]);

  const availableCount = stations.filter(s => s.status === 'available').length;
  const occupiedCount  = stations.filter(s => s.status === 'occupied').length;

  const handleSelect = (station) => {
    const stationIndex = sorted.findIndex(s => (s.stationNumber ?? s.id) === (station.stationNumber ?? station.id));
    setSelected({ station, stationIndex: stationIndex >= 0 ? stationIndex : 0 });
  };

  const handleDeveloperSubmit = (e) => {
    e.preventDefault();
    setDevRequestSent(true);
    setTimeout(() => {
      setShowDeveloperModal(false);
      setDevRequestSent(false);
      setDevMessage('');
    }, 2400);
  };

  return (
    <div style={{ minHeight: '100dvh', background: '#0a0812', color: '#e2e8f0', display: 'flex', flexDirection: 'column' }}>
      <Navbar />

      {/* Atmospheric Background Glow */}
      <div aria-hidden style={{
        position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 0,
        background: `
          radial-gradient(ellipse 60% 40% at 50% 0%, ${themeAccent}18 0%, transparent 70%),
          radial-gradient(ellipse 40% 30% at 90% 90%, rgba(56,189,248,0.06) 0%, transparent 60%)
        `,
      }} />

      <main style={{ flex: 1, position: 'relative', zIndex: 1, padding: '80px clamp(16px,3vw,32px) 60px' }}>
        <div style={{ maxWidth: 1180, margin: '0 auto' }}>

          {/* ── Venue Hero Header ── */}
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '4px 14px', borderRadius: 99, background: `${themeAccent}1a`, border: `1px solid ${themeAccent}40`, marginBottom: 12 }}>
              <span style={{ fontSize: '1rem' }}>{clientConfig.icon}</span>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: themeAccent, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                {clientConfig.brandName}
              </span>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: isLiveConnected ? '#22c55e' : '#f59e0b', boxShadow: isLiveConnected ? '0 0 8px #22c55e' : 'none' }} title="Live SSE Feed" />
            </div>

            <h1 style={{ fontSize: 'clamp(1.6rem, 3vw, 2.4rem)', fontWeight: 800, color: '#fff', margin: '0 0 8px', letterSpacing: '0.01em' }}>
              Station Availability & Instant Booking
            </h1>
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.85rem', margin: '0 auto', maxWidth: 560 }}>
              {clientConfig.tagline} • Select any battlestation below to view real-time availability and reserve instantly.
            </p>

            {/* Live Count Pill */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, marginTop: 14, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 6px #22c55e' }} />
                <span style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.7)', fontWeight: 600 }}>
                  {availableCount} Available Now
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444', boxShadow: '0 0 6px #ef4444' }} />
                <span style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.7)', fontWeight: 600 }}>
                  {occupiedCount} In-Game
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: themeAccent, boxShadow: `0 0 6px ${themeAccent}` }} />
                <span style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.7)', fontWeight: 600 }}>
                  {stations.length} Total Units
                </span>
              </div>
            </div>
          </div>

          {/* ── Layout & View Customizer Control Bar ── */}
          <div
            style={{
              padding: '12px 18px',
              borderRadius: 14,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.08)',
              marginBottom: 24,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 14,
            }}
          >
            {/* Left: View Mode Switcher */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.08em', marginRight: 4 }}>
                Layout View:
              </span>

              <button
                type="button"
                onClick={() => setLayoutView('grid')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: layoutView === 'grid' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                  background: layoutView === 'grid' ? `${themeAccent}26` : 'transparent',
                  color: layoutView === 'grid' ? '#fff' : 'rgba(255,255,255,0.6)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <LayoutGrid size={13} color={layoutView === 'grid' ? themeAccent : 'currentColor'} />
                <span>3D Cyber Cards</span>
              </button>

              <button
                type="button"
                onClick={() => setLayoutView('zones')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: layoutView === 'zones' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                  background: layoutView === 'zones' ? `${themeAccent}26` : 'transparent',
                  color: layoutView === 'zones' ? '#fff' : 'rgba(255,255,255,0.6)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <Grid3X3 size={13} color={layoutView === 'zones' ? themeAccent : 'currentColor'} />
                <span>Arena Pods</span>
              </button>

              <button
                type="button"
                onClick={() => setLayoutView('table')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: layoutView === 'table' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                  background: layoutView === 'table' ? `${themeAccent}26` : 'transparent',
                  color: layoutView === 'table' ? '#fff' : 'rgba(255,255,255,0.6)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <List size={13} color={layoutView === 'table' ? themeAccent : 'currentColor'} />
                <span>Competitive List</span>
              </button>

              <button
                type="button"
                onClick={() => setLayoutView('bay')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: layoutView === 'bay' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                  background: layoutView === 'bay' ? `${themeAccent}26` : 'transparent',
                  color: layoutView === 'bay' ? '#fff' : 'rgba(255,255,255,0.6)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <MapPin size={13} color={layoutView === 'bay' ? themeAccent : 'currentColor'} />
                <span>Floor Plan</span>
              </button>
            </div>

            {/* Right: Search Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.06)', padding: '5px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)' }}>
              <Search size={13} color="rgba(255,255,255,0.4)" />
              <input
                type="text"
                placeholder="Search games, specs, units..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#fff',
                  outline: 'none',
                  fontSize: '0.78rem',
                  width: 180,
                }}
              />
            </div>
          </div>

          {/* ── Category Chips Filter ── */}
          {stationTypes.length > 1 && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 24, overflowX: 'auto', paddingBottom: 4 }}>
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                style={{
                  padding: '5px 12px',
                  borderRadius: 99,
                  border: activeFilter === 'all' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                  background: activeFilter === 'all' ? `${themeAccent}22` : 'rgba(255,255,255,0.03)',
                  color: activeFilter === 'all' ? '#fff' : 'rgba(255,255,255,0.6)',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                ⚡ All Units ({stations.length})
              </button>

              {stationTypes.map(type => {
                const conf = TYPE_CONFIG[type] || { label: type.toUpperCase(), icon: '🎮' };
                const count = stations.filter(s => (s.type || s.stationType || '').toLowerCase() === type).length;
                const isActive = activeFilter === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setActiveFilter(type)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: 99,
                      border: isActive ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                      background: isActive ? `${themeAccent}22` : 'rgba(255,255,255,0.03)',
                      color: isActive ? '#fff' : 'rgba(255,255,255,0.6)',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {conf.icon} {conf.label} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {/* ══════════ VIEW 1: 3D CYBER CARDS (DEFAULT) ══════════ */}
          {layoutView === 'grid' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 18 }}>
              {filteredStations.map((s) => {
                const isOccupied = s.status === 'occupied';
                return (
                  <div
                    key={s.id || s.stationNumber}
                    onClick={() => handleSelect(s)}
                    style={{
                      background: 'rgba(255,255,255,0.02)',
                      border: `1px solid ${isOccupied ? 'rgba(239,68,68,0.3)' : `${themeAccent}33`}`,
                      borderRadius: 16,
                      padding: '20px',
                      cursor: 'pointer',
                      transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                      boxShadow: isOccupied ? 'none' : `0 4px 20px ${themeAccent}12`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      position: 'relative',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = 'translateY(-4px)';
                      e.currentTarget.style.borderColor = themeAccent;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = 'translateY(0)';
                      e.currentTarget.style.borderColor = isOccupied ? 'rgba(239,68,68,0.3)' : `${themeAccent}33`;
                    }}
                  >
                    <div>
                      {/* Card Header: Unit & Status */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 800, color: themeAccent, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                          Unit #{s.stationNumber ?? s.id}
                        </span>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: 99,
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            background: isOccupied ? 'rgba(239,68,68,0.15)' : 'rgba(34,197,94,0.15)',
                            color: isOccupied ? '#f87171' : '#4ade80',
                            border: `1px solid ${isOccupied ? 'rgba(239,68,68,0.3)' : 'rgba(34,197,94,0.3)'}`,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <span style={{ width: 5, height: 5, borderRadius: '50%', background: isOccupied ? '#ef4444' : '#22c55e' }} />
                          {isOccupied ? 'IN-GAME' : 'AVAILABLE'}
                        </span>
                      </div>

                      {/* Station Name & Rate */}
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', margin: '0 0 6px' }}>
                        {s.name}
                      </h3>
                      <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fbbf24', marginBottom: 12 }}>
                        ₹{s.hourlyRate ?? 100} <span style={{ fontSize: '0.68rem', fontWeight: 500, color: 'rgba(255,255,255,0.4)' }}>/ hour</span>
                      </div>

                      {/* Hardware Specs Badge */}
                      {s.specs && (
                        <div style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'rgba(255,255,255,0.03)',
                          border: '1px solid rgba(255,255,255,0.06)',
                          fontSize: '0.72rem',
                          color: 'rgba(255,255,255,0.7)',
                          lineHeight: 1.4,
                          marginBottom: 12,
                        }}>
                          ⚡ {s.specs}
                        </div>
                      )}

                      {/* Installed Games Tags */}
                      {s.availableGames && s.availableGames.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 16 }}>
                          {s.availableGames.slice(0, 3).map((g, i) => (
                            <span key={i} style={{ background: 'rgba(255,255,255,0.06)', padding: '2px 6px', borderRadius: 4, fontSize: '0.65rem', color: '#c4b5fd' }}>
                              🎮 {g}
                            </span>
                          ))}
                          {s.availableGames.length > 3 && (
                            <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', padding: '2px 4px' }}>
                              +{s.availableGames.length - 3} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Book Now Button */}
                    <button
                      type="button"
                      style={{
                        width: '100%',
                        padding: '10px',
                        borderRadius: 8,
                        border: 'none',
                        background: isOccupied ? 'rgba(255,255,255,0.08)' : `linear-gradient(135deg, ${themeAccent} 0%, #4f46e5 100%)`,
                        color: isOccupied ? 'rgba(255,255,255,0.4)' : '#fff',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        boxShadow: isOccupied ? 'none' : `0 4px 14px ${themeAccent}33`,
                      }}
                    >
                      {isOccupied ? 'Check Upcoming Slots' : 'Reserve Station'}
                      <ChevronRight size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* ══════════ VIEW 2: ARENA PODS (GROUPED BY CATEGORY) ══════════ */}
          {layoutView === 'zones' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
              {Object.entries(groupedZones).map(([zoneKey, zoneStations]) => {
                const conf = TYPE_CONFIG[zoneKey] || { label: zoneKey.toUpperCase(), icon: '🎯' };
                return (
                  <div
                    key={zoneKey}
                    style={{
                      background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.06)',
                      borderRadius: 18,
                      padding: '24px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18, borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: 12 }}>
                      <span style={{ fontSize: '1.4rem' }}>{conf.icon}</span>
                      <div>
                        <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                          {conf.label} Arena
                        </h2>
                        <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.4)' }}>
                          {zoneStations.length} units in this pod
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>
                      {zoneStations.map((s) => (
                        <div
                          key={s.id || s.stationNumber}
                          onClick={() => handleSelect(s)}
                          style={{
                            padding: '14px',
                            borderRadius: 12,
                            background: 'rgba(255,255,255,0.03)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                            <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#fff' }}>{s.name}</span>
                            <span style={{ fontSize: '0.7rem', color: s.status === 'available' ? '#4ade80' : '#f87171', fontWeight: 700 }}>
                              {s.status === 'available' ? '● Open' : '● In-Use'}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.75rem', color: '#fbbf24', fontWeight: 700, marginBottom: 6 }}>
                            ₹{s.hourlyRate}/hr
                          </div>
                          {s.specs && (
                            <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.6)', lineHeight: 1.3 }}>
                              {s.specs.slice(0, 50)}...
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ══════════ VIEW 3: COMPETITIVE LIST TABLE ══════════ */}
          {layoutView === 'table' && (
            <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 14, border: '1px solid rgba(255,255,255,0.06)', overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.5)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <th style={{ padding: '12px 16px' }}>UNIT</th>
                    <th style={{ padding: '12px 16px' }}>STATION NAME</th>
                    <th style={{ padding: '12px 16px' }}>CATEGORY</th>
                    <th style={{ padding: '12px 16px' }}>HARDWARE SPECS</th>
                    <th style={{ padding: '12px 16px' }}>RATE</th>
                    <th style={{ padding: '12px 16px' }}>STATUS</th>
                    <th style={{ padding: '12px 16px', textAlign: 'right' }}>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStations.map((s) => (
                    <tr
                      key={s.id || s.stationNumber}
                      onClick={() => handleSelect(s)}
                      style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', cursor: 'pointer' }}
                    >
                      <td style={{ padding: '12px 16px', fontWeight: 700, color: themeAccent }}>
                        #{s.stationNumber ?? s.id}
                      </td>
                      <td style={{ padding: '12px 16px', fontWeight: 600, color: '#fff' }}>
                        {s.name}
                      </td>
                      <td style={{ padding: '12px 16px', color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', fontSize: '0.72rem' }}>
                        {s.type}
                      </td>
                      <td style={{ padding: '12px 16px', color: 'rgba(255,255,255,0.6)', fontSize: '0.72rem', maxWidth: 280 }}>
                        {s.specs || '—'}
                      </td>
                      <td style={{ padding: '12px 16px', fontWeight: 700, color: '#fbbf24' }}>
                        ₹{s.hourlyRate}/hr
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span style={{
                          padding: '3px 8px', borderRadius: 99, fontSize: '0.68rem', fontWeight: 700,
                          background: s.status === 'available' ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                          color: s.status === 'available' ? '#4ade80' : '#f87171',
                        }}>
                          {s.status.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        <button
                          type="button"
                          style={{
                            padding: '5px 12px',
                            borderRadius: 6,
                            border: 'none',
                            background: s.status === 'available' ? themeAccent : 'rgba(255,255,255,0.1)',
                            color: '#fff',
                            fontWeight: 700,
                            fontSize: '0.75rem',
                            cursor: 'pointer',
                          }}
                        >
                          Book
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ══════════ VIEW 4: BAY & FLOOR PLAN ══════════ */}
          {layoutView === 'bay' && (
            <div style={{
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 20,
              padding: 'clamp(28px,4vw,52px) clamp(16px,3vw,40px)',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              gap: 'clamp(24px,3.5vw,40px)',
            }}>
              <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: 'clamp(14px, 2.5vw, 24px)',
                padding: '8px 0',
              }}>
                {filteredStations.map(s => (
                  <StationCircle key={s.id || s.stationNumber} station={s} onClick={handleSelect} />
                ))}
              </div>
            </div>
          )}

          {/* ── ASK DEVELOPER FOR CUSTOM LAYOUT (BOTTOM SECTION) ── */}
          <div
            style={{
              marginTop: 48,
              padding: '24px 28px',
              borderRadius: 18,
              background: 'linear-gradient(135deg, rgba(124,58,237,0.1) 0%, rgba(2,132,199,0.08) 100%)',
              border: '1px solid rgba(124,58,237,0.25)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 20,
              boxShadow: '0 10px 40px rgba(0,0,0,0.4)',
            }}
          >
            <div style={{ maxWidth: 640 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Sparkles size={18} color="#c084fc" />
                <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                  Need a Bespoke Venue Layout or Interactive 3D Arena Map?
                </h3>
              </div>
              <p style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.65)', margin: 0, lineHeight: 1.5 }}>
                Have a 2-floor gaming arena, sponsor brand placement, custom RGB sync, or need an interactive 3D floor plan mapped to your real tables and bays? Our engineering team builds custom layout engines for your venue.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowDeveloperModal(true)}
              style={{
                padding: '11px 22px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #7c3aed 0%, #0284c7 100%)',
                color: '#fff',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                boxShadow: '0 4px 18px rgba(124,58,237,0.35)',
              }}
            >
              <MessageSquare size={16} />
              Ask Developer for Custom Layout
            </button>
          </div>

        </div>
      </main>

      {/* Station Modal for Booking */}
      <StationModal
        station={selected?.station ?? null}
        stationIndex={selected?.stationIndex ?? null}
        onClose={() => setSelected(null)}
      />

      {/* Developer Inquiry Modal */}
      {showDeveloperModal && (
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
            padding: 20,
          }}
        >
          <div
            style={{
              width: 'min(500px, 100%)',
              background: '#0e0b1a',
              border: '1px solid rgba(124,58,237,0.4)',
              borderRadius: 20,
              padding: '24px 28px',
              boxShadow: '0 24px 80px rgba(0,0,0,0.9), 0 0 50px rgba(124,58,237,0.2)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Sparkles size={20} color="#c084fc" />
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                  Custom Layout Request
                </h3>
              </div>
              <button
                onClick={() => setShowDeveloperModal(false)}
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            {devRequestSent ? (
              <div style={{ textAlign: 'center', padding: '24px 0' }}>
                <CheckCircle2 size={48} color="#22c55e" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff' }}>Request Dispatched!</div>
                <div style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.6)', marginTop: 6 }}>
                  Our lead developer (ayanmalaviya111@gmail.com) has received your venue specifications.
                </div>
              </div>
            ) : (
              <form onSubmit={handleDeveloperSubmit}>
                <p style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.65)', lineHeight: 1.5, marginBottom: 16 }}>
                  Tell us about your physical venue dimensions, floor zoning, desired 3D camera angles, or custom sponsor branding.
                </p>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                    YOUR VENUE & EMAIL
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={`${clientConfig.brandName} (${user?.email || 'Admin'})`}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: 'rgba(255,255,255,0.7)',
                      fontSize: '0.82rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div style={{ marginBottom: 18 }}>
                  <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                    DESCRIBE YOUR CUSTOM LAYOUT REQUIREMENTS *
                  </label>
                  <textarea
                    required
                    rows={4}
                    placeholder="e.g. We have 14 PC setups in two facing rows, 4 PS5 VIP couch booths along the back wall, and 2 racing cockpits at the entrance. We'd love an interactive 3D floor map with live LED station status..."
                    value={devMessage}
                    onChange={(e) => setDevMessage(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(124,58,237,0.3)',
                      color: '#fff',
                      fontSize: '0.82rem',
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
                    padding: '12px',
                    borderRadius: 10,
                    border: 'none',
                    background: 'linear-gradient(135deg, #7c3aed 0%, #0284c7 100%)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <Send size={15} /> Submit Request to Lead Developer
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
