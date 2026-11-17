import { useState, useEffect, useCallback } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  X,
  Coins,
  Trophy,
  Gift,
  ArrowDownLeft,
  ArrowUpRight,
  Sparkles,
  Loader2,
  RefreshCw,
  Gamepad2,
  ShieldCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import { getPointsBalance, getMyPointsTransactions } from '../lib/api';

const TYPE_METADATA = {
  ADMIN_CREDIT:     { label: 'Counter Top-Up', color: '#22c55e', icon: ArrowDownLeft },
  LOYALTY_REWARD:   { label: 'Loyalty Cashback', color: '#fbbf24', icon: Sparkles },
  TOURNAMENT_PRIZE: { label: 'Tournament Winner Prize', color: '#a855f7', icon: Trophy },
  REFUND:           { label: 'Booking Refund', color: '#38bdf8', icon: RefreshCw },
  GIFT:             { label: 'Gift Voucher', color: '#f472b6', icon: Gift },
  BOOKING_PAYMENT:  { label: 'Station Booking', color: '#ef4444', icon: ArrowUpRight },
};

function getLoyaltyTier(points = 0) {
  if (points >= 5000) return { name: 'Diamond VIP', badgeColor: '#e0e7ff', nextTarget: null, perk: '15% Recharge Bonus + Priority Station Access' };
  if (points >= 1500) return { name: 'Gold Gamer', badgeColor: '#fbbf24', nextTarget: 5000, perk: '10% Recharge Bonus + Free Birthday Hour' };
  if (points >= 500)  return { name: 'Silver Member', badgeColor: '#94a3b8', nextTarget: 1500, perk: '5% Counter Bonus on All Top-Ups' };
  return { name: 'Bronze Player', badgeColor: '#b45309', nextTarget: 500, perk: 'Earn 1 Point per ₹1 spent' };
}

export default function WalletPassbookModal({ isOpen, onClose }) {
  const user = useAuthStore(s => s.user);
  const navigate = useNavigate();

  const [points, setPoints] = useState(0);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);

  const userEmail = user?.email || '';

  const loadWalletData = useCallback(async () => {
    if (!userEmail) return;
    setLoading(true);
    try {
      const [balRes, histRes] = await Promise.all([
        getPointsBalance(userEmail).catch(() => ({ pointsBalance: 0, balance: 0 })),
        getMyPointsTransactions(userEmail).catch(() => []),
      ]);
      setPoints(balRes?.pointsBalance ?? balRes?.balance ?? 0);
      setHistory(Array.isArray(histRes) ? histRes : (histRes?.transactions || []));
    } catch (err) {
      console.warn('[WalletPassbook] Failed to load data:', err.message);
    } finally {
      setLoading(false);
    }
  }, [userEmail]);

  useEffect(() => {
    if (isOpen && userEmail) {
      loadWalletData();
    }
    const handlePointsUpdated = () => {
      if (isOpen && userEmail) loadWalletData();
    };
    window.addEventListener('points_updated', handlePointsUpdated);
    return () => window.removeEventListener('points_updated', handlePointsUpdated);
  }, [isOpen, userEmail, loadWalletData]);

  if (!isOpen) return null;

  const tier = getLoyaltyTier(points);
  const progressPercent = tier.nextTarget
    ? Math.min(100, Math.round((points / tier.nextTarget) * 100))
    : 100;

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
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
          style={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 10001,
            width: 'min(500px, calc(100vw - 2rem))',
            maxHeight: '90vh',
            background: '#0d0d12',
            border: '1px solid rgba(234,179,8,0.3)',
            borderRadius: 20,
            boxShadow: '0 28px 80px rgba(0,0,0,.85), 0 0 60px rgba(234,179,8,0.12)',
            outline: 'none',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Top Edge Accent Bar */}
          <div
            style={{
              height: 3,
              background: 'linear-gradient(90deg, #eab308, #fbbf24, #ca8a04, #eab308)',
              backgroundSize: '200% 100%',
            }}
          />

          <div style={{ padding: '22px 24px', overflowY: 'auto', flex: 1 }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    background: 'rgba(234,179,8,0.15)',
                    border: '1px solid rgba(234,179,8,0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Coins size={20} color="#fbbf24" />
                </div>
                <div>
                  <Dialog.Title
                    style={{
                      fontFamily: "'Rajdhani','Inter',sans-serif",
                      fontWeight: 700,
                      fontSize: '1.15rem',
                      color: '#fff',
                      margin: 0,
                    }}
                  >
                    Gamer Wallet & Passbook
                  </Dialog.Title>
                  <p style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.4)', margin: 0 }}>
                    {userEmail}
                  </p>
                </div>
              </div>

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
            </div>

            {/* Glowing Points Card */}
            <div
              style={{
                borderRadius: 14,
                padding: '18px 20px',
                background: 'linear-gradient(135deg, rgba(234,179,8,0.16) 0%, rgba(168,85,247,0.08) 100%)',
                border: '1px solid rgba(234,179,8,0.35)',
                marginBottom: 18,
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', letterSpacing: '0.1em' }}>
                    AVAILABLE BALANCE
                  </span>
                  <div
                    style={{
                      fontFamily: "'Rajdhani','Inter',sans-serif",
                      fontSize: '2.4rem',
                      fontWeight: 800,
                      color: '#fbbf24',
                      lineHeight: 1,
                      margin: '6px 0 4px',
                    }}
                  >
                    {points} <span style={{ fontSize: '1.2rem', color: '#fff' }}>PTS</span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.7)' }}>
                    Worth <strong>₹{points.toLocaleString('en-IN')}</strong> in Gaming Sessions
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '3px 10px',
                      borderRadius: 99,
                      background: 'rgba(0,0,0,0.4)',
                      border: `1px solid ${tier.badgeColor}`,
                      color: tier.badgeColor,
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      letterSpacing: '0.04em',
                    }}
                  >
                    {tier.name}
                  </span>
                  <div style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.4)', marginTop: 4 }}>
                    {tier.perk}
                  </div>
                </div>
              </div>

              {/* Tier Progress Bar */}
              {tier.nextTarget && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', marginBottom: 4 }}>
                    <span>Next Rank Progress</span>
                    <span>{points} / {tier.nextTarget} PTS ({progressPercent}%)</span>
                  </div>
                  <div style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${progressPercent}%`, background: '#fbbf24', transition: 'width 0.4s' }} />
                  </div>
                </div>
              )}
            </div>

            {/* Quick Actions */}
            <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/stations');
                }}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: 'none',
                  background: 'linear-gradient(135deg, #7c3aed 0%, #9333ea 100%)',
                  color: '#fff',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <Gamepad2 size={15} />
                Book Station with Points
              </button>

              <button
                type="button"
                onClick={loadWalletData}
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: 'rgba(255,255,255,0.6)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="Refresh Ledger"
              >
                <RefreshCw size={14} className={loading ? 'adm-spin' : ''} />
              </button>
            </div>

            {/* Passbook / Transaction Statement */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <h4 style={{ fontSize: '0.82rem', fontWeight: 700, color: '#e2e8f0', margin: 0, letterSpacing: '0.04em' }}>
                  STATEMENT PASSBOOK
                </h4>
                <span style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.4)' }}>
                  {history.length} record{history.length !== 1 ? 's' : ''}
                </span>
              </div>

              {loading ? (
                <div style={{ textAlign: 'center', padding: '28px 0', color: 'rgba(255,255,255,0.4)', fontSize: '0.78rem' }}>
                  <Loader2 size={18} className="adm-spin" style={{ margin: '0 auto 8px' }} />
                  Updating passbook entries...
                </div>
              ) : history.length === 0 ? (
                <div
                  style={{
                    padding: '24px 16px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.02)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    textAlign: 'center',
                    color: 'rgba(255,255,255,0.4)',
                    fontSize: '0.78rem',
                  }}
                >
                  <Coins size={24} color="rgba(255,255,255,0.2)" style={{ margin: '0 auto 8px' }} />
                  No points activity yet.<br />
                  <span style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.3)' }}>
                    Top up at the reception counter or win tournaments to earn points!
                  </span>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {history.map((tx) => {
                    const isCredit = tx.amount > 0;
                    const meta = TYPE_METADATA[tx.type] || { label: tx.type, color: '#a78bfa', icon: Coins };
                    const IconComponent = meta.icon;

                    return (
                      <div
                        key={tx.id}
                        style={{
                          padding: '10px 14px',
                          borderRadius: 10,
                          background: 'rgba(255,255,255,0.03)',
                          border: '1px solid rgba(255,255,255,0.06)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 8,
                              background: `${meta.color}15`,
                              border: `1px solid ${meta.color}35`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: meta.color,
                              flexShrink: 0,
                            }}
                          >
                            <IconComponent size={15} />
                          </div>
                          <div>
                            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#fff' }}>
                              {tx.description || meta.label}
                            </div>
                            <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', marginTop: 1 }}>
                              {new Date(tx.createdAt).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })} · {meta.label}
                            </div>
                          </div>
                        </div>

                        <div
                          style={{
                            fontFamily: "'Rajdhani','Inter',sans-serif",
                            fontSize: '1.05rem',
                            fontWeight: 700,
                            color: isCredit ? '#4ade80' : '#f87171',
                            flexShrink: 0,
                          }}
                        >
                          {isCredit ? `+${tx.amount}` : tx.amount} PTS
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* How to Earn Points Tip Box */}
            <div
              style={{
                marginTop: 20,
                padding: '12px 14px',
                borderRadius: 10,
                background: 'rgba(234,179,8,0.05)',
                border: '1px solid rgba(234,179,8,0.18)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
              }}
            >
              <ShieldCheck size={18} color="#eab308" style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.4 }}>
                <strong>Tip:</strong> Points are protected with Email OTP. 1 Point equals ₹1 with no expiration. Ask staff for bonus point recharges on counter payments!
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
