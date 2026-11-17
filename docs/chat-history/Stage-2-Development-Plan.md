# 🚀 GameHubSoft — Stage 2 Development Workflow

Following the completion of Stage 1 (Core Multi-Tenant Architecture, 5-Min Slot Hold Concurrency, Razorpay, Points/Wallet with Email OTP, and Admin Management), **Stage 2** advances GameHubSoft into an enterprise-ready commercial platform.

---

## 📐 Stage 2 Architecture Overview

```mermaid
flowchart TD
    subgraph Sched["1. Background Automation"]
        CRON["Hold-Lock Reaper Service\n(Auto-unlocks expired 5-min holds)"]
    end

    subgraph Comm["2. Customer Communications"]
        SMTP["Production Email Dispatcher\n(Nodemailer + Branded HTML Templates)"]
        OTP_MAIL["OTP Verification Emails"]
        REC_MAIL["Booking Confirmation Receipts"]
        PTS_MAIL["Points Credit Alerts"]
    end

    subgraph CustUI["3. Customer Experience (Frontend)"]
        PASS["Customer Wallet Passbook UI\n(Live Balance, Points Ledger, Loyalty Tier)"]
        SSE_SUB["Real-Time Live Stream\n(Instant station status without polling)"]
    end

    subgraph AdminExt["4. Admin & Business Operations"]
        TYPES["Custom Station Types Engine\n(PS5, Racing Sim, VR, Turf, Snooker)"]
        REPORTS["Revenue & Accounting Reports\n(Cash vs Points vs Razorpay + CSV Export)"]
    end

    CRON --> DB[("PostgreSQL")]
    SMTP --> OTP_MAIL & REC_MAIL & PTS_MAIL
    CustUI --> DB
    AdminExt --> DB
```

---

## 📌 Milestone Breakdown for Stage 2

### 📌 Milestone 7: Automated Slot-Hold Reaper Service
> **Goal**: Ensure stations are automatically returned to the available pool when checkout is abandoned without requiring manual refreshes.
- [ ] **Task 7.1: Expired Hold Sweeper (`src/services/reaperService.ts`)**
  - Database query finding all bookings where `status = 'HELD' AND holdExpiresAt < NOW()`.
  - Batch updates status to `EXPIRED`.
- [ ] **Task 7.2: In-Process Recurring Scheduler**
  - Runs every 60 seconds inside `server.ts` with minimal memory footprint.
- [ ] **Task 7.3: External Webhook / Cloud Scheduler Trigger (`POST /v1/system/reap-holds`)**
  - Secure endpoint protected by `MASTER_ADMIN_KEY` for GCP Cloud Scheduler triggers.
- **Verification Criterion**: Create a test booking held in the past; trigger reaper; verify station status immediately flips back to `available`.

---

### 📌 Milestone 8: Production Email Dispatcher (HTML Templates)
> **Goal**: Deliver branded, professional email notifications for OTP codes, booking confirmations, and points top-ups.
- [ ] **Task 8.1: Nodemailer Transporter (`src/services/emailService.ts`)**
  - Supports standard SMTP (Gmail, SendGrid, Amazon SES, Brevo, Resend).
  - Graceful fallback: If SMTP credentials are not configured in `.env`, cleanly logs formatted preview cards to the console (zero crashes in dev).
- [ ] **Task 8.2: Branded HTML Email Templates**
  - **OTP Template**: Bold 6-digit code box, 10-minute expiry notice, security alert.
  - **Booking Receipt Template**: Station name, slot time, amount paid, payment method (Points vs Razorpay), and booking ID.
  - **Points Credited Notification**: Notification when admin credits points (cash received, tournament win, loyalty).
- **Verification Criterion**: Requesting an OTP dispatches an HTML email (or preview in dev) without errors.

---

### 📌 Milestone 9: Customer Wallet Passbook & Profile UI (Frontend)
> **Goal**: Give customers visibility into their points balance, loyalty tier, and transaction ledger.
- [ ] **Task 9.1: Wallet Passbook Modal / Route (`src/components/WalletPassbook.jsx`)**
  - Interactive card showing:
    - Current balance: e.g. `750 PTS (₹750)`
    - Loyalty tier badge (Bronze, Silver, Gold based on total playtime)
    - Quick action button: "Book a Station with Points"
- [ ] **Task 9.2: Customer Point Transaction History**
  - Chronological list of credits (+PTS) and debits (-PTS) with reason descriptions.
- [ ] **Task 9.3: Navbar Wallet Widget**
  - Live points pill in `Navbar.jsx` showing user's current points next to their profile avatar.
- **Verification Criterion**: Logged-in customer can open their passbook and view their complete point history.

---

### 📌 Milestone 10: Dynamic Station Types & Custom Pricing per Tenant
> **Goal**: Allow clients to run any gaming/venue business (VR, Racing, PS5, Turf, PC, Snooker) with custom hourly rates without editing code.
- [ ] **Task 10.1: Station Types Schema & API (`src/routes/stations.ts`)**
  - Support creation of custom station types (`ps5`, `racing_sim`, `vr_arena`, `snooker_table`, `pc_rig`, `box_cricket`).
  - Dynamic hourly pricing and metadata tags.
- [ ] **Task 10.2: Frontend Dynamic Filter Bar**
  - Filter stations by type (`All`, `PS5`, `Racing`, `VR`, etc.) with icon tags.
- **Verification Criterion**: Adding a "VR Arena" station in admin displays with its custom rate on the frontend.

---

### 📌 Milestone 11: Real-Time SSE (Server-Sent Events) Live Stream
> **Goal**: Replace 5-second polling with zero-latency push updates.
- [ ] **Task 11.1: SSE Stream Endpoint (`GET /v1/stations/live-stream`)**
  - Persistent HTTP connection streaming station occupancy changes the instant a booking is confirmed.
- [ ] **Task 11.2: Frontend EventSource Subscriber**
  - Instantly updates Station Circles when another user reserves or an admin updates status.
- **Verification Criterion**: Reserving a station in one browser window updates the circle in another browser window within 200ms.

---

### 📌 Milestone 12: Admin Daily Accounting & Revenue Reports
> **Goal**: Provide owners with financial breakdowns and CSV exports for daily reconciliation.
- [ ] **Task 12.1: Revenue Analytics Service (`src/services/reportService.ts`)**
  - Daily & monthly totals:
    - Cash / Direct counter payments
    - Razorpay online gateway revenue
    - Points redeemed for bookings
    - Station occupancy rate & peak hours
- [ ] **Task 12.2: CSV Export Endpoint & Admin UI**
  - One-click "Export to CSV" button in the Admin Dashboard for bookings and point ledgers.
- **Verification Criterion**: Admin clicks "Download Report" $\rightarrow$ generates a clean CSV with today's booking & payment breakdown.

---

## 📊 Stage 2 Progress Tracker

| Milestone | Scope | Status |
| :--- | :--- | :--- |
| **Milestone 7** | Automated Slot-Hold Reaper Service (Auto-Unlock) | ✅ Completed & Verified |
| **Milestone 8** | Production Email Dispatcher & HTML Templates | ✅ Completed & Verified |
| **Milestone 9** | Customer Wallet Passbook & Navbar Widget (Frontend) | ✅ Completed & Verified |
| **Milestone 10** | Dynamic Station Types & Custom Pricing per Tenant | ⏳ Ready to Start |
| **Milestone 11** | Real-Time SSE (Server-Sent Events) Live Stream | ⏳ Pending |
| **Milestone 12** | Admin Daily Accounting & Revenue Reports (CSV) | ⏳ Pending |
