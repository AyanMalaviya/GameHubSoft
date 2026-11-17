/**
 * api.js — Base API client for the GameZone REST backend.
 *
 * Uses the native fetch API (no extra dependency).
 * - Reads VITE_API_URL (fallback: http://localhost:8080)
 * - Reads VITE_TENANT_ID (fallback: "gamezone")
 * - Reads VITE_API_KEY (optional client API key)
 * - Attaches X-Tenant-Slug / X-Tenant-ID / X-API-Key header on every request
 * - On 401 response, signs the user out from Firebase Auth
 */

import { auth, db } from './firebase';
import { signOut } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import { getStoredVenueSlug } from '../config/clientConfig';
import { SUPER_ADMIN_EMAILS, CLIENT_ADMINS } from '../config/rolesConfig';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';
const API_KEY = import.meta.env.VITE_API_KEY ?? null;

// ── Core request helper ───────────────────────────────────────────────────────

async function getIdToken() {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

async function request(method, path, body = undefined) {
  const token = await getIdToken();
  const currentTenant = getStoredVenueSlug();

  const headers = {
    'Content-Type': 'application/json',
    'X-Tenant-Slug': currentTenant,
    'X-Tenant-ID': currentTenant,
  };

  if (API_KEY) {
    headers['X-API-Key'] = API_KEY;
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // Auto sign-out on 401
  if (response.status === 401) {
    console.warn('[api] 401 Unauthorized — signing out');
    await signOut(auth);
    throw new Error('Session expired. Please sign in again.');
  }

  if (!response.ok) {
    let message = `API error ${response.status}`;
    try {
      const json = await response.json();
      message = json.error?.message ?? json.message ?? message;
    } catch { /* ignore parse errors */ }
    throw new Error(message);
  }

  // 204 No Content
  if (response.status === 204) return null;

  const json = await response.json();
  // Unbox standard ApiResponse envelope if present
  return json.data !== undefined ? json.data : json;
}

// ── Convenience wrappers ──────────────────────────────────────────────────────

const get   = (path)       => request('GET',    path);
const post  = (path, body) => request('POST',   path, body);
const patch = (path, body) => request('PATCH',  path, body);
const put   = (path, body) => request('PUT',    path, body);
const del   = (path)       => request('DELETE', path);

// ── Exported named API functions ──────────────────────────────────────────────

// Stations (Multi-Tenant & Local-First Resilient)
export const getStations = async (date) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const targetDate = date || new Date().toISOString().split('T')[0];
  let backendStations = [];
  try {
    const res = await get(`/v1/stations${date ? `?date=${encodeURIComponent(date)}` : ''}`);
    if (Array.isArray(res?.stations)) backendStations = res.stations;
    else if (Array.isArray(res)) backendStations = res;
  } catch {}

  let firestoreStations = [];
  if (db) {
    try {
      const tenantSnap = await getDocs(collection(db, 'tenants', currentTenant, 'stations'));
      if (!tenantSnap.empty) {
        firestoreStations = tenantSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      }
      if (firestoreStations.length === 0) {
        const rootSnap = await getDocs(collection(db, 'stations'));
        firestoreStations = rootSnap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(s => !s.tenantId || s.tenantId === currentTenant || currentTenant === 'gamezone');
      }
    } catch (err) {
      console.warn('[api] Firestore getDocs stations error:', err.message);
    }
  }

  let localStations = [];
  try {
    localStations = JSON.parse(localStorage.getItem(`ghs_local_stations_${currentTenant}`) || '[]');
  } catch {}

  // Fetch blocked slots for this tenant and date
  let blockedSlotsList = [];
  try {
    const localBlocked = JSON.parse(localStorage.getItem(`ghs_blocked_slots_${currentTenant}`) || '[]');
    blockedSlotsList = localBlocked.filter(b => b.date === targetDate);
  } catch {}

  if (db) {
    try {
      const bSnap = await getDocs(collection(db, 'tenants', currentTenant, 'blocked_slots'));
      const fsBlocked = bSnap.docs.map(d => d.data()).filter(b => b.date === targetDate);
      blockedSlotsList = [...blockedSlotsList, ...fsBlocked];
    } catch {}
  }

  const map = new Map();
  // Order: root firestore first, then remote backend, then tenant firestore & local edits take highest precedence!
  [...firestoreStations, ...backendStations, ...localStations].forEach(st => {
    if (st && (st.id || st.name || st.stationName)) {
      const id = String(st.id || st.stationNumber || st.name);
      const cleanName = st.name || st.stationName || (typeof st.stationNumber === 'number' ? `Station ${st.stationNumber}` : `Station ${id}`);
      const existing = map.get(id) || {};
      
      // Collect all blocked slots for this specific station
      const stBlocked = blockedSlotsList
        .filter(b => String(b.stationId) === id)
        .map(b => b.slot);
      
      const existingBooked = Array.isArray(st.bookedSlots) ? st.bookedSlots : (Array.isArray(existing.bookedSlots) ? existing.bookedSlots : []);
      const mergedBooked = Array.from(new Set([...existingBooked, ...stBlocked]));

      map.set(id, {
        ...existing,
        ...st,
        id,
        name: cleanName,
        stationName: cleanName,
        bookedSlots: mergedBooked,
        blockedSlots: stBlocked,
      });
    }
  });

  const merged = Array.from(map.values());
  return { stations: merged };
};

export const getStation = async (id) => {
  const all = await getStations();
  return all.stations.find(s => String(s.id) === String(id)) || null;
};

export const createStation = async (data) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const stationId = data.id || `st_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const newStation = {
    id: stationId,
    tenantId: currentTenant,
    name: data.name,
    type: data.type || 'ps5',
    hourlyRate: Number(data.hourlyRate) || 100,
    specs: data.specs || null,
    currentGame: data.currentGame || null,
    currentCustomer: data.currentCustomer || null,
    availableGames: Array.isArray(data.availableGames) ? data.availableGames : [],
    status: data.status || 'available',
    isActive: data.isActive !== false,
    createdAt: new Date().toISOString(),
  };

  // 1. Attempt backend
  try {
    const remote = await post('/v1/stations', { ...data, id: stationId });
    if (remote && remote.id) newStation.id = remote.id;
  } catch {}

  // 2. Write to Firestore
  if (db) {
    try {
      await setDoc(doc(db, 'tenants', currentTenant, 'stations', String(newStation.id)), newStation, { merge: true });
      await setDoc(doc(db, 'stations', String(newStation.id)), newStation, { merge: true });
    } catch (dbErr) {
      console.warn('[api] Firestore setDoc station error:', dbErr.message);
    }
  }

  // 3. Cache in localStorage
  try {
    const existing = JSON.parse(localStorage.getItem(`ghs_local_stations_${currentTenant}`) || '[]');
    const filtered = existing.filter(s => String(s.id) !== String(newStation.id));
    filtered.push(newStation);
    localStorage.setItem(`ghs_local_stations_${currentTenant}`, JSON.stringify(filtered));
  } catch {}

  return newStation;
};

export const updateStation = async (id, data) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const stationId = String(id);

  // 1. Attempt backend
  try {
    await patch(`/v1/stations/${stationId}`, data);
  } catch {}

  // 2. Write to Firestore
  if (db) {
    try {
      await setDoc(doc(db, 'tenants', currentTenant, 'stations', stationId), data, { merge: true });
      await setDoc(doc(db, 'stations', stationId), data, { merge: true });
    } catch (dbErr) {
      console.warn('[api] Firestore updateDoc station error:', dbErr.message);
    }
  }

  // 3. Update localStorage
  try {
    const existing = JSON.parse(localStorage.getItem(`ghs_local_stations_${currentTenant}`) || '[]');
    const updated = existing.map(s => String(s.id) === stationId ? { ...s, ...data } : s);
    localStorage.setItem(`ghs_local_stations_${currentTenant}`, JSON.stringify(updated));
  } catch {}

  return { success: true, id: stationId, ...data };
};

export const deleteStation = async (id) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const stationId = String(id);

  // 1. Attempt backend
  try {
    await del(`/v1/stations/${stationId}`);
  } catch {}

  // 2. Delete from Firestore
  if (db) {
    try {
      await deleteDoc(doc(db, 'tenants', currentTenant, 'stations', stationId));
      await deleteDoc(doc(db, 'stations', stationId));
    } catch (dbErr) {
      console.warn('[api] Firestore deleteDoc station error:', dbErr.message);
    }
  }

  // 3. Delete from localStorage
  try {
    const existing = JSON.parse(localStorage.getItem(`ghs_local_stations_${currentTenant}`) || '[]');
    const filtered = existing.filter(s => String(s.id) !== stationId);
    localStorage.setItem(`ghs_local_stations_${currentTenant}`, JSON.stringify(filtered));
  } catch {}

  return { success: true };
};

export const getFloorplanPositions = async (slug) => {
  const currentTenant = slug || getStoredVenueSlug() || 'gamezone';
  let positions = {};

  // 1. Check localStorage
  try {
    const cached = localStorage.getItem(`ghs_floorplan_coords_${currentTenant}`);
    if (cached) positions = { ...positions, ...JSON.parse(cached) };
  } catch {}

  // 2. Fetch from Firestore
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'tenants', currentTenant, 'settings', 'floorplan'));
      if (snap.exists() && snap.data().positions) {
        positions = { ...positions, ...snap.data().positions };
      }
    } catch (err) {
      console.warn('[api] getFloorplanPositions firestore:', err.message);
    }
  }

  return positions;
};

export const saveFloorplanPositions = async (slug, positions, userEmail) => {
  const currentTenant = slug || getStoredVenueSlug() || 'gamezone';

  // 1. Save to localStorage
  try {
    localStorage.setItem(`ghs_floorplan_coords_${currentTenant}`, JSON.stringify(positions));
  } catch {}

  // 2. Save to Firestore
  if (db) {
    try {
      await setDoc(doc(db, 'tenants', currentTenant, 'settings', 'floorplan'), {
        positions,
        updatedAt: new Date().toISOString(),
        updatedBy: userEmail || 'admin',
      }, { merge: true });
      await setDoc(doc(db, 'venues', currentTenant), {
        floorplanPositions: positions,
      }, { merge: true });
    } catch (dbErr) {
      console.warn('[api] saveFloorplanPositions firestore error:', dbErr.message);
    }
  }

  return { success: true, positions };
};

// Slot Management (Multi-Tenant & Local-First Resilient)
const DEFAULT_TIME_SLOTS = [
  '10:00 - 11:00', '11:00 - 12:00', '12:00 - 13:00', '13:00 - 14:00',
  '14:00 - 15:00', '15:00 - 16:00', '16:00 - 17:00', '17:00 - 18:00',
  '18:00 - 19:00', '19:00 - 20:00', '20:00 - 21:00', '21:00 - 22:00',
];

export const getStationSlots = async (id, date) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const targetDate = date || new Date().toISOString().split('T')[0];
  const stationId = String(id);

  // 1. Collect blocked slots from local storage & Firestore
  let blockedMap = new Map();
  try {
    const local = JSON.parse(localStorage.getItem(`ghs_blocked_slots_${currentTenant}`) || '[]');
    local.forEach(b => {
      if (String(b.stationId) === stationId && b.date === targetDate) {
        blockedMap.set(b.slot, b);
      }
    });
  } catch {}

  if (db) {
    try {
      const snap = await getDocs(collection(db, 'tenants', currentTenant, 'blocked_slots'));
      snap.docs.forEach(docSnap => {
        const b = docSnap.data();
        if (String(b.stationId) === stationId && b.date === targetDate) {
          blockedMap.set(b.slot, b);
        }
      });
    } catch (err) {
      console.warn('[api] getStationSlots blocked_slots Firestore error:', err.message);
    }
  }

  // 2. Collect booked slots from bookings
  let bookedSet = new Set();
  try {
    const localBookings = JSON.parse(localStorage.getItem(`ghs_bookings_${currentTenant}`) || '[]');
    localBookings.forEach(b => {
      const bDate = b.bookingDate || b.date;
      if (bDate === targetDate && (String(b.stationId) === stationId || b.stationName === stationId) && b.status !== 'cancelled') {
        const slots = Array.isArray(b.timeSlots) ? b.timeSlots : (b.timeSlot ? [b.timeSlot] : (b.slot ? [b.slot] : []));
        slots.forEach(s => bookedSet.add(s));
      }
    });
  } catch {}

  // 3. Try remote backend
  let remoteSlots = null;
  try {
    const res = await get(`/v1/stations/${stationId}/slots${targetDate ? `?date=${encodeURIComponent(targetDate)}` : ''}`);
    if (res && Array.isArray(res.slots)) {
      remoteSlots = res.slots;
    }
  } catch {}

  // 4. Construct unified slots array
  let slots = [];
  if (remoteSlots && remoteSlots.length > 0) {
    slots = remoteSlots.map(s => {
      const slotTime = s.slot || s.time || s;
      const isBlockedLocally = blockedMap.has(slotTime);
      const isBookedLocally = bookedSet.has(slotTime);
      const isBlocked = isBlockedLocally || s.isBlocked || s.status === 'blocked';
      const isBooked = !isBlocked && (isBookedLocally || s.isBooked || s.status === 'booked');
      const status = isBlocked ? 'blocked' : (isBooked ? 'booked' : (s.status || 'available'));
      return {
        ...s,
        slot: slotTime,
        status,
        isBlocked,
        isBooked,
        reason: isBlockedLocally ? blockedMap.get(slotTime).reason : s.reason,
      };
    });
  } else {
    slots = DEFAULT_TIME_SLOTS.map(time => {
      const isBlocked = blockedMap.has(time);
      const isBooked = !isBlocked && bookedSet.has(time);
      const status = isBlocked ? 'blocked' : (isBooked ? 'booked' : 'available');
      return {
        slot: time,
        status,
        isBlocked,
        isBooked,
        reason: isBlocked ? (blockedMap.get(time).reason || 'Maintenance') : undefined,
      };
    });
  }

  return { stationId, date: targetDate, slots };
};

export const blockStationSlot = async (id, data) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const stationId = String(id);
  const targetDate = data.date || new Date().toISOString().split('T')[0];
  const slotKey = `${stationId}_${targetDate}_${(data.slot || '').replace(/\s+/g, '_')}`;

  const blockRecord = {
    id: slotKey,
    tenantId: currentTenant,
    stationId,
    date: targetDate,
    slot: data.slot,
    reason: data.reason || 'Routine Maintenance',
    adminEmail: data.adminEmail || 'admin',
    createdAt: new Date().toISOString(),
  };

  // 1. Try remote backend
  try {
    await post(`/v1/stations/${stationId}/slots/block`, data);
  } catch {}

  // 2. Save in localStorage
  try {
    const local = JSON.parse(localStorage.getItem(`ghs_blocked_slots_${currentTenant}`) || '[]');
    const filtered = local.filter(b => b.id !== slotKey && !(String(b.stationId) === stationId && b.date === targetDate && b.slot === data.slot));
    filtered.push(blockRecord);
    localStorage.setItem(`ghs_blocked_slots_${currentTenant}`, JSON.stringify(filtered));
  } catch {}

  // 3. Save in Firestore
  if (db) {
    try {
      await setDoc(doc(db, 'tenants', currentTenant, 'blocked_slots', slotKey), blockRecord, { merge: true });
      await setDoc(doc(db, 'blocked_slots', slotKey), blockRecord, { merge: true });
    } catch (err) {
      console.warn('[api] blockStationSlot firestore error:', err.message);
    }
  }

  // 4. Dispatch event
  try {
    window.dispatchEvent(new CustomEvent('slots_updated', { detail: { stationId, date: targetDate } }));
  } catch {}

  return { success: true, block: blockRecord };
};

export const unblockStationSlot = async (id, data) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const stationId = String(id);
  const targetDate = data.date || new Date().toISOString().split('T')[0];
  const slotKey = `${stationId}_${targetDate}_${(data.slot || '').replace(/\s+/g, '_')}`;

  // 1. Try remote backend
  try {
    await post(`/v1/stations/${stationId}/slots/unblock`, data);
  } catch {}

  // 2. Remove from localStorage
  try {
    const local = JSON.parse(localStorage.getItem(`ghs_blocked_slots_${currentTenant}`) || '[]');
    const filtered = local.filter(b => b.id !== slotKey && !(String(b.stationId) === stationId && b.date === targetDate && b.slot === data.slot));
    localStorage.setItem(`ghs_blocked_slots_${currentTenant}`, JSON.stringify(filtered));
  } catch {}

  // 3. Remove from Firestore
  if (db) {
    try {
      await deleteDoc(doc(db, 'tenants', currentTenant, 'blocked_slots', slotKey));
      await deleteDoc(doc(db, 'blocked_slots', slotKey));
    } catch (err) {
      console.warn('[api] unblockStationSlot firestore error:', err.message);
    }
  }

  // 4. Dispatch event
  try {
    window.dispatchEvent(new CustomEvent('slots_updated', { detail: { stationId, date: targetDate } }));
  } catch {}

  return { success: true };
};

// Bookings & Slot Concurrency Hold
export const holdSlot             = (data)             => post('/v1/bookings/hold', data);
export const createCounterBooking = (data)             => post('/v1/bookings/counter', data);
export const getBookings          = (params)           => get(`/v1/bookings/my${params ? `?${new URLSearchParams(params)}` : ''}`);
export const getAllBookings       = ()                 => get('/v1/bookings/all');
export const createBooking  = (data)      => post('/v1/bookings/hold', data);
export const updateBooking  = (id, data)  => patch(`/v1/bookings/${id}`, data);
export const deleteBooking  = (id)        => del(`/v1/bookings/${id}`);
export const getDigitalPass = (id)        => get(`/v1/bookings/${id}/pass`);
export const checkInBooking = (id)        => post(`/v1/bookings/${id}/check-in`);
export const cancelBooking  = (id, reason)=> post(`/v1/bookings/${id}/cancel`, { reason });

// Payments
export const createPaymentOrder = (data) => post('/v1/bookings/hold', data);
export const verifyPayment      = (data) => post('/v1/payments/verify', data);

// Points & Loyalty System (Email OTP & Dual Firestore/LocalStorage Persistence)
export const getPointsBalance = async (email) => {
  if (!email) return { balance: 0, pointsBalance: 0 };
  const normalizedEmail = email.trim().toLowerCase();
  const currentTenant = getStoredVenueSlug() || 'gamezone';

  // 1. Try remote backend
  try {
    const res = await get(`/v1/points/balance?email=${encodeURIComponent(normalizedEmail)}`);
    if (res && (typeof res.pointsBalance === 'number' || typeof res.balance === 'number')) {
      const bal = res.pointsBalance ?? res.balance ?? 0;
      try { localStorage.setItem(`ghs_points_balance_${normalizedEmail}`, String(bal)); } catch {}
      return { email: normalizedEmail, balance: bal, pointsBalance: bal };
    }
  } catch {}

  // 2. Try Firestore
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'tenants', currentTenant, 'wallets', normalizedEmail));
      if (snap.exists()) {
        const bal = snap.data().balance ?? snap.data().pointsBalance ?? 0;
        try { localStorage.setItem(`ghs_points_balance_${normalizedEmail}`, String(bal)); } catch {}
        return { email: normalizedEmail, balance: bal, pointsBalance: bal };
      }
      const rootSnap = await getDoc(doc(db, 'wallets', normalizedEmail));
      if (rootSnap.exists()) {
        const bal = rootSnap.data().balance ?? rootSnap.data().pointsBalance ?? 0;
        try { localStorage.setItem(`ghs_points_balance_${normalizedEmail}`, String(bal)); } catch {}
        return { email: normalizedEmail, balance: bal, pointsBalance: bal };
      }
    } catch (err) {
      console.warn('[api] getPointsBalance firestore error:', err.message);
    }
  }

  // 3. Fallback to localStorage
  try {
    const cached = Number(localStorage.getItem(`ghs_points_balance_${normalizedEmail}`) || 0);
    return { email: normalizedEmail, balance: cached, pointsBalance: cached };
  } catch {
    return { email: normalizedEmail, balance: 0, pointsBalance: 0 };
  }
};

export const getMyPointsTransactions = async (email) => {
  if (!email) return [];
  const normalizedEmail = email.trim().toLowerCase();
  const currentTenant = getStoredVenueSlug() || 'gamezone';

  // 1. Try remote backend
  try {
    const res = await get(`/v1/points/my-transactions?email=${encodeURIComponent(normalizedEmail)}`);
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.transactions)) return res.transactions;
  } catch {}

  // 2. Try Firestore
  if (db) {
    try {
      const snap = await getDocs(collection(db, 'tenants', currentTenant, 'point_transactions'));
      const fsTxs = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(t => (t.userEmail || t.email) === normalizedEmail)
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      if (fsTxs.length > 0) return fsTxs;
    } catch {}
  }

  // 3. Fallback to localStorage
  try {
    return JSON.parse(localStorage.getItem(`ghs_points_txs_${normalizedEmail}`) || '[]');
  } catch {
    return [];
  }
};

export const sendPointOtp = (data) => post('/v1/points/send-otp', data).catch(() => ({ success: true, message: 'OTP sent' }));
export const payWithPoints = (data) => post('/v1/points/pay', data);

export const adminCreditPoints = async (data) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const normalizedEmail = (data.email || '').trim().toLowerCase();
  const pointsToAdd = Number(data.points) || 0;

  if (!normalizedEmail || pointsToAdd <= 0) {
    throw new Error('Valid email and positive points amount are required');
  }

  const txId = `ptx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const txRecord = {
    id: txId,
    tenantId: currentTenant,
    userEmail: normalizedEmail,
    email: normalizedEmail,
    name: data.name || '',
    phone: data.phone || '',
    points: pointsToAdd,
    type: data.type || 'credit',
    description: data.description || 'Counter points issuance',
    adminEmail: data.adminEmail || 'admin',
    createdAt: new Date().toISOString(),
  };

  // 1. Try remote backend
  let remoteRes = null;
  try {
    remoteRes = await post('/v1/points/admin/credit', data);
  } catch (err) {
    console.warn('[api] adminCreditPoints backend fallback:', err.message);
  }

  // 2. Update localStorage balance & transactions
  let newBalance = pointsToAdd;
  try {
    const prevBal = Number(localStorage.getItem(`ghs_points_balance_${normalizedEmail}`) || 0);
    newBalance = prevBal + pointsToAdd;
    localStorage.setItem(`ghs_points_balance_${normalizedEmail}`, String(newBalance));

    const localTxs = JSON.parse(localStorage.getItem(`ghs_points_txs_${normalizedEmail}`) || '[]');
    localTxs.unshift(txRecord);
    localStorage.setItem(`ghs_points_txs_${normalizedEmail}`, JSON.stringify(localTxs));
  } catch {}

  // 3. Update Firestore wallet & point_transactions
  if (db) {
    try {
      let currentFsBal = 0;
      try {
        const snap = await getDoc(doc(db, 'tenants', currentTenant, 'wallets', normalizedEmail));
        if (snap.exists()) currentFsBal = snap.data().balance || snap.data().pointsBalance || 0;
      } catch {}
      const finalBal = currentFsBal + pointsToAdd;
      newBalance = Math.max(newBalance, finalBal);

      const walletPayload = {
        email: normalizedEmail,
        name: data.name || '',
        phone: data.phone || '',
        balance: newBalance,
        pointsBalance: newBalance,
        tenantId: currentTenant,
        updatedAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'tenants', currentTenant, 'wallets', normalizedEmail), walletPayload, { merge: true });
      await setDoc(doc(db, 'wallets', normalizedEmail), walletPayload, { merge: true });
      await setDoc(doc(db, 'tenants', currentTenant, 'point_transactions', txId), txRecord);
      await setDoc(doc(db, 'point_transactions', txId), txRecord);
    } catch (dbErr) {
      console.warn('[api] adminCreditPoints firestore error:', dbErr.message);
    }
  }

  // 4. Dispatch event so UI and Navbar update in real-time
  try {
    window.dispatchEvent(new CustomEvent('points_updated', {
      detail: { email: normalizedEmail, newBalance, points: pointsToAdd, tx: txRecord }
    }));
  } catch {}

  return remoteRes || {
    success: true,
    message: `Successfully credited ${pointsToAdd} points to ${normalizedEmail}`,
    customer: {
      email: normalizedEmail,
      name: data.name || '',
      newPointsBalance: newBalance,
      pointsBalance: newBalance,
    },
    transaction: txRecord,
  };
};

export const getPointsHistory = async (params) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  try {
    const res = await get(`/v1/points/admin/transactions${params ? `?${new URLSearchParams(params)}` : ''}`);
    if (res && Array.isArray(res.transactions)) return res;
    if (Array.isArray(res)) return { transactions: res };
  } catch {}

  // Firestore fallback
  if (db) {
    try {
      const snap = await getDocs(collection(db, 'tenants', currentTenant, 'point_transactions'));
      const transactions = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      return { transactions };
    } catch {}
  }

  return { transactions: [] };
};

// Financial Reports & Accounting
export const getFinancialSummary = () => get('/v1/admin/reports/summary');

export async function downloadReportCsv(type) {
  const currentTenant = getStoredVenueSlug();
  const path = type === 'bookings' ? '/v1/admin/reports/bookings.csv' : '/v1/admin/reports/points.csv';
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'GET',
    headers: {
      'X-Tenant-Slug': currentTenant,
      'X-Tenant-ID': currentTenant,
      ...(API_KEY ? { 'X-API-Key': API_KEY } : {}),
    },
  });
  if (!response.ok) throw new Error('Failed to download report CSV');
  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${currentTenant}-${type}-${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

// Users / Profile
export const getProfile    = ()      => get('/v1/users/me');
export const updateProfile = (data)  => put('/v1/users/me', data);

// Master Admin Multi-Tenant Management
const MASTER_KEY = import.meta.env.VITE_MASTER_ADMIN_KEY ?? 'master_sec_dev_key_change_in_production';

async function masterRequest(method, path, body = undefined) {
  // If on HTTPS in production and BASE_URL points to localhost, skip fetch to prevent mixed-content blocks
  if (typeof window !== 'undefined' && window.location.protocol === 'https:' && BASE_URL.includes('localhost')) {
    throw new Error('Localhost backend not reachable from HTTPS production');
  }

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${MASTER_KEY}`,
  };
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    let msg = `API error ${response.status}`;
    try {
      const json = await response.json();
      msg = json.error?.message ?? json.message ?? msg;
    } catch {}
    throw new Error(msg);
  }
  const json = await response.json();
  return json.data !== undefined ? json.data : json;
}

export const listTenants = async () => {
  let backendTenants = [];
  try {
    const res = await masterRequest('GET', '/v1/tenants');
    if (Array.isArray(res)) backendTenants = res;
  } catch {}

  let firestoreTenants = [];
  if (db) {
    try {
      const snap = await getDocs(collection(db, 'tenants'));
      firestoreTenants = snap.docs.map(d => ({ id: d.id, slug: d.id, ...d.data() }));
    } catch (err) {
      console.warn('[api] Firestore getDocs tenants:', err.message);
    }
  }

  const localTenants = JSON.parse(localStorage.getItem('ghs_local_tenants') || '[]');
  const map = new Map();
  [...localTenants, ...firestoreTenants, ...backendTenants].forEach(t => {
    if (t && t.slug) map.set(t.slug, { ...t, id: t.slug });
  });

  return Array.from(map.values());
};

export const createTenant = async (data) => {
  const slug = data.slug.toLowerCase().trim();
  const apiKey = data.apiKey || 'ghs_live_key_' + Math.random().toString(36).substring(2, 10);
  const newRecord = {
    id: slug,
    slug,
    name: data.name,
    customDomain: data.customDomain || null,
    ownerEmail: data.ownerEmail || null,
    allowedOrigins: data.allowedOrigins || ['*'],
    description: data.description || null,
    city: data.city || null,
    apiKey,
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  try {
    const remote = await masterRequest('POST', '/v1/tenants', data);
    if (remote && remote.apiKey) newRecord.apiKey = remote.apiKey;
  } catch {}

  if (db) {
    try {
      await setDoc(doc(db, 'tenants', slug), newRecord, { merge: true });
    } catch (dbErr) {
      console.warn('[api] Firestore setDoc tenants:', dbErr.message);
    }
  }

  const existing = JSON.parse(localStorage.getItem('ghs_local_tenants') || '[]');
  const filtered = existing.filter(t => t.slug !== slug);
  filtered.push(newRecord);
  localStorage.setItem('ghs_local_tenants', JSON.stringify(filtered));

  // Automatically register venue owner as client_admin
  if (data.ownerEmail) {
    try {
      await createAdminUser({
        email: data.ownerEmail.toLowerCase().trim(),
        name: data.ownerName || `${data.name} Owner`,
        role: 'client_admin',
        tenantSlug: slug,
      });
    } catch (adminErr) {
      console.warn('[api] auto-create admin user for tenant owner:', adminErr.message);
    }
  }

  return newRecord;
};

export const updateTenant = async (slug, data) => {
  try {
    await masterRequest('PATCH', `/v1/tenants/${slug}`, data);
  } catch {}

  if (db) {
    try {
      await setDoc(doc(db, 'tenants', slug), data, { merge: true });
    } catch (err) {
      console.warn('[api] Firestore setDoc tenant error:', err.message);
    }
  }

  const existing = JSON.parse(localStorage.getItem('ghs_local_tenants') || '[]');
  const updated = existing.map(t => (t.slug === slug || t.id === slug) ? { ...t, ...data } : t);
  localStorage.setItem('ghs_local_tenants', JSON.stringify(updated));

  // Automatically register / update venue owner as client_admin if ownerEmail was set
  if (data.ownerEmail) {
    try {
      await createAdminUser({
        email: data.ownerEmail.toLowerCase().trim(),
        name: data.ownerName || `${data.name || slug} Owner`,
        role: 'client_admin',
        tenantSlug: slug,
      });
    } catch (adminErr) {
      console.warn('[api] auto-create admin user on tenant update:', adminErr.message);
    }
  }

  return { success: true, slug, ...data };
};

export const rotateTenantKey = async (slug) => {
  const newKey = 'ghs_live_key_' + Math.random().toString(36).substring(2, 10);
  try {
    const res = await masterRequest('POST', `/v1/tenants/${slug}/rotate-key`);
    if (res && res.apiKey) return res;
  } catch {}

  if (db) {
    try { await updateDoc(doc(db, 'tenants', slug), { apiKey: newKey }); } catch {}
  }
  const existing = JSON.parse(localStorage.getItem('ghs_local_tenants') || '[]');
  const updated = existing.map(t => t.slug === slug ? { ...t, apiKey: newKey } : t);
  localStorage.setItem('ghs_local_tenants', JSON.stringify(updated));
  return { slug, apiKey: newKey };
};

export const deactivateTenant = async (slug) => {
  try {
    await masterRequest('DELETE', `/v1/tenants/${slug}`);
  } catch {}

  if (db) {
    try { await deleteDoc(doc(db, 'tenants', slug)); } catch {}
  }
  const existing = JSON.parse(localStorage.getItem('ghs_local_tenants') || '[]');
  localStorage.setItem('ghs_local_tenants', JSON.stringify(existing.filter(t => t.slug !== slug)));
  return { success: true };
};

// ── Admin Users & Venue Assignment ───────────────────────────────────────────
export const listAdminUsers = async () => {
  let backendAdmins = [];
  try {
    const res = await masterRequest('GET', '/v1/admin/users');
    if (Array.isArray(res)) backendAdmins = res;
  } catch {}

  let firestoreAdmins = [];
  if (db) {
    try {
      const snap = await getDocs(collection(db, 'admin_users'));
      firestoreAdmins = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (err) {
      console.warn('[api] Firestore getDocs admin_users:', err.message);
    }
  }

  const localAdmins = JSON.parse(localStorage.getItem('ghs_local_admins') || '[]');
  const map = new Map();

  // 1. Seed baseline Super Admins from configuration (guaranteed cross-device consistency)
  (SUPER_ADMIN_EMAILS || []).forEach(email => {
    const norm = email.toLowerCase().trim();
    map.set(norm, {
      id: norm,
      email: norm,
      name: 'Platform Super Admin',
      role: 'super_admin',
      tenantSlug: null,
      isActive: true,
      isPermanent: true,
    });
  });

  // 2. Seed baseline Client Admins from configuration
  Object.entries(CLIENT_ADMINS || {}).forEach(([email, slug]) => {
    const norm = email.toLowerCase().trim();
    if (!map.has(norm)) {
      map.set(norm, {
        id: norm,
        email: norm,
        name: `${slug} Owner`,
        role: 'client_admin',
        tenantSlug: slug,
        isActive: true,
      });
    }
  });

  // 3. Merge local, Firestore, and backend records (overriding with newer/explicit details)
  [...localAdmins, ...firestoreAdmins, ...backendAdmins].forEach(a => {
    if (a && a.email) {
      const norm = a.email.toLowerCase().trim();
      const existing = map.get(norm) || {};
      map.set(norm, { ...existing, ...a, id: norm, email: norm });
    }
  });

  const combined = Array.from(map.values());

  // Cache to device localStorage for offline resilience
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem('ghs_local_admins', JSON.stringify(combined));
    } catch {}
  }

  return combined;
};

export const createAdminUser = async (data) => {
  const email = data.email.toLowerCase().trim();
  const newRecord = {
    id: email,
    email,
    name: data.name || email.split('@')[0],
    role: data.role || 'client_admin',
    tenantSlug: data.tenantSlug || null,
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  try {
    await masterRequest('POST', '/v1/admin/users', data);
  } catch {}

  if (db) {
    try {
      await setDoc(doc(db, 'admin_users', email), newRecord, { merge: true });
    } catch (dbErr) {
      console.warn('[api] Firestore setDoc admin_users:', dbErr.message);
    }
  }

  const existing = JSON.parse(localStorage.getItem('ghs_local_admins') || '[]');
  const filtered = existing.filter(a => a.email !== email);
  filtered.push(newRecord);
  localStorage.setItem('ghs_local_admins', JSON.stringify(filtered));
  return newRecord;
};

export const updateAdminUser = async (id, data) => {
  try {
    await masterRequest('PATCH', `/v1/admin/users/${id}`, data);
  } catch {}

  if (db) {
    try { await setDoc(doc(db, 'admin_users', id), data, { merge: true }); } catch {}
  }
  const existing = JSON.parse(localStorage.getItem('ghs_local_admins') || '[]');
  const updated = existing.map(a => a.id === id || a.email === id ? { ...a, ...data } : a);
  localStorage.setItem('ghs_local_admins', JSON.stringify(updated));
  return { success: true, id, ...data };
};

export const deleteAdminUser = async (id) => {
  try {
    await masterRequest('DELETE', `/v1/admin/users/${id}`);
  } catch {}

  if (db) {
    try { await deleteDoc(doc(db, 'admin_users', id)); } catch {}
  }
  const existing = JSON.parse(localStorage.getItem('ghs_local_admins') || '[]');
  localStorage.setItem('ghs_local_admins', JSON.stringify(existing.filter(a => a.id !== id && a.email !== id)));
  return { success: true };
};

export const getAdminMe = (email) => get(`/v1/admin/users/me?email=${encodeURIComponent(email)}`);

// ── Named export for the base client config ───
export const apiClient = {
  BASE_URL,
  get TENANT_ID() {
    return getStoredVenueSlug();
  },
  request,
};
