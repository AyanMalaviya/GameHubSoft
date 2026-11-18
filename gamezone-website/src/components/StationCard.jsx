import React from 'react';
import { Gamepad2, Monitor, Trophy, CircleDot, ChevronRight, Zap } from 'lucide-react';

function isRawId(str) {
  if (!str || typeof str !== 'string') return true;
  return str.startsWith('st_') || /^st[_-]/i.test(str) || /^[0-9a-f]{20,}$/i.test(str);
}

function getHardwareIcon(type = '') {
  const t = type.toLowerCase();
  if (t.includes('pc') || t.includes('computer')) return <Monitor size={17} />;
  if (t.includes('racing') || t.includes('sim')) return <Trophy size={17} />;
  if (t.includes('snooker') || t.includes('pool')) return <CircleDot size={17} />;
  return <Gamepad2 size={17} />;
}

export default function StationCard({
  station,
  index = 0,
  accentColor = '#7c3aed',
  onSelect,
}) {
  const isOccupied = station?.status === 'occupied' || !!station?.activeSlot;
  const isRacing = String(station?.type || station?.stationType || '').toLowerCase().includes('racing');
  const type = (station?.type || station?.stationType || 'PS5').toUpperCase();

  const cleanNum = (typeof station?.stationNumber === 'number' && Number.isFinite(station.stationNumber))
    ? station.stationNumber
    : (/^\d+$/).test(String(station?.stationNumber || ''))
      ? Number(station.stationNumber)
      : (index + 1);

  const unitTag = String(cleanNum).padStart(2, '0');

  const hasCleanName = station?.name && !isRawId(station.name);
  const hasCleanStationName = station?.stationName && !isRawId(station.stationName);
  const displayName = hasCleanName
    ? station.name
    : hasCleanStationName
      ? station.stationName
      : isRacing
        ? 'Racing Simulator'
        : `Station ${cleanNum}`;

  const rate = station?.hourlyRate ?? (isRacing ? 250 : 100);

  return (
    <article
      onClick={() => onSelect?.(station, index)}
      tabIndex={0}
      role="button"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(station, index);
        }
      }}
      aria-label={`${displayName}, ${isOccupied ? 'Occupied' : 'Available'}, ₹${rate} per hour`}
      style={{
        background: 'linear-gradient(180deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.015) 100%)',
        border: `1px solid ${isOccupied ? 'rgba(239,68,68,0.25)' : 'rgba(255,255,255,0.08)'}`,
        borderRadius: 16,
        padding: '18px 20px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'relative',
        cursor: 'pointer',
        transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s ease, box-shadow 0.2s ease',
        boxShadow: isOccupied ? 'none' : '0 4px 20px rgba(0,0,0,0.25)',
        outline: 'none',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'translateY(-3px)';
        e.currentTarget.style.borderColor = isOccupied ? '#ef4444' : accentColor;
        e.currentTarget.style.boxShadow = `0 8px 30px ${isOccupied ? 'rgba(239,68,68,0.2)' : `${accentColor}33`}`;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'translateY(0)';
        e.currentTarget.style.borderColor = isOccupied ? 'rgba(239,68,68,0.25)' : 'rgba(255,255,255,0.08)';
        e.currentTarget.style.boxShadow = isOccupied ? 'none' : '0 4px 20px rgba(0,0,0,0.25)';
      }}
    >
      {/* Header Region: Unit Badge + Status Pill */}
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: `${accentColor}18`,
            border: `1px solid ${accentColor}44`,
            color: accentColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            {getHardwareIcon(type)}
          </div>
          <span style={{
            fontFamily: "'Rajdhani', sans-serif",
            fontSize: '0.88rem',
            fontWeight: 800,
            letterSpacing: '0.08em',
            color: '#fff',
          }}>
            #{unitTag}
          </span>
          <span style={{
            fontSize: '0.62rem',
            fontWeight: 700,
            color: 'rgba(255,255,255,0.4)',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            background: 'rgba(255,255,255,0.05)',
            padding: '2px 6px',
            borderRadius: 4,
          }}>
            {type}
          </span>
        </div>

        {/* Live Status Pill */}
        <span style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          padding: '3px 9px',
          borderRadius: 99,
          fontSize: '0.64rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
          background: isOccupied ? 'rgba(239,68,68,0.12)' : 'rgba(34,197,94,0.12)',
          color: isOccupied ? '#f87171' : '#4ade80',
          border: `1px solid ${isOccupied ? 'rgba(239,68,68,0.3)' : 'rgba(34,197,94,0.3)'}`,
        }}>
          <span style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: isOccupied ? '#ef4444' : '#22c55e',
            boxShadow: isOccupied ? '0 0 6px #ef4444' : '0 0 6px #22c55e',
          }} />
          {isOccupied ? 'IN-GAME' : 'AVAILABLE'}
        </span>
      </header>

      {/* Main Content: Station Name, Rate, Specs */}
      <div style={{ marginBottom: 16 }}>
        <h3 style={{
          fontSize: '1.05rem',
          fontWeight: 700,
          color: '#fff',
          margin: '0 0 6px',
          fontFamily: "'Rajdhani', sans-serif",
          letterSpacing: '0.02em',
        }}>
          {displayName}
        </h3>

        <div style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 4,
          marginBottom: 10,
        }}>
          <span style={{ fontSize: '1.08rem', fontWeight: 800, color: '#fbbf24' }}>₹{rate}</span>
          <span style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.45)', fontWeight: 500 }}>/ hour</span>
        </div>

        {/* Specs or Active Game */}
        {isOccupied && station?.currentGame ? (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(239,68,68,0.08)',
            border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: 8,
            padding: '6px 10px',
            fontSize: '0.72rem',
            color: '#fca5a5',
          }}>
            <Zap size={12} color="#ef4444" />
            <span style={{ fontWeight: 600 }}>Playing: {station.currentGame}</span>
          </div>
        ) : station?.specs ? (
          <p style={{
            fontSize: '0.74rem',
            color: 'rgba(255,255,255,0.5)',
            margin: 0,
            lineHeight: 1.4,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {station.specs}
          </p>
        ) : (
          <p style={{ fontSize: '0.74rem', color: 'rgba(255,255,255,0.35)', margin: 0 }}>
            Standard Esports Station
          </p>
        )}
      </div>

      {/* Footer Region: Action Button (Min 40px touch target) */}
      <footer style={{ marginTop: 'auto' }}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect?.(station, index);
          }}
          style={{
            width: '100%',
            minHeight: 38,
            padding: '8px 14px',
            borderRadius: 10,
            border: 'none',
            background: isOccupied
              ? 'rgba(255,255,255,0.06)'
              : `linear-gradient(135deg, ${accentColor} 0%, #0284c7 100%)`,
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.78rem',
            letterSpacing: '0.02em',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            boxShadow: isOccupied ? 'none' : `0 4px 14px ${accentColor}33`,
            transition: 'background 0.15s ease, filter 0.15s ease',
          }}
          onMouseEnter={(e) => {
            if (!isOccupied) e.currentTarget.style.filter = 'brightness(1.1)';
          }}
          onMouseLeave={(e) => {
            if (!isOccupied) e.currentTarget.style.filter = 'none';
          }}
        >
          <span>{isOccupied ? 'View Station Details' : 'Book Session'}</span>
          <ChevronRight size={14} />
        </button>
      </footer>
    </article>
  );
}
