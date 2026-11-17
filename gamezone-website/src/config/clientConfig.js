/**
 * clientConfig.js — GameZone Venue Configuration
 */

export const VENUE_PRESETS = [
  {
    slug: 'gamezone',
    name: 'GameZone',
    shortName: 'GameZone',
    tagline: 'Elite Esports & Console Gaming Lounge',
    accent: '#7c3aed',
    icon: '🎮',
    city: 'Mumbai · Vercel Production',
    domain: 'gamezoneayan.vercel.app',
    ownerEmail: 'ayanmalaviya111@gmail.com',
  },
];

export function getStoredVenueSlug() {
  if (typeof window !== 'undefined') {
    // 1. Check URL query param (?venue=... or ?tenant=...)
    const urlParams = new URLSearchParams(window.location.search);
    const param = urlParams.get('venue') || urlParams.get('tenant');
    if (param) {
      const slug = param.toLowerCase().trim();
      localStorage.setItem('ghs_active_venue_slug', slug);
      return slug;
    }

    // 2. Default localStorage
    const saved = localStorage.getItem('ghs_active_venue_slug');
    if (saved) return saved;
  }

  return import.meta.env.VITE_TENANT_ID ?? 'gamezone';
}

export function switchVenue(slug) {
  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.setItem('ghs_active_venue_slug', slug);
    window.location.reload();
  }
}

const currentSlug = getStoredVenueSlug();
const activePreset = (Array.isArray(VENUE_PRESETS) && (VENUE_PRESETS.find(p => p.slug === currentSlug) || VENUE_PRESETS[0])) || {
  slug: 'gamezone',
  name: 'GameZone',
  shortName: 'GameZone',
  tagline: 'Elite Esports & Console Gaming Lounge',
  accent: '#7c3aed',
  icon: '🎮',
  city: 'Mumbai · Vercel Production',
  domain: 'gamezoneayan.vercel.app',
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
