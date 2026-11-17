import { useState, useEffect, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  X,
  Smartphone,
  CheckCircle2,
  XCircle,
  Loader2,
  Copy,
  Check,
  Shield,
  Zap,
  RefreshCw,
  Coins,
  KeyRound,
  CreditCard,
  QrCode,
} from 'lucide-react';
import usePaymentStore, { TEST_UPI_IDS } from '../store/paymentStore';
import useAuthStore from '../store/authStore';
import { toAmPm, parseSlot } from '../lib/slotUtils';
import DigitalPassModal from './DigitalPassModal';

const KF_ID = 'upi-kf';
function injectKF() {
  if (document.getElementById(KF_ID)) return;
  const s = document.createElement('style');
  s.id = KF_ID;
  s.textContent = `
    @keyframes upi-in    { from{opacity:0;transform:translate(-50%,-50%) scale(.93) translateY(14px)} to{opacity:1;transform:translate(-50%,-50%) scale(1) translateY(0)} }
    @keyframes upi-out   { from{opacity:1} to{opacity:0} }
    @keyframes upi-spin  { to{transform:rotate(360deg)} }
    @keyframes upi-pulse { 0%,100%{transform:scale(1);opacity:1} 50%{transform:scale(1.12);opacity:.7} }
    @keyframes upi-pop   { 0%{transform:scale(.6);opacity:0} 70%{transform:scale(1.15)} 100%{transform:scale(1);opacity:1} }
    @keyframes upi-shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-6px)} 40%,80%{transform:translateX(6px)} }
    @keyframes upi-slide { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:translateY(0)} }
    @keyframes upi-edge  { 0%{background-position:0% 50%} 100%{background-position:200% 50%} }
  `;
  document.head.appendChild(s);
}

function fmtSlotLabel(slotValue) {
  if (!slotValue) return null;
  const p = parseSlot(slotValue);
  if (!p) return slotValue;
  return `${toAmPm(p.start24)} – ${toAmPm(p.end24)}`;
}

export default function UpiPaymentModal() {
  const {
    isOpen,
    context,
    step,
    receipt,
    error,
    paymentMode,
    userPoints,
    devOtp,
    closePayment,
    setPaymentMode,
    requestPointsOtp,
    confirmWithPoints,
    confirmWithCounter,
    pay,
    retry,
  } = usePaymentStore();

  const user = useAuthStore(s => s.user);
  const [upiId, setUpiId] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [shake, setShake] = useState(false);
  const [showDigitalPass, setShowDigitalPass] = useState(false);
  const otpInputRef = useRef(null);

  useEffect(() => {
    injectKF();
  }, []);

  useEffect(() => {
    if (step === 'otp_sent') {
      setTimeout(() => otpInputRef.current?.focus(), 100);
    }
  }, [step]);

  if (!isOpen) return null;

  const amt = context?.amount ?? 0;
  const label = context?.label ?? 'GameHubSoft Booking';
  const slotLabel = fmtSlotLabel(context?.meta?.slot);
  const userEmail = user?.email || context?.meta?.email || '';
  const hasEnoughPoints = userPoints >= amt;

  const handlePayGateway = () => {
    pay({ upiId: upiId.trim() || 'demo@upi' });
  };

  const handleVerifyOtp = () => {
    if (!otpInput.trim() || otpInput.trim().length !== 6) {
      setShake(true);
      setTimeout(() => setShake(false), 600);
      return;
    }
    confirmWithPoints(otpInput.trim());
  };

  const copyTxnId = () => {
    if (!receipt?.txnId) return;
    navigator.clipboard.writeText(receipt.txnId).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const borderColor =
    step === 'success'
      ? 'rgba(34,197,94,0.35)'
      : step === 'failed'
      ? 'rgba(239,68,68,0.35)'
      : 'rgba(124,58,237,0.3)';

  const glowColor =
    step === 'success'
      ? 'rgba(34,197,94,0.15)'
      : step === 'failed'
      ? 'rgba(239,68,68,0.15)'
      : 'rgba(124,58,237,0.12)';

  const edgeImage =
    step === 'success'
      ? 'linear-gradient(90deg,transparent,#22c55e,#4ade80,#22c55e,transparent)'
      : step === 'failed'
      ? 'linear-gradient(90deg,transparent,#ef4444,#f87171,#ef4444,transparent)'
      : 'linear-gradient(90deg,transparent,#7c3aed,#a855f7,#c084fc,#7c3aed,transparent)';

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && closePayment()}>
      <Dialog.Portal>
        <Dialog.Overlay
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 10000,
          }}
        />

        <Dialog.Content
          aria-describedby={undefined}
          onEscapeKeyDown={() => step !== 'processing' && closePayment()}
          onPointerDownOutside={() => step !== 'processing' && closePayment()}
          style={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 10001,
            width: 'min(460px, calc(100vw - 2rem))',
            background: '#0d0d12',
            border: `1px solid ${borderColor}`,
            borderRadius: 20,
            boxShadow: `0 0 0 1px ${borderColor}, 0 28px 80px rgba(0,0,0,.85), 0 0 70px ${glowColor}`,
            animation: 'upi-in 0.3s cubic-bezier(0.34,1.56,0.64,1) both',
            outline: 'none',
            overflow: 'hidden',
          }}
        >
          {/* Top Shimmer Bar */}
          <div
            style={{
              height: 3,
              backgroundImage: edgeImage,
              backgroundSize: '200% 100%',
              animation: 'upi-edge 2.4s linear infinite',
            }}
          />

          <div style={{ padding: '22px 24px 26px' }}>
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    background:
                      paymentMode === 'points'
                        ? 'rgba(234,179,8,0.15)'
                        : 'rgba(124,58,237,0.15)',
                    border: `1px solid ${
                      paymentMode === 'points'
                        ? 'rgba(234,179,8,0.3)'
                        : 'rgba(124,58,237,0.3)'
                    }`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {paymentMode === 'points' ? (
                    <Coins size={18} color="#eab308" />
                  ) : (
                    <CreditCard size={18} color="#a78bfa" />
                  )}
                </div>
                <div>
                  <Dialog.Title
                    style={{
                      fontFamily: "'Rajdhani','Inter',sans-serif",
                      fontWeight: 700,
                      fontSize: '1.1rem',
                      color: '#fff',
                      lineHeight: 1.2,
                    }}
                  >
                    {step === 'success'
                      ? 'Payment Successful'
                      : step === 'failed'
                      ? 'Payment Failed'
                      : 'Complete Booking'}
                  </Dialog.Title>
                  <div
                    style={{
                      fontSize: '0.68rem',
                      color: 'rgba(255,255,255,0.4)',
                      letterSpacing: '0.08em',
                      marginTop: 1,
                    }}
                  >
                    SECURE CHECKOUT
                  </div>
                </div>
              </div>

              {step !== 'processing' && (
                <Dialog.Close asChild>
                  <button
                    aria-label="Close"
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: 'rgba(255,255,255,0.4)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <X size={14} />
                  </button>
                </Dialog.Close>
              )}
            </div>

            {/* Station and Amount Summary Card */}
            <div
              style={{
                padding: '12px 16px',
                borderRadius: 12,
                marginBottom: 16,
                background:
                  'linear-gradient(135deg, rgba(124,58,237,0.12) 0%, rgba(168,85,247,0.05) 100%)',
                border: '1px solid rgba(124,58,237,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em' }}>
                  RESERVING
                </div>
                <div style={{ fontSize: '0.92rem', color: '#e2d9f3', fontWeight: 600 }}>{label}</div>
                {slotLabel && (
                  <div
                    style={{
                      marginTop: 4,
                      fontSize: '0.72rem',
                      color: '#c4b5fd',
                      display: 'inline-block',
                    }}
                  >
                    🕐 {slotLabel}
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em' }}>
                  TOTAL DUE
                </div>
                <div
                  style={{
                    fontFamily: "'Rajdhani','Inter',sans-serif",
                    fontSize: '1.5rem',
                    fontWeight: 800,
                    color: '#a78bfa',
                    lineHeight: 1,
                  }}
                >
                  ₹{amt.toLocaleString('en-IN')}
                </div>
                <div style={{ fontSize: '0.65rem', color: '#eab308', marginTop: 2 }}>
                  or {amt} Points
                </div>
              </div>
            </div>

            {/* Payment Method Selector Tabs (when not in success/failed state) */}
            {step !== 'success' && step !== 'failed' && (
              <div
                style={{
                  display: 'flex',
                  gap: 8,
                  marginBottom: 18,
                  background: 'rgba(255,255,255,0.03)',
                  padding: 4,
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setPaymentMode('counter')}
                  style={{
                    flex: 1,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: 'none',
                    background:
                      paymentMode === 'counter'
                        ? 'rgba(56,189,248,0.2)'
                        : 'transparent',
                    color: paymentMode === 'counter' ? '#38bdf8' : 'rgba(255,255,255,0.5)',
                    fontWeight: 600,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    transition: 'all 0.2s',
                  }}
                >
                  <Smartphone size={14} />
                  <span>Pay at Counter</span>
                  <span
                    style={{
                      background: 'rgba(56,189,248,0.2)',
                      padding: '1px 6px',
                      borderRadius: 99,
                      fontSize: '0.65rem',
                    }}
                  >
                    Cash / UPI
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMode('points')}
                  style={{
                    flex: 1,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: 'none',
                    background:
                      paymentMode === 'points'
                        ? 'rgba(234,179,8,0.2)'
                        : 'transparent',
                    color: paymentMode === 'points' ? '#fbbf24' : 'rgba(255,255,255,0.5)',
                    fontWeight: 600,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    transition: 'all 0.2s',
                  }}
                >
                  <Coins size={14} />
                  <span>Wallet Points</span>
                  {userPoints > 0 && (
                    <span
                      style={{
                        background: 'rgba(234,179,8,0.2)',
                        padding: '1px 6px',
                        borderRadius: 99,
                        fontSize: '0.65rem',
                      }}
                    >
                      {userPoints} PTS
                    </span>
                  )}
                </button>
              </div>
            )}

            {/* Error Message Alert */}
            {error && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  marginBottom: 16,
                  background: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  color: '#f87171',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <XCircle size={14} />
                <span>{error}</span>
              </div>
            )}

            {/* ══════════ OPTION 1: POINT SYSTEM (PRIMARY) ══════════ */}
            {paymentMode === 'points' && step !== 'success' && step !== 'failed' && (
              <div style={{ animation: 'upi-slide 0.2s ease both' }}>
                {/* Wallet Balance Info */}
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    marginBottom: 16,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.6)' }}>
                      Account ({userEmail || 'Guest'})
                    </div>
                    <div
                      style={{
                        fontSize: '0.9rem',
                        fontWeight: 700,
                        color: hasEnoughPoints ? '#fbbf24' : '#ef4444',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Coins size={15} />
                      {userPoints} PTS
                    </div>
                  </div>

                  {!hasEnoughPoints && (
                    <div style={{ fontSize: '0.7rem', color: '#f87171', marginTop: 6 }}>
                      ⚠️ Insufficient points. You need {amt - userPoints} more points. Pay via Razorpay or request an admin point top-up.
                    </div>
                  )}
                </div>

                {/* Sub-step 1: Request OTP */}
                {step === 'form' && (
                  <div>
                    <p style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.5)', marginBottom: 14 }}>
                      To protect your points, an Email OTP will be sent to <strong>{userEmail}</strong> before confirmation.
                    </p>

                    <button
                      type="button"
                      disabled={!hasEnoughPoints || !userEmail}
                      onClick={() => requestPointsOtp()}
                      style={{
                        width: '100%',
                        padding: '12px',
                        borderRadius: 10,
                        border: 'none',
                        background: hasEnoughPoints && userEmail
                          ? 'linear-gradient(135deg, #eab308 0%, #ca8a04 100%)'
                          : 'rgba(255,255,255,0.1)',
                        color: hasEnoughPoints && userEmail ? '#000' : 'rgba(255,255,255,0.4)',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        cursor: hasEnoughPoints && userEmail ? 'pointer' : 'not-allowed',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                    >
                      <KeyRound size={16} />
                      Send Email OTP to Pay {amt} Points
                    </button>
                  </div>
                )}

                {/* Sub-step 2: Enter & Verify OTP */}
                {step === 'otp_sent' && (
                  <div>
                    <div style={{ marginBottom: 14 }}>
                      <label style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>
                        ENTER 6-DIGIT EMAIL OTP
                      </label>
                      <input
                        ref={otpInputRef}
                        type="text"
                        maxLength={6}
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                        onKeyDown={(e) => e.key === 'Enter' && handleVerifyOtp()}
                        placeholder="••••••"
                        style={{
                          width: '100%',
                          padding: '12px',
                          borderRadius: 10,
                          textAlign: 'center',
                          letterSpacing: '0.4em',
                          fontSize: '1.4rem',
                          fontWeight: 700,
                          background: 'rgba(255,255,255,0.06)',
                          border: `1px solid ${shake ? '#ef4444' : 'rgba(234,179,8,0.4)'}`,
                          color: '#fff',
                          outline: 'none',
                          boxSizing: 'border-box',
                          animation: shake ? 'upi-shake 0.5s ease' : 'none',
                        }}
                      />
                    </div>

                    {devOtp && (
                      <div
                        onClick={() => setOtpInput(devOtp)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 8,
                          background: 'rgba(234,179,8,0.1)',
                          border: '1px dashed rgba(234,179,8,0.4)',
                          color: '#fbbf24',
                          fontSize: '0.72rem',
                          textAlign: 'center',
                          marginBottom: 14,
                          cursor: 'pointer',
                        }}
                      >
                        ⚡ Dev Mode Code: <strong>{devOtp}</strong> (Click to auto-fill)
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleVerifyOtp}
                      style={{
                        width: '100%',
                        padding: '12px',
                        borderRadius: 10,
                        border: 'none',
                        background: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                    >
                      <CheckCircle2 size={16} />
                      Verify OTP & Spend {amt} Points
                    </button>

                    <div style={{ textAlign: 'center', marginTop: 10 }}>
                      <button
                        type="button"
                        onClick={() => requestPointsOtp()}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'rgba(255,255,255,0.4)',
                          fontSize: '0.7rem',
                          cursor: 'pointer',
                          textDecoration: 'underline',
                        }}
                      >
                        Resend Code
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ══════════ OPTION 2: PAY AT COUNTER (CASH / UPI AT VENUE) ══════════ */}
            {paymentMode === 'counter' && step !== 'success' && step !== 'failed' && (
              <div style={{ animation: 'upi-slide 0.2s ease both' }}>
                <div
                  style={{
                    padding: '14px',
                    borderRadius: 10,
                    background: 'rgba(56,189,248,0.06)',
                    border: '1px solid rgba(56,189,248,0.2)',
                    marginBottom: 16,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#38bdf8', fontWeight: 600, fontSize: '0.85rem', marginBottom: 4 }}>
                    <CheckCircle2 size={16} />
                    <span>Instant Booking Confirmation</span>
                  </div>
                  <p style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.7)', margin: 0, lineHeight: 1.4 }}>
                    Reserve your station and slot now. Pay <strong>₹{amt}</strong> via Cash or UPI at the front desk when you arrive at the venue.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => confirmWithCounter()}
                  style={{
                    width: '100%',
                    padding: '13px',
                    borderRadius: 10,
                    border: 'none',
                    background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.92rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    boxShadow: '0 4px 14px rgba(2,132,199,0.3)',
                  }}
                >
                  <CheckCircle2 size={16} />
                  Confirm & Pay ₹{amt} at Counter
                </button>
              </div>
            )}

            {/* ══════════ PROCESSING STATE ══════════ */}
            {step === 'processing' && (
              <div style={{ textAlign: 'center', padding: '24px 0' }}>
                <Loader2 size={36} color="#a78bfa" style={{ animation: 'upi-spin 1s linear infinite', margin: '0 auto 12px' }} />
                <div style={{ color: '#fff', fontSize: '0.95rem', fontWeight: 600 }}>Processing Payment...</div>
                <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.72rem', marginTop: 4 }}>
                  Securing your slot hold lock
                </div>
              </div>
            )}

            {/* ══════════ SUCCESS STATE ══════════ */}
            {step === 'success' && (
              <div style={{ textAlign: 'center', padding: '16px 0', animation: 'upi-slide 0.3s ease' }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: '50%',
                    background: 'rgba(34,197,94,0.15)',
                    border: '2px solid #22c55e',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 16px',
                  }}
                >
                  <CheckCircle2 size={32} color="#22c55e" />
                </div>

                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#fff' }}>
                  Booking Confirmed!
                </div>
                <div style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.5)', marginTop: 4 }}>
                  {receipt?.method === 'POINTS'
                    ? `Paid with ${receipt.pointsSpent} Points (${receipt.remainingPoints} PTS Remaining)`
                    : receipt?.method === 'COUNTER'
                    ? `Pay ₹${receipt?.amount} in Cash or UPI at the front desk upon arrival.`
                    : `Confirmed for ₹${receipt?.amount}`}
                </div>

                <div
                  style={{
                    marginTop: 16,
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    fontSize: '0.72rem',
                    color: 'rgba(255,255,255,0.6)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span>Txn ID: {receipt?.txnId?.slice(0, 16)}...</span>
                  <button
                    onClick={copyTxnId}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: copied ? '#22c55e' : '#a78bfa',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    {copied ? <Check size={12} /> : <Copy size={12} />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>

                {/* View Digital Pass & QR Ticket */}
                <button
                  type="button"
                  onClick={() => setShowDigitalPass(true)}
                  style={{
                    marginTop: 14,
                    width: '100%',
                    padding: '11px',
                    borderRadius: 10,
                    background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                    border: 'none',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <QrCode size={15} /> View Digital Pass & QR Ticket
                </button>

                <button
                  onClick={closePayment}
                  style={{
                    marginTop: 10,
                    width: '100%',
                    padding: '11px',
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: 'rgba(255,255,255,0.05)',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  Done
                </button>
              </div>
            )}

            {showDigitalPass && (
              <DigitalPassModal
                bookingId={receipt?.bookingId || orderDetails?.bookingId}
                onClose={() => setShowDigitalPass(false)}
              />
            )}

            {/* ══════════ FAILED STATE ══════════ */}
            {step === 'failed' && (
              <div style={{ textAlign: 'center', padding: '16px 0', animation: 'upi-slide 0.3s ease' }}>
                <XCircle size={40} color="#ef4444" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff' }}>Payment Incomplete</div>
                <div style={{ fontSize: '0.78rem', color: '#f87171', marginTop: 4 }}>
                  {error || 'The payment could not be processed.'}
                </div>

                <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
                  <button
                    onClick={retry}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: 10,
                      border: '1px solid rgba(255,255,255,0.1)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#fff',
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                    }}
                  >
                    Try Again
                  </button>
                  <button
                    onClick={closePayment}
                    style={{
                      flex: 1,
                      padding: '10px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#ef4444',
                      color: '#fff',
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
