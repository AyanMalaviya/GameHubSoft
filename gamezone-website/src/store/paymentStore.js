import { create } from 'zustand';
import {
  createPaymentOrder,
  verifyPayment,
  createBooking,
  getPointsBalance,
  sendPointOtp,
  payWithPoints,
  holdSlot,
  createCounterBooking,
} from '../lib/api';
import useAuthStore from './authStore';

/* ─── Feature flag ─── */
const RAZORPAY_ENABLED = import.meta.env.VITE_FEATURES_RAZORPAY === 'true';
const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

/* ─── Test UPI IDs (kept for simulation / dev mode) ─── */
export const TEST_UPI_IDS = [
  'success@upi',
  'test@paytm',
  'demo@gpay',
  'sandbox@phonepe',
];

/* ─── Simulate UPI payment (dev / non-Razorpay path) ─── */
async function simulateUpiPayment({ upiId, amount, orderId }) {
  if (!upiId || !upiId.includes('@')) throw new Error('Invalid UPI ID format. Must contain @');
  await new Promise(r => setTimeout(r, 800 + Math.random() * 1400));
  const forceFail  = upiId.toLowerCase().includes('fail');
  const randomFail = Math.random() < 0.1;
  if (forceFail || randomFail) throw new Error('Payment declined by bank. Please try again or use a different UPI ID.');
  return {
    txnId:     'GZ' + Date.now() + Math.floor(Math.random() * 1000),
    orderId,
    upiId,
    amount,
    status:    'SUCCESS',
    timestamp: new Date().toISOString(),
    bank:      upiId.split('@')[1].toUpperCase(),
  };
}

/* ─── Load Razorpay checkout script (idempotent) ─── */
function loadRazorpayScript() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) { resolve(); return; }
    if (document.querySelector(`script[src="${RAZORPAY_SCRIPT_URL}"]`)) {
      const poll = setInterval(() => {
        if (window.Razorpay) { clearInterval(poll); resolve(); }
      }, 100);
      return;
    }
    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.onload  = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Razorpay checkout script.'));
    document.head.appendChild(script);
  });
}

/* ─── Open Razorpay modal ─── */
function openRazorpayModal({ key, amount, currency, orderId, name, description, phone }) {
  return new Promise((resolve, reject) => {
    const options = {
      key,
      amount,        // in paise
      currency:      currency ?? 'INR',
      order_id:      orderId,
      name:          name ?? 'GameZone',
      description:   description ?? 'Booking Payment',
      prefill: {
        contact: phone ?? '',
      },
      handler: (response) => {
        resolve({
          txnId:              response.razorpay_payment_id,
          orderId:            response.razorpay_order_id,
          signature:          response.razorpay_signature,
          status:             'SUCCESS',
          timestamp:          new Date().toISOString(),
          amount,
        });
      },
      modal: {
        ondismiss: () => reject(new Error('Payment cancelled by user.')),
      },
    };
    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', (resp) => {
      reject(new Error(resp.error?.description ?? 'Payment failed.'));
    });
    rzp.open();
  });
}

/* ─── Zustand store ─── */
const usePaymentStore = create((set, get) => ({
  isOpen:        false,
  context:       null,
  step:          'form',    // 'form' | 'otp_sent' | 'processing' | 'success' | 'failed'
  paymentMode:   'points',  // 'points' (primary) | 'gateway'
  userPoints:    0,
  heldBookingId: null,
  otpSent:       false,
  devOtp:        null,
  receipt:       null,
  error:         null,
  history:       [],

  setPaymentMode: (mode) => set({ paymentMode: mode, error: null }),

  openPayment: async (context) => {
    set({
      isOpen:        true,
      context,
      step:          'form',
      paymentMode:   'points',
      heldBookingId: null,
      otpSent:       false,
      devOtp:        null,
      receipt:       null,
      error:         null,
    });

    // Auto-fetch points balance for current user's email
    const email = useAuthStore.getState().user?.email;
    if (email) {
      try {
        const res = await getPointsBalance(email);
        const pts = res.pointsBalance ?? 0;
        set({
          userPoints: pts,
          paymentMode: pts >= (context.amount ?? 0) ? 'points' : 'counter',
        });
      } catch (err) {
        console.warn('[paymentStore] Could not fetch points balance:', err.message);
        set({ paymentMode: 'counter' });
      }
    } else {
      set({ paymentMode: 'counter' });
    }
  },

  closePayment: () => set({
    isOpen:        false,
    context:       null,
    step:          'form',
    heldBookingId: null,
    otpSent:       false,
    devOtp:        null,
    receipt:       null,
    error:         null,
  }),

  retry: () => set({ step: 'form', error: null, receipt: null }),

  /* ── Point System: Request Email OTP ── */
  requestPointsOtp: async () => {
    const { context } = get();
    if (!context) return;

    const user = useAuthStore.getState().user;
    const email = user?.email || context.meta?.email;

    if (!email) {
      set({ error: 'Please sign in or provide a valid email to use Points.' });
      return;
    }

    const meta = context.meta ?? {};
    set({ step: 'processing', error: null });

    try {
      // 1. Hold slot atomically first if not held yet
      let bookingId = get().heldBookingId;
      if (!bookingId) {
        const today = new Date().toISOString().split('T')[0];
        const holdResp = await holdSlot({
          stationId:     meta.stationId || '00000000-0000-0000-0000-000000000001',
          stationName:   meta.stationName || '',
          date:          meta.date || today,
          slot:          meta.slot || '18:00-19:00',
          startTime:     meta.startTime || new Date().toISOString(),
          endTime:       meta.endTime || new Date(Date.now() + 3600000).toISOString(),
          hours:         meta.hours ?? 1,
          customerEmail: email,
          customerName:  user?.displayName || 'Player',
          customerPhone: user?.phoneNumber || '',
          userId:        user?.uid,
          game:          meta.game || '',
        });
        bookingId = holdResp.booking?.id || holdResp.id;
        set({ heldBookingId: bookingId });
      }

      // 2. Request OTP
      const pointsNeeded = context.amount; // 1 Point = ₹1
      const otpResp = await sendPointOtp({
        email,
        bookingId,
        points: pointsNeeded,
      });

      set({
        step:    'otp_sent',
        otpSent: true,
        devOtp:  otpResp.devOtp || null,
        error:   null,
      });
    } catch (err) {
      set({ step: 'form', error: err.message });
    }
  },

  /* ── Point System: Confirm with OTP ── */
  confirmWithPoints: async (otp) => {
    const { context, heldBookingId } = get();
    if (!context || !heldBookingId) return;

    const email = useAuthStore.getState().user?.email || context.meta?.email;
    set({ step: 'processing', error: null });

    try {
      const result = await payWithPoints({
        email,
        bookingId: heldBookingId,
        otp,
      });

      const receipt = {
        txnId:     'PTS-' + Date.now(),
        orderId:   heldBookingId,
        status:    'SUCCESS',
        method:    'POINTS',
        amount:    context.amount,
        pointsSpent: result.pointsSpent,
        remainingPoints: result.remainingPoints,
        timestamp: new Date().toISOString(),
      };

      set(s => ({
        step: 'success',
        receipt,
        userPoints: result.remainingPoints,
        history: [receipt, ...s.history],
      }));
    } catch (err) {
      set({ step: 'otp_sent', error: err.message });
    }
  },

  /* ── Counter Payment: Reserve slot & Pay at front desk (Cash / UPI) ── */
  confirmWithCounter: async () => {
    const { context } = get();
    if (!context) return;
    const user = useAuthStore.getState().user;
    const meta = context.meta ?? {};
    set({ step: 'processing', error: null });

    try {
      const today = new Date().toISOString().split('T')[0];
      const resp = await createCounterBooking({
        stationId: meta.stationId || '00000000-0000-0000-0000-000000000001',
        stationName: meta.stationName || '',
        date: meta.date || today,
        slot: meta.slot || '18:00-19:00',
        startTime: meta.startTime,
        endTime: meta.endTime,
        hours: meta.hours ?? 1,
        customerName: user?.displayName || meta.customerName || 'Player',
        customerPhone: user?.phoneNumber || meta.customerPhone || '',
        customerEmail: user?.email || meta.email || '',
        game: meta.game || '',
        notes: 'Pay at Counter / Front Desk (Cash / UPI)',
      });

      const booking = resp.booking || resp;

      const receipt = {
        txnId: 'COUNTER-' + (booking.id?.slice(0, 8).toUpperCase() || Date.now()),
        orderId: booking.id,
        status: 'SUCCESS',
        method: 'COUNTER',
        amount: context.amount,
        customerName: user?.displayName || 'Player',
        timestamp: new Date().toISOString(),
      };

      set(s => ({
        step: 'success',
        receipt,
        history: [receipt, ...s.history],
      }));
    } catch (err) {
      set({ step: 'form', error: err.message });
    }
  },

  /* ── Gateway Payment (Razorpay / UPI Simulation) ── */
  pay: async ({ upiId } = {}) => {
    const { context } = get();
    if (!context) return;

    const authState = useAuthStore.getState();
    const user   = authState.user;
    const uid    = user?.uid ?? context.meta?.uid ?? null;
    const phone  = authState.phone ?? user?.phoneNumber ?? null;
    const meta   = context.meta ?? {};

    set({ step: 'processing', error: null });

    try {
      if (RAZORPAY_ENABLED) {
        const orderResp = await createPaymentOrder({
          amount:      context.amount,
          stationId:   meta.stationId   ?? null,
          stationName: meta.stationName ?? context.label ?? '',
          slot:        meta.slot        ?? '',
          hours:       meta.hours       ?? 1,
          game:        meta.game        ?? '',
          uid,
        });

        await loadRazorpayScript();

        const rzpKey = orderResp.paymentOrder?.keyId ?? orderResp.keyId ?? orderResp.key;
        const rzpOrderId = orderResp.paymentOrder?.orderId ?? orderResp.orderId ?? orderResp.id;
        const rzpAmount = orderResp.paymentOrder?.amount ?? orderResp.amount;
        const rzpCurrency = orderResp.paymentOrder?.currency ?? orderResp.currency ?? 'INR';
        const bookingId = orderResp.booking?.id ?? orderResp.bookingId;

        const razorpayReceipt = await openRazorpayModal({
          key:         rzpKey,
          amount:      rzpAmount,
          currency:    rzpCurrency,
          orderId:     rzpOrderId,
          name:        'GameZone',
          description: `${meta.stationName ?? 'Station'} — ${meta.slot ?? ''}`,
          phone,
        });

        await verifyPayment({
          razorpay_payment_id: razorpayReceipt.txnId,
          razorpay_order_id:   razorpayReceipt.orderId,
          razorpay_signature:  razorpayReceipt.signature,
          bookingId,
        });

        const receipt = {
          ...razorpayReceipt,
          amount: context.amount,
        };

        set(s => ({ step: 'success', receipt, history: [receipt, ...s.history] }));
      } else {
        const orderId = 'ORD-' + Date.now();
        const receipt = await simulateUpiPayment({ upiId, amount: context.amount, orderId });

        try {
          await createBooking({
            uid,
            stationId:   meta.stationId   ?? null,
            stationName: meta.stationName ?? context.label ?? '',
            stationType: meta.stationType ?? 'ps5',
            slot:        meta.slot        ?? '',
            hours:       meta.hours       ?? 1,
            game:        meta.game        ?? '',
            amount:      receipt.amount,
            status:      'confirmed',
          });
        } catch (bookingErr) {
          console.warn('[paymentStore] booking save failed:', bookingErr.message);
        }

        set(s => ({ step: 'success', receipt, history: [receipt, ...s.history] }));
      }
    } catch (err) {
      set({ step: 'failed', error: err.message });
    }
  },
}));

export default usePaymentStore;
