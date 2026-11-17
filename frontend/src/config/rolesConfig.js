/**
 * rolesConfig.js — Role-Based Access Control (RBAC) & Multi-Tenant Venue Ownership
 *
 * Roles:
 * - super_admin: Platform owner (e.g. ayanmalaviya111@gmail.com) with full access across all venues.
 * - client_admin: Venue owner (e.g. miteshpujara04@gmail.com) restricted to their own venue ('gamezone').
 * - member: Player/Customer (e.g. ayanmalaviya10@gmail.com) with booking & wallet access only.
 */

export const SUPER_ADMIN_EMAILS = [
  'ayanmalaviya111@gmail.com',
];

// Client venue owners: Email -> Assigned Tenant Slug
export const CLIENT_ADMINS = {
  'miteshpujara04@gmail.com': 'gamingworld',
};

// Explicit regular player/customer accounts
export const REGULAR_USER_EMAILS = [
  'ayanmalaviya10@gmail.com',
];

// Dynamic admin registry populated from PostgreSQL database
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

  // 2. Platform Super Admin fallback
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

  // 3. Client Venue Owner fallback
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
