import { create } from 'zustand';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';

const useAuthStore = create((set) => ({
  user:        null,
  role:        null,   // 'admin' | null
  phone:       null,
  loading:     true,

  setUser:       (user)       => set({ user }),
  setRole:       (role)       => set({ role }),
  setPhone:      (phone)      => set({ phone }),
  setLoading:    (loading)    => set({ loading }),

  logout: async () => {
    await signOut(auth);
    set({ user: null, role: null, phone: null, loading: false });
  },

  clear: () =>
    set({ user: null, role: null, phone: null, loading: false }),
}));

export default useAuthStore;
