/**
 * StationCircle.jsx
 *
 * Visual interactive node on the Arena Floor Plan.
 * Displays the actual station name (station.name), hardware type icon,
 * real-time availability status, current game, and hourly rate.
 * Supports absolute (X, Y) coordinates and admin interactive drag repositioning.
 */

import { useState } from 'react';
import { Gamepad2, Monitor, Car, Glasses, Trophy, CircleDot, Move } from 'lucide-react';

const isRacingStation = (station) =>
  String(station?.stationType).toLowerCase() === 'racing' ||
  String(station?.type).toLowerCase().includes('racing') ||
  String(station?.id) === '8';

const S = {
  available: {
    ring: '#22c55e',
    glow: 'rgba(34,197,94,0.55)',
    soft: 'rgba(34,197,94,0.14)',
    bg:   'rgba(34,197,94,0.08)',
    label: '#22c55e',
    text: 'AVAILABLE',
  },
  occupied: {
    ring: '#ef4444',
    glow: 'rgba(239,68,68,0.55)',
    soft: 'rgba(239,68,68,0.14)',
    bg:   'rgba(239,68,68,0.08)',
    label: '#ef4444',
    text: 'IN-GAME',
  },
  racing: {
    ring: '#f59e0b',
    glow: 'rgba(245,158,11,0.55)',
    soft: 'rgba(245,158,11,0.14)',
    bg:   'rgba(245,158,11,0.08)',
    label: '#f59e0b',
    text: 'RACING',
  },
};

function getStationIcon(station, isRacing) {
  if (isRacing) return <Car size={18} />;
  const type = String(station?.type || station?.stationType || '').toLowerCase();
  if (type.includes('pc') || type.includes('battle')) return <Monitor size={18} />;
  if (type.includes('vr')) return <Glasses size={18} />;
  if (type.includes('snooker') || type.includes('pool')) return <CircleDot size={18} />;
  if (type.includes('turf') || type.includes('sport')) return <Trophy size={18} />;
  return <Gamepad2 size={18} />;
}

function isRawId(str) {
  if (!str || typeof str !== 'string') return true;
  return str.startsWith('st_') || /^st[_-]/i.test(str) || /^[0-9a-f]{20,}$/i.test(str);
}

export default function StationCircle({
  station,
  index,
  onClick,
  position,
  isEditMode = false,
  isSelected = false,
  isDragging = false,
  onPointerDown,
}) {
  const [isHovered, setIsHovered] = useState(false);
  const isRacing = isRacingStation(station);
  const isOccupied = station.status === 'occupied' || !!station.activeSlot;
  const key = isRacing ? 'racing' : (isOccupied ? 'occupied' : 'available');
  const s = S[key];

  // Clean name & clean unit number (strictly avoid raw hashes/IDs like st_1794...)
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

  const unitTag = fallbackNum != null ? String(fallbackNum).padStart(2, '0') : null;
  const gameLabel = station?.currentGame || (station?.activeSlot && station?.activeGame ? station.activeGame : null);
  const rate = station?.hourlyRate ?? 100;

  const handleClick = (e) => {
    if (isEditMode) {
      e.stopPropagation();
      onClick?.(station);
      return;
    }
    onClick?.(station);
  };

  const handlePointerDown = (e) => {
    if (isEditMode && onPointerDown) {
      onPointerDown(station, e);
    }
  };

  const isPositioned = position && typeof position.x === 'number' && typeof position.y === 'number';

  return (
    <div
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        position: isPositioned ? 'absolute' : 'relative',
        left: isPositioned ? `${position.x}%` : undefined,
        top: isPositioned ? `${position.y}%` : undefined,
        transform: isPositioned ? 'translate(-50%, -50%)' : undefined,
        zIndex: isDragging ? 60 : (isSelected ? 50 : (isHovered ? 40 : 10)),
        cursor: isEditMode ? (isDragging ? 'grabbing' : 'grab') : 'pointer',
        userSelect: 'none',
        touchAction: isEditMode ? 'none' : 'auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
        padding: 4,
        transition: isDragging ? 'none' : 'transform 0.15s ease, z-index 0.1s ease',
      }}
      title={`${displayName} — ${s.text}${gameLabel ? ` · ${gameLabel}` : ''}`}
    >
      {/* Edit Mode Coordinate Badge */}
      {isEditMode && isPositioned && (
        <div style={{
          position: 'absolute',
          top: -20,
          background: isSelected ? '#a855f7' : 'rgba(15, 23, 42, 0.92)',
          color: '#fff',
          border: `1px solid ${isSelected ? '#c084fc' : 'rgba(255,255,255,0.2)'}`,
          borderRadius: 6,
          padding: '1px 6px',
          fontSize: '0.62rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
          boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
        }}>
          {Math.round(position.x)}%, {Math.round(position.y)}%
        </div>
      )}

      {/* BattlePod Circle Node */}
      <div
        style={{
          width: 'clamp(44px, 5.2vw, 60px)',
          height: 'clamp(44px, 5.2vw, 60px)',
          borderRadius: '50%',
          background: s.bg,
          border: isSelected
            ? '3px solid #c084fc'
            : (isEditMode ? `2px dashed ${s.ring}` : `2px solid ${s.ring}`),
          color: s.ring,
          boxShadow: isSelected
            ? '0 0 24px rgba(192, 132, 252, 0.9), inset 0 0 14px rgba(192, 132, 252, 0.4)'
            : (isHovered
              ? `0 0 18px ${s.glow}, 0 0 36px ${s.soft}, inset 0 0 16px ${s.soft}`
              : `0 0 10px ${s.glow}, 0 0 20px ${s.soft}, inset 0 0 10px ${s.soft}`),
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          transform: isHovered && !isDragging ? 'scale(1.08)' : 'scale(1)',
          transition: 'transform 0.16s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.16s ease',
          flexShrink: 0,
        }}
      >
        {/* Hardware Icon */}
        <div style={{
          color: isSelected ? '#c084fc' : s.ring,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          {getStationIcon(station, isRacing)}
        </div>

        {/* Small subtle unit tag - only if a clean numeric value exists */}
        {unitTag && (
          <span style={{
            position: 'absolute',
            bottom: 2,
            fontSize: '0.52rem',
            fontWeight: 800,
            color: 'rgba(255,255,255,0.7)',
            fontFamily: "'Rajdhani', sans-serif",
            lineHeight: 1,
          }}>
            #{unitTag}
          </span>
        )}

        {/* Edit move indicator overlay */}
        {isEditMode && (
          <div style={{
            position: 'absolute',
            top: 2,
            right: 2,
            background: 'rgba(0,0,0,0.6)',
            borderRadius: '50%',
            padding: 2,
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Move size={8} />
          </div>
        )}
      </div>

      {/* Station Name — PROMINENT AND DISPLAYED CLEARLY */}
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        maxWidth: 'clamp(84px, 11vw, 120px)',
      }}>
        <div
          style={{
            color: '#ffffff',
            fontWeight: 700,
            fontSize: 'clamp(0.7rem, 0.95vw, 0.8rem)',
            lineHeight: 1.2,
            textShadow: '0 2px 6px rgba(0,0,0,0.9), 0 0 10px rgba(0,0,0,0.8)',
            wordBreak: 'break-word',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {displayName}
        </div>

        {/* Status Pill & Hourly Rate */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          marginTop: 2,
          flexWrap: 'wrap',
          justifyContent: 'center',
        }}>
          <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            fontSize: '0.58rem',
            fontWeight: 700,
            color: s.label,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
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
          <span style={{
            fontSize: '0.58rem',
            fontWeight: 700,
            color: '#fbbf24',
          }}>
            · ₹{rate}/h
          </span>
        </div>

        {/* Current Game Label if In-Game */}
        {gameLabel && (
          <div style={{
            fontSize: '0.58rem',
            color: 'rgba(255,255,255,0.7)',
            background: 'rgba(0,0,0,0.5)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 4,
            padding: '1px 5px',
            marginTop: 2,
            maxWidth: 105,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            🎮 {gameLabel}
          </div>
        )}
      </div>
    </div>
  );
}
