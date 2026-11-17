/**
 * adminSlug.js — Admin authorization via Firebase custom claims.
 *
 * Replaces the old random-slug session approach.
 * Checks custom claims on the Firebase ID token:
 *   - token.claims.role === 'admin'
 *   - OR token.claims.tenantId === VITE_TENANT_ID (fallback)
 *
 * Keeps backward-compatible exports for any code that imported the old API.
 */

const TENANT_ID = import.meta.env.VITE_TENANT_ID ?? 'gamezone';

/**
 * isAdminUser(user) — returns true if the Firebase user holds admin claims.
 *
 * @param {import('firebase/auth').User | null} user
 * @returns {Promise<boolean>}
 */
export async function isAdminUser(user) {
  if (!user) return false;
  try {
    const tokenResult = await user.getIdTokenResult(/* forceRefresh= */ false);
    const claims = tokenResult.claims ?? {};
    return claims.role === 'admin' || claims.tenantId === TENANT_ID;
  } catch (err) {
    console.warn('[adminSlug] getIdTokenResult failed:', err.message);
    return false;
  }
}

/**
 * forceRefreshAdminCheck(user) — force-refreshes the token before checking.
 * Useful right after the backend sets the custom claim.
 *
 * @param {import('firebase/auth').User | null} user
 * @returns {Promise<boolean>}
 */
export async function forceRefreshAdminCheck(user) {
  if (!user) return false;
  try {
    const tokenResult = await user.getIdTokenResult(/* forceRefresh= */ true);
    const claims = tokenResult.claims ?? {};
    return claims.role === 'admin' || claims.tenantId === TENANT_ID;
  } catch (err) {
    console.warn('[adminSlug] forceRefresh getIdTokenResult failed:', err.message);
    return false;
  }
}

// ── Backward-compat stubs (old slug API) ──────────────────────────────────────

/** @deprecated Use isAdminUser(user) instead */
export function generateSlug() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const hex   = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  return `admin-${hex}`;
}

/** @deprecated Use isAdminUser(user) instead */
export function createSlugSession() {
  return { slug: generateSlug(), expiry: Date.now() + 10 * 60 * 1000 };
}

/** @deprecated */
export const TTL_MINUTES = 10;

// Default export matches the original default-export shape if any consumer used it
export default isAdminUser;
