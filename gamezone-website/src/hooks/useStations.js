/**
 * useStations — CRUD for stations backed by PostgreSQL REST API & Firestore sync.
 *
 * addStation(data)        — create a new station under active client tenant
 * updateStation(id, data) — update any fields (name, rate, specs, games, status)
 * deleteStation(id)       — delete a station
 */
import { useCallback } from 'react';
import { createStation as apiCreateStation, updateStation as apiUpdateStation, deleteStation as apiDeleteStation } from '../lib/api';
import {
  collection, doc, addDoc, updateDoc, deleteDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';

const USE_FIRESTORE = import.meta.env.VITE_USE_FIRESTORE_REALTIME === 'true';

export function useStations() {
  const addStation = useCallback(async (data) => {
    try {
      // 1. Post to PostgreSQL REST API for the client's tenant
      const res = await apiCreateStation({
        name: data.name || '',
        type: data.type || 'ps5',
        hourlyRate: Number(data.hourlyRate) || 100,
        specs: data.specs || undefined,
        currentGame: data.currentGame || undefined,
        preferredGame: data.preferredGame || undefined,
        availableGames: Array.isArray(data.availableGames)
          ? data.availableGames
          : (typeof data.availableGames === 'string' ? data.availableGames.split(',').map(s => s.trim()).filter(Boolean) : []),
      });

      // 2. Dual-write to Firestore if enabled
      if (USE_FIRESTORE && db) {
        try {
          const ref = await addDoc(collection(db, 'stations'), {
            name: data.name || '',
            type: data.type || 'ps5',
            hourlyRate: Number(data.hourlyRate) || 100,
            preferredGame: data.preferredGame || '',
            currentGame: data.currentGame || '',
            specs: data.specs || '',
          });
          await updateDoc(ref, { id: ref.id });
        } catch {}
      }

      return res?.id || res;
    } catch (err) {
      console.warn('[useStations] API addStation failed, trying Firestore fallback:', err.message);
      // Fallback directly to Firestore if API unreachable
      const ref = await addDoc(collection(db, 'stations'), {
        name:          data.name          || '',
        type:          data.type          || 'ps5',
        preferredGame: data.preferredGame || '',
        hourlyRate:    Number(data.hourlyRate) || 100,
      });
      await updateDoc(ref, { id: ref.id });
      return ref.id;
    }
  }, []);

  const updateStation = useCallback(async (id, data) => {
    try {
      // 1. Update PostgreSQL REST API
      await apiUpdateStation(id, {
        name: data.name !== undefined ? data.name : undefined,
        type: data.type !== undefined ? data.type : undefined,
        hourlyRate: data.hourlyRate !== undefined ? Number(data.hourlyRate) : undefined,
        specs: data.specs !== undefined ? data.specs : undefined,
        currentGame: data.currentGame !== undefined ? data.currentGame : undefined,
        preferredGame: data.preferredGame !== undefined ? data.preferredGame : undefined,
        availableGames: Array.isArray(data.availableGames)
          ? data.availableGames
          : (typeof data.availableGames === 'string' ? data.availableGames.split(',').map(s => s.trim()).filter(Boolean) : undefined),
        isActive: data.isActive !== undefined ? data.isActive : undefined,
      });

      // 2. Dual-write to Firestore if enabled
      if (USE_FIRESTORE && db) {
        try {
          await updateDoc(doc(db, 'stations', String(id)), data);
        } catch {}
      }
    } catch (err) {
      console.warn('[useStations] API updateStation failed, trying Firestore:', err.message);
      await updateDoc(doc(db, 'stations', String(id)), data);
    }
  }, []);

  const deleteStation = useCallback(async (id) => {
    try {
      // 1. Delete on PostgreSQL REST API
      await apiDeleteStation(id);

      // 2. Dual-write to Firestore if enabled
      if (USE_FIRESTORE && db) {
        try {
          await deleteDoc(doc(db, 'stations', String(id)));
        } catch {}
      }
    } catch (err) {
      console.warn('[useStations] API deleteStation failed, trying Firestore:', err.message);
      await deleteDoc(doc(db, 'stations', String(id)));
    }
  }, []);

  return { addStation, updateStation, deleteStation };
}
