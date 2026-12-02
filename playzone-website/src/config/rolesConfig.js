import { db } from '../lib/firebase';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';

/**
 * rolesConfig.js — Hierarchical Role-Based Access Control & Multi-Tenant Venue Isolation
 *
 * Roles:
 * - super_admin: Platform owner (GameHubSoft) managing websites, Firestore & backend access.
 * - client_admin: Primary Venue Admin / Owner assigned to a specific venue; can manage everything
 *                 in their venue AND add/remove child venue_staff admins for their own venue.
 * - venue_staff: Child Venue Admin added by a Primary Venue Admin; can manage operational features
 *                (bookings, stations, floorplan, slots, points, reports) for their own venue ONLY,
 *                and CANNOT add, edit, or delete any admins.
 * - member: Regular player / customer.
 */

export const SUPER_ADMIN_EMAILS = [
  'ayanmalaviya111@gmail.com',
];

// Preset client admins disabled by default so Super Admin dashboard/Firestore controls access explicitly.
export const CLIENT_ADMINS = {};

// Dynamic admin registry populated from Neon PostgreSQL / Cloud Firestore
const dynamicAdminRegistry = new Map();

export function registerDynamicAdmin(email, role, tenantSlug, name) {
  if (!email) return;
  dynamicAdminRegistry.set(email.toLowerCase().trim(), {
    role,
    allowedTenant: tenantSlug ? String(tenantSlug).toLowerCase().trim() : null,
    name,
  });
}

export function unregisterDynamicAdmin(email) {
  if (!email) return;
  dynamicAdminRegistry.delete(email.toLowerCase().trim());
}

export function clearDynamicAdminRegistry() {
  dynamicAdminRegistry.clear();
}

export function getUserRole(email) {
  if (!email) {
    return {
      role: 'member',
      isSuperAdmin: false,
      isVenueOwner: false,
      isClientAdmin: false,
      isVenueStaff: false,
      canManageAdmins: false,
      allowedTenant: null,
      title: 'Guest',
      badgeColor: '#94a3b8',
    };
  }

  const normalized = email.toLowerCase().trim();

  // 1. Platform Super Admin root allowlist
  if (SUPER_ADMIN_EMAILS.includes(normalized)) {
    return {
      role: 'super_admin',
      isSuperAdmin: true,
      isVenueOwner: true,
      isClientAdmin: true,
      isVenueStaff: false,
      canManageAdmins: true,
      allowedTenant: null,
      title: 'Platform Super Admin',
      badgeColor: '#ec4899',
    };
  }

  // 2. Dynamic DB / Firestore registry
  if (dynamicAdminRegistry.has(normalized)) {
    const dyn = dynamicAdminRegistry.get(normalized);
    const isSuper = dyn.role === 'super_admin';
    const isStaff = dyn.role === 'venue_staff';
    const isOwner = isSuper || dyn.role === 'client_admin';
    return {
      role: dyn.role,
      isSuperAdmin: isSuper,
      isVenueOwner: isOwner,
      isClientAdmin: isOwner || isStaff,
      isVenueStaff: isStaff,
      canManageAdmins: isOwner,
      allowedTenant: isSuper ? null : (dyn.allowedTenant || null),
      title: isSuper
        ? 'Platform Super Admin'
        : isStaff
          ? `Venue Staff (${dyn.allowedTenant || 'unassigned'})`
          : `Venue Owner (${dyn.allowedTenant || 'unassigned'})`,
      badgeColor: isSuper ? '#ec4899' : (isStaff ? '#a855f7' : '#38bdf8'),
    };
  }

  // 3. Legacy hardcoded client admin fallback (empty by default)
  if (CLIENT_ADMINS[normalized]) {
    const assignedTenant = String(CLIENT_ADMINS[normalized]).toLowerCase().trim();
    return {
      role: 'client_admin',
      isSuperAdmin: false,
      isVenueOwner: true,
      isClientAdmin: true,
      isVenueStaff: false,
      canManageAdmins: true,
      allowedTenant: assignedTenant,
      title: `Venue Owner (${assignedTenant})`,
      badgeColor: '#38bdf8',
    };
  }

  return {
    role: 'member',
    isSuperAdmin: false,
    isVenueOwner: false,
    isClientAdmin: false,
    isVenueStaff: false,
    canManageAdmins: false,
    allowedTenant: null,
    title: 'Player / Customer',
    badgeColor: '#a855f7',
  };
}

/**
 * Strict multi-tenant check:
 * - Super Admin may access any portal if needed.
 * - Venue Owner (client_admin) or Child Admin (venue_staff) may ONLY access their exact assigned venue slug.
 */
export function canAccessVenuePortal(roleInfo, targetVenueSlug) {
  if (!roleInfo) return false;
  if (roleInfo.isSuperAdmin) return true;
  if (!(roleInfo.isClientAdmin || roleInfo.isVenueStaff)) return false;
  if (!roleInfo.allowedTenant || !targetVenueSlug) return false;
  return roleInfo.allowedTenant.toLowerCase().trim() === String(targetVenueSlug).toLowerCase().trim();
}

export async function resolveUserRole(email) {
  if (!email) return getUserRole(null);
  const normalized = email.toLowerCase().trim();

  if (SUPER_ADMIN_EMAILS.includes(normalized)) {
    return getUserRole(normalized);
  }

  // Check Firestore admin_users and tenants collections directly
  if (db) {
    try {
      const adminDoc = await getDoc(doc(db, 'admin_users', normalized));
      if (adminDoc.exists()) {
        const data = adminDoc.data();
        if (data.isActive === false) {
          unregisterDynamicAdmin(normalized);
          return getUserRole(normalized);
        }
        const slug = data.tenantSlug || data.tenant?.slug || null;
        registerDynamicAdmin(normalized, data.role || 'client_admin', slug, data.name);
        return getUserRole(normalized);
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

  // Backend fallback when reachable (for local / custom HTTPS backend deployments)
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

  unregisterDynamicAdmin(normalized);
  return getUserRole(normalized);
}
