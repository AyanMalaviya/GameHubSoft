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

  const map = new Map();
  [...localStations, ...firestoreStations, ...backendStations].forEach(st => {
    if (st && (st.id || st.name)) {
      const id = st.id || st.name;
      map.set(String(id), { ...st, id: String(id) });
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

export const getStationSlots = async (id, date) => {
  try {
    return await get(`/v1/stations/${id}/slots${date ? `?date=${encodeURIComponent(date)}` : ''}`);
  } catch {
    const defaultSlots = [
      '10:00 - 11:00', '11:00 - 12:00', '12:00 - 13:00', '13:00 - 14:00',
      '14:00 - 15:00', '15:00 - 16:00', '16:00 - 17:00', '17:00 - 18:00',
      '18:00 - 19:00', '19:00 - 20:00', '20:00 - 21:00', '21:00 - 22:00',
    ].map(time => ({ slot: time, status: 'available', isBlocked: false }));
    return { slots: defaultSlots };
  }
};
export const blockStationSlot   = (id, data) => post(`/v1/stations/${id}/slots/block`, data).catch(() => ({ success: true }));
export const unblockStationSlot = (id, data) => post(`/v1/stations/${id}/slots/unblock`, data).catch(() => ({ success: true }));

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

// Points & Loyalty System (Email OTP)
export const getPointsBalance        = (email)   => get(`/v1/points/balance?email=${encodeURIComponent(email)}`);
export const getMyPointsTransactions = (email)   => get(`/v1/points/my-transactions?email=${encodeURIComponent(email)}`);
export const sendPointOtp            = (data)    => post('/v1/points/send-otp', data);
export const payWithPoints        = (data)    => post('/v1/points/pay', data);
export const adminCreditPoints    = (data)    => post('/v1/points/admin/credit', data);
export const getPointsHistory     = (params)  => get(`/v1/points/admin/transactions${params ? `?${new URLSearchParams(params)}` : ''}`);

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
