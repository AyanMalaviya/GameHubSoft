/**
 * clientConfig.js — PlayZone Venue Configuration
 */

export const VENUE_PRESETS = [
  {
    slug: 'playzone',
    name: 'PlayZone',
    shortName: 'PlayZone',
    tagline: 'Next-Gen Esports & VR Lounge',
    accent: '#06b6d4',
    icon: '⚡',
    city: 'Mumbai · Vercel Production',
    domain: 'playzoneayan.vercel.app',
    ownerEmail: 'ayanmalaviya111@gmail.com',
  },
];

export function getStoredVenueSlug() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try { localStorage.removeItem('ghs_active_venue_slug'); } catch {}
  }
  return (import.meta.env.VITE_TENANT_ID || 'playzone').toLowerCase().trim();
}

export function switchVenue(slug) {
  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.setItem('ghs_active_venue_slug', slug);
    window.location.reload();
  }
}

const currentSlug = getStoredVenueSlug();
const activePreset = (Array.isArray(VENUE_PRESETS) && (VENUE_PRESETS.find(p => p.slug === currentSlug) || VENUE_PRESETS[0])) || {
  slug: 'playzone',
  name: 'PlayZone',
  shortName: 'PlayZone',
  tagline: 'Next-Gen Esports & VR Lounge',
  accent: '#06b6d4',
  icon: '⚡',
  city: 'Localhost Staging · Testing',
  domain: 'localhost:5175',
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
    email: activePreset.ownerEmail || 'ayanmalaviya111@gmail.com',
    phone: '+91 98765 43210',
    city: activePreset.city,
  },
};

export default clientConfig;
