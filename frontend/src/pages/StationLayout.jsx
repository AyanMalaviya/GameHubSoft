import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  LayoutGrid, MapPin, Gamepad2, Search,
  Move, Save, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
  Loader2,
} from 'lucide-react';
import useStationsApi from '../hooks/useStationsApi';
import StationCircle from '../components/StationCircle';
import StationCard from '../components/StationCard';
import StationModal from '../components/StationModal';
import Navbar from '../components/Navbar';
import { clientConfig, getStoredVenueSlug } from '../config/clientConfig';
import useAuthStore from '../store/authStore';
import { getUserRole } from '../config/rolesConfig';
import { updateStation, getFloorplanPositions, saveFloorplanPositions } from '../lib/api';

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

function isRawId(str) {
  if (!str || typeof str !== 'string') return true;
  return str.startsWith('st_') || /^st[_-]/i.test(str) || /^[0-9a-f]{20,}$/i.test(str);
}

export default function StationLayout() {
  const { stations, isLoading, isError, isLiveConnected } = useStationsApi();
  const [selected, setSelected] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // ── Layout Views: ONLY Floor Plan ('bay') and Cards ('grid') ──
  const [layoutView, setLayoutView] = useState('bay'); // 'bay' | 'grid'

  // Custom Theme Accent
  const [themeAccent, setThemeAccent] = useState(clientConfig.accentColor || '#7c3aed');

  const user = useAuthStore(s => s.user);
  const storeRole = useAuthStore(s => s.role);

  // Role resolution: Admin vs Regular Viewer
  const userRole = useMemo(() => getUserRole(user?.email), [user?.email, storeRole]);
  const isAdmin = Boolean(storeRole === 'admin' || userRole.isSuperAdmin || userRole.isClientAdmin);

  // ── Floor Plan Coordinates & Repositioning Engine ──
  const [positions, setPositions] = useState({});
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedStationId, setSelectedStationId] = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [saveStatus, setSaveStatus] = useState(null); // 'saving' | 'saved' | 'error' | null
  const canvasRef = useRef(null);

  const currentVenueSlug = useMemo(() => getStoredVenueSlug() || 'gamezone', []);

  // Clean station display name & unit number helpers
  const getStationDisplayName = useCallback((s, idx) => {
    if (!s) return 'Station';
    if (s.name && !isRawId(s.name)) return s.name;
    if (s.stationName && !isRawId(s.stationName)) return s.stationName;
    const cleanNum = (typeof s.stationNumber === 'number' && Number.isFinite(s.stationNumber))
      ? s.stationNumber
      : (/^\d+$/).test(String(s.stationNumber || ''))
        ? Number(s.stationNumber)
        : (idx != null ? idx + 1 : null);
    return cleanNum ? `Station ${cleanNum}` : 'Gaming Station';
  }, []);

  const getStationUnitTag = useCallback((s, idx) => {
    if (!s) return '';
    const cleanNum = (typeof s.stationNumber === 'number' && Number.isFinite(s.stationNumber))
      ? s.stationNumber
      : (/^\d+$/).test(String(s.stationNumber || ''))
        ? Number(s.stationNumber)
        : (idx != null ? idx + 1 : null);
    return cleanNum ? `#${String(cleanNum).padStart(2, '0')}` : '';
  }, []);

  const sorted = useMemo(() => {
    return [...stations].sort((a, b) => {
      const numA = (typeof a.stationNumber === 'number' && Number.isFinite(a.stationNumber))
        ? a.stationNumber
        : (/^\d+$/).test(String(a.stationNumber || ''))
          ? Number(a.stationNumber)
          : 999;
      const numB = (typeof b.stationNumber === 'number' && Number.isFinite(b.stationNumber))
        ? b.stationNumber
        : (/^\d+$/).test(String(b.stationNumber || ''))
          ? Number(b.stationNumber)
          : 999;
      if (numA !== numB) return numA - numB;
      const nameA = (!isRawId(a.name) && a.name) || (!isRawId(a.stationName) && a.stationName) || '';
      const nameB = (!isRawId(b.name) && b.name) || (!isRawId(b.stationName) && b.stationName) || '';
      return nameA.localeCompare(nameB);
    });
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
    return sorted.filter((s, idx) => {
      const type = (s.type || s.stationType || '').toLowerCase();
      const matchesFilter = activeFilter === 'all' || type === activeFilter || (activeFilter === 'racing_sim' && type === 'racing');
      const cleanName = getStationDisplayName(s, idx).toLowerCase();
      const matchesSearch = !searchQuery ||
        cleanName.includes(searchQuery.toLowerCase()) ||
        (s.specs && s.specs.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.currentGame && s.currentGame.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.availableGames && s.availableGames.some(g => g.toLowerCase().includes(searchQuery.toLowerCase())));
      return matchesFilter && matchesSearch;
    });
  }, [sorted, activeFilter, searchQuery, getStationDisplayName]);

  const availableCount = stations.filter(s => s.status === 'available').length;
  const occupiedCount  = stations.filter(s => s.status === 'occupied').length;

  // ── Smart Coordinate Initialization & Sync ──
  const calculateDefaultPositions = useCallback((stationList) => {
    const coords = {};
    const total = stationList.length;
    if (total === 0) return coords;

    const cols = total <= 4 ? total : (total <= 8 ? 4 : (total <= 12 ? 4 : 5));
    const rows = Math.ceil(total / cols);

    stationList.forEach((s, idx) => {
      const id = String(s.id || s.stationNumber);
      const col = idx % cols;
      const row = Math.floor(idx / cols);

      const xSpan = cols > 1 ? 78 / (cols - 1) : 0;
      const ySpan = rows > 1 ? 60 / (rows - 1) : 0;

      const posX = cols === 1 ? 50 : Math.round(11 + col * xSpan);
      const posY = rows === 1 ? 50 : Math.round(20 + row * ySpan);

      coords[id] = { x: posX, y: posY };
    });

    return coords;
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadCoords() {
      if (stations.length === 0) return;

      const defaults = calculateDefaultPositions(stations);
      let loaded = {};

      // 1. From cloud Firestore positions
      try {
        const stored = await getFloorplanPositions(currentVenueSlug);
        if (stored && Object.keys(stored).length > 0) {
          loaded = { ...stored };
        }
      } catch {}

      // 2. From station records
      stations.forEach(s => {
        const id = String(s.id || s.stationNumber);
        if (s.coordinates?.x !== undefined && s.coordinates?.y !== undefined) {
          loaded[id] = { x: Number(s.coordinates.x), y: Number(s.coordinates.y) };
        }
      });

      // 3. Fallback to defaults for missing stations
      const resolved = {};
      stations.forEach(s => {
        const id = String(s.id || s.stationNumber);
        resolved[id] = loaded[id] || defaults[id] || { x: 50, y: 50 };
      });

      if (isMounted) {
        setPositions(resolved);
      }
    }

    loadCoords();
    return () => { isMounted = false; };
  }, [stations, currentVenueSlug, calculateDefaultPositions]);

  // ── Drag & Drop Repositioning Handlers ──
  const handleStationPointerDown = (station, e) => {
    if (!isEditMode) return;
    e.preventDefault();
    e.stopPropagation();
    const id = String(station.id || station.stationNumber);
    setDraggingId(id);
    setSelectedStationId(id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleCanvasPointerMove = (e) => {
    if (!isEditMode || !draggingId || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    const clampedX = Math.round(Math.max(6, Math.min(94, rawX)));
    const clampedY = Math.round(Math.max(10, Math.min(90, rawY)));

    setPositions(prev => ({
      ...prev,
      [draggingId]: { x: clampedX, y: clampedY },
    }));
  };

  const handleCanvasPointerUp = (e) => {
    if (draggingId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      setDraggingId(null);
    }
  };

  // ── Auto-alignment Presets ──
  const handleAutoAlignGrid = () => {
    const freshDefaults = calculateDefaultPositions(stations);
    setPositions(freshDefaults);
  };

  const handleAutoAlignCircle = () => {
    const coords = {};
    const total = stations.length;
    if (total === 0) return;
    const centerX = 50;
    const centerY = 50;
    const radiusX = 35;
    const radiusY = 32;

    stations.forEach((s, i) => {
      const id = String(s.id || s.stationNumber);
      const angle = (2 * Math.PI * i) / total - Math.PI / 2;
      const x = Math.round(centerX + radiusX * Math.cos(angle));
      const y = Math.round(centerY + radiusY * Math.sin(angle));
      coords[id] = { x, y };
    });
    setPositions(coords);
  };

  // ── Nudge & Fine-tuning ──
  const handleNudge = (dx, dy) => {
    if (!selectedStationId) return;
    setPositions(prev => {
      const cur = prev[selectedStationId] || { x: 50, y: 50 };
      const newX = Math.max(6, Math.min(94, cur.x + dx));
      const newY = Math.max(10, Math.min(90, cur.y + dy));
      return {
        ...prev,
        [selectedStationId]: { x: newX, y: newY },
      };
    });
  };

  // ── Save Positions to Cloud ──
  const handleSaveFloorplan = async () => {
    setSaveStatus('saving');
    try {
      if (user?.uid && isAdmin) {
        try {
          const { getUserProfile, createUserProfile } = await import('../hooks/useUserProfile');
          const prof = await getUserProfile(user.uid);
          if (!prof) {
            await createUserProfile(user.uid, {
              email: user.email,
              name: user.displayName || '',
            }, 'admin');
          } else if (prof.role !== 'admin') {
            const { updateUserProfile } = await import('../hooks/useUsers');
            await updateUserProfile(user.uid, { role: 'admin' });
          }
        } catch {}
      }

      await saveFloorplanPositions(currentVenueSlug, positions, user?.email);

      // Persist to individual station records
      const updatePromises = stations.map(s => {
        const id = String(s.id || s.stationNumber);
        const coords = positions[id];
        if (coords) {
          return updateStation(s.id, { coordinates: coords }).catch(() => null);
        }
        return Promise.resolve();
      });
      await Promise.all(updatePromises);

      setSaveStatus('saved');
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err) {
      console.error('[StationLayout] Save floorplan error:', err);
      setSaveStatus('error');
      setTimeout(() => setSaveStatus(null), 3500);
    }
  };

  const handleStationClick = (station, index) => {
    const id = String(station.id || station.stationNumber);
    if (isEditMode) {
      setSelectedStationId(id);
      return;
    }
    const idx = (typeof index === 'number')
      ? index
      : sorted.findIndex(s => (s.stationNumber ?? s.id) === (station.stationNumber ?? station.id));
    setSelected({ station, stationIndex: idx >= 0 ? idx : 0 });
  };

  const selectedStationObj = useMemo(() => {
    if (!selectedStationId) return null;
    return stations.find(s => String(s.id || s.stationNumber) === selectedStationId);
  }, [stations, selectedStationId]);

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

      <main style={{ flex: 1, position: 'relative', zIndex: 1, padding: '75px clamp(12px,2.5vw,28px) 60px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>

          {/* ── Content-First Minimalist Header (Modern Web Guidance) ── */}
          <div style={{ textAlign: 'center', marginBottom: 22 }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 14px',
              borderRadius: 99,
              background: `${themeAccent}14`,
              border: `1px solid ${themeAccent}33`,
              marginBottom: 8,
            }}>
              <span style={{ fontSize: '1rem' }}>{clientConfig.icon}</span>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: themeAccent, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                {clientConfig.brandName}
              </span>
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: isLiveConnected ? '#22c55e' : '#f59e0b',
                  boxShadow: isLiveConnected ? '0 0 8px #22c55e' : 'none',
                }}
                title={isLiveConnected ? 'Live Real-time Feed Connected' : 'Connecting to Live Feed'}
              />
            </div>

            <h1 style={{
              fontSize: 'clamp(1.6rem, 3vw, 2.3rem)',
              fontWeight: 800,
              color: '#fff',
              margin: '0 0 10px',
              letterSpacing: '-0.02em',
              fontFamily: "'Rajdhani', sans-serif",
            }}>
              Gaming Stations
            </h1>

            {/* Live Status Pill Strip */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(34,197,94,0.1)', padding: '3px 10px', borderRadius: 99, border: '1px solid rgba(34,197,94,0.22)' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 6px #22c55e' }} />
                <span style={{ fontSize: '0.72rem', color: '#4ade80', fontWeight: 700 }}>
                  {availableCount} Available
                </span>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(239,68,68,0.1)', padding: '3px 10px', borderRadius: 99, border: '1px solid rgba(239,68,68,0.22)' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ef4444', boxShadow: '0 0 6px #ef4444' }} />
                <span style={{ fontSize: '0.72rem', color: '#f87171', fontWeight: 700 }}>
                  {occupiedCount} In-Game
                </span>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: `${themeAccent}14`, padding: '3px 10px', borderRadius: 99, border: `1px solid ${themeAccent}28` }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: themeAccent, boxShadow: `0 0 6px ${themeAccent}` }} />
                <span style={{ fontSize: '0.72rem', color: '#fff', fontWeight: 700 }}>
                  {stations.length} Total Battlestations
                </span>
              </div>
            </div>
          </div>

          {/* ── Unified Controls Bar (View Switcher + Hardware Category Filters + Search) ── */}
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 14,
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.07)',
              marginBottom: 20,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            {/* Left: 2-Way View Switcher (Floor Plan vs Cards) */}
            <div style={{
              display: 'inline-flex',
              background: 'rgba(0,0,0,0.3)',
              padding: 3,
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.08)',
            }}>
              <button
                type="button"
                onClick={() => setLayoutView('bay')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: layoutView === 'bay' ? themeAccent : 'transparent',
                  color: layoutView === 'bay' ? '#fff' : 'rgba(255,255,255,0.6)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <MapPin size={13} />
                <span>Floor Plan</span>
              </button>

              <button
                type="button"
                onClick={() => setLayoutView('grid')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: layoutView === 'grid' ? themeAccent : 'transparent',
                  color: layoutView === 'grid' ? '#fff' : 'rgba(255,255,255,0.6)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <LayoutGrid size={13} />
                <span>Cards Layout</span>
              </button>
            </div>

            {/* Center: Hardware Category Filters */}
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                style={{
                  padding: '5px 12px',
                  borderRadius: 99,
                  border: activeFilter === 'all' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.08)',
                  background: activeFilter === 'all' ? `${themeAccent}26` : 'rgba(255,255,255,0.02)',
                  color: activeFilter === 'all' ? '#fff' : 'rgba(255,255,255,0.6)',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                ⚡ All ({stations.length})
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
                      border: isActive ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.08)',
                      background: isActive ? `${themeAccent}26` : 'rgba(255,255,255,0.02)',
                      color: isActive ? '#fff' : 'rgba(255,255,255,0.6)',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {conf.icon} {conf.label} ({count})
                  </button>
                );
              })}
            </div>

            {/* Right: Search Filter */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(255,255,255,0.04)',
              padding: '5px 12px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.08)',
            }}>
              <Search size={13} color="rgba(255,255,255,0.4)" />
              <input
                type="text"
                placeholder="Search stations, games..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#fff',
                  outline: 'none',
                  fontSize: '0.75rem',
                  width: 'clamp(130px, 16vw, 190px)',
                }}
              />
            </div>
          </div>

          {/* ── Floor Plan Admin Movement Bar (WHEN IN FLOOR PLAN VIEW) ── */}
          {layoutView === 'bay' && isAdmin && (
            <div
              style={{
                marginBottom: 16,
                padding: '10px 16px',
                borderRadius: 14,
                background: isEditMode
                  ? 'linear-gradient(90deg, rgba(168,85,247,0.15) 0%, rgba(56,189,248,0.12) 100%)'
                  : 'rgba(255,255,255,0.03)',
                border: isEditMode ? '1px solid rgba(168,85,247,0.45)' : '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setIsEditMode(prev => !prev)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '6px 14px',
                    borderRadius: 8,
                    border: isEditMode ? '1px solid #c084fc' : '1px solid rgba(255,255,255,0.15)',
                    background: isEditMode ? '#a855f7' : 'rgba(255,255,255,0.06)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.75rem',
                    cursor: 'pointer',
                  }}
                >
                  <Move size={13} />
                  <span>{isEditMode ? 'Exit Move Mode' : 'Move Stations'}</span>
                </button>

                {isEditMode && (
                  <>
                    <button
                      type="button"
                      onClick={handleAutoAlignGrid}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'rgba(255,255,255,0.04)',
                        color: '#fff',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Auto-Grid
                    </button>
                    <button
                      type="button"
                      onClick={handleAutoAlignCircle}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'rgba(255,255,255,0.04)',
                        color: '#fff',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Auto-Circle
                    </button>
                  </>
                )}
              </div>

              {/* Save Layout Button & Feedback */}
              {isEditMode && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {saveStatus === 'saved' && (
                    <span style={{ fontSize: '0.72rem', color: '#4ade80', fontWeight: 700 }}>
                      Positions Saved!
                    </span>
                  )}
                  {saveStatus === 'error' && (
                    <span style={{ fontSize: '0.72rem', color: '#f87171', fontWeight: 700 }}>
                      Save Failed!
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveFloorplan}
                    disabled={saveStatus === 'saving'}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 14px',
                      borderRadius: 8,
                      border: 'none',
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.75rem',
                      cursor: saveStatus === 'saving' ? 'wait' : 'pointer',
                      opacity: saveStatus === 'saving' ? 0.7 : 1,
                    }}
                  >
                    {saveStatus === 'saving' ? (
                      <Loader2 size={13} style={{ animation: 'spin 0.8s linear infinite' }} />
                    ) : (
                      <Save size={13} />
                    )}
                    <span>{saveStatus === 'saving' ? 'Saving...' : 'Save Positions'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════ */}
          {/* ── VIEW 1: INTERACTIVE FLOOR PLAN ── */}
          {/* ══════════════════════════════════════════════════════════ */}
          {layoutView === 'bay' && (
            <div style={{ position: 'relative' }}>
              <div
                ref={canvasRef}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                style={{
                  minHeight: 'clamp(520px, 66vh, 760px)',
                  position: 'relative',
                  borderRadius: 20,
                  overflow: 'hidden',
                  background: `
                    radial-gradient(circle at 50% 50%, rgba(124, 58, 237, 0.08) 0%, rgba(10, 8, 18, 0.98) 100%),
                    linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)
                  `,
                  backgroundSize: '100% 100%, 40px 40px, 40px 40px',
                  border: isEditMode ? '2px dashed #a855f7' : '1px solid rgba(124, 58, 237, 0.25)',
                  boxShadow: isEditMode ? '0 0 40px rgba(168, 85, 247, 0.18)' : '0 10px 40px rgba(0,0,0,0.5)',
                  userSelect: 'none',
                  touchAction: isEditMode ? 'none' : 'auto',
                }}
              >
                {/* Blueprint Entrance */}
                <div style={{
                  position: 'absolute',
                  top: 12,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 18px',
                  borderRadius: 99,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.09)',
                  color: 'rgba(255,255,255,0.5)',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  pointerEvents: 'none',
                  zIndex: 2,
                }}>
                  <span>🚪 Arena Entrance & Reception</span>
                </div>

                {/* Stations Rendered on Floor Plan Canvas */}
                {filteredStations.map((s, idx) => {
                  const id = String(s.id || s.stationNumber);
                  const pos = positions[id] || { x: 50, y: 50 };
                  const isSelected = selectedStationId === id;
                  const isDragging = draggingId === id;

                  return (
                    <StationCircle
                      key={id}
                      station={s}
                      index={idx}
                      position={pos}
                      isEditMode={isEditMode}
                      isSelected={isSelected}
                      isDragging={isDragging}
                      onPointerDown={handleStationPointerDown}
                      onClick={() => handleStationClick(s, idx)}
                    />
                  );
                })}

                {/* Empty State */}
                {filteredStations.length === 0 && (
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.4)', gap: 8 }}>
                    <MapPin size={32} />
                    <p style={{ margin: 0, fontSize: '0.86rem' }}>No battlestations match your filter criteria.</p>
                  </div>
                )}
              </div>

              {/* Station Fine-Tuning Inspector (In Admin Edit Mode) */}
              {isEditMode && selectedStationObj && (
                <div
                  style={{
                    marginTop: 14,
                    padding: '12px 18px',
                    borderRadius: 14,
                    background: 'rgba(15, 23, 42, 0.95)',
                    border: '1px solid rgba(168, 85, 247, 0.4)',
                    boxShadow: '0 8px 30px rgba(0,0,0,0.6)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#a855f7', boxShadow: '0 0 8px #a855f7' }} />
                    <div>
                      <span style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Selected Battlestation:
                      </span>
                      <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff' }}>
                        {getStationDisplayName(selectedStationObj)}
                      </div>
                    </div>
                  </div>

                  {/* Coordinate Inputs & Nudge Controls */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)' }}>
                        X:
                        <input
                          type="number"
                          min="6"
                          max="94"
                          value={positions[selectedStationId]?.x ?? 50}
                          onChange={(e) => {
                            const val = Math.max(6, Math.min(94, Number(e.target.value)));
                            setPositions(prev => ({
                              ...prev,
                              [selectedStationId]: { ...(prev[selectedStationId] || { y: 50 }), x: val },
                            }));
                          }}
                          style={{
                            width: 52,
                            marginLeft: 4,
                            padding: '3px 6px',
                            background: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.15)',
                            borderRadius: 6,
                            color: '#fff',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            textAlign: 'center',
                          }}
                        />
                        %
                      </label>

                      <label style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)' }}>
                        Y:
                        <input
                          type="number"
                          min="10"
                          max="90"
                          value={positions[selectedStationId]?.y ?? 50}
                          onChange={(e) => {
                            const val = Math.max(10, Math.min(90, Number(e.target.value)));
                            setPositions(prev => ({
                              ...prev,
                              [selectedStationId]: { ...(prev[selectedStationId] || { x: 50 }), y: val },
                            }));
                          }}
                          style={{
                            width: 52,
                            marginLeft: 4,
                            padding: '3px 6px',
                            background: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.15)',
                            borderRadius: 6,
                            color: '#fff',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            textAlign: 'center',
                          }}
                        />
                        %
                      </label>
                    </div>

                    {/* Nudge Buttons */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.4)', marginRight: 2 }}>Nudge:</span>
                      <button
                        type="button"
                        onClick={() => handleNudge(-1, 0)}
                        style={{ padding: '4px 7px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, color: '#fff', cursor: 'pointer' }}
                        title="Nudge Left"
                      >
                        <ArrowLeft size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudge(1, 0)}
                        style={{ padding: '4px 7px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, color: '#fff', cursor: 'pointer' }}
                        title="Nudge Right"
                      >
                        <ArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudge(0, -1)}
                        style={{ padding: '4px 7px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, color: '#fff', cursor: 'pointer' }}
                        title="Nudge Up"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudge(0, 1)}
                        style={{ padding: '4px 7px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, color: '#fff', cursor: 'pointer' }}
                        title="Nudge Down"
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedStationId(null)}
                      style={{
                        padding: '4px 10px',
                        background: 'none',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: 6,
                        color: 'rgba(255,255,255,0.5)',
                        fontSize: '0.7rem',
                        cursor: 'pointer',
                      }}
                    >
                      Deselect
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════ */}
          {/* ── VIEW 2: CARDS LAYOUT (Accessible to All Users) ── */}
          {/* ══════════════════════════════════════════════════════════ */}
          {layoutView === 'grid' && (
            <div>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                gap: 18,
              }}>
                {filteredStations.map((s, idx) => (
                  <StationCard
                    key={s.id || idx}
                    station={s}
                    index={idx}
                    accentColor={themeAccent}
                    onSelect={() => handleStationClick(s, idx)}
                  />
                ))}
              </div>

              {filteredStations.length === 0 && (
                <div style={{
                  padding: '60px 20px',
                  textAlign: 'center',
                  background: 'rgba(255,255,255,0.02)',
                  borderRadius: 16,
                  border: '1px solid rgba(255,255,255,0.06)',
                  color: 'rgba(255,255,255,0.4)',
                }}>
                  <Gamepad2 size={36} style={{ margin: '0 auto 10px', opacity: 0.5 }} />
                  <p style={{ margin: 0, fontSize: '0.88rem' }}>No battlestations match your search or filter.</p>
                </div>
              )}
            </div>
          )}

        </div>
      </main>

      {/* Station Modal for Booking */}
      <StationModal
        station={selected?.station ?? null}
        stationIndex={selected?.stationIndex ?? null}
        onClose={() => setSelected(null)}
      />

    </div>
  );
}
