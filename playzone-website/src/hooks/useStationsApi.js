/**
 * useStationsApi.js — Polling-based station hook backed by the REST API.
 *
 * - Polls GET /v1/stations every 5 seconds.
 * - Falls back to Firestore onSnapshot if VITE_USE_FIRESTORE_REALTIME=true.
 * - Returns { stations, isLoading, isError, refetch }
 * - Derives: status ("available"|"occupied"|"booked"), bookedSlots from API response.
 *
 * The API response is expected to include pre-computed bookedSlots and status,
 * but we also re-derive them locally (same logic as useStationData) so this hook
 * can be a drop-in replacement.
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import { getStations, apiClient } from '../lib/api';
import { getActiveSlot, nowMinutes } from '../lib/slotUtils';

// Firestore fallback imports (only used when VITE_USE_FIRESTORE_REALTIME=true)
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { db } from '../lib/firebase';

const USE_FIRESTORE = import.meta.env.VITE_USE_FIRESTORE_REALTIME === 'true';
const POLL_MS = 10_000;

// ── helpers ───────────────────────────────────────────────────────────────────

function todayISTDateString() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function bookingDateString(ts) {
  if (!ts) return null;
  try {
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch { return null; }
}

function deriveStatus(bookedSlots = [], nowMin) {
  const active = getActiveSlot(bookedSlots, nowMin);
  if (active) return 'occupied';
  if (bookedSlots.length > 0) return 'booked';
  return 'available';
}

function enrichStation(station, nowMin) {
  // API may already provide bookedSlots; fall back to empty array
  const bookedSlots = station.bookedSlots ?? [];
  const active = getActiveSlot(bookedSlots, nowMin);
  return {
    ...station,
    bookedSlots,
    activeSlot: active ?? null,
    activeGame: active
      ? (station.currentGame || station.preferredGame || null)
      : null,
    status: station.status ?? deriveStatus(bookedSlots, nowMin),
  };
}

// ── Firestore fallback (mirrors useStationData logic) ────────────────────────

function useFirestoreStations() {
  const [rawStations, setRawStations] = useState([]);
  const [allBookings, setAllBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'stations')),
      (snap) => {
        setRawStations(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setIsLoading(false);
      },
      (err) => {
        console.error('[useStationsApi/firestore] stations:', err.message);
        setIsError(true);
        setIsLoading(false);
      },
    );
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'bookings'), orderBy('bookedAt', 'desc')),
      (snap) => {
        const today = todayISTDateString();
        const todayConfirmed = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(b =>
            b.status === 'confirmed' &&
            bookingDateString(b.bookedAt) === today &&
            b.stationId && b.slot,
          );
        setAllBookings(todayConfirmed);
      },
      (err) => {
        console.error('[useStationsApi/firestore] bookings:', err.message);
      },
    );
    return unsub;
  }, []);

  const now = nowMinutes();

  const slotsByStation = {};
  allBookings.forEach(b => {
    slotsByStation[b.stationId] ??= [];
    slotsByStation[b.stationId].push(b.slot);
  });

  const stations = rawStations
    .map(s => enrichStation({ ...s, bookedSlots: slotsByStation[s.id] ?? [] }, now))
    .sort((a, b) => Number(a.id) - Number(b.id));

  const refetch = useCallback(() => {}, []); // no-op for real-time

  return { stations, isLoading, isError, refetch };
}

// ── API SSE + polling hook ───────────────────────────────────────────────────

function useApiStations() {
  const [stations, setStations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const timerRef = useRef(null);
  const esRef = useRef(null);

  const fetchStations = useCallback(async () => {
    try {
      const data = await getStations();
      const now = nowMinutes();
      const enriched = (Array.isArray(data) ? data : data.stations ?? [])
        .map(s => enrichStation(s, now))
        .sort((a, b) => Number(a.stationNumber ?? a.id) - Number(b.stationNumber ?? b.id));
      setStations(enriched);
      setIsError(false);
    } catch (err) {
      console.error('[useStationsApi] fetch failed:', err.message);
      setIsError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStations();

    // 1. Connect to Real-Time SSE live stream (skip if production HTTPS points to localhost)
    const canStream = !(
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      apiClient.BASE_URL.includes('localhost')
    );

    if (canStream) {
      const sseUrl = `${apiClient.BASE_URL}/v1/stations/live?tenant=${encodeURIComponent(apiClient.TENANT_ID)}`;
      try {
        const es = new EventSource(sseUrl);
        esRef.current = es;

        es.onopen = () => {
          setIsLiveConnected(true);
        };

        es.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            if (payload.type === 'stations_changed' || payload.type === 'connected') {
              fetchStations();
            }
          } catch {
            fetchStations();
          }
        };

        es.onerror = () => {
          setIsLiveConnected(false);
        };
      } catch (err) {
        console.warn('[useStationsApi] EventSource not available, using periodic sync:', err.message);
      }
    }

    const onSlotsUpdated = () => fetchStations();
    if (typeof window !== 'undefined') {
      window.addEventListener('slots_updated', onSlotsUpdated);
    }

    // 2. Background polling fallback every 10 seconds
    timerRef.current = setInterval(fetchStations, POLL_MS);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (typeof window !== 'undefined') {
        window.removeEventListener('slots_updated', onSlotsUpdated);
      }
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };
  }, [fetchStations]);

  return { stations, isLoading, isError, isLiveConnected, refetch: fetchStations };
}

// ── Public hook — switches between Firestore and API based on env ─────────────

export default function useStationsApi() {
  // Rules of Hooks require that hooks are always called unconditionally.
  // We call both and pick the right result based on the env flag.
  const firestoreResult = useFirestoreStations();
  const apiResult = useApiStations();

  return USE_FIRESTORE ? firestoreResult : apiResult;
}
