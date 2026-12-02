import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, setPersistence, browserLocalPersistence } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId:             import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db   = getFirestore(app);

// Enforce long-term localStorage persistence across tabs, app restarts, and mobile browser closures
if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn('[firebase] setPersistence warning:', err.message);
  });
}

/**
 * googleProvider — standard Firebase Google Sign-In for members.
 */
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * adminGoogleProvider — Firebase Google Sign-In for venue & platform admins.
 * Uses standard profile + email scope (Firestore + PostgreSQL backend manage all data).
 */
export const adminGoogleProvider = new GoogleAuthProvider();
adminGoogleProvider.setCustomParameters({ prompt: 'select_account' });
