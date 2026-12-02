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
import { SUPER_ADMIN_EMAILS, CLIENT_ADMINS, registerDynamicAdmin, unregisterDynamicAdmin } from '../config/rolesConfig';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';
const API_KEY = import.meta.env.VITE_API_KEY ?? null;

// ── Legacy LocalStorage Purge (Ensures 100% Cross-Browser Cloud Consistency) ──
if (typeof window !== 'undefined' && window.localStorage) {
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (
        key.startsWith('ghs_local_') ||
        key.startsWith('ghs_blocked_') ||
        key.startsWith('ghs_floorplan_') ||
        key.startsWith('ghs_points_') ||
        key.startsWith('ghs_bookings_') ||
        key === 'ghs_active_venue_slug' ||
        key === 'ghs_portal_user' ||
        key === 'ghs_superadmin_user' ||
        key === 'ghs_member_user' ||
        key === 'ghs_member_role' ||
        key === 'ghs_member_phone'
      )) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch {}
}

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

// Helper: strip undefined fields before writing to Firestore Web SDK
function cleanFirestoreData(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(cleanFirestoreData);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = (v && typeof v === 'object' && !(v instanceof Date)) ? cleanFirestoreData(v) : v;
    }
  }
  return out;
}

function buildPersistError(actionLabel, remoteErr, fsErr) {
  const details = [
    remoteErr ? `Backend API: ${remoteErr.message}` : null,
    fsErr ? `Firestore: ${fsErr.message}` : null,
  ].filter(Boolean).join(' | ');
  return new Error(`Failed to save ${actionLabel}. ${details}`);
}

async function request(method, path, body = undefined, tenantOverride = undefined) {
  // Skip localhost backend calls on HTTPS deployments to avoid mixed-content errors
  if (typeof window !== 'undefined' && window.location.protocol === 'https:' && BASE_URL.includes('localhost')) {
    throw new Error('Localhost backend not reachable from HTTPS production');
  }

  const token = await getIdToken();
  const currentTenant = tenantOverride || getStoredVenueSlug();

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
  if (auth.currentUser?.email) {
    headers['X-Admin-Email'] = auth.currentUser.email;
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

const get   = (path, tenant)       => request('GET',    path, undefined, tenant);
const post  = (path, body, tenant) => request('POST',   path, body, tenant);
const patch = (path, body, tenant) => request('PATCH',  path, body, tenant);
const put   = (path, body, tenant) => request('PUT',    path, body, tenant);
const del   = (path, tenant)       => request('DELETE', path, undefined, tenant);

// ── Exported named API functions ──────────────────────────────────────────────

// Stations (Multi-Tenant & Cloud Synchronized across all devices)
export const getStations = async (date, tenantOverride) => {
  const currentTenant = tenantOverride || getStoredVenueSlug() || 'gamezone';
  const targetDate = date || new Date().toISOString().split('T')[0];
  let backendStations = [];
  try {
    const res = await get(`/v1/stations${date ? `?date=${encodeURIComponent(date)}` : ''}`, currentTenant);
    if (Array.isArray(res?.stations)) backendStations = res.stations;
    else if (Array.isArray(res)) backendStations = res;
  } catch {}

  let firestoreStations = [];
  if (db) {
    // 1. Primary: Root /stations collection (public read in Firestore cloud rules)
    try {
      const rootSnap = await getDocs(collection(db, 'stations'));
      if (!rootSnap.empty) {
        rootSnap.docs.forEach(d => {
          if (d.id.startsWith('_floorplan_')) return;
          const st = { id: d.id, ...d.data() };
          if (currentTenant === 'gamezone') {
            if (!st.tenantId || st.tenantId === 'gamezone') {
              firestoreStations.push(st);
            }
          } else {
            if (st.tenantId === currentTenant) {
              firestoreStations.push(st);
            }
          }
        });
      }
    } catch (rootErr) {
      console.warn('[api] Firestore root stations read:', rootErr.message);
    }

    // 2. Secondary: Tenant subcollection (if rules permit)
    try {
      const tenantSnap = await getDocs(collection(db, 'tenants', currentTenant, 'stations'));
      if (!tenantSnap.empty) {
        tenantSnap.docs.forEach(d => {
          firestoreStations.push({ id: d.id, ...d.data() });
        });
      }
    } catch {}
  }

  // Fetch blocked slots & today's bookings directly from cloud Firestore
  let blockedSlotsList = [];
  let fsBookingsList = [];
  if (db) {
    try {
      const bSnap = await getDocs(collection(db, 'tenants', currentTenant, 'blocked_slots'));
      blockedSlotsList = bSnap.docs.map(d => d.data()).filter(b => b.date === targetDate);
    } catch {}
    try {
      const rootBlockedSnap = await getDocs(collection(db, 'blocked_slots'));
      const rootBlocked = rootBlockedSnap.docs
        .map(d => d.data())
        .filter(b => b.date === targetDate && (!b.tenantId || b.tenantId === currentTenant));
      blockedSlotsList = [...blockedSlotsList, ...rootBlocked];
    } catch {}
    try {
      const tBookSnap = await getDocs(collection(db, 'tenants', currentTenant, 'bookings'));
      tBookSnap.docs.forEach(d => {
        const b = d.data();
        const bDate = b.date || b.bookingDate || (b.bookedAt ? String(b.bookedAt).slice(0, 10) : null);
        const stLower = String(b.status || '').toLowerCase();
        if (bDate === targetDate && (stLower === 'confirmed' || stLower === 'completed' || stLower === 'held')) {
          fsBookingsList.push(b);
        }
      });
    } catch {}
    try {
      const rBookSnap = await getDocs(collection(db, 'bookings'));
      rBookSnap.docs.forEach(d => {
        const b = d.data();
        const bDate = b.date || b.bookingDate || (b.bookedAt ? String(b.bookedAt).slice(0, 10) : null);
        const stLower = String(b.status || '').toLowerCase();
        if (bDate === targetDate && (!b.tenantId || b.tenantId === currentTenant) && (stLower === 'confirmed' || stLower === 'completed' || stLower === 'held')) {
          fsBookingsList.push(b);
        }
      });
    } catch {}
  }

  const nowMs = Date.now();
  const expiredStationIds = [];
  const map = new Map();
  // Order: root firestore first, then remote backend overrides
  [...firestoreStations, ...backendStations].forEach(st => {
    if (st && (st.id || st.name || st.stationName)) {
      const id = String(st.id || st.stationNumber || st.name);
      const cleanName = st.name || st.stationName || (typeof st.stationNumber === 'number' ? `Station ${st.stationNumber}` : `Station ${id}`);
      const existing = map.get(id) || {};

      // Auto-release timed walk-in sessions whose sessionEndAt timestamp has passed
      let normalized = { ...existing, ...st };
      if (normalized.status === 'occupied' && normalized.sessionEndAt) {
        const endMs = new Date(normalized.sessionEndAt).getTime();
        if (!Number.isNaN(endMs) && nowMs >= endMs) {
          normalized = {
            ...normalized,
            status: 'available',
            currentGame: null,
            currentCustomer: null,
            customerPhone: null,
            sessionStartTime: null,
            sessionDuration: null,
            sessionEndAt: null,
          };
          expiredStationIds.push(id);
        }
      }

      // Collect all blocked slots & booked slots for this station
      const stBlocked = blockedSlotsList
        .filter(b => String(b.stationId) === id)
        .map(b => b.slot);
      const stFsBooked = fsBookingsList
        .filter(b => String(b.stationId) === id && b.slot)
        .map(b => b.slot);

      const existingBooked = Array.isArray(normalized.bookedSlots) ? normalized.bookedSlots : [];
      const mergedBooked = Array.from(new Set([...existingBooked, ...stFsBooked, ...stBlocked]));

      map.set(id, {
        ...normalized,
        id,
        name: cleanName,
        stationName: cleanName,
        bookedSlots: mergedBooked,
        blockedSlots: stBlocked,
      });
    }
  });

  // Self-heal expired manual sessions quietly in Firestore if signed in
  if (expiredStationIds.length > 0 && db && auth.currentUser) {
    expiredStationIds.forEach(stId => {
      const clearPayload = {
        status: 'available',
        currentGame: null,
        currentCustomer: null,
        customerPhone: null,
        sessionStartTime: null,
        sessionDuration: null,
        sessionEndAt: null,
      };
      setDoc(doc(db, 'stations', stId), clearPayload, { merge: true }).catch(() => {});
      setDoc(doc(db, 'tenants', currentTenant, 'stations', stId), clearPayload, { merge: true }).catch(() => {});
    });
  }

  const merged = Array.from(map.values());
  return { stations: merged };
};

export const getStation = async (id) => {
  const all = await getStations();
  return all.stations.find(s => String(s.id) === String(id)) || null;
};

export const createStation = async (data, tenantOverride) => {
  const currentTenant = tenantOverride || data.tenantId || getStoredVenueSlug() || 'gamezone';
  const stationId = data.id || `st_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const cleanName = (data.name && !String(data.name).startsWith('st_'))
    ? String(data.name).trim()
    : (data.stationNumber ? `Station ${data.stationNumber}` : 'Gaming Station');
  const newStation = cleanFirestoreData({
    id: stationId,
    tenantId: currentTenant,
    name: cleanName,
    stationNumber: data.stationNumber ?? null,
    type: data.type || 'ps5',
    hourlyRate: Number(data.hourlyRate) || 100,
    specs: data.specs || null,
    currentGame: data.currentGame || null,
    currentCustomer: data.currentCustomer || null,
    availableGames: Array.isArray(data.availableGames) ? data.availableGames : [],
    status: data.status || 'available',
    isActive: data.isActive !== false,
    coordinates: data.coordinates || { x: 50, y: 50 },
    createdAt: new Date().toISOString(),
  });

  let remoteOk = false;
  let remoteErr = null;
  let fsOk = false;
  let fsErr = null;

  // 1. Attempt backend
  try {
    const remote = await post('/v1/stations', { ...data, name: cleanName, id: stationId }, currentTenant);
    if (remote && remote.id) newStation.id = remote.id;
    remoteOk = true;
  } catch (err) {
    remoteErr = err;
  }

  // 2. Write to Firestore (Cloud Database - synced to all devices)
  if (db) {
    const fsPayload = cleanFirestoreData(newStation);
    try {
      await setDoc(doc(db, 'stations', String(newStation.id)), fsPayload, { merge: true });
      fsOk = true;
    } catch (rootErr) {
      fsErr = rootErr;
      console.warn('[api] Firestore setDoc root stations error:', rootErr.message);
    }
    try {
      await setDoc(doc(db, 'tenants', currentTenant, 'stations', String(newStation.id)), fsPayload, { merge: true });
      fsOk = true;
    } catch {}
  }

  if (!remoteOk && !fsOk) {
    throw buildPersistError('station', remoteErr, fsErr);
  }

  return newStation;
};

export const updateStation = async (id, data, tenantOverride) => {
  const currentTenant = tenantOverride || getStoredVenueSlug() || 'gamezone';
  const stationId = String(id);
  const cleanData = cleanFirestoreData(data);

  let remoteOk = false;
  let remoteErr = null;
  let fsOk = false;
  let fsErr = null;

  // 1. Attempt backend
  try {
    await patch(`/v1/stations/${stationId}`, cleanData, currentTenant);
    remoteOk = true;
  } catch (err) {
    remoteErr = err;
  }

  // 2. Write to Firestore (Cloud Database - synced to all devices)
  if (db) {
    const fsData = cleanFirestoreData({ ...cleanData, tenantId: currentTenant });
    try {
      await setDoc(doc(db, 'stations', stationId), fsData, { merge: true });
      fsOk = true;
    } catch (rootErr) {
      fsErr = rootErr;
      console.warn('[api] Firestore updateDoc root station error:', rootErr.message);
    }
    try {
      await setDoc(doc(db, 'tenants', currentTenant, 'stations', stationId), fsData, { merge: true });
      fsOk = true;
    } catch {}
  }

  if (!remoteOk && !fsOk) {
    throw buildPersistError('station update', remoteErr, fsErr);
  }

  return { success: true, id: stationId, ...cleanData };
};

export const deleteStation = async (id, tenantOverride) => {
  const currentTenant = tenantOverride || getStoredVenueSlug() || 'gamezone';
  const stationId = String(id);

  let remoteOk = false;
  let remoteErr = null;
  let fsOk = false;
  let fsErr = null;

  // 1. Attempt backend
  try {
    await del(`/v1/stations/${stationId}`, currentTenant);
    remoteOk = true;
  } catch (err) {
    remoteErr = err;
  }

  // 2. Delete from Firestore (Cloud Database - synced to all devices)
  if (db) {
    try {
      await deleteDoc(doc(db, 'stations', stationId));
      fsOk = true;
    } catch (rootErr) {
      fsErr = rootErr;
      console.warn('[api] Firestore deleteDoc root station error:', rootErr.message);
    }
    try {
      await deleteDoc(doc(db, 'tenants', currentTenant, 'stations', stationId));
      fsOk = true;
    } catch {}
  }

  if (!remoteOk && !fsOk) {
    throw buildPersistError('station deletion', remoteErr, fsErr);
  }

  return { success: true };
};

export const getFloorplanPositions = async (slug) => {
  const currentTenant = slug || getStoredVenueSlug() || 'gamezone';
  let positions = {};

  // Fetch directly from Firestore (Cloud Database - synced across all devices)
  if (db) {
    // 1. Primary: Root /stations/_floorplan_{tenant} document (publicly accessible)
    try {
      const snap = await getDoc(doc(db, 'stations', `_floorplan_${currentTenant}`));
      if (snap.exists() && snap.data().positions) {
        positions = { ...positions, ...snap.data().positions };
      }
    } catch (err) {
      console.warn('[api] getFloorplanPositions root firestore:', err.message);
    }

    // 2. Secondary: Tenant subcollection
    try {
      const tenantSnap = await getDoc(doc(db, 'tenants', currentTenant, 'settings', 'floorplan'));
      if (tenantSnap.exists() && tenantSnap.data().positions) {
        positions = { ...tenantSnap.data().positions, ...positions };
      }
    } catch {}
  }

  return positions;
};

export const saveFloorplanPositions = async (slug, positions, userEmail) => {
  const currentTenant = slug || getStoredVenueSlug() || 'gamezone';
  let fsOk = false;
  let fsErr = null;

  // Save directly to Firestore (Cloud Database - synced across all devices)
  if (db) {
    // 1. Root /stations/_floorplan_{tenant} document (publicly readable, tenant-scoped admin write)
    try {
      await setDoc(doc(db, 'stations', `_floorplan_${currentTenant}`), {
        tenantId: currentTenant,
        positions,
        updatedAt: new Date().toISOString(),
        updatedBy: userEmail || 'admin',
      }, { merge: true });
      fsOk = true;
    } catch (rootErr) {
      fsErr = rootErr;
      console.warn('[api] saveFloorplanPositions root firestore error:', rootErr.message);
    }

    // 2. Update coordinates / boxNumber on each individual station document in /stations/{id}
    try {
      const stationUpdates = Object.entries(positions).map(([stId, val]) => {
        const boxNum = typeof val === 'number' ? val : (val?.boxNumber !== undefined ? Number(val.boxNumber) : undefined);
        const payload = cleanFirestoreData({
          tenantId: currentTenant,
          ...(boxNum !== undefined ? { boxNumber: boxNum } : {}),
          coordinates: typeof val === 'object' ? val : { boxNumber: val },
        });
        return Promise.allSettled([
          setDoc(doc(db, 'stations', String(stId)), payload, { merge: true }),
          setDoc(doc(db, 'tenants', currentTenant, 'stations', String(stId)), payload, { merge: true }),
        ]);
      });
      const results = await Promise.allSettled(stationUpdates);
      if (results.some(r => r.status === 'fulfilled')) fsOk = true;
    } catch (stErr) {
      console.warn('[api] saveFloorplanPositions station update error:', stErr.message);
    }

    // 3. Fallback tenant / venue docs if rules allow
    try {
      await setDoc(doc(db, 'tenants', currentTenant, 'settings', 'floorplan'), {
        tenantId: currentTenant,
        positions,
        updatedAt: new Date().toISOString(),
        updatedBy: userEmail || 'admin',
      }, { merge: true });
      fsOk = true;
    } catch {}
    try {
      await setDoc(doc(db, 'venues', currentTenant), {
        tenantId: currentTenant,
        floorplanPositions: positions,
      }, { merge: true });
      fsOk = true;
    } catch {}
  }

  if (!fsOk) {
    throw buildPersistError('floorplan positions', null, fsErr);
  }

  return { success: true, positions };
};

// Slot Management (Multi-Tenant & Cloud Synchronized across all devices)
const DEFAULT_TIME_SLOTS = [
  '10:00 - 11:00', '11:00 - 12:00', '12:00 - 13:00', '13:00 - 14:00',
  '14:00 - 15:00', '15:00 - 16:00', '16:00 - 17:00', '17:00 - 18:00',
  '18:00 - 19:00', '19:00 - 20:00', '20:00 - 21:00', '21:00 - 22:00',
];

export const getStationSlots = async (id, date, tenantOverride) => {
  const currentTenant = tenantOverride || getStoredVenueSlug() || 'gamezone';
  const targetDate = date || new Date().toISOString().split('T')[0];
  const stationId = String(id);

  // 1. Collect blocked slots directly from Firestore (Cloud Database)
  let blockedMap = new Map();
  if (db) {
    try {
      const rootBlockedSnap = await getDocs(collection(db, 'blocked_slots'));
      rootBlockedSnap.docs.forEach(docSnap => {
        const b = docSnap.data();
        if (String(b.stationId) === stationId && b.date === targetDate && (!b.tenantId || b.tenantId === currentTenant)) {
          blockedMap.set(b.slot, b);
        }
      });
    } catch {}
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

  // 2. Collect booked slots directly from Firestore bookings (root + tenant)
  const normSlotKey = (s) => String(s || '').replace(/\s+/g, '');
  let bookedSet = new Set();
  let bookedInfoMap = new Map();
  if (db) {
    const collectBookingSnap = (snap) => {
      snap.docs.forEach(docSnap => {
        const b = docSnap.data();
        const bDate = b.bookingDate || b.date || (b.bookedAt ? String(b.bookedAt).slice(0, 10) : null);
        const stLower = String(b.status || '').toLowerCase();
        if (bDate === targetDate && (!b.tenantId || b.tenantId === currentTenant) && (String(b.stationId) === stationId || b.stationName === stationId) && stLower !== 'cancelled' && stLower !== 'expired') {
          const slots = Array.isArray(b.timeSlots) ? b.timeSlots : (b.timeSlot ? [b.timeSlot] : (b.slot ? [b.slot] : []));
          slots.forEach(s => {
            bookedSet.add(normSlotKey(s));
            bookedInfoMap.set(normSlotKey(s), b);
          });
        }
      });
    };
    try {
      collectBookingSnap(await getDocs(collection(db, 'tenants', currentTenant, 'bookings')));
    } catch {}
    try {
      collectBookingSnap(await getDocs(collection(db, 'bookings')));
    } catch {}
  }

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
      const isBlockedInDb = blockedMap.has(slotTime);
      const isBookedInDb = bookedSet.has(normSlotKey(slotTime));
      const isBlocked = isBlockedInDb || s.isBlocked || s.status === 'blocked';
      const isBooked = !isBlocked && (isBookedInDb || s.isBooked || s.status === 'booked');
      const status = isBlocked ? 'blocked' : (isBooked ? 'booked' : (s.status || 'available'));
      return {
        ...s,
        slot: slotTime,
        status,
        isBlocked,
        isBooked,
        customerName: s.customerName || bookedInfoMap.get(normSlotKey(slotTime))?.customerName,
        reason: isBlockedInDb ? blockedMap.get(slotTime).reason : s.reason,
      };
    });
  } else {
    slots = DEFAULT_TIME_SLOTS.map(time => {
      const isBlocked = blockedMap.has(time);
      const isBooked = !isBlocked && bookedSet.has(normSlotKey(time));
      const status = isBlocked ? 'blocked' : (isBooked ? 'booked' : 'available');
      return {
        slot: time,
        status,
        isBlocked,
        isBooked,
        customerName: isBooked ? bookedInfoMap.get(normSlotKey(time))?.customerName : undefined,
        reason: isBlocked ? (blockedMap.get(time).reason || 'Maintenance') : undefined,
      };
    });
  }

  return { stationId, date: targetDate, slots };
};

export const blockStationSlot = async (id, data, tenantOverride) => {
  const currentTenant = tenantOverride || getStoredVenueSlug() || 'gamezone';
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

  let remoteOk = false;
  let remoteErr = null;
  let fsOk = false;
  let fsErr = null;

  // 1. Try remote backend
  try {
    await post(`/v1/stations/${stationId}/slots/block`, data, currentTenant);
    remoteOk = true;
  } catch (err) {
    remoteErr = err;
  }

  // 2. Save directly to Firestore (Cloud Database - synced across all devices)
  if (db) {
    try {
      await setDoc(doc(db, 'blocked_slots', slotKey), blockRecord, { merge: true });
      fsOk = true;
    } catch (err) {
      fsErr = err;
      console.warn('[api] blockStationSlot root firestore error:', err.message);
    }
    try {
      await setDoc(doc(db, 'tenants', currentTenant, 'blocked_slots', slotKey), blockRecord, { merge: true });
      fsOk = true;
    } catch {}
  }

  if (!remoteOk && !fsOk) {
    throw buildPersistError('slot block', remoteErr, fsErr);
  }

  // 3. Dispatch event
  try {
    window.dispatchEvent(new CustomEvent('slots_updated', { detail: { stationId, date: targetDate } }));
  } catch {}

  return { success: true, block: blockRecord };
};

export const unblockStationSlot = async (id, data, tenantOverride) => {
  const currentTenant = tenantOverride || getStoredVenueSlug() || 'gamezone';
  const stationId = String(id);
  const targetDate = data.date || new Date().toISOString().split('T')[0];
  const slotKey = `${stationId}_${targetDate}_${(data.slot || '').replace(/\s+/g, '_')}`;

  let remoteOk = false;
  let remoteErr = null;
  let fsOk = false;
  let fsErr = null;

  // 1. Try remote backend
  try {
    await post(`/v1/stations/${stationId}/slots/unblock`, data, currentTenant);
    remoteOk = true;
  } catch (err) {
    remoteErr = err;
  }

  // 2. Remove directly from Firestore (Cloud Database - synced across all devices)
  if (db) {
    try {
      await deleteDoc(doc(db, 'blocked_slots', slotKey));
      fsOk = true;
    } catch (err) {
      fsErr = err;
      console.warn('[api] unblockStationSlot root firestore error:', err.message);
    }
    try {
      await deleteDoc(doc(db, 'tenants', currentTenant, 'blocked_slots', slotKey));
      fsOk = true;
    } catch {}
  }

  if (!remoteOk && !fsOk) {
    throw buildPersistError('slot unblock', remoteErr, fsErr);
  }

  // 3. Dispatch event
  try {
    window.dispatchEvent(new CustomEvent('slots_updated', { detail: { stationId, date: targetDate } }));
  } catch {}

  return { success: true };
};

// Helper: write a normalized booking doc to Cloud Firestore
async function writeBookingToFirestore(bookingRecord) {
  if (!db || !bookingRecord?.id) return;
  const tenant = bookingRecord.tenantId || getStoredVenueSlug() || 'gamezone';
  try {
    await setDoc(doc(db, 'bookings', String(bookingRecord.id)), bookingRecord, { merge: true });
  } catch (err) {
    console.warn('[api] Firestore root booking write:', err.message);
  }
  try {
    await setDoc(doc(db, 'tenants', tenant, 'bookings', String(bookingRecord.id)), bookingRecord, { merge: true });
  } catch {}
}

function normalizeBookingRow(raw, stationNameMap = new Map()) {
  const amountPaise = typeof raw.amountPaise === 'number'
    ? raw.amountPaise
    : ((raw.station || raw.startTime)
        ? Number(raw.amount || 0)
        : Math.round(Number(raw.amount || 0) * 100));
  const stId = String(raw.stationId || '');
  const stName = raw.station?.name || raw.stationName || stationNameMap.get(stId) || (stId ? `Station ${stId}` : 'Station');
  const statusUpper = String(raw.status || 'CONFIRMED').toUpperCase();
  const dateStr = raw.date || raw.bookingDate || (raw.bookedAt ? String(raw.bookedAt).slice(0, 10) : new Date().toISOString().split('T')[0]);
  return {
    ...raw,
    id: String(raw.id),
    stationId: stId,
    station: raw.station || { name: stName },
    stationName: stName,
    date: dateStr,
    slot: raw.slot || '',
    customerName: raw.customerName || raw.name || 'Customer',
    customerEmail: raw.customerEmail || raw.email || '',
    customerPhone: raw.customerPhone || raw.phone || '',
    amount: amountPaise,
    amountRupees: Math.round(amountPaise / 100),
    paymentMethod: raw.paymentMethod || (raw.txnId?.startsWith('PTS') ? 'POINTS' : raw.txnId?.startsWith('COUNTER') ? 'COUNTER' : 'UPI'),
    status: statusUpper,
    createdAt: raw.createdAt || raw.bookedAt || new Date().toISOString(),
  };
}

// Bookings & Slot Concurrency Hold (Backend REST + Cloud Firestore Resilient Sync)
export const holdSlot = async (data) => {
  const res = await post('/v1/bookings/hold', data);
  const booking = res?.booking || res;
  if (booking?.id) {
    const rupees = Math.round(Number(booking.amount || 0) / 100);
    await writeBookingToFirestore({
      id: booking.id,
      tenantId: getStoredVenueSlug() || 'gamezone',
      stationId: String(booking.stationId || data.stationId),
      stationName: data.stationName || '',
      date: booking.date || data.date,
      slot: booking.slot || data.slot,
      hours: data.hours ?? 1,
      customerName: data.customerName || 'Player',
      customerEmail: data.customerEmail || '',
      customerPhone: data.customerPhone || '',
      uid: data.userId || auth.currentUser?.uid || null,
      game: data.game || '',
      amount: rupees,
      amountPaise: Number(booking.amount || rupees * 100),
      paymentMethod: 'ONLINE',
      status: booking.status || 'HELD',
      bookedAt: new Date().toISOString(),
    });
  }
  return res;
};

export const createCounterBooking = async (data) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const targetDate = data.date || new Date().toISOString().split('T')[0];

  try {
    const res = await post('/v1/bookings/counter', data);
    const remoteBooking = res?.booking || res;
    if (remoteBooking?.id) {
      const amountRupees = Math.round(Number(remoteBooking.amount || 0) / 100);
      await writeBookingToFirestore({
        id: remoteBooking.id,
        tenantId: currentTenant,
        stationId: String(remoteBooking.stationId || data.stationId),
        stationName: data.stationName || '',
        date: remoteBooking.date || targetDate,
        slot: remoteBooking.slot || data.slot,
        hours: data.hours ?? 1,
        customerName: data.customerName || 'Counter Customer',
        customerEmail: data.customerEmail || '',
        customerPhone: data.customerPhone || '',
        uid: data.userId || auth.currentUser?.uid || null,
        game: data.game || '',
        amount: amountRupees,
        amountPaise: Number(remoteBooking.amount || amountRupees * 100),
        paymentMethod: 'COUNTER',
        status: 'confirmed',
        bookedAt: new Date().toISOString(),
      });
    }
    return res;
  } catch (err) {
    // Cloud Firestore fallback when backend API is unavailable (e.g., static Vercel deployment)
    const bookingId = `bk_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const st = await getStation(data.stationId).catch(() => null);
    const hours = Number(data.hours) || 1;
    const rate = Number(data.hourlyRate ?? st?.hourlyRate) || 100;
    const amountRupees = Math.round(rate * hours);
    const fsRecord = {
      id: bookingId,
      txnId: `COUNTER-${bookingId.slice(-6).toUpperCase()}`,
      tenantId: currentTenant,
      stationId: String(data.stationId),
      stationName: data.stationName || st?.name || `Station ${data.stationId}`,
      date: targetDate,
      bookingDate: targetDate,
      slot: data.slot,
      hours,
      customerName: data.customerName || 'Walk-In Customer',
      customerEmail: data.customerEmail || '',
      customerPhone: data.customerPhone || '',
      uid: data.userId || auth.currentUser?.uid || null,
      game: data.game || '',
      notes: data.notes || 'Pay at Counter (Cash/UPI at venue)',
      amount: amountRupees,
      amountPaise: amountRupees * 100,
      paymentMethod: 'COUNTER',
      status: 'confirmed',
      bookedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    await writeBookingToFirestore(fsRecord);
    return {
      booking: {
        ...fsRecord,
        amount: fsRecord.amountPaise,
        status: 'CONFIRMED',
      },
      message: 'Booking confirmed! Pay at counter upon arrival.',
    };
  }
};

export const getBookings = async (params) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  try {
    const res = await get(`/v1/bookings/my${params ? `?${new URLSearchParams(params)}` : ''}`);
    if (Array.isArray(res) && res.length > 0) return res;
  } catch {}

  if (db) {
    const uid = params?.userId || auth.currentUser?.uid;
    const email = (params?.email || auth.currentUser?.email || '').toLowerCase();
    const list = [];
    try {
      const snap = await getDocs(collection(db, 'bookings'));
      snap.docs.forEach(d => {
        const b = { id: d.id, ...d.data() };
        if ((!b.tenantId || b.tenantId === currentTenant) && ((uid && (b.uid === uid || b.userId === uid)) || (email && (b.customerEmail || '').toLowerCase() === email))) {
          list.push(normalizeBookingRow(b));
        }
      });
    } catch {}
    return list;
  }
  return [];
};

export const getAllBookings = async () => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const stationMap = new Map();
  try {
    const { stations } = await getStations();
    stations.forEach(s => stationMap.set(String(s.id), s.name || s.stationName));
  } catch {}

  let backendList = [];
  try {
    const res = await get('/v1/bookings/all');
    if (Array.isArray(res)) backendList = res;
  } catch {}

  const fsList = [];
  if (db) {
    try {
      const tSnap = await getDocs(collection(db, 'tenants', currentTenant, 'bookings'));
      tSnap.docs.forEach(d => fsList.push(normalizeBookingRow({ id: d.id, ...d.data() }, stationMap)));
    } catch {}
    try {
      const rSnap = await getDocs(collection(db, 'bookings'));
      rSnap.docs.forEach(d => {
        const b = d.data();
        if (!b.tenantId || b.tenantId === currentTenant) {
          fsList.push(normalizeBookingRow({ id: d.id, ...b }, stationMap));
        }
      });
    } catch {}
  }

  const map = new Map();
  fsList.forEach(b => map.set(String(b.id), b));
  backendList.forEach(b => map.set(String(b.id), normalizeBookingRow(b, stationMap)));

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt || b.bookedAt || 0) - new Date(a.createdAt || a.bookedAt || 0)
  );
};

export const createBooking = (data) => createCounterBooking(data);
export const updateBooking = async (id, data) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  try { await patch(`/v1/bookings/${id}`, data); } catch {}
  if (db) {
    await setDoc(doc(db, 'bookings', String(id)), data, { merge: true }).catch(() => {});
    await setDoc(doc(db, 'tenants', currentTenant, 'bookings', String(id)), data, { merge: true }).catch(() => {});
  }
  return { success: true, id, ...data };
};
export const deleteBooking = async (id) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  try { await del(`/v1/bookings/${id}`); } catch {}
  if (db) {
    await deleteDoc(doc(db, 'bookings', String(id))).catch(() => {});
    await deleteDoc(doc(db, 'tenants', currentTenant, 'bookings', String(id))).catch(() => {});
  }
  return { success: true };
};

export const getDigitalPass = async (id) => {
  try {
    return await get(`/v1/bookings/${id}/pass`);
  } catch (err) {
    const currentTenant = getStoredVenueSlug() || 'gamezone';
    if (db) {
      let bData = null;
      try {
        const tSnap = await getDoc(doc(db, 'tenants', currentTenant, 'bookings', String(id)));
        if (tSnap.exists()) bData = { id: tSnap.id, ...tSnap.data() };
      } catch {}
      if (!bData) {
        try {
          const rSnap = await getDoc(doc(db, 'bookings', String(id)));
          if (rSnap.exists()) bData = { id: rSnap.id, ...rSnap.data() };
        } catch {}
      }
      if (bData) {
        const checkInCode = `GHS-${String(id).slice(0, 4).toUpperCase()}`;
        const amountRupees = bData.amountPaise ? Math.round(bData.amountPaise / 100) : Number(bData.amount || 0);
        return {
          bookingId: id,
          checkInCode,
          tenantSlug: currentTenant,
          stationName: bData.stationName || 'Station',
          date: bData.date || bData.bookingDate || new Date().toISOString().split('T')[0],
          slot: bData.slot || '',
          customerName: bData.customerName || 'Customer',
          customerEmail: bData.customerEmail || '',
          amount: amountRupees * 100,
          amountRupees,
          paymentMethod: bData.paymentMethod || 'COUNTER',
          status: String(bData.status || 'CONFIRMED').toUpperCase(),
          qrPayload: `GHS:${currentTenant}:${id}:${checkInCode}`,
        };
      }
    }
    throw err;
  }
};

export const checkInBooking = async (id) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  let remoteRes = null;
  try {
    remoteRes = await post(`/v1/bookings/${id}/check-in`);
  } catch {}
  if (db) {
    const upd = { status: 'COMPLETED', checkedInAt: new Date().toISOString() };
    await setDoc(doc(db, 'bookings', String(id)), upd, { merge: true }).catch(() => {});
    await setDoc(doc(db, 'tenants', currentTenant, 'bookings', String(id)), upd, { merge: true }).catch(() => {});
  }
  return remoteRes || { message: 'Customer checked in successfully' };
};

export const cancelBooking = async (id, reason) => {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  let remoteRes = null;
  try {
    remoteRes = await post(`/v1/bookings/${id}/cancel`, { reason });
  } catch {}
  if (db) {
    const upd = { status: 'cancelled', cancelledAt: new Date().toISOString(), cancelReason: reason || 'Cancelled by Admin' };
    await setDoc(doc(db, 'bookings', String(id)), upd, { merge: true }).catch(() => {});
    await setDoc(doc(db, 'tenants', currentTenant, 'bookings', String(id)), upd, { merge: true }).catch(() => {});
  }
  return remoteRes || { message: 'Booking cancelled successfully.' };
};

// Payments
export const createPaymentOrder = (data) => post('/v1/bookings/hold', data);
export const verifyPayment      = (data) => post('/v1/payments/verify', data);

// Points & Loyalty System (Email OTP & Cloud Synchronized across all devices)
export const getPointsBalance = async (email) => {
  if (!email) return { balance: 0, pointsBalance: 0 };
  const normalizedEmail = email.trim().toLowerCase();
  const currentTenant = getStoredVenueSlug() || 'gamezone';

  // 1. Try remote backend
  try {
    const res = await get(`/v1/points/balance?email=${encodeURIComponent(normalizedEmail)}`);
    if (res && (typeof res.pointsBalance === 'number' || typeof res.balance === 'number')) {
      const bal = res.pointsBalance ?? res.balance ?? 0;
      return { email: normalizedEmail, balance: bal, pointsBalance: bal };
    }
  } catch {}

  // 2. Fetch directly from Firestore (Cloud Database - synced across all devices)
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'tenants', currentTenant, 'wallets', normalizedEmail));
      if (snap.exists()) {
        const bal = snap.data().balance ?? snap.data().pointsBalance ?? 0;
        return { email: normalizedEmail, balance: bal, pointsBalance: bal };
      }
      const rootSnap = await getDoc(doc(db, 'wallets', normalizedEmail));
      if (rootSnap.exists()) {
        const bal = rootSnap.data().balance ?? rootSnap.data().pointsBalance ?? 0;
        return { email: normalizedEmail, balance: bal, pointsBalance: bal };
      }
    } catch (err) {
      console.warn('[api] getPointsBalance firestore error:', err.message);
    }
  }

  return { email: normalizedEmail, balance: 0, pointsBalance: 0 };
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

  // 2. Fetch directly from Firestore (Cloud Database - synced across all devices)
  if (db) {
    try {
      const rootSnap = await getDocs(collection(db, 'point_transactions'));
      const rootTxs = rootSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(t => (t.userEmail || t.email) === normalizedEmail && (!t.tenantId || t.tenantId === currentTenant))
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      if (rootTxs.length > 0) return rootTxs;
    } catch {}
    try {
      const snap = await getDocs(collection(db, 'tenants', currentTenant, 'point_transactions'));
      const fsTxs = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(t => (t.userEmail || t.email) === normalizedEmail)
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      if (fsTxs.length > 0) return fsTxs;
    } catch {}
  }

  return [];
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

  // 2. Update Firestore wallet & point_transactions directly (Cloud Database - synced across all devices)
  let newBalance = pointsToAdd;
  if (db) {
    try {
      let currentFsBal = 0;
      try {
        const snap = await getDoc(doc(db, 'tenants', currentTenant, 'wallets', normalizedEmail));
        if (snap.exists()) currentFsBal = snap.data().balance || snap.data().pointsBalance || 0;
      } catch {}
      newBalance = currentFsBal + pointsToAdd;

      const walletPayload = {
        email: normalizedEmail,
        name: data.name || '',
        phone: data.phone || '',
        balance: newBalance,
        pointsBalance: newBalance,
        tenantId: currentTenant,
        updatedAt: new Date().toISOString(),
      };

      // Primary root collection updates
      try {
        await setDoc(doc(db, 'wallets', normalizedEmail), walletPayload, { merge: true });
        await setDoc(doc(db, 'point_transactions', txId), txRecord);
      } catch (rErr) {
        console.warn('[api] adminCreditPoints root firestore error:', rErr.message);
      }

      // Secondary tenant subcollection updates
      try {
        await setDoc(doc(db, 'tenants', currentTenant, 'wallets', normalizedEmail), walletPayload, { merge: true });
        await setDoc(doc(db, 'tenants', currentTenant, 'point_transactions', txId), txRecord);
      } catch {}
    } catch (dbErr) {
      console.warn('[api] adminCreditPoints firestore error:', dbErr.message);
    }
  }

  // 3. Dispatch event so UI and Navbar update in real-time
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
export const getFinancialSummary = async () => {
  try {
    const res = await get('/v1/admin/reports/summary');
    if (res?.metrics) return res;
  } catch {}

  const [bookings, pointsHist, stResp] = await Promise.all([
    getAllBookings().catch(() => []),
    getPointsHistory().catch(() => ({ transactions: [] })),
    getStations().catch(() => ({ stations: [] })),
  ]);

  const today = new Date().toISOString().split('T')[0];
  const validBookings = (bookings || []).filter(b => b.status === 'CONFIRMED' || b.status === 'COMPLETED');
  const todayBookings = validBookings.filter(b => b.date === today);

  let totalOnlineRevenueINR = 0;
  let totalPointsRedeemed = 0;
  validBookings.forEach(b => {
    const rupees = typeof b.amountRupees === 'number' ? b.amountRupees : Math.round(Number(b.amount || 0) / 100);
    if (String(b.paymentMethod).toUpperCase() === 'POINTS') {
      totalPointsRedeemed += rupees;
    } else {
      totalOnlineRevenueINR += rupees;
    }
  });

  const txs = Array.isArray(pointsHist?.transactions) ? pointsHist.transactions : [];
  const totalCounterCashINR = txs
    .filter(t => String(t.type).toUpperCase().includes('CREDIT'))
    .reduce((sum, t) => sum + Number(t.points || t.amount || 0), 0);

  return {
    date: today,
    metrics: {
      totalBookings: validBookings.length,
      todayBookingsCount: todayBookings.length,
      totalOnlineRevenueINR,
      totalCounterCashINR,
      totalPointsRedeemed,
      activeStationsCount: (stResp?.stations || []).filter(s => s.isActive !== false).length,
    },
  };
};

function triggerCsvDownload(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export async function downloadReportCsv(type) {
  const currentTenant = getStoredVenueSlug() || 'gamezone';
  const filename = `${currentTenant}-${type}-${new Date().toISOString().split('T')[0]}.csv`;
  const path = type === 'bookings' ? '/v1/admin/reports/bookings.csv' : '/v1/admin/reports/points.csv';

  const canReachBackend = !(typeof window !== 'undefined' && window.location.protocol === 'https:' && BASE_URL.includes('localhost'));
  if (canReachBackend) {
    try {
      const response = await fetch(`${BASE_URL}${path}`, {
        method: 'GET',
        headers: {
          'X-Tenant-Slug': currentTenant,
          'X-Tenant-ID': currentTenant,
          ...(API_KEY ? { 'X-API-Key': API_KEY } : {}),
        },
      });
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        return;
      }
    } catch {}
  }

  // Cloud Firestore fallback CSV generation
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  if (type === 'bookings') {
    const bookings = await getAllBookings().catch(() => []);
    const headers = ['Booking ID', 'Date', 'Slot', 'Station', 'Customer Name', 'Customer Email', 'Phone', 'Game', 'Amount (INR)', 'Payment Method', 'Status', 'Booked At'];
    const rows = bookings.map(b => [
      esc(b.id), esc(b.date), esc(b.slot), esc(b.station?.name || b.stationName || b.stationId),
      esc(b.customerName), esc(b.customerEmail), esc(b.customerPhone), esc(b.game),
      (typeof b.amountRupees === 'number' ? b.amountRupees : (Number(b.amount || 0) / 100)).toFixed(2),
      esc(b.paymentMethod), esc(b.status), esc(b.createdAt),
    ].join(','));
    triggerCsvDownload(filename, [headers.join(','), ...rows].join('\n'));
  } else {
    const { transactions = [] } = await getPointsHistory().catch(() => ({ transactions: [] }));
    const headers = ['Transaction ID', 'Date', 'Customer Email', 'Points Amount', 'Type', 'Description', 'Admin / Source'];
    const rows = transactions.map(t => [
      esc(t.id), esc(t.createdAt), esc(t.userEmail || t.email), Number(t.points || t.amount || 0),
      esc(t.type), esc(t.description), esc(t.adminEmail),
    ].join(','));
    triggerCsvDownload(filename, [headers.join(','), ...rows].join('\n'));
  }
}

// Users / Profile
export const getProfile    = ()      => get('/v1/users/me');
export const updateProfile = (data)  => put('/v1/users/me', data);

// Master Admin Multi-Tenant Management (Authenticates via Super Admin Firebase ID Token — no browser master key)
async function masterRequest(method, path, body = undefined) {
  // If on HTTPS in production and BASE_URL points to localhost, skip fetch to prevent mixed-content blocks
  if (typeof window !== 'undefined' && window.location.protocol === 'https:' && BASE_URL.includes('localhost')) {
    throw new Error('Localhost backend not reachable from HTTPS production');
  }

  const token = await getIdToken();
  const headers = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (auth.currentUser?.email) {
    headers['X-Admin-Email'] = auth.currentUser.email;
  }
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

  const map = new Map();
  [...backendTenants, ...firestoreTenants].forEach(t => {
    if (t && t.slug) map.set(t.slug, { ...t, id: t.slug });
  });

  return Array.from(map.values());
};

export const createTenant = async (data) => {
  const slug = data.slug.toLowerCase().trim();
  const apiKey = data.apiKey || 'ghs_live_key_' + Math.random().toString(36).substring(2, 10);
  const newRecord = cleanFirestoreData({
    id: slug,
    slug,
    name: data.name,
    customDomain: data.customDomain || null,
    ownerEmail: data.ownerEmail ? data.ownerEmail.toLowerCase().trim() : null,
    allowedOrigins: data.allowedOrigins || ['*'],
    description: data.description || null,
    city: data.city || null,
    apiKey,
    isActive: true,
    createdAt: new Date().toISOString(),
  });

  let remoteErr = null;
  let fsErr = null;
  let saved = false;

  try {
    const remote = await masterRequest('POST', '/v1/tenants', data);
    if (remote && remote.apiKey) newRecord.apiKey = remote.apiKey;
    saved = true;
  } catch (err) {
    remoteErr = err;
  }

  if (db) {
    try {
      await setDoc(doc(db, 'tenants', slug), newRecord, { merge: true });
      saved = true;
    } catch (dbErr) {
      fsErr = dbErr;
      console.warn('[api] Firestore setDoc tenants:', dbErr.message);
    }
  }

  if (!saved) {
    throw buildPersistError('venue', remoteErr, fsErr);
  }

  // Automatically register venue owner as client_admin in cloud Firestore / Neon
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
  let remoteErr = null;
  let fsErr = null;
  let saved = false;

  try {
    await masterRequest('PATCH', `/v1/tenants/${slug}`, data);
    saved = true;
  } catch (err) {
    remoteErr = err;
  }

  if (db) {
    try {
      const cleanPayload = cleanFirestoreData({
        ...data,
        ...(data.ownerEmail ? { ownerEmail: data.ownerEmail.toLowerCase().trim() } : {}),
        updatedAt: new Date().toISOString(),
      });
      await setDoc(doc(db, 'tenants', slug), cleanPayload, { merge: true });
      saved = true;
    } catch (err) {
      fsErr = err;
      console.warn('[api] Firestore setDoc tenant error:', err.message);
    }
  }

  if (!saved) {
    throw buildPersistError('venue update', remoteErr, fsErr);
  }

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
  let remoteErr = null;
  let fsErr = null;

  try {
    const res = await masterRequest('POST', `/v1/tenants/${slug}/rotate-key`);
    if (res && res.apiKey) {
      if (db) {
        try { await setDoc(doc(db, 'tenants', slug), { apiKey: res.apiKey }, { merge: true }); } catch {}
      }
      return res;
    }
  } catch (err) {
    remoteErr = err;
  }

  if (db) {
    try {
      await setDoc(doc(db, 'tenants', slug), { apiKey: newKey }, { merge: true });
      return { slug, apiKey: newKey };
    } catch (err) {
      fsErr = err;
    }
  }

  throw buildPersistError('API key rotation', remoteErr, fsErr);
};

export const deactivateTenant = async (slug) => {
  let remoteErr = null;
  let fsErr = null;
  let saved = false;

  try {
    await masterRequest('DELETE', `/v1/tenants/${slug}`);
    saved = true;
  } catch (err) {
    remoteErr = err;
  }

  if (db) {
    try {
      await deleteDoc(doc(db, 'tenants', slug));
      saved = true;
    } catch (err) {
      fsErr = err;
    }
  }

  if (!saved) {
    throw buildPersistError('venue removal', remoteErr, fsErr);
  }

  return { success: true };
};

// ── Admin Users & Venue Assignment (Cloud Synchronized across all devices) ────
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

  // 3. Merge Firestore and backend records (preserving backend UUID as dbId)
  [...backendAdmins, ...firestoreAdmins].forEach(a => {
    if (a && a.email) {
      const norm = a.email.toLowerCase().trim();
      const existing = map.get(norm) || {};
      const resolvedTenantSlug = a.tenantSlug || a.tenant?.slug || existing.tenantSlug || null;
      const dbId = existing.dbId || (a.id && !String(a.id).includes('@') ? a.id : undefined);
      const merged = {
        ...existing,
        ...a,
        id: norm,
        dbId,
        email: norm,
        tenantSlug: resolvedTenantSlug,
      };
      map.set(norm, merged);
      if (merged.isActive !== false && (merged.role === 'client_admin' || merged.role === 'super_admin' || merged.role === 'venue_staff')) {
        registerDynamicAdmin(norm, merged.role, merged.tenantSlug, merged.name);
      } else if (merged.isActive === false) {
        unregisterDynamicAdmin(norm);
      }
    }
  });

  return Array.from(map.values());
};

export const createAdminUser = async (data) => {
  const email = data.email.toLowerCase().trim();
  const newRecord = cleanFirestoreData({
    id: email,
    email,
    name: data.name || email.split('@')[0],
    role: data.role || 'client_admin',
    tenantSlug: data.tenantSlug || null,
    isActive: true,
    createdAt: new Date().toISOString(),
  });

  let remoteErr = null;
  let fsErr = null;
  let saved = false;

  try {
    const remote = await masterRequest('POST', '/v1/admin/users', { ...data, email });
    if (remote && remote.id && !String(remote.id).includes('@')) {
      newRecord.dbId = remote.id;
    }
    saved = true;
  } catch (err) {
    remoteErr = err;
  }

  if (db) {
    try {
      await setDoc(doc(db, 'admin_users', email), cleanFirestoreData(newRecord), { merge: true });
      saved = true;
    } catch (dbErr) {
      fsErr = dbErr;
      console.warn('[api] Firestore setDoc admin_users:', dbErr.message);
    }
  }

  if (!saved) {
    throw buildPersistError('admin user', remoteErr, fsErr);
  }

  registerDynamicAdmin(email, newRecord.role, newRecord.tenantSlug, newRecord.name);
  return newRecord;
};

export const updateAdminUser = async (idOrEmail, data) => {
  const rawId = String(idOrEmail || '').trim();
  const normEmail = (data?.email || (rawId.includes('@') ? rawId : '')).toLowerCase().trim();
  let remoteErr = null;
  let fsErr = null;
  let saved = false;

  try {
    await masterRequest('PATCH', `/v1/admin/users/${encodeURIComponent(rawId)}`, data);
    saved = true;
  } catch (err) {
    remoteErr = err;
  }

  if (db && normEmail) {
    try {
      const cleanPayload = cleanFirestoreData({
        ...data,
        email: normEmail,
        updatedAt: new Date().toISOString(),
      });
      await setDoc(doc(db, 'admin_users', normEmail), cleanPayload, { merge: true });
      saved = true;
    } catch (err) {
      fsErr = err;
      console.warn('[api] Firestore update admin_users:', err.message);
    }
  }

  if (!saved) {
    throw buildPersistError('admin user update', remoteErr, fsErr);
  }

  if (normEmail && data?.role) {
    registerDynamicAdmin(normEmail, data.role, data.tenantSlug, data.name);
  }

  return { success: true, id: normEmail || rawId, ...data };
};

export const deleteAdminUser = async (idOrEmail, emailHint = undefined) => {
  const rawId = String(idOrEmail || '').trim();
  const normEmail = (emailHint || (rawId.includes('@') ? rawId : '')).toLowerCase().trim();
  let remoteErr = null;
  let fsErr = null;
  let saved = false;

  try {
    await masterRequest('DELETE', `/v1/admin/users/${encodeURIComponent(rawId)}`);
    saved = true;
  } catch (err) {
    remoteErr = err;
  }

  if (db && normEmail) {
    try {
      await deleteDoc(doc(db, 'admin_users', normEmail));
      saved = true;
    } catch (err) {
      fsErr = err;
      console.warn('[api] Firestore delete admin_users:', err.message);
    }
  }

  if (!saved) {
    throw buildPersistError('admin user removal', remoteErr, fsErr);
  }

  if (normEmail) {
    unregisterDynamicAdmin(normEmail);
  }

  return { success: true };
};

// ── Venue-Scoped Team / Child Admin Management (Primary Owner Only) ─────────
export const listVenueAdmins = async (tenantSlug) => {
  const slug = String(tenantSlug || getStoredVenueSlug() || 'gamezone').toLowerCase().trim();
  let backendRows = [];
  try {
    const res = await get(`/v1/admin/users/venue?tenantSlug=${encodeURIComponent(slug)}`, slug);
    if (Array.isArray(res)) backendRows = res;
  } catch {}

  let fsRows = [];
  if (db) {
    try {
      const snap = await getDocs(collection(db, 'admin_users'));
      fsRows = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(a => String(a.tenantSlug || a.tenant?.slug || '').toLowerCase().trim() === slug && a.role !== 'super_admin');
    } catch (err) {
      console.warn('[api] listVenueAdmins firestore error:', err.message);
    }
  }

  // Also include tenant ownerEmail if set
  let ownerRecord = null;
  if (db) {
    try {
      const tSnap = await getDoc(doc(db, 'tenants', slug));
      if (tSnap.exists()) {
        const t = tSnap.data();
        if (t.ownerEmail) {
          const ownerNorm = t.ownerEmail.toLowerCase().trim();
          ownerRecord = {
            id: ownerNorm,
            email: ownerNorm,
            name: t.ownerName || `${t.name || slug} Owner`,
            role: 'client_admin',
            tenantSlug: slug,
            isActive: true,
          };
        }
      }
    } catch {}
  }

  const map = new Map();
  if (ownerRecord) map.set(ownerRecord.email, ownerRecord);
  [...backendRows, ...fsRows].forEach(a => {
    if (!a || !a.email) return;
    const norm = a.email.toLowerCase().trim();
    const existing = map.get(norm) || {};
    map.set(norm, {
      ...existing,
      ...a,
      id: norm,
      dbId: existing.dbId || (a.id && !String(a.id).includes('@') ? a.id : undefined),
      email: norm,
      tenantSlug: slug,
    });
  });

  return Array.from(map.values()).sort((a, b) => {
    if (a.role === 'client_admin' && b.role !== 'client_admin') return -1;
    if (a.role !== 'client_admin' && b.role === 'client_admin') return 1;
    return String(a.email).localeCompare(String(b.email));
  });
};

export const createVenueStaff = async ({ email, name, tenantSlug }) => {
  const normEmail = String(email || '').toLowerCase().trim();
  const slug = String(tenantSlug || getStoredVenueSlug() || 'gamezone').toLowerCase().trim();
  if (!normEmail || !slug) throw new Error('Email and venue slug are required');

  const newRecord = cleanFirestoreData({
    id: normEmail,
    email: normEmail,
    name: (name && name.trim()) || normEmail.split('@')[0],
    role: 'venue_staff',
    tenantSlug: slug,
    isActive: true,
    assignedBy: auth?.currentUser?.email ? auth.currentUser.email.toLowerCase().trim() : 'venue_owner',
    createdAt: new Date().toISOString(),
  });

  let remoteOk = false;
  let remoteErr = null;
  let fsOk = false;
  let fsErr = null;

  try {
    const remote = await post('/v1/admin/users/staff', {
      email: normEmail,
      name: newRecord.name,
      tenantSlug: slug,
    }, slug);
    if (remote?.id && !String(remote.id).includes('@')) newRecord.dbId = remote.id;
    remoteOk = true;
  } catch (err) {
    remoteErr = err;
  }

  if (db) {
    try {
      await setDoc(doc(db, 'admin_users', normEmail), newRecord, { merge: true });
      fsOk = true;
    } catch (err) {
      fsErr = err;
    }
  }

  if (!remoteOk && !fsOk) {
    throw buildPersistError('child venue admin', remoteErr, fsErr);
  }

  registerDynamicAdmin(normEmail, 'venue_staff', slug, newRecord.name);
  return newRecord;
};

export const updateVenueStaffStatus = async (idOrEmail, tenantSlug, isActive, emailHint = undefined) => {
  const rawId = String(idOrEmail || '').trim();
  const normEmail = (emailHint || (rawId.includes('@') ? rawId : '')).toLowerCase().trim();
  const slug = String(tenantSlug || getStoredVenueSlug() || 'gamezone').toLowerCase().trim();

  let remoteOk = false;
  let remoteErr = null;
  let fsOk = false;
  let fsErr = null;

  try {
    await patch(`/v1/admin/users/staff/${encodeURIComponent(rawId)}`, {
      isActive: Boolean(isActive),
      tenantSlug: slug,
    }, slug);
    remoteOk = true;
  } catch (err) {
    remoteErr = err;
  }

  if (db && normEmail) {
    try {
      await setDoc(doc(db, 'admin_users', normEmail), cleanFirestoreData({
        isActive: Boolean(isActive),
        role: 'venue_staff',
        tenantSlug: slug,
        updatedAt: new Date().toISOString(),
      }), { merge: true });
      fsOk = true;
    } catch (err) {
      fsErr = err;
    }
  }

  if (!remoteOk && !fsOk) {
    throw buildPersistError('child admin update', remoteErr, fsErr);
  }

  if (normEmail && !isActive) unregisterDynamicAdmin(normEmail);
  return { success: true };
};

export const deleteVenueStaff = async (idOrEmail, tenantSlug, emailHint = undefined) => {
  const rawId = String(idOrEmail || '').trim();
  const normEmail = (emailHint || (rawId.includes('@') ? rawId : '')).toLowerCase().trim();
  const slug = String(tenantSlug || getStoredVenueSlug() || 'gamezone').toLowerCase().trim();

  let remoteOk = false;
  let remoteErr = null;
  let fsOk = false;
  let fsErr = null;

  try {
    await del(`/v1/admin/users/staff/${encodeURIComponent(rawId)}?tenantSlug=${encodeURIComponent(slug)}`, slug);
    remoteOk = true;
  } catch (err) {
    remoteErr = err;
  }

  if (db && normEmail) {
    try {
      await deleteDoc(doc(db, 'admin_users', normEmail));
      fsOk = true;
    } catch (err) {
      fsErr = err;
    }
  }

  if (!remoteOk && !fsOk) {
    throw buildPersistError('child admin removal', remoteErr, fsErr);
  }

  if (normEmail) unregisterDynamicAdmin(normEmail);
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
