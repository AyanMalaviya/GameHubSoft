import { db } from '../lib/firebase';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';

/**
 * rolesConfig.js — Role-Based Access Control (RBAC) & Multi-Tenant Venue Ownership
 *
 * Roles:
 * - super_admin: Platform owner with full access across all venues.
 * - client_admin: Venue owner restricted to their own venue.
 * - member: Player/Customer with booking & wallet access.
 */

export const SUPER_ADMIN_EMAILS = [
  'ayanmalaviya111@gmail.com',
];

// Client venue owners: Email -> Assigned Tenant Slug
export const CLIENT_ADMINS = {
  'ayanmalaviya10@gmail.com': 'gamezone',
};

// Explicit regular player/customer accounts
export const REGULAR_USER_EMAILS = [];

// Dynamic admin registry populated from PostgreSQL database / Firestore
const dynamicAdminRegistry = new Map();

export function registerDynamicAdmin(email, role, tenantSlug, name) {
  if (!email) return;
  dynamicAdminRegistry.set(email.toLowerCase().trim(), {
    role,
    allowedTenant: tenantSlug || null,
    name,
  });
}

export function getUserRole(email) {
  if (!email) {
    return {
      role: 'member',
      isSuperAdmin: false,
      isClientAdmin: false,
      allowedTenant: null,
      title: 'Guest',
      badgeColor: '#94a3b8',
    };
  }

  const normalized = email.toLowerCase().trim();

  // 1. Check dynamic DB registry first
  if (dynamicAdminRegistry.has(normalized)) {
    const dyn = dynamicAdminRegistry.get(normalized);
    const isSuper = dyn.role === 'super_admin';
    return {
      role: dyn.role,
      isSuperAdmin: isSuper,
      isClientAdmin: !isSuper,
      allowedTenant: dyn.allowedTenant,
      title: isSuper ? 'Platform Super Admin' : `Venue Owner (${dyn.allowedTenant || 'gamezone'})`,
      badgeColor: isSuper ? '#ec4899' : '#38bdf8',
    };
  }

  // 2. Platform Super Admin fallback (Root fail-safe)
  if (SUPER_ADMIN_EMAILS.includes(normalized)) {
    return {
      role: 'super_admin',
      isSuperAdmin: true,
      isClientAdmin: true,
      allowedTenant: null, // Full access to all venues
      title: 'Platform Super Admin',
      badgeColor: '#ec4899',
    };
  }

  // 3. Client Venue Owner hardcoded / preset fallback
  if (CLIENT_ADMINS[normalized]) {
    const assignedTenant = CLIENT_ADMINS[normalized];
    return {
      role: 'client_admin',
      isSuperAdmin: false,
      isClientAdmin: true,
      allowedTenant: assignedTenant,
      title: `Venue Owner (${assignedTenant})`,
      badgeColor: '#38bdf8',
    };
  }

  return {
    role: 'member',
    isSuperAdmin: false,
    isClientAdmin: false,
    allowedTenant: null,
    title: 'Player / Customer',
    badgeColor: '#a855f7',
  };
}

export async function resolveUserRole(email) {
  if (!email) return getUserRole(null);
  const normalized = email.toLowerCase().trim();

  if (SUPER_ADMIN_EMAILS.includes(normalized)) {
    return getUserRole(normalized);
  }

  // Check Firestore admin_users and tenants collections directly (synchronized across all devices)
  if (db) {
    try {
      const adminDoc = await getDoc(doc(db, 'admin_users', normalized));
      if (adminDoc.exists()) {
        const data = adminDoc.data();
        if (data.isActive !== false) {
          const slug = data.tenantSlug || data.tenant?.slug || null;
          registerDynamicAdmin(normalized, data.role || 'client_admin', slug, data.name);
          return getUserRole(normalized);
        }
      }

      const snap = await getDocs(collection(db, 'tenants'));
      for (const d of snap.docs) {
        const t = d.data();
        if (t.isActive !== false && t.ownerEmail && t.ownerEmail.toLowerCase().trim() === normalized) {
          registerDynamicAdmin(normalized, 'client_admin', d.id, t.name);
          return getUserRole(normalized);
        }
      }
    } catch (err) {
      console.warn('[rolesConfig] Firestore role resolution warning:', err.message);
    }
  }

  // Fallback to backend API when reachable (if Firestore rules or cache haven't synced)
  const baseUrl = import.meta.env?.VITE_API_URL ?? 'http://localhost:8080';
  if (!(typeof window !== 'undefined' && window.location.protocol === 'https:' && baseUrl.includes('localhost'))) {
    try {
      const resp = await fetch(`${baseUrl}/v1/admin/users/me?email=${encodeURIComponent(normalized)}`);
      if (resp.ok) {
        const json = await resp.json();
        const me = json.data !== undefined ? json.data : json;
        if (me?.isAdmin && me.role) {
          const slug = me.tenantSlug || me.tenant?.slug || null;
          registerDynamicAdmin(normalized, me.role, slug, me.name);
          return getUserRole(normalized);
        }
      }
    } catch {}
  }

  return getUserRole(normalized);
}
