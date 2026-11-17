/**
 * useBookingsApi.js — Bookings via REST API.
 *
 * useBookingsApi(uid)   — fetches the authenticated user's bookings.
 * useAllBookingsApi()   — fetches ALL bookings (admin only).
 *
 * Returns { bookings, loading, error, updateBooking, deleteBooking }
 *
 * Both hooks re-fetch after a mutation so the list stays fresh.
 * They do NOT use real-time listeners; pair with a reasonable poll interval
 * or call refetch() manually after writes if needed.
 */

import { useEffect, useState, useCallback } from 'react';
import {
  getBookings,
  getAllBookings,
  updateBooking as apiUpdateBooking,
  deleteBooking as apiDeleteBooking,
} from '../lib/api';

// ── useBookingsApi(uid) ───────────────────────────────────────────────────────

/**
 * Fetches the current user's bookings from GET /v1/bookings.
 * Re-fetches whenever uid changes.
 *
 * @param {string|null|undefined} uid — Firebase UID of the signed-in user.
 */
export default function useBookingsApi(uid) {
  const [bookings, setBookings] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState(null);

  const fetchBookings = useCallback(async () => {
    if (!uid) {
      setBookings([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const data = await getBookings();
      setBookings(Array.isArray(data) ? data : data.bookings ?? []);
      setError(null);
    } catch (err) {
      console.error('[useBookingsApi]', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  const updateBooking = useCallback(async (id, fields) => {
    await apiUpdateBooking(id, fields);
    await fetchBookings();
  }, [fetchBookings]);

  const deleteBooking = useCallback(async (id) => {
    await apiDeleteBooking(id);
    await fetchBookings();
  }, [fetchBookings]);

  return { bookings, loading, error, updateBooking, deleteBooking, refetch: fetchBookings };
}

// ── useAllBookingsApi() ───────────────────────────────────────────────────────

/**
 * Admin-only hook. Fetches ALL bookings from GET /v1/bookings/all.
 * Provides updateBooking and deleteBooking helpers that re-fetch after mutation.
 */
export function useAllBookingsApi() {
  const [bookings, setBookings] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState(null);

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getAllBookings();
      setBookings(Array.isArray(data) ? data : data.bookings ?? []);
      setError(null);
    } catch (err) {
      console.error('[useAllBookingsApi]', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const updateBooking = useCallback(async (id, fields) => {
    await apiUpdateBooking(id, fields);
    await fetchAll();
  }, [fetchAll]);

  const deleteBooking = useCallback(async (id) => {
    await apiDeleteBooking(id);
    await fetchAll();
  }, [fetchAll]);

  return { bookings, loading, error, updateBooking, deleteBooking, refetch: fetchAll };
}
