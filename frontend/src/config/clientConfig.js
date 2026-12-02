/**
 * clientConfig.js — Central Multi-Tenant Client Venue Configuration
 *
 * Configures platform dynamic multi-tenant venue routing and storage.
 */

export const VENUE_PRESETS = [];

export function getStoredVenueSlug() {
  if (typeof window !== 'undefined') {
    const urlParams = new URLSearchParams(window.location.search);
    const param = urlParams.get('venue') || urlParams.get('tenant');
    if (param) return param.toLowerCase().trim();
  }
  return (import.meta.env.VITE_TENANT_ID || '').toLowerCase().trim();
}

export function switchVenue(slug) {
  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.setItem('ghs_active_venue_slug', slug);
    window.location.reload();
  }
}

const currentSlug = getStoredVenueSlug();
const activePreset = (Array.isArray(VENUE_PRESETS) && VENUE_PRESETS.find(p => p.slug === currentSlug)) || {
  slug: currentSlug || 'platform',
  name: 'GameHubSoft',
  shortName: 'GameHubSoft',
  tagline: 'Multi-Tenant Cloud Control Tower',
  accent: '#7c3aed',
  icon: '⚡',
  city: 'Cloud Platform',
  domain: 'gamehubsoft.vercel.app',
  ownerEmail: 'ayanmalaviya111@gmail.com',
};

export const clientConfig = {
  // Client Identity
  slug: activePreset.slug,
  brandName: activePreset.name,
  shortName: activePreset.shortName,
  tagline: activePreset.tagline,
  accentColor: activePreset.accent,
  icon: activePreset.icon,
  logoUrl: '/logo.png',
  faviconUrl: '/favicon.ico',
  ownerEmail: activePreset.ownerEmail,

  // Backend Multi-Tenant Routing
  tenantId: activePreset.slug,
  apiUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:8080',
  apiKey: import.meta.env.VITE_API_KEY ?? 'gz_live_test_key_12345',

  // Payment Options (No Razorpay active)
  features: {
    razorpay: false,
    useFirestoreRealtime: import.meta.env.VITE_USE_FIRESTORE_REALTIME === 'true',
    pointsPayment: true,
    counterPayment: true,
  },

  // Currency & Formatting
  currency: {
    symbol: '₹',
    code: 'INR',
  },

  // Support & Contact
  contact: {
    email: activePreset.ownerEmail || 'support@gamehubsoft.com',
    phone: '+91 98765 43210',
    city: activePreset.city,
  },
};

export default clientConfig;
