import { db } from '../lib/firebase';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';

/**
 * rolesConfig.js — Role-Based Access Control (RBAC) & Multi-Tenant Venue Ownership
 *
 * Roles:
 * - super_admin: Platform owner (e.g. ayanmalaviya111@gmail.com) with full access across all venues.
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

  // 4. Check localStorage admin users cache
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const localAdmins = JSON.parse(localStorage.getItem('ghs_local_admins') || '[]');
      const match = localAdmins.find(a => a.email && a.email.toLowerCase().trim() === normalized);
      if (match) {
        const isSuper = match.role === 'super_admin';
        registerDynamicAdmin(normalized, match.role, match.tenantSlug, match.name);
        return {
          role: match.role,
          isSuperAdmin: isSuper,
          isClientAdmin: !isSuper,
          allowedTenant: match.tenantSlug,
          title: isSuper ? 'Platform Super Admin' : `Venue Owner (${match.tenantSlug || 'gamezone'})`,
          badgeColor: isSuper ? '#ec4899' : '#38bdf8',
        };
      }

      const localTenants = JSON.parse(localStorage.getItem('ghs_local_tenants') || '[]');
      const tenantMatch = localTenants.find(t => t.ownerEmail && t.ownerEmail.toLowerCase().trim() === normalized);
      if (tenantMatch) {
        registerDynamicAdmin(normalized, 'client_admin', tenantMatch.slug, tenantMatch.name);
        return {
          role: 'client_admin',
          isSuperAdmin: false,
          isClientAdmin: true,
          allowedTenant: tenantMatch.slug,
          title: `Venue Owner (${tenantMatch.slug})`,
          badgeColor: '#38bdf8',
        };
      }
    } catch {}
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

  // Check Firestore admin_users and tenants collections
  if (db) {
    try {
      const adminDoc = await getDoc(doc(db, 'admin_users', normalized));
      if (adminDoc.exists()) {
        const data = adminDoc.data();
        registerDynamicAdmin(normalized, data.role || 'client_admin', data.tenantSlug, data.name);
        if (typeof window !== 'undefined' && window.localStorage) {
          const localAdmins = JSON.parse(localStorage.getItem('ghs_local_admins') || '[]');
          const filtered = localAdmins.filter(a => a.email !== normalized);
          filtered.push({ id: normalized, email: normalized, ...data });
          localStorage.setItem('ghs_local_admins', JSON.stringify(filtered));
        }
        return getUserRole(normalized);
      }

      const snap = await getDocs(collection(db, 'tenants'));
      for (const d of snap.docs) {
        const t = d.data();
        if (t.ownerEmail && t.ownerEmail.toLowerCase().trim() === normalized) {
          registerDynamicAdmin(normalized, 'client_admin', d.id, t.name);
          return getUserRole(normalized);
        }
      }
    } catch (err) {
      console.warn('[rolesConfig] Firestore role resolution warning:', err.message);
    }
  }

  return getUserRole(normalized);
}
