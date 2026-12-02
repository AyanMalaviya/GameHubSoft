import { useState, useEffect } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendEmailVerification,
} from 'firebase/auth';
import { auth, googleProvider, adminGoogleProvider } from '../lib/firebase';
import { createUserProfile, getUserProfile, savePhoneNumber } from './useUserProfile';
import useAuthStore from '../store/authStore';
import { resolveUserRole, canAccessVenuePortal } from '../config/rolesConfig';
import { getStoredVenueSlug } from '../config/clientConfig';

// ─── Email login ──────────────────────────────────────────────────────────────
export async function loginWithEmail(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  if (!cred.user.emailVerified) {
    await signOut(auth);
    throw Object.assign(new Error('Email not verified. Please check your inbox.'), {
      code: 'auth/email-not-verified',
    });
  }
  return cred;
}

// ─── Email register (always member) ──────────────────────────────────────────
export async function registerWithEmail(email, password, phoneOrName) {
  const cred    = await createUserWithEmailAndPassword(auth, email, password);
  const isPhone = /^[+\d]/.test(phoneOrName);
  const profile = {
    email,
    name:  isPhone ? '' : phoneOrName,
    phone: isPhone ? phoneOrName : '',
  };

  // Write to Firestore
  await createUserProfile(cred.user.uid, profile, 'member');

  await sendEmailVerification(cred.user);
  await signOut(auth);
  return cred;
}

// ─── Google login (members) ───────────────────────────────────────────────────
export async function loginWithGoogle() {
  const result   = await signInWithPopup(auth, googleProvider);
  const existing = await getUserProfile(result.user.uid);

  if (!existing) {
    const profile = {
      email: result.user.email,
      name:  result.user.displayName || '',
      phone: '',
    };
    // Write to Firestore
    await createUserProfile(result.user.uid, profile, 'member');
  }
  return result;
}

// ─── Google login (admin panel) ───────────────────────────────────────────────
export async function loginWithGoogleAdmin() {
  const result = await signInWithPopup(auth, adminGoogleProvider);

  const existing = await getUserProfile(result.user.uid);

  if (!existing) {
    const profile = {
      email: result.user.email,
      name:  result.user.displayName || '',
      phone: '',
    };
    await createUserProfile(result.user.uid, profile, 'admin');
  } else if (existing.role !== 'admin') {
    const { updateUserProfile } = await import('./useUsers');
    await updateUserProfile(result.user.uid, { role: 'admin' });
  }

  return result;
}

// ─── Phone helper ─────────────────────────────────────────────────────────────
export async function savePhone(uid, phone) {
  return savePhoneNumber(uid, phone);
}

// ─── App-level auth listener ──────────────────────────────────────────────────
export function useAuthListener() {
  const setUser     = useAuthStore(s => s.setUser);
  const setRole     = useAuthStore(s => s.setRole);
  const setRoleInfo = useAuthStore(s => s.setRoleInfo);
  const setPhone    = useAuthStore(s => s.setPhone);
  const setLoading  = useAuthStore(s => s.setLoading);

  useEffect(() => {
    // Firebase live listener with automatic token refresh (synchronized across devices via Firebase Auth)
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        try {
          const roleInfo = await resolveUserRole(firebaseUser.email);
          const isAuthorizedForSite = canAccessVenuePortal(roleInfo, getStoredVenueSlug());
          setRoleInfo(roleInfo);

          let prof = null;
          try {
            prof = await getUserProfile(firebaseUser.uid);
          } catch (pErr) {
            console.warn('[useAuthListener] profile fetch warning:', pErr.message);
          }

          // Synchronize admin role in Firestore only if this account administers THIS venue
          if (isAuthorizedForSite) {
            try {
              if (!prof) {
                await createUserProfile(firebaseUser.uid, {
                  email: firebaseUser.email,
                  name: firebaseUser.displayName || '',
                  phone: '',
                }, 'admin');
                prof = { role: 'admin' };
              } else if (prof.role !== 'admin') {
                await createUserProfile(firebaseUser.uid, {
                  email: firebaseUser.email,
                  name: prof.name || firebaseUser.displayName || '',
                }, 'admin');
                prof = { ...prof, role: 'admin' };
              }
            } catch (syncErr) {
              console.warn('[useAuthListener] admin role sync warning:', syncErr.message);
            }
          }

          setRole(isAuthorizedForSite ? 'admin' : (prof?.role === 'admin' ? 'member' : (prof?.role ?? null)));
          setPhone(prof?.phone ?? null);
        } catch (err) {
          console.warn('[useAuthListener] role resolution failed:', err.message);
          setRole(null);
          setRoleInfo(null);
          setPhone(null);
        }
      } else {
        setUser(null);
        setRole(null);
        setRoleInfo(null);
        setPhone(null);
      }
      setLoading(false);
    });
    return unsub;
  }, [setUser, setRole, setRoleInfo, setPhone, setLoading]);
}

// ─── Component-local hook ─────────────────────────────────────────────────────
export function useAuth() {
  const [user, setUser]       = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const prof = await getUserProfile(firebaseUser.uid);
        setProfile(prof);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsub;
  }, []);

  const logout = () => signOut(auth);
  return { user, profile, loading, logout };
}
