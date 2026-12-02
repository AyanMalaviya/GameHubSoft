/**
 * StationCircle.jsx
 *
 * Interactive Box card representing a station bay inside the floor-plan grid.
 * Renders status colors, hardware type icon, station name, unit tag, rate,
 * active game badge, and in Edit Mode allows choosing any target floor box.
 */

import { useState } from 'react';
import { Gamepad2, Monitor, Car, Glasses, Trophy, CircleDot, ArrowRightLeft } from 'lucide-react';

const isRacingStation = (station) =>
  String(station?.stationType).toLowerCase() === 'racing' ||
  String(station?.type).toLowerCase().includes('racing') ||
  String(station?.id) === '8';

const S = {
  available: {
    ring: '#22c55e',
    glow: 'rgba(34,197,94,0.35)',
    soft: 'rgba(34,197,94,0.12)',
    bg: 'linear-gradient(155deg, rgba(34,197,94,0.12) 0%, rgba(12,15,24,0.94) 100%)',
    border: 'rgba(34,197,94,0.45)',
    label: '#4ade80',
    text: 'AVAILABLE',
  },
  occupied: {
    ring: '#ef4444',
    glow: 'rgba(239,68,68,0.35)',
    soft: 'rgba(239,68,68,0.12)',
    bg: 'linear-gradient(155deg, rgba(239,68,68,0.12) 0%, rgba(16,11,18,0.94) 100%)',
    border: 'rgba(239,68,68,0.45)',
    label: '#f87171',
    text: 'IN-GAME',
  },
  racing: {
    ring: '#f59e0b',
    glow: 'rgba(245,158,11,0.35)',
    soft: 'rgba(245,158,11,0.12)',
    bg: 'linear-gradient(155deg, rgba(245,158,11,0.12) 0%, rgba(18,14,10,0.94) 100%)',
    border: 'rgba(245,158,11,0.45)',
    label: '#fbbf24',
    text: 'RACING',
  },
};

function getStationIcon(station, isRacing) {
  if (isRacing) return <Car size={17} />;
  const type = String(station?.type || station?.stationType || '').toLowerCase();
  if (type.includes('pc') || type.includes('battle')) return <Monitor size={17} />;
  if (type.includes('vr')) return <Glasses size={17} />;
  if (type.includes('snooker') || type.includes('pool')) return <CircleDot size={17} />;
  if (type.includes('turf') || type.includes('sport')) return <Trophy size={17} />;
  return <Gamepad2 size={17} />;
}

function isRawId(str) {
  if (!str || typeof str !== 'string') return true;
  return str.startsWith('st_') || /^st[_-]/i.test(str) || /^[0-9a-f]{20,}$/i.test(str);
}

export default function StationCircle({
  station,
  index,
  onClick,
  boxNumber,
  totalBoxes = 20,
  boxOccupants = {},
  isEditMode = false,
  isSelected = false,
  isDimmed = false,
  onSelectBoxNumber,
  compact = false,
}) {
  const [isHovered, setIsHovered] = useState(false);
  const isRacing = isRacingStation(station);
  const isOccupied = station.status === 'occupied' || !!station.activeSlot;
  const key = isRacing ? 'racing' : (isOccupied ? 'occupied' : 'available');
  const s = S[key];

  const cleanNumber = (typeof station?.stationNumber === 'number' && Number.isFinite(station.stationNumber))
    ? station.stationNumber
    : (/^\d+$/).test(String(station?.stationNumber || ''))
      ? Number(station.stationNumber)
      : null;

  const rawId = String(station?.id || '');
  const idNumberMatch = rawId.match(/^(\d+)$/) || rawId.match(/_(\d+)$/);
  const fallbackNum = cleanNumber ?? (idNumberMatch ? idNumberMatch[1] : (index != null ? index + 1 : null));

  const hasCleanName = station?.name && !isRawId(station.name);
  const hasCleanStationName = station?.stationName && !isRawId(station.stationName);
  const displayName = hasCleanName
    ? station.name
    : hasCleanStationName
      ? station.stationName
      : isRacing
        ? 'Racing Sim'
        : (fallbackNum ? `Station ${fallbackNum}` : 'Gaming Station');

  const unitTag = fallbackNum != null ? `#${String(fallbackNum).padStart(2, '0')}` : null;
  const gameLabel = station?.currentGame || (station?.activeSlot && station?.activeGame ? station.activeGame : null);
  const rate = station?.hourlyRate ?? 100;
  const stationId = String(station.id || station.stationNumber);

  const handleCardClick = (e) => {
    if (isEditMode) {
      e.stopPropagation();
    }
    onClick?.(station);
  };

  return (
    <div
      style={{
        height: '100%',
        minHeight: compact ? 104 : 118,
        borderRadius: 14,
        background: s.bg,
        border: isSelected
          ? '2px solid #c084fc'
          : isHovered
            ? `1.5px solid ${s.ring}`
            : `1px solid ${s.border}`,
        boxShadow: isSelected
          ? '0 0 24px rgba(192,132,252,0.4), inset 0 0 16px rgba(168,85,247,0.16)'
          : isHovered
            ? `0 8px 24px rgba(0,0,0,0.45), 0 0 18px ${s.glow}`
            : `0 4px 16px rgba(0,0,0,0.35)`,
        padding: compact ? '10px 11px' : '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 8,
        opacity: isDimmed ? 0.28 : 1,
        transform: isHovered && !isEditMode ? 'translateY(-2px)' : 'none',
        transition: 'transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease, opacity 0.16s ease',
        boxSizing: 'border-box',
        position: 'relative',
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <button
        type="button"
        onClick={handleCardClick}
        title={`${displayName} — ${s.text}${gameLabel ? ` · ${gameLabel}` : ''}`}
        style={{
          background: 'transparent',
          border: 'none',
          padding: 0,
          margin: 0,
          color: 'inherit',
          textAlign: 'left',
          font: 'inherit',
          width: '100%',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 8,
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        {/* Top Row: Icon + Status Pill + Unit Badge */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <div style={{
              width: compact ? 28 : 32,
              height: compact ? 28 : 32,
              borderRadius: 9,
              background: s.soft,
              border: `1px solid ${s.border}`,
              color: isSelected ? '#c084fc' : s.ring,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              {getStationIcon(station, isRacing)}
            </div>
            {unitTag && (
              <span style={{
                fontSize: '0.66rem',
                fontWeight: 800,
                color: 'rgba(255,255,255,0.65)',
                fontFamily: "'Rajdhani', sans-serif",
              }}>
                {unitTag}
              </span>
            )}
          </div>

          <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '2px 7px',
            borderRadius: 99,
            background: s.soft,
            border: `1px solid ${s.border}`,
            fontSize: '0.58rem',
            fontWeight: 800,
            color: s.label,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
          }}>
            <span style={{
              width: 5,
              height: 5,
              borderRadius: '50%',
              background: s.ring,
              boxShadow: `0 0 6px ${s.ring}`,
            }} />
            {s.text}
          </span>
        </div>

        {/* Middle Row: Prominent Station Name + Price */}
        <div style={{ minWidth: 0, width: '100%' }}>
          <div style={{
            color: '#ffffff',
            fontWeight: 700,
            fontSize: compact ? '0.84rem' : '0.92rem',
            lineHeight: 1.25,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {displayName}
          </div>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            marginTop: 3,
          }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#fbbf24' }}>
              ₹{rate}/hr
            </span>
            {gameLabel && (
              <span style={{
                fontSize: '0.62rem',
                color: '#cbd5e1',
                background: 'rgba(255,255,255,0.06)',
                borderRadius: 5,
                padding: '1px 6px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: '65%',
              }}>
                🎮 {gameLabel}
              </span>
            )}
          </div>
        </div>
      </button>

      {/* Bottom Bar in Edit Mode: Sibling Select Control */}
      {isEditMode && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            paddingTop: 6,
            borderTop: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          <ArrowRightLeft size={11} color="#c084fc" style={{ flexShrink: 0 }} />
          <select
            aria-label={`Select floor box for ${displayName}`}
            value={boxNumber ?? ''}
            onChange={(e) => onSelectBoxNumber?.(stationId, Number(e.target.value))}
            style={{
              width: '100%',
              padding: '3px 6px',
              borderRadius: 6,
              background: '#151226',
              border: '1px solid rgba(168,85,247,0.45)',
              color: '#f3e8ff',
              fontSize: '0.68rem',
              fontWeight: 700,
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            {Array.from({ length: totalBoxes }, (_, i) => i + 1).map((num) => {
              const occName = boxOccupants[num];
              const isSelf = num === boxNumber;
              return (
                <option key={num} value={num}>
                  {isSelf
                    ? `Box ${num} (Current)`
                    : occName
                      ? `Box ${num} — Swap (${occName})`
                      : `Box ${num} (Free)`}
                </option>
              );
            })}
          </select>
        </div>
      )}
    </div>
  );
}
