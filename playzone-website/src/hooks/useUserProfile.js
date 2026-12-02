import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

/**
 * Get a user's Firestore profile doc.
 */
export async function getUserProfile(uid) {
  const ref  = doc(db, 'users', uid);
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : null;
}

/**
 * Create a new Firestore user doc.
 * role defaults to 'member' — pass 'admin' explicitly when needed.
 */
export async function createUserProfile(uid, data = {}, role = 'member') {
  const ref = doc(db, 'users', uid);
  const payload = {
    name: data?.name || '',
    email: data?.email || '',
    role: role || 'member',
    updatedAt: new Date(),
  };
  if (data?.phone !== undefined) {
    payload.phone = data.phone || '';
    payload.hasPhone = !!(data.phone && String(data.phone).trim());
  }
  await setDoc(ref, payload, { merge: true });
}

/**
 * Save / update phone number for an existing user.
 */
export async function savePhoneNumber(uid, phone) {
  const ref = doc(db, 'users', uid);
  await setDoc(ref, { phone: phone || '', hasPhone: !!(phone && String(phone).trim()) }, { merge: true });
}

/**
 * Quick admin check.
 */
export async function isAdmin(uid) {
  const profile = await getUserProfile(uid);
  return profile?.role === 'admin';
}
