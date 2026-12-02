import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  LayoutGrid, MapPin, Gamepad2, Search,
  Move, Save, Loader2, Maximize2, X, Grid,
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

const STYLE_ID = 'gz-station-layout-styles';
function injectLayoutStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = `
    .gz-box-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-auto-rows: minmax(112px, auto);
      gap: 10px;
      width: 100%;
    }
    @media (min-width: 640px) {
      .gz-box-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
      }
    }
    @media (min-width: 960px) {
      .gz-box-grid {
        grid-template-columns: repeat(5, minmax(0, 1fr));
        grid-auto-rows: minmax(126px, 1fr);
        gap: 14px;
      }
    }

    .gz-box-grid--fullscreen {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    @media (min-width: 960px) {
      .gz-box-grid--fullscreen {
        grid-auto-rows: minmax(110px, 1fr);
      }
    }

    /* Native top-layer Fullscreen Dialog + Modal Scroll Containment */
    .gz-floorplan-dialog {
      margin: auto;
      padding: 0;
      border: 1px solid rgba(168, 85, 247, 0.38);
      border-radius: 20px;
      background: #0a0812;
      color: #e2e8f0;
      width: min(96dvw, 1620px);
      height: min(94dvh, 960px);
      max-width: none;
      max-height: none;
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.85), 0 0 50px rgba(124, 58, 237, 0.24);
    }
    .gz-floorplan-dialog[open] {
      display: flex;
      flex-direction: column;
    }
    .gz-floorplan-dialog:modal {
      overscroll-behavior: contain;
    }
    .gz-floorplan-dialog::backdrop {
      background: rgba(4, 3, 10, 0.88);
      backdrop-filter: blur(8px);
      overflow: hidden;
      overscroll-behavior: contain;
    }
  `;
  document.head.appendChild(s);
}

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
  injectLayoutStyles();

  const { stations, isLiveConnected } = useStationsApi();
  const [selected, setSelected] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Layout Views: ONLY Floor Plan ('bay') and Cards ('grid')
  const [layoutView, setLayoutView] = useState('bay'); // 'bay' | 'grid'
  const [themeAccent] = useState(clientConfig.accentColor || '#7c3aed');

  const user = useAuthStore(s => s.user);
  const storeRole = useAuthStore(s => s.role);
  const userRole = useMemo(() => getUserRole(user?.email), [user?.email, storeRole]);
  const isAdmin = Boolean(storeRole === 'admin' || userRole.isSuperAdmin || userRole.isClientAdmin);

  // Box-Grid Floor Plan State (boxNumber: 1..N per stationId)
  const [boxAssignments, setBoxAssignments] = useState({});
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedStationId, setSelectedStationId] = useState(null);
  const [saveStatus, setSaveStatus] = useState(null); // 'saving' | 'saved' | 'error' | null
  const fullscreenDialogRef = useRef(null);

  const currentVenueSlug = useMemo(() => getStoredVenueSlug() || 'gamezone', []);

  // Clean station display name helper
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

  const stationTypes = useMemo(() => {
    const types = new Set();
    stations.forEach(s => {
      const t = (s.type || s.stationType || 'ps5').toLowerCase();
      types.add(t);
    });
    return Array.from(types);
  }, [stations]);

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

  const filteredIdSet = useMemo(
    () => new Set(filteredStations.map(s => String(s.id || s.stationNumber))),
    [filteredStations]
  );

  const availableCount = stations.filter(s => s.status === 'available').length;
  const occupiedCount  = stations.filter(s => s.status === 'occupied').length;

  // Initialize deterministic box numbers from saved Firestore / backend records
  useEffect(() => {
    let isMounted = true;

    async function loadBoxAssignments() {
      if (sorted.length === 0) return;

      let stored = {};
      try {
        const res = await getFloorplanPositions(currentVenueSlug);
        if (res && typeof res === 'object') stored = res;
      } catch {}

      const usedBoxes = new Set();
      const resolved = {};

      // 1. Honor explicit boxNumber from floorplan storage or station metadata
      sorted.forEach(s => {
        const id = String(s.id || s.stationNumber);
        const savedEntry = stored[id];
        const savedBox = typeof savedEntry === 'number'
          ? savedEntry
          : (savedEntry?.boxNumber !== undefined ? Number(savedEntry.boxNumber) : undefined);
        const directBox = s.boxNumber ?? s.coordinates?.boxNumber ?? s.metadata?.boxNumber;
        const candidate = Number(savedBox ?? directBox);
        if (Number.isInteger(candidate) && candidate >= 1 && !usedBoxes.has(candidate)) {
          resolved[id] = candidate;
          usedBoxes.add(candidate);
        }
      });

      // 2. Fallback for stations without an explicit boxNumber yet
      const unassigned = sorted.filter(s => resolved[String(s.id || s.stationNumber)] === undefined);
      unassigned.sort((a, b) => {
        const ax = a.coordinates?.x ?? stored[String(a.id || a.stationNumber)]?.x;
        const ay = a.coordinates?.y ?? stored[String(a.id || a.stationNumber)]?.y;
        const bx = b.coordinates?.x ?? stored[String(b.id || b.stationNumber)]?.x;
        const by = b.coordinates?.y ?? stored[String(b.id || b.stationNumber)]?.y;
        if (ay !== undefined && by !== undefined && ay !== by) return ay - by;
        if (ax !== undefined && bx !== undefined && ax !== bx) return ax - bx;
        return 0;
      });

      let nextBox = 1;
      unassigned.forEach(s => {
        const id = String(s.id || s.stationNumber);
        while (usedBoxes.has(nextBox)) nextBox += 1;
        resolved[id] = nextBox;
        usedBoxes.add(nextBox);
      });

      if (isMounted) {
        setBoxAssignments(resolved);
      }
    }

    loadBoxAssignments();
    return () => { isMounted = false; };
  }, [sorted, currentVenueSlug]);

  // Compute grid box capacity (5 columns; enough boxes for up to 15+ stations cleanly)
  const highestOccupiedBox = useMemo(() => {
    const vals = Object.values(boxAssignments).filter(n => Number.isInteger(n) && n >= 1);
    return vals.length > 0 ? Math.max(...vals) : 0;
  }, [boxAssignments]);

  const totalEditBoxes = Math.max(20, Math.ceil(Math.max(stations.length + 3, highestOccupiedBox + 1) / 5) * 5);
  const totalViewBoxes = Math.max(15, Math.ceil(Math.max(stations.length, highestOccupiedBox) / 5) * 5);
  const activeBoxCount = isEditMode ? totalEditBoxes : totalViewBoxes;

  // Map boxNumber -> station and boxNumber -> displayName
  const { stationByBox, boxOccupantNames } = useMemo(() => {
    const byBox = {};
    const names = {};
    sorted.forEach((s, idx) => {
      const id = String(s.id || s.stationNumber);
      const boxNum = boxAssignments[id];
      if (boxNum) {
        byBox[boxNum] = { station: s, index: idx };
        names[boxNum] = getStationDisplayName(s, idx);
      }
    });
    return { stationByBox: byBox, boxOccupantNames: names };
  }, [sorted, boxAssignments, getStationDisplayName]);

  // Move or swap station into targetBoxNumber (1-based)
  const assignStationToBox = useCallback((stationId, targetBoxNumber) => {
    if (!Number.isInteger(targetBoxNumber) || targetBoxNumber < 1) return;
    setBoxAssignments(prev => {
      const next = { ...prev };
      const currentBox = next[stationId];
      if (currentBox === targetBoxNumber) return prev;

      const displacedId = Object.keys(next).find(k => k !== stationId && next[k] === targetBoxNumber);
      next[stationId] = targetBoxNumber;
      if (displacedId && currentBox) {
        next[displacedId] = currentBox;
      }
      return next;
    });
  }, []);

  // Reset sequential box layout (Box 1, 2, 3...)
  const handleAutoFillBoxes = () => {
    const sequential = {};
    sorted.forEach((s, idx) => {
      sequential[String(s.id || s.stationNumber)] = idx + 1;
    });
    setBoxAssignments(sequential);
  };

  // Save box layout to Firestore & Neon
  const handleSaveFloorplan = async () => {
    setSaveStatus('saving');
    try {
      if (user?.uid && isAdmin) {
        try {
          const { getUserProfile, createUserProfile } = await import('../hooks/useUserProfile');
          const prof = await getUserProfile(user.uid).catch(() => null);
          if (!prof || prof.role !== 'admin') {
            await createUserProfile(user.uid, {
              email: user.email,
              name: prof?.name || user.displayName || '',
              ...(prof ? {} : { phone: '' }),
            }, 'admin');
          }
        } catch {}
      }

      const payloadMap = {};
      sorted.forEach((s) => {
        const id = String(s.id || s.stationNumber);
        const boxNum = boxAssignments[id];
        if (boxNum) {
          payloadMap[id] = { boxNumber: boxNum };
        }
      });

      await saveFloorplanPositions(currentVenueSlug, payloadMap, user?.email);

      const updatePromises = sorted.map(s => {
        const id = String(s.id || s.stationNumber);
        const boxNum = boxAssignments[id];
        if (boxNum) {
          return updateStation(s.id, { boxNumber: boxNum, coordinates: { boxNumber: boxNum } }).catch(() => null);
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

  // Safari fallback for `<dialog closedby="any">` light dismiss
  useEffect(() => {
    const dialog = fullscreenDialogRef.current;
    if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return undefined;

    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e) => { pressedOutside = isOutside(e); };
    const onPointerUp = (e) => {
      if (pressedOutside && isOutside(e)) dialog.close();
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const openFullscreen = () => {
    const dialog = fullscreenDialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  };

  const closeFullscreen = () => {
    const dialog = fullscreenDialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    }
  };

  const handleStationClick = (station, index) => {
    const id = String(station.id || station.stationNumber);
    if (isEditMode) {
      if (selectedStationId && selectedStationId !== id) {
        const targetBox = boxAssignments[id];
        if (targetBox) {
          assignStationToBox(selectedStationId, targetBox);
          setSelectedStationId(null);
          return;
        }
      }
      setSelectedStationId(id);
      return;
    }

    // Close fullscreen dialog first so Radix booking modal sits on top cleanly
    if (fullscreenDialogRef.current?.open) {
      fullscreenDialogRef.current.close();
    }

    const idx = (typeof index === 'number')
      ? index
      : sorted.findIndex(s => (s.stationNumber ?? s.id) === (station.stationNumber ?? station.id));
    setSelected({ station, stationIndex: idx >= 0 ? idx : 0 });
  };

  const selectedStationObj = useMemo(() => {
    if (!selectedStationId) return null;
    return sorted.find(s => String(s.id || s.stationNumber) === selectedStationId) || null;
  }, [sorted, selectedStationId]);

  const isFilterActive = activeFilter !== 'all' || Boolean(searchQuery.trim());

  const renderBoxGrid = (fullscreenMode = false) => (
    <div className={fullscreenMode ? 'gz-box-grid gz-box-grid--fullscreen' : 'gz-box-grid'}>
      {Array.from({ length: activeBoxCount }, (_, i) => i + 1).map((boxNum) => {
        const entry = stationByBox[boxNum];
        if (entry) {
          const { station, index } = entry;
          const stId = String(station.id || station.stationNumber);
          const matchesFilter = !isFilterActive || filteredIdSet.has(stId);
          return (
            <StationCircle
              key={`box-${boxNum}-${stId}`}
              station={station}
              index={index}
              boxNumber={boxNum}
              totalBoxes={totalEditBoxes}
              boxOccupants={boxOccupantNames}
              isEditMode={isEditMode}
              isSelected={selectedStationId === stId}
              isDimmed={!isEditMode && !matchesFilter}
              compact={fullscreenMode}
              onSelectBoxNumber={assignStationToBox}
              onClick={() => handleStationClick(station, index)}
            />
          );
        }

        // Empty Floor Plan Box
        return (
          <div
            key={`empty-box-${boxNum}`}
            onClick={() => {
              if (isEditMode && selectedStationId) {
                assignStationToBox(selectedStationId, boxNum);
                setSelectedStationId(null);
              }
            }}
            style={{
              height: '100%',
              minHeight: fullscreenMode ? 104 : 118,
              borderRadius: 14,
              border: isEditMode
                ? (selectedStationId ? '1.5px dashed rgba(168,85,247,0.55)' : '1px dashed rgba(255,255,255,0.16)')
                : '1px solid rgba(255,255,255,0.035)',
              background: isEditMode
                ? (selectedStationId ? 'rgba(168,85,247,0.06)' : 'rgba(255,255,255,0.02)')
                : 'rgba(255,255,255,0.01)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              cursor: isEditMode && selectedStationId ? 'pointer' : 'default',
              color: isEditMode ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.12)',
              fontSize: '0.7rem',
              fontWeight: 600,
              transition: 'border-color 0.15s ease, background 0.15s ease',
            }}
          >
            {isEditMode ? (
              <>
                <span style={{ color: selectedStationId ? '#c084fc' : 'rgba(255,255,255,0.4)', fontWeight: 700 }}>
                  Box {boxNum}
                </span>
                <span style={{ fontSize: '0.62rem', color: selectedStationId ? '#e9d5ff' : 'rgba(255,255,255,0.28)' }}>
                  {selectedStationId ? 'Click to place here' : 'Empty bay'}
                </span>
              </>
            ) : (
              <span style={{ fontSize: '0.62rem', letterSpacing: '0.08em' }}>B{String(boxNum).padStart(2, '0')}</span>
            )}
          </div>
        );
      })}
    </div>
  );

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
        <div style={{ maxWidth: 'min(1480px, 100%)', margin: '0 auto' }}>

          {/* Header */}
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

          {/* Unified Controls Bar */}
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 14,
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.07)',
              marginBottom: 18,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            {/* Left: View Switcher + Fullscreen Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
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
                  }}
                >
                  <LayoutGrid size={13} />
                  <span>Cards Layout</span>
                </button>
              </div>

              {layoutView === 'bay' && (
                <button
                  type="button"
                  onClick={openFullscreen}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 13px',
                    borderRadius: 9,
                    border: '1px solid rgba(56,189,248,0.35)',
                    background: 'rgba(56,189,248,0.12)',
                    color: '#38bdf8',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Maximize2 size={13} />
                  <span>Fullscreen</span>
                </button>
              )}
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

          {/* Admin Box-Arrangement Controls */}
          {layoutView === 'bay' && isAdmin && (
            <div
              style={{
                marginBottom: 16,
                padding: '10px 16px',
                borderRadius: 14,
                background: isEditMode
                  ? 'linear-gradient(90deg, rgba(168,85,247,0.16) 0%, rgba(56,189,248,0.12) 100%)'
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
                  onClick={() => {
                    setIsEditMode(prev => !prev);
                    setSelectedStationId(null);
                  }}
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
                  <span>{isEditMode ? 'Done Arranging' : 'Arrange Boxes'}</span>
                </button>

                {isEditMode && (
                  <>
                    <button
                      type="button"
                      onClick={handleAutoFillBoxes}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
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
                      <Grid size={12} />
                      Reset Box Order
                    </button>
                    <span style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)' }}>
                      Select a box dropdown on any station, or click a station then click a target box.
                    </span>
                  </>
                )}
              </div>

              {isEditMode && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {saveStatus === 'saved' && (
                    <span style={{ fontSize: '0.72rem', color: '#4ade80', fontWeight: 700 }}>
                      Box Layout Saved!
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
                    <span>{saveStatus === 'saving' ? 'Saving...' : 'Save Layout'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* VIEW 1: BOX-GRID FLOOR PLAN (Good Width & Height for 15+ Stations) */}
          {layoutView === 'bay' && (
            <div
              style={{
                width: '100%',
                minHeight: 'clamp(560px, 70dvh, 840px)',
                borderRadius: 20,
                padding: '18px clamp(14px, 2vw, 24px) 22px',
                background: 'radial-gradient(circle at 50% 0%, rgba(124, 58, 237, 0.08) 0%, rgba(10, 8, 18, 0.98) 100%)',
                border: isEditMode ? '2px dashed #a855f7' : '1px solid rgba(124, 58, 237, 0.25)',
                boxShadow: isEditMode ? '0 0 40px rgba(168, 85, 247, 0.16)' : '0 10px 40px rgba(0,0,0,0.5)',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                boxSizing: 'border-box',
              }}
            >
              {/* Arena Entrance Marker */}
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 18px',
                  borderRadius: 99,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.09)',
                  color: 'rgba(255,255,255,0.55)',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                }}>
                  <span>🚪 Arena Entrance &amp; Reception</span>
                </div>
              </div>

              {stations.length > 0 ? renderBoxGrid(false) : (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.4)', gap: 8 }}>
                  <MapPin size={32} />
                  <p style={{ margin: 0, fontSize: '0.86rem' }}>No battlestations configured yet.</p>
                </div>
              )}

              {/* Selected Station Quick Box Picker */}
              {isEditMode && selectedStationObj && (
                <div style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: 'rgba(15, 23, 42, 0.95)',
                  border: '1px solid rgba(168, 85, 247, 0.45)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fff' }}>
                    Selected: {getStationDisplayName(selectedStationObj)} (Box {boxAssignments[selectedStationId]})
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.7)' }}>
                      Move to Box:
                    </label>
                    <select
                      value={boxAssignments[selectedStationId] ?? 1}
                      onChange={(e) => assignStationToBox(selectedStationId, Number(e.target.value))}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 7,
                        background: '#151226',
                        border: '1px solid rgba(168,85,247,0.5)',
                        color: '#fff',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                      }}
                    >
                      {Array.from({ length: totalEditBoxes }, (_, i) => i + 1).map((num) => (
                        <option key={num} value={num}>
                          {boxOccupantNames[num] && num !== boxAssignments[selectedStationId]
                            ? `Box ${num} — Swap (${boxOccupantNames[num]})`
                            : `Box ${num}${num === boxAssignments[selectedStationId] ? ' (Current)' : ' (Free)'}`}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setSelectedStationId(null)}
                      style={{
                        padding: '5px 10px',
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 7,
                        color: 'rgba(255,255,255,0.7)',
                        fontSize: '0.72rem',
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

          {/* VIEW 2: CARDS LAYOUT */}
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

      {/* Native Fullscreen Floor Plan Dialog (keeps up to 15+ stations visible simultaneously) */}
      <dialog
        ref={fullscreenDialogRef}
        className="gz-floorplan-dialog"
        closedby="any"
        aria-labelledby="fullscreen-floorplan-title"
      >
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '14px 20px',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          flexWrap: 'wrap',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h1
              id="fullscreen-floorplan-title"
              style={{
                margin: 0,
                fontSize: '1.15rem',
                fontWeight: 800,
                color: '#fff',
                fontFamily: "'Rajdhani', sans-serif",
                letterSpacing: '0.03em',
              }}
            >
              {clientConfig.brandName} Floor Plan ({stations.length} Stations)
            </h1>
            <span style={{ fontSize: '0.72rem', color: '#4ade80', fontWeight: 700 }}>
              ● {availableCount} Available
            </span>
            <span style={{ fontSize: '0.72rem', color: '#f87171', fontWeight: 700 }}>
              ● {occupiedCount} In-Game
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditMode(prev => !prev);
                    setSelectedStationId(null);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: '1px solid rgba(168,85,247,0.4)',
                    background: isEditMode ? '#a855f7' : 'rgba(255,255,255,0.06)',
                    color: '#fff',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Move size={13} />
                  <span>{isEditMode ? 'Done Arranging' : 'Arrange Boxes'}</span>
                </button>
                {isEditMode && (
                  <button
                    type="button"
                    onClick={handleSaveFloorplan}
                    disabled={saveStatus === 'saving'}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: 'none',
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      color: '#fff',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Save size={13} />
                    <span>{saveStatus === 'saving' ? 'Saving...' : 'Save Layout'}</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              autoFocus
              aria-label="Close fullscreen floor plan"
              onClick={closeFullscreen}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.14)',
                background: 'rgba(255,255,255,0.06)',
                color: '#fff',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <X size={14} />
              <span>Close</span>
            </button>
          </div>
        </div>

        <div style={{
          flex: 1,
          minHeight: 0,
          padding: '16px 20px 20px',
          display: 'flex',
          flexDirection: 'column',
        }}>
          {renderBoxGrid(true)}
        </div>
      </dialog>

      {/* Station Modal for Booking */}
      <StationModal
        station={selected?.station ?? null}
        stationIndex={selected?.stationIndex ?? null}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}
