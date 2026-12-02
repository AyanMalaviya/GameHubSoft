import { create } from 'zustand';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';

const useAuthStore = create((set) => ({
  user:        null,
  role:        null,   // 'admin' | 'member' | null
  roleInfo:    null,   // resolved RBAC metadata from rolesConfig
  phone:       null,
  loading:     true,

  setUser:       (user)       => set({ user }),
  setRole:       (role)       => set({ role }),
  setRoleInfo:   (roleInfo)   => set({ roleInfo }),
  setPhone:      (phone)      => set({ phone }),
  setLoading:    (loading)    => set({ loading }),

  logout: async () => {
    await signOut(auth);
    set({ user: null, role: null, roleInfo: null, phone: null, loading: false });
  },

  clear: () =>
    set({ user: null, role: null, roleInfo: null, phone: null, loading: false }),
}));

export default useAuthStore;
