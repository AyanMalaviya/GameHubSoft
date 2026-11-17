import { useEffect, useState, useCallback } from 'react';
import {
  collection, query, where, orderBy, onSnapshot,
  doc, updateDoc, deleteDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';

/**
 * useBookings — real-time listener for a single user’s bookings.
 * Requires composite index: bookings | uid ASC | bookedAt DESC
 */
export default function useBookings(uid) {
  const [bookings, setBookings] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState(null);

  useEffect(() => {
    if (!uid) { setBookings([]); setLoading(false); return; }
    const q = query(
      collection(db, 'bookings'),
      where('uid', '==', uid),
    );
    const unsub = onSnapshot(q,
      (snap) => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => {
          const tA = a.bookedAt?.toMillis ? a.bookedAt.toMillis() : new Date(a.bookedAt || 0).getTime();
          const tB = b.bookedAt?.toMillis ? b.bookedAt.toMillis() : new Date(b.bookedAt || 0).getTime();
          return tB - tA;
        });
        setBookings(list);
        setLoading(false);
        setError(null);
      },
      (err)  => { console.error('[useBookings]', err.message); setError(err.message); setLoading(false); },
    );
    return unsub;
  }, [uid]);

  return { bookings, loading, error };
}

/**
 * useAllBookings — admin-only real-time listener for ALL bookings.
 * Includes update + delete helpers. Deletion only touches Firestore —
 * station status is derived live so no Sheets sync is needed.
 */
export function useAllBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState(null);

  useEffect(() => {
    const q = query(collection(db, 'bookings'), orderBy('bookedAt', 'desc'));
    const unsub = onSnapshot(q,
      (snap) => { setBookings(snap.docs.map(d => ({ id: d.id, ...d.data() }))); setLoading(false); setError(null); },
      (err)  => { console.error('[useAllBookings]', err.message); setError(err.message); setLoading(false); },
    );
    return unsub;
  }, []);

  const updateBooking = useCallback(async (id, fields) => {
    await updateDoc(doc(db, 'bookings', id), fields);
  }, []);

  // Deleting a booking from Firestore is enough — useStationData derives
  // bookedSlots and status live from /bookings, so the station circle
  // updates automatically with no extra writes needed.
  const deleteBooking = useCallback(async (id) => {
    await deleteDoc(doc(db, 'bookings', id));
  }, []);

  return { bookings, loading, error, updateBooking, deleteBooking };
}
