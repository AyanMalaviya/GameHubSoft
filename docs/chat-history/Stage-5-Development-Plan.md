# 🚀 GameHubSoft™ — Stage 5 Development Plan

Following the completion of Stage 4 (Real-Time SSE Live Stream, Dynamic Station Types, and Financial Accounting with CSV Export), **Stage 5** delivers the **Enterprise Commercialization & Client Demonstration Suite**.

---

## 🎯 Stage 5 Milestones

### 📌 Milestone 13: Multi-Tenant Provisioning & Management API
> **Goal**: Enable full lifecycle management of client venues (create, list, update, rotate API keys, and deactivate).
- [x] **Task 13.1: Complete Tenant REST API (`src/routes/tenants.ts`)**
  - `GET /v1/tenants`: List all registered client venues with station counts, active status, and creation dates.
  - `PATCH /v1/tenants/:slug`: Update tenant metadata (name, allowedOrigins, pricingConfig, razorpay credentials).
  - `POST /v1/tenants/:slug/rotate-key`: Generate a new API key, hash it in DB, invalidate cache, and return plaintext key once.
  - `DELETE /v1/tenants/:slug`: Soft-deactivate a tenant account.
- [x] **Task 13.2: OpenAPI Swagger Update**
  - Document all `/v1/tenants` endpoints in `swagger.ts`.

---

### 📌 Milestone 14: Master Admin Venues & Client Onboarding UI
> **Goal**: Provide the venue owner / SaaS admin with an intuitive UI to provision new client websites in under 30 seconds.
- [x] **Task 14.1: Venues / Clients Tab in Admin Dashboard**
  - Add **Venues (Multi-Tenant)** tab (`<Building2 />`) in `AdminDashboard.jsx`.
  - Display all tenants with active status pills and station counts.
  - "Onboard New Client" modal form: Tenant Name, Slug, Allowed Domains, Hourly Rate.
  - One-click copy for the newly generated API Key.

---

### 📌 Milestone 15: Instant Client Persona Switcher (For Client Demos)
> **Goal**: Allow the user to demonstrate multi-tenancy live to prospective clients and investors in 10 seconds.
- [x] **Task 15.1: Dynamic Client Profile Switching**
  - Preset demonstration venues:
    1. **GameZone Esports Lounge** (Default - PC & PS5)
    2. **Apex Racing Simulators** (Motorsport Racing Simulators)
    3. **Velocity VR Arena** (Virtual Reality & Laser Tag)
    4. **City Turf Sports Arena** (Box Cricket & Football Turf)
  - Seamlessly updates `clientConfig` and active `X-Tenant-Slug` on the fly.
  - Quick-switch dropdown in `Navbar.jsx` with venue icons and cities.

---

### 📌 Milestone 16: Standalone White-Label Embed Demo (`embed-demo.html`)
> **Goal**: Prove to clients that GameHubSoft can be embedded into any external website (WordPress, Squarespace, Wix, custom HTML).
- [x] **Task 16.1: Standalone Demo Webpage**
  - Created `frontend/public/embed-demo.html` with sample external gaming cafe landing page.
  - Embeds `client-embed.js` to render the booking button and modal with zero dependencies.

---

### 📌 Milestone 17: Comprehensive E2E Automated Verification Suite
> **Goal**: A zero-dependency TypeScript automated test suite that validates all core business flows end-to-end.
- [x] **Task 17.1: E2E Test Suite (`backend/src/scripts/verify-all.ts`)**
  - Database connectivity & health check.
  - Multi-tenant isolation verification.
  - Station listing & availability check.
  - 5-Minute atomic slot hold lock & 409 double-booking rejection.
  - 6-Digit Email OTP generation & verification for Points redemption.
  - Admin counter point assignment & audit ledger.
  - Financial summary & CSV generation.
  - 60-Second reaper hold release.
  - Added `npm run test:e2e` script to `package.json`.

---

## 📊 Summary of Stage 5 Execution

| Milestone | Scope | Build Status |
| :--- | :--- | :--- |
| **Milestone 13** | Multi-Tenant Lifecycle API (`tenants.ts` & `swagger.ts`) | ✅ Verified |
| **Milestone 14** | Master Admin Client Onboarding UI (`AdminDashboard.jsx`) | ✅ Verified |
| **Milestone 15** | Dynamic Client Persona Switcher (`Navbar.jsx` & `clientConfig.js`) | ✅ Verified |
| **Milestone 16** | Standalone External Embed Demo (`embed-demo.html`) | ✅ Verified |
| **Milestone 17** | Programmatic E2E Verification Suite (`verify-all.ts`) | ✅ Verified |
