# 🎮 GameHubSoft™ — Multi-Tenant Platform & Client Suites

**GameHubSoft** is an enterprise multi-tenant booking engine and venue management system designed for gaming lounges, esports centers, racing simulators, and entertainment arenas.

```
d:\GameHubSoft\
├── frontend/          # Platform Super Admin Dashboard (Hosted on Vercel: GameHubSoft.vercel.app)
├── gamezone-website/  # Client & Venue Frontend (GameZone & Gaming World custom websites)
└── backend/           # Standalone Multi-Tenant API Engine (Independent Git Repository)
```

---

## 🏛️ System Architecture

### 1. `frontend/` — Platform Super Admin Dashboard (`GameHubSoft.vercel.app`)
- **Strictly Gated Access**: Only the Super Admin (`ayanmalaviya111@gmail.com`) can log in via Google Auth.
- **Tenant Management**: Provision and configure venues (`gamezone`, `gamingworld`, etc.).
- **Client Admin Assignment**: Super Admin can assign venue owners as admins (e.g. `miteshpujara04@gmail.com` as admin for `gamingworld`).
- **Global Overview**: Real-time overview of all connected venues, global revenue turnover, station inventory, and bookings.
- **Hosting**: Vercel production at `GameHubSoft.vercel.app` (Root Directory: `frontend`).

### 2. `gamezone-website/` — Venue Client & Customer Website
- **Multi-Venue Support**:
  - `gamezone` (`GameZone`, Mumbai · Vercel Production, `gamezoneayan.vercel.app`)
  - `gamingworld` (`Gaming World`, Pune · Localhost Arena, `localhost` / `gamingworld.com`)
- **Dynamic Station Layouts**:
  - 4 customizable view modes: 3D Cyber Cards, Arena Pods, Competitive List, and Floor Plan Bay View.
  - Category filters: PS5 Consoles, PC Master Race, Simulators, VR, Turfs.
  - **[Ask Developer for Custom Layout]** modal allowing venue owners to submit custom floor plan requests directly to lead developer (`ayanmalaviya111@gmail.com`).
- **Client Venue Admin Portal (`/portal` / `/admin`)**:
  - Accessible directly on the venue domain by the assigned client admin (e.g., `miteshpujara04@gmail.com`).
  - Add & edit stations, hardware specs, games, and hourly rates.
  - Manage live slot availability (block slots for maintenance/walk-ins, unblock slots).
  - Front-desk counter booking engine (cash/UPI booking without gateway).
  - Customer point credits and real-time ledger auditing.
- **Customer Experience**:
  - PWA support (installable on mobile and desktop).
  - Customer digital pass with QR code and live timer.
  - Loyalty wallet points system (1 Point = ₹1) with 6-digit Email OTP verification.
  - Direct UPI intent / QR code fallback payment flow.

### 3. `backend/` — Standalone Enterprise API (Separate Git Repo)
- **Tech Stack**: TypeScript, Node.js 20+, Express, Prisma ORM, Neon PostgreSQL / Cloud SQL, Nodemailer, Docker Alpine.
- **Git Repository**: Standalone repository (initialized on `main`).
- **Multi-Tenancy**: Data isolation by `tenantId`, `X-Tenant-Slug`, and domain header matching.
- **Concurrency Protection**: 5-minute atomic slot hold lock in `bookingService.ts` preventing double-booking.
- **Automated Reaper Service**: 60-second cron task releasing expired holds back to public pool.
- **Live SSE Stream**: `GET /v1/stations/live` Server-Sent Events broadcasting occupancy in real-time.
- **Deployment**: Google Cloud Run (`deploy.sh` / `deploy.ps1`) or Docker container on any cloud host.

---

## 🚀 Quick Run Guide

### Running Super Admin Frontend (`GameHubSoft.vercel.app`)
```bash
cd d:\GameHubSoft\frontend
npm run dev
# Live at http://localhost:5173
```

### Running Client Website (`gamezone-website`)
```bash
cd d:\GameHubSoft\gamezone-website
npm run dev
# Live at http://localhost:5173
```

### Running the Standalone Backend API
```bash
cd d:\GameHubSoft\backend
npm run dev
# Live at http://localhost:8080
# Swagger API docs at http://localhost:8080/docs
```

---

## 🚢 Git & Deployment Setup

### 1. Linking Frontend Repositories (GitHub)
In `d:\GameHubSoft`:
```bash
cd d:\GameHubSoft
git remote add origin https://github.com/AyanMalaviya/gamezone.git
git push -u origin main
```

**Deploying to Vercel**:
- **Project 1 (Super Admin Dashboard)**:
  - Repository: `AyanMalaviya/gamezone`
  - Root Directory: `frontend`
  - Output Directory: `dist`
  - Domain: `GameHubSoft.vercel.app`
- **Project 2 (GameZone Client Website)**:
  - Repository: `AyanMalaviya/gamezone`
  - Root Directory: `gamezone-website`
  - Output Directory: `dist`
  - Domain: `gamezoneayan.vercel.app`

### 2. Pushing Standalone Backend to Separate GitHub Repo
In `d:\GameHubSoft\backend`:
```bash
cd d:\GameHubSoft\backend
git remote add origin <YOUR_NEW_BACKEND_GITHUB_REPO_URL>
git push -u origin main
```
