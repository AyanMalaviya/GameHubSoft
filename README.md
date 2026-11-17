# 🎮 GameHubSoft™ — Enterprise Multi-Tenant Booking Engine & Wrapper Suite

**GameHubSoft** is an industry-standard, white-label venue reservation and booking suite designed for commercial gaming lounges, esports cafes, racing simulation arenas, snooker/billiards clubs, VR arenas, and sports turfs.

```
d:\GameHubSoft\
├── backend/          # Enterprise Multi-Tenant Engine (PostgreSQL + Prisma + SSE + Cloud Run)
└── frontend/         # White-Label PWA Client Booking Interface (Custom Website Wrapper)
```

---

## 🏛️ Legal & Brand Clearance

- **Brand Designation**: `GameHubSoft` (Short form: `GHS`, Package scope: `@gamehubsoft/*`)
- **Category Scope**: Class 9 (Software) & Class 42 (Software as a Service - SaaS).
- **Legality & Freedom to Operate**: 
  Unlike generic names such as *"GameHub"* or *"GameZone"* (which face widespread trademark conflicts in gaming hardware and software categories), the compound corporate name **GameHubSoft** / **GameHubSoft Systems** is legally distinct, clean, and not occupied by any reservation SaaS provider.

---

## 📂 Architecture Overview

### 1. `backend/` — The Core Template Engine
- **Tech Stack**: TypeScript, Node.js 20+, Express, PostgreSQL, Prisma ORM, Nodemailer, Razorpay SDK, Docker Alpine.
- **Multi-Tenancy**: Complete tenant isolation via `tenantId`, `X-Tenant-Slug`, and hashed `X-API-Key` headers or query parameters.
- **5-Minute Slot Hold Lock**: Concurrency-safe atomic transaction hold lock in `bookingService.ts`. Completely eliminates race conditions and double-booking.
- **Automated Reaper Service**: Background 60-second cron task that automatically releases expired slot holds back to the public pool.
- **Points & Wallet System with Email OTP**:
  - Customer wallet system (1 Point = ₹1).
  - Spending points requires a time-sensitive 6-digit Email OTP sent via `nodemailer`.
  - Admin counter credit for cash/UPI payments received at the desk, tournament prizes, loyalty cashbacks, refunds, and gifts.
- **Real-Time SSE Live Stream**:
  - Native `GET /v1/stations/live` Server-Sent Events stream broadcasts instant occupancy changes to all connected browsers.
- **Financial Reports & Accounting**:
  - `GET /v1/admin/reports/summary`: Gross turnover, Razorpay gateway revenue, cash point top-ups, points redeemed, and booking volumes.
  - `GET /v1/admin/reports/bookings.csv`: One-click export of historical bookings.
  - `GET /v1/admin/reports/points.csv`: One-click export of complete immutable points audit ledger.
- **Zero-Cost Development**:
  - Runs at $0/month on Serverless PostgreSQL (Neon / Supabase free tiers) and scales seamlessly to Google Cloud SQL with a single `.env` change.
- **Deployment Ready**:
  - Production-grade multi-stage Alpine `Dockerfile` and automated Google Cloud Run script (`deploy.sh`).
- **Interactive Documentation**:
  - Interactive OpenAPI / Swagger UI live at `http://localhost:8080/docs`.

---

### 2. `frontend/` — Custom Website Wrapper
- **Tech Stack**: React 19, Vite, Tailwind CSS, Zustand, Lucide Icons, PWA.
- **Dynamic Station Types**:
  - Instant floor-plan filter chips: All Stations, PS5 Consoles, Racing Simulators, VR Arenas, PC Gaming, Snooker & Pool, and Sports Turfs.
- **Hybrid Checkout Modal**:
  - Customers can choose **Points Balance** (verified with 6-digit Email OTP) or **Razorpay / UPI / Card**.
- **Customer Passbook & Loyalty**:
  - Live `[🪙 X PTS]` navbar widget, tier progression (Bronze, Silver, Gold, Diamond), and real-time passbook ledger.
- **Admin Dashboard**:
  - **Stations**: Live floor plan management, station creation, and rate configuration.
  - **Bookings**: Real-time reservation list and slot management.
  - **Users**: User profiles and role assignments.
  - **Points & Wallet**: Counter point assignment, email balance lookup, and audit trail.
  - **Reports & Accounting**: Financial summary cards, turnover metrics, and CSV exports.
- **How to Wrap for a New Client**:
  1. Open `src/config/clientConfig.js`.
  2. Customize `brandName`, `tenantId`, `logoUrl`, and theme colors.
  3. Deploy to Vercel, Netlify, or any static host with one click.

---

## 🚀 Quick Start Guide

### Step 1: Start the Backend
```bash
cd d:\GameHubSoft\backend

# Install dependencies
npm install

# Configure your database in .env, then generate & push schema:
npx prisma generate
npx prisma db push
npm run prisma:seed

# Start development server
npm run dev
```
- API & Swagger Docs live at: `http://localhost:8080/docs`
- Health check: `http://localhost:8080/health`

### Step 2: Start the Frontend Wrapper
```bash
cd d:\GameHubSoft\frontend

# Install dependencies
npm install

# Start Vite dev server
npm run dev
```
- Application live at: `http://localhost:5173`

---

## 🚢 Deploying to Google Cloud Run

To deploy the backend to Google Cloud Run:
```bash
cd d:\GameHubSoft\backend
./deploy.sh
```
This builds the Docker image with Google Cloud Build and deploys to Cloud Run with automatic SSL and autoscaling (scaling down to zero instances when idle to maintain $0 base cost).
