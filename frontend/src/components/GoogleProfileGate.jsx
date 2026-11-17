/**
 * GoogleProfileGate
 * Mounts at app root. After a Google sign-in redirect lands and the user
 * has no phone number stored, this automatically opens CompleteProfileModal.
 */
import { useEffect, useState } from 'react';
import useAuthStore from '../store/authStore';
import CompleteProfileModal from './CompleteProfileModal';

export default function GoogleProfileGate() {
  // Phone is completely optional — do not gate or interrupt user logins
  return null;
}
