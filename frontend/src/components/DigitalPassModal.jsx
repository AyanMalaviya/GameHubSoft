import { useState, useEffect } from 'react';
import { X, CheckCircle2, QrCode, Printer, ShieldCheck, Clock, User, Calendar, MapPin } from 'lucide-react';
import { getDigitalPass } from '../lib/api';
import { clientConfig } from '../config/clientConfig';

export default function DigitalPassModal({ bookingId, onClose }) {
  const [passData, setPassData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!bookingId) return;
    setLoading(true);
    getDigitalPass(bookingId)
      .then(data => setPassData(data))
      .catch(err => {
        console.warn('Failed to fetch pass:', err.message);
        setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [bookingId]);

  if (!bookingId) return null;

  const qrData = passData?.qrPayload || `GHS:${clientConfig.tenantId}:${bookingId}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=8&data=${encodeURIComponent(qrData)}`;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(0, 0, 0, 0.85)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          background: '#13111c',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: 20,
          position: 'relative',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.8), 0 0 40px rgba(124,58,237,0.15)',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header Ribbon */}
        <div style={{
          background: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)',
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '1.2rem' }}>{clientConfig.icon || '🎮'}</span>
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#fff', letterSpacing: '0.02em' }}>
                {clientConfig.brandName}
              </div>
              <div style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Verified Digital Booking Ticket
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'rgba(0,0,0,0.2)',
              border: 'none',
              borderRadius: '50%',
              width: 28,
              height: 28,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Ticket Content */}
        <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: 'rgba(255,255,255,0.4)', fontSize: '0.85rem' }}>
              Generating secure digital pass...
            </div>
          ) : error ? (
            <div style={{ textAlign: 'center', padding: '30px 0', color: '#f87171', fontSize: '0.85rem' }}>
              {error}
            </div>
          ) : (
            <>
              {/* Station & Status Badge */}
              <div style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 14,
                padding: '14px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}>
                <div>
                  <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    Reserved Unit
                  </div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fff', marginTop: 2 }}>
                    {passData.stationName}
                  </div>
                </div>

                <span style={{
                  padding: '4px 10px',
                  borderRadius: 99,
                  background: 'rgba(34,197,94,0.15)',
                  border: '1px solid rgba(34,197,94,0.3)',
                  color: '#4ade80',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}>
                  <CheckCircle2 size={12} /> {passData.status}
                </span>
              </div>

              {/* Slot & Booking Details Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div style={{ background: 'rgba(255,255,255,0.02)', padding: 12, borderRadius: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'rgba(255,255,255,0.4)', fontSize: '0.62rem' }}>
                    <Calendar size={12} /> DATE
                  </div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#fff', marginTop: 4 }}>
                    {passData.date}
                  </div>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.02)', padding: 12, borderRadius: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'rgba(255,255,255,0.4)', fontSize: '0.62rem' }}>
                    <Clock size={12} /> TIME WINDOW
                  </div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#38bdf8', marginTop: 4 }}>
                    {passData.slot}
                  </div>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.02)', padding: 12, borderRadius: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'rgba(255,255,255,0.4)', fontSize: '0.62rem' }}>
                    <User size={12} /> CUSTOMER
                  </div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#fff', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {passData.customerName}
                  </div>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.02)', padding: 12, borderRadius: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'rgba(255,255,255,0.4)', fontSize: '0.62rem' }}>
                    <ShieldCheck size={12} /> PAYMENT
                  </div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fbbf24', marginTop: 4 }}>
                    {passData.paymentMethod === 'POINTS' ? `${passData.amountRupees} PTS (OTP)` : `₹${passData.amountRupees}`}
                  </div>
                </div>
              </div>

              {/* Scannable QR Code */}
              <div style={{
                background: '#fff',
                borderRadius: 14,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
              }}>
                <img
                  src={qrUrl}
                  alt="Scannable Booking Pass QR"
                  style={{ width: 160, height: 160, display: 'block' }}
                />
                <div style={{
                  marginTop: 8,
                  fontSize: '0.9rem',
                  fontWeight: 800,
                  color: '#000',
                  letterSpacing: '0.12em',
                  fontFamily: 'monospace',
                }}>
                  {passData.checkInCode}
                </div>
                <div style={{ fontSize: '0.58rem', color: '#666', marginTop: 2, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Scan at front desk upon entry
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{
                    flex: 1,
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,0.15)',
                    background: 'rgba(255,255,255,0.05)',
                    color: '#fff',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <Printer size={14} /> Print / Save Ticket
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    flex: 1,
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: 'none',
                    background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
                    color: '#fff',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Done
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
