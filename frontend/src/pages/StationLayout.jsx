import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  LayoutGrid, Grid3X3, List, MapPin, Sparkles,
  Zap, Gamepad2, Shield, Clock, Flame, ChevronRight,
  Filter, Cpu, CheckCircle2, XCircle, Search, HelpCircle,
  MessageSquare, Send, Check, Move, Save, RotateCcw,
  Sliders, Eye, Edit3, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
  Compass, Loader2,
} from 'lucide-react';
import useStationsApi from '../hooks/useStationsApi';
import StationCircle from '../components/StationCircle';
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

export default function StationLayout() {
  const { stations, isLoading, isError, isLiveConnected } = useStationsApi();
  const [selected, setSelected] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // ── Layout View Options ──
  // Default is 'bay' (Floor Plan).
  // Non-admin viewers are locked to 'bay' (Floor Plan only).
  const [layoutView, setLayoutView] = useState('bay');

  // Custom Theme Accent
  const [themeAccent, setThemeAccent] = useState(clientConfig.accentColor || '#7c3aed');

  // Ask Developer Modal
  const [showDeveloperModal, setShowDeveloperModal] = useState(false);
  const [devRequestSent, setDevRequestSent] = useState(false);
  const [devMessage, setDevMessage] = useState('');
  const user = useAuthStore(s => s.user);

  // Role resolution: Admin vs Regular Viewer
  const userRole = useMemo(() => getUserRole(user?.email), [user?.email]);
  const isAdmin = Boolean(userRole.isSuperAdmin || userRole.isClientAdmin);

  // Viewers ONLY see Floor Plan ('bay')
  const activeLayoutView = isAdmin ? layoutView : 'bay';

  // ── Floor Plan Coordinates & Repositioning Engine ──
  const [positions, setPositions] = useState({});
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedStationId, setSelectedStationId] = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [saveStatus, setSaveStatus] = useState(null); // 'saving' | 'saved' | 'error' | null
  const canvasRef = useRef(null);

  const currentVenueSlug = useMemo(() => getStoredVenueSlug() || 'gamezone', []);

  const sorted = useMemo(() => {
    return [...stations].sort((a, b) => {
      const numA = (typeof a.stationNumber === 'number' || /^\d+$/.test(String(a.stationNumber || ''))) ? Number(a.stationNumber) : 999;
      const numB = (typeof b.stationNumber === 'number' || /^\d+$/.test(String(b.stationNumber || ''))) ? Number(b.stationNumber) : 999;
      if (numA !== numB) return numA - numB;
      const nameA = a.name || a.stationName || '';
      const nameB = b.name || b.stationName || '';
      return nameA.localeCompare(nameB);
    });
  }, [stations]);

  // Clean station display name & unit number helpers
  const getStationDisplayName = (s) => {
    if (!s) return 'Station';
    if (s.name) return s.name;
    if (s.stationName) return s.stationName;
    const cleanNum = (typeof s.stationNumber === 'number' || /^\d+$/.test(String(s.stationNumber || ''))) ? s.stationNumber : null;
    return cleanNum ? `Station ${cleanNum}` : 'Station';
  };

  const getStationUnitTag = (s) => {
    if (!s) return '';
    const cleanNum = (typeof s.stationNumber === 'number' || /^\d+$/.test(String(s.stationNumber || ''))) ? s.stationNumber : null;
    return cleanNum ? `#${cleanNum}` : '';
  };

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
      const stationName = (s.name || s.stationName || '').toLowerCase();
      const matchesSearch = !searchQuery ||
        stationName.includes(searchQuery.toLowerCase()) ||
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

      const xStep = cols > 1 ? 78 / (cols - 1) : 0;
      const yStep = rows > 1 ? 60 / (rows - 1) : 0;

      const x = cols === 1 ? 50 : Math.round(11 + col * xStep);
      const y = rows === 1 ? 50 : Math.round(20 + row * yStep);

      coords[id] = { x, y };
    });
    return coords;
  }, []);

  useEffect(() => {
    let isMounted = true;
    async function loadCoords() {
      if (stations.length === 0) return;
      const defaults = calculateDefaultPositions(stations);
      let loaded = {};

      // 1. From local API/storage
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
      const merged = {};
      stations.forEach(s => {
        const id = String(s.id || s.stationNumber);
        merged[id] = loaded[id] || defaults[id] || { x: 50, y: 50 };
      });

      if (isMounted) {
        setPositions(prev => ({ ...defaults, ...loaded, ...prev, ...merged }));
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

  // ── Save Positions to Cloud & Local Cache ──
  const handleSaveFloorplan = async () => {
    setSaveStatus('saving');
    try {
      await saveFloorplanPositions(currentVenueSlug, positions, user?.email);

      // Also persist to individual station records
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

  const handleStationClick = (station) => {
    const id = String(station.id || station.stationNumber);
    if (isEditMode) {
      setSelectedStationId(id);
      return;
    }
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

          {/* ── Venue Hero Header ── */}
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '4px 14px', borderRadius: 99, background: `${themeAccent}1a`, border: `1px solid ${themeAccent}40`, marginBottom: 10 }}>
              <span style={{ fontSize: '1rem' }}>{clientConfig.icon}</span>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: themeAccent, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                {clientConfig.brandName}
              </span>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: isLiveConnected ? '#22c55e' : '#f59e0b', boxShadow: isLiveConnected ? '0 0 8px #22c55e' : 'none' }} title="Live SSE Feed" />
            </div>

            <h1 style={{ fontSize: 'clamp(1.5rem, 2.8vw, 2.2rem)', fontWeight: 800, color: '#fff', margin: '0 0 6px', letterSpacing: '0.01em' }}>
              {isAdmin ? 'Arena Floor Plan & Station Availability' : 'Interactive Arena Floor Plan'}
            </h1>
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.82rem', margin: '0 auto', maxWidth: 580 }}>
              {clientConfig.tagline} • Click on any battlestation across the arena floor to inspect live status and reserve your slot.
            </p>

            {/* Live Count Pill */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(34,197,94,0.1)', padding: '3px 10px', borderRadius: 99, border: '1px solid rgba(34,197,94,0.25)' }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 6px #22c55e' }} />
                <span style={{ fontSize: '0.72rem', color: '#4ade80', fontWeight: 700 }}>
                  {availableCount} Available Now
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(239,68,68,0.1)', padding: '3px 10px', borderRadius: 99, border: '1px solid rgba(239,68,68,0.25)' }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#ef4444', boxShadow: '0 0 6px #ef4444' }} />
                <span style={{ fontSize: '0.72rem', color: '#f87171', fontWeight: 700 }}>
                  {occupiedCount} In-Game
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: `${themeAccent}18`, padding: '3px 10px', borderRadius: 99, border: `1px solid ${themeAccent}33` }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: themeAccent, boxShadow: `0 0 6px ${themeAccent}` }} />
                <span style={{ fontSize: '0.72rem', color: '#fff', fontWeight: 700 }}>
                  {stations.length} Total Battlestations
                </span>
              </div>
            </div>
          </div>

          {/* ── Admin Mode Toolbar / View Switcher (ONLY for Admins) ── */}
          {isAdmin && (
            <div
              style={{
                padding: '10px 16px',
                borderRadius: 14,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                marginBottom: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              {/* Left: View Mode Switcher (Admins can audit views) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.08em', marginRight: 4 }}>
                  Admin View:
                </span>

                <button
                  type="button"
                  onClick={() => setLayoutView('bay')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 12px',
                    borderRadius: 8,
                    border: layoutView === 'bay' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                    background: layoutView === 'bay' ? `${themeAccent}26` : 'transparent',
                    color: layoutView === 'bay' ? '#fff' : 'rgba(255,255,255,0.6)',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <MapPin size={13} color={layoutView === 'bay' ? themeAccent : 'currentColor'} />
                  <span>Interactive Floor Plan</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLayoutView('grid')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 12px',
                    borderRadius: 8,
                    border: layoutView === 'grid' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                    background: layoutView === 'grid' ? `${themeAccent}26` : 'transparent',
                    color: layoutView === 'grid' ? '#fff' : 'rgba(255,255,255,0.6)',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer',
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
                    padding: '5px 12px',
                    borderRadius: 8,
                    border: layoutView === 'zones' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                    background: layoutView === 'zones' ? `${themeAccent}26` : 'transparent',
                    color: layoutView === 'zones' ? '#fff' : 'rgba(255,255,255,0.6)',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer',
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
                    padding: '5px 12px',
                    borderRadius: 8,
                    border: layoutView === 'table' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                    background: layoutView === 'table' ? `${themeAccent}26` : 'transparent',
                    color: layoutView === 'table' ? '#fff' : 'rgba(255,255,255,0.6)',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <List size={13} color={layoutView === 'table' ? themeAccent : 'currentColor'} />
                  <span>List Table</span>
                </button>
              </div>

              {/* Admin Privileges Badge */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '3px 8px', borderRadius: 6, background: '#ec489922', color: '#f472b6', border: '1px solid #ec489944' }}>
                  ADMIN ACCESS
                </span>
              </div>
            </div>
          )}

          {/* ── Floor Plan Admin Control Bar (WHEN IN FLOOR PLAN VIEW) ── */}
          {activeLayoutView === 'bay' && isAdmin && (
            <div
              style={{
                marginBottom: 16,
                padding: '12px 18px',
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
                    gap: 6,
                    padding: '7px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: isEditMode ? '#a855f7' : 'rgba(255,255,255,0.08)',
                    color: '#fff',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    boxShadow: isEditMode ? '0 0 15px rgba(168,85,247,0.4)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {isEditMode ? <Eye size={14} /> : <Edit3 size={14} />}
                  <span>{isEditMode ? 'Exit Move Mode' : 'Move & Position Stations'}</span>
                </button>

                {isEditMode && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleAutoAlignGrid}
                      title="Evenly distribute stations in a clean grid"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '6px 12px',
                        borderRadius: 8,
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        color: 'rgba(255,255,255,0.8)',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <RotateCcw size={12} />
                      <span>Grid Layout</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleAutoAlignCircle}
                      title="Arrange stations in a futuristic arena circle"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '6px 12px',
                        borderRadius: 8,
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        color: 'rgba(255,255,255,0.8)',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <Compass size={12} />
                      <span>Arena Circle</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Save Layout Button & Feedback */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {saveStatus === 'saved' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#4ade80', fontSize: '0.74rem', fontWeight: 700 }}>
                    <CheckCircle2 size={14} />
                    <span>Coordinates Saved!</span>
                  </div>
                )}
                {saveStatus === 'error' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#f87171', fontSize: '0.74rem', fontWeight: 700 }}>
                    <XCircle size={14} />
                    <span>Save Failed!</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSaveFloorplan}
                  disabled={saveStatus === 'saving'}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 16px',
                    borderRadius: 8,
                    border: 'none',
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                    color: '#fff',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    cursor: saveStatus === 'saving' ? 'wait' : 'pointer',
                    boxShadow: '0 4px 14px rgba(16,185,129,0.35)',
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
            </div>
          )}

          {/* ── Search & Filter Controls Bar ── */}
          <div
            style={{
              padding: '10px 16px',
              borderRadius: 14,
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.06)',
              marginBottom: 18,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            {/* Category Chips Filter */}
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                style={{
                  padding: '5px 12px',
                  borderRadius: 99,
                  border: activeFilter === 'all' ? `1px solid ${themeAccent}` : '1px solid rgba(255,255,255,0.1)',
                  background: activeFilter === 'all' ? `${themeAccent}26` : 'rgba(255,255,255,0.03)',
                  color: activeFilter === 'all' ? '#fff' : 'rgba(255,255,255,0.65)',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                ⚡ All Battlestations ({stations.length})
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
                      background: isActive ? `${themeAccent}26` : 'rgba(255,255,255,0.03)',
                      color: isActive ? '#fff' : 'rgba(255,255,255,0.65)',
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

            {/* Search Filter */}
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
                  fontSize: '0.76rem',
                  width: 'clamp(140px, 18vw, 210px)',
                }}
              />
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════ */}
          {/* ── VIEW: INTERACTIVE FLOOR PLAN (DEFAULT & FOR VIEWERS) ── */}
          {/* ══════════════════════════════════════════════════════════ */}
          {activeLayoutView === 'bay' && (
            <div style={{ position: 'relative' }}>

              {/* Arena Floor Canvas Container */}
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
                {/* Arena Blueprint Markings: Top Stage Banner */}
                <div style={{
                  position: 'absolute',
                  top: 12,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '4px 18px',
                  borderRadius: 99,
                  background: 'rgba(124,58,237,0.12)',
                  border: '1px solid rgba(124,58,237,0.28)',
                  color: '#c084fc',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  pointerEvents: 'none',
                  zIndex: 2,
                }}>
                  <Zap size={12} color="#c084fc" />
                  <span>Main Arena Display & Stage</span>
                  <Zap size={12} color="#c084fc" />
                </div>

                {/* Arena Center Circle Radar */}
                <div style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  width: 'min(380px, 68%)',
                  height: 'min(380px, 68%)',
                  transform: 'translate(-50%, -50%)',
                  borderRadius: '50%',
                  border: '1px dashed rgba(124,58,237,0.16)',
                  pointerEvents: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 0,
                }}>
                  <div style={{
                    width: '60%',
                    height: '60%',
                    borderRadius: '50%',
                    border: '1px solid rgba(124,58,237,0.08)',
                  }} />
                </div>

                {/* Arena Blueprint Markings: Entrance Banner */}
                <div style={{
                  position: 'absolute',
                  bottom: 12,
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

                {/* Stations Rendered on 2D Floor Plan Canvas */}
                {filteredStations.map(s => {
                  const id = String(s.id || s.stationNumber);
                  const pos = positions[id] || { x: 50, y: 50 };
                  const isSelected = selectedStationId === id;
                  const isDragging = draggingId === id;

                  return (
                    <StationCircle
                      key={id}
                      station={s}
                      position={pos}
                      isEditMode={isEditMode}
                      isSelected={isSelected}
                      isDragging={isDragging}
                      onPointerDown={handleStationPointerDown}
                      onClick={handleStationClick}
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

          {/* ══════════ VIEW 2: 3D CYBER CARDS (ADMIN ONLY) ══════════ */}
          {activeLayoutView === 'grid' && isAdmin && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 18 }}>
              {filteredStations.map((s) => {
                const isOccupied = s.status === 'occupied';
                return (
                  <div
                    key={s.id || s.stationNumber}
                    onClick={() => handleStationClick(s)}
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
                          {getStationUnitTag(s) ? `Unit ${getStationUnitTag(s)}` : 'Station'}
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
                        {getStationDisplayName(s)}
                      </h3>
                      <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#fbbf24', marginBottom: 12 }}>
                        ₹{s.hourlyRate ?? 100} <span style={{ fontSize: '0.68rem', fontWeight: 500, color: 'rgba(255,255,255,0.4)' }}>/ hour</span>
                      </div>

                      {/* Specs */}
                      {s.specs && (
                        <p style={{ fontSize: '0.76rem', color: 'rgba(255,255,255,0.55)', margin: '0 0 14px', lineHeight: 1.4 }}>
                          {s.specs}
                        </p>
                      )}

                      {/* In-Game Now / Active Slot */}
                      {s.currentGame && (
                        <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 8, padding: '6px 10px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Gamepad2 size={13} color="#f87171" />
                          <span style={{ fontSize: '0.72rem', color: '#f87171', fontWeight: 600 }}>Playing: {s.currentGame}</span>
                        </div>
                      )}
                    </div>

                    {/* Book Now Button */}
                    <button
                      type="button"
                      style={{
                        width: '100%',
                        padding: '9px 16px',
                        borderRadius: 10,
                        border: 'none',
                        background: isOccupied ? 'rgba(255,255,255,0.06)' : `linear-gradient(135deg, ${themeAccent} 0%, #0284c7 100%)`,
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        boxShadow: isOccupied ? 'none' : `0 4px 15px ${themeAccent}40`,
                      }}
                    >
                      <span>{isOccupied ? 'View Station Details' : 'Book Session'}</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* ══════════ VIEW 3: ARENA PODS (ADMIN ONLY) ══════════ */}
          {activeLayoutView === 'zones' && isAdmin && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
              {Object.entries(groupedZones).map(([zoneKey, zoneStations]) => {
                const conf = TYPE_CONFIG[zoneKey] || { label: zoneKey.toUpperCase(), icon: '🎮' };
                return (
                  <div key={zoneKey} style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 18, padding: '24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 14 }}>
                      <span style={{ fontSize: '1.4rem' }}>{conf.icon}</span>
                      <div>
                        <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                          {conf.label} Pod ({zoneStations.length} Units)
                        </h2>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>
                      {zoneStations.map(s => {
                        const isOccupied = s.status === 'occupied';
                        return (
                          <div
                            key={s.id || s.stationNumber}
                            onClick={() => handleStationClick(s)}
                            style={{
                              padding: '14px',
                              borderRadius: 12,
                              background: 'rgba(255,255,255,0.03)',
                              border: `1px solid ${isOccupied ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.08)'}`,
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: themeAccent }}>{getStationUnitTag(s)}</span>
                              <span style={{ fontSize: '0.64rem', color: isOccupied ? '#f87171' : '#4ade80', fontWeight: 700 }}>
                                {isOccupied ? '● IN-GAME' : '● AVAILABLE'}
                              </span>
                            </div>
                            <h4 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff', margin: '0 0 6px' }}>{getStationDisplayName(s)}</h4>
                            <div style={{ fontSize: '0.78rem', color: '#fbbf24', fontWeight: 700 }}>₹{s.hourlyRate}/hr</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ══════════ VIEW 4: COMPETITIVE LIST TABLE (ADMIN ONLY) ══════════ */}
          {activeLayoutView === 'table' && isAdmin && (
            <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.5)' }}>
                    <th style={{ padding: '12px 16px' }}>Unit #</th>
                    <th style={{ padding: '12px 16px' }}>Station Name</th>
                    <th style={{ padding: '12px 16px' }}>Type</th>
                    <th style={{ padding: '12px 16px' }}>Specs</th>
                    <th style={{ padding: '12px 16px' }}>Rate</th>
                    <th style={{ padding: '12px 16px' }}>Status</th>
                    <th style={{ padding: '12px 16px', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStations.map(s => (
                    <tr
                      key={s.id || s.stationNumber}
                      onClick={() => handleStationClick(s)}
                      style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', cursor: 'pointer', transition: 'background 0.15s ease' }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <td style={{ padding: '12px 16px', fontWeight: 800, color: themeAccent }}>
                        {getStationUnitTag(s) || '—'}
                      </td>
                      <td style={{ padding: '12px 16px', fontWeight: 600, color: '#fff' }}>
                        {getStationDisplayName(s)}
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
                <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                  Need a Bespoke Venue Layout or Interactive 3D Arena Map?
                </h3>
              </div>
              <p style={{ fontSize: '0.76rem', color: 'rgba(255,255,255,0.65)', margin: 0, lineHeight: 1.5 }}>
                Have a multi-floor gaming arena, sponsor brand placement, custom RGB sync, or need an architectural 3D floor plan mapped to your real tables and bays? Our engineering team builds custom layout engines for your venue.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowDeveloperModal(true)}
              style={{
                padding: '10px 20px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #7c3aed 0%, #0284c7 100%)',
                color: '#fff',
                fontWeight: 800,
                fontSize: '0.82rem',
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
              maxWidth: 500,
              width: '100%',
              background: '#13111c',
              border: '1px solid rgba(124,58,237,0.3)',
              borderRadius: 20,
              padding: '28px',
              position: 'relative',
              boxShadow: '0 20px 60px rgba(0,0,0,0.8)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={20} color="#c084fc" />
                <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fff', margin: 0 }}>
                  Custom Layout Architecture Inquiry
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDeveloperModal(false)}
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', padding: 4 }}
              >
                <XCircle size={18} />
              </button>
            </div>

            <p style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.65)', lineHeight: 1.5, marginBottom: 20 }}>
              Send a direct ticket to our lead platform engineers for bespoke floor plan design, multi-floor 3D maps, hardware integrations, or real-time IoT station occupancy sensors.
            </p>

            <form onSubmit={handleDeveloperSubmit}>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', marginBottom: 6 }}>
                  Venue Slug / ID
                </label>
                <input
                  type="text"
                  readOnly
                  value={clientConfig.slug}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', fontSize: '0.8rem', outline: 'none' }}
                />
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', marginBottom: 6 }}>
                  Your Custom Architecture Request *
                </label>
                <textarea
                  required
                  rows={4}
                  value={devMessage}
                  onChange={(e) => setDevMessage(e.target.value)}
                  placeholder="Describe your floor layout, number of stations, zones, or specific requirements..."
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: '0.8rem', outline: 'none', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setShowDeveloperModal(false)}
                  style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={devRequestSent}
                  style={{
                    padding: '8px 20px',
                    borderRadius: 8,
                    border: 'none',
                    background: devRequestSent ? '#22c55e' : 'linear-gradient(135deg, #7c3aed 0%, #0284c7 100%)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {devRequestSent ? (
                    <>
                      <Check size={14} />
                      <span>Ticket Dispatched!</span>
                    </>
                  ) : (
                    <>
                      <Send size={14} />
                      <span>Submit Architecture Ticket</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
