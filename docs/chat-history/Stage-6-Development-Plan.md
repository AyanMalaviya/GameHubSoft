# 🚀 GameHubSoft™ — Stage 6 Development Plan

Stage 6 delivers **Operational Excellence, Digital QR Passes, Automated Refunds, and Multi-Venue Seeding**.

---

## 🎯 Stage 6 Milestones

### 📌 Milestone 18: Booking Check-In, Instant Cancellation & Points Refund Engine
> **Goal**: Enable complete booking lifecycle control: front-desk check-in, customer/admin cancellation, and automated wallet point refunds.
- [x] **Task 18.1: Service Layer Methods (`bookingService.ts`)**
  - `checkInBooking(bookingId, tenantId)`: Transition `CONFIRMED` $\rightarrow$ `COMPLETED`, broadcast SSE `stations_changed`.
  - `cancelAndRefundBooking(bookingId, tenantId, reason)`: Transition to `CANCELLED`, automatically credit points (+PTS) to customer wallet if paid via Points, record audit ledger entry (`REFUND`), broadcast SSE.
- [x] **Task 18.2: REST Endpoints (`routes/bookings.ts`)**
  - `POST /v1/bookings/:id/check-in`
  - `POST /v1/bookings/:id/cancel`
  - `GET /v1/bookings/:id/pass`
- [x] **Task 18.3: OpenAPI Swagger Updates**
  - Document check-in, cancellation, and pass routes in `swagger.ts`.

---

### 📌 Milestone 19: Digital Pass & Scannable QR Code Modal
> **Goal**: Provide customers with an authentic digital entry ticket featuring venue branding and a scannable QR verification code.
- [x] **Task 19.1: Digital Ticket Modal (`DigitalPassModal.jsx`)**
  - Visual pass displaying:
    - Venue Brand & Icon (e.g. 🏁 Apex Racing / 🎮 GameZone)
    - Station Name & Type
    - Date & Reserved Slot Window
    - Customer Name & Email
    - Payment Method Badge (`🪙 Points Paid` or `💳 Razorpay UPI`)
    - Scannable QR Code payload (`GHS:tenantSlug:bookingId:checkInCode`)
    - Short 6-character check-in code (e.g., `GHS-8A4F`)
  - Integrated into `UpiPaymentModal.jsx` and `BookingRow` in `AdminDashboard.jsx`.

---

### 📌 Milestone 20: Admin Check-In Desk & Refund Controls
> **Goal**: Equip venue front-desk staff to verify bookings, complete check-ins, or process refunds on the fly.
- [x] **Task 20.1: Booking Operations Table in Admin Dashboard (`AdminDashboard.jsx`)**
  - Real-time search filter (filter by name, phone, email, or short booking code).
  - Status indicators (`CONFIRMED`, `COMPLETED`, `CANCELLED`, `PENDING`).
  - Action button: **"Pass"** (opens digital scannable QR pass).
  - Action button: **"Check In"** (marks customer arrived and checked in).
  - Action button: **"Cancel"** (cancels booking and automatically refunds points).

---

### 📌 Milestone 21: Multi-Venue Realistic Seeding (`seed.ts`)
> **Goal**: Populate all 4 demo venues with distinct, authentic stations, realistic pricing, and games.
- [x] **Task 21.1: Multi-Venue Seed Script (`prisma/seed.ts`)**
  - `gamezone`: 14 Stations (PS5 Consoles + Racing Rig, ₹100-₹150/hr).
  - `apex-racing`: 6 Motion Simulators (Fanatec & Simucube Rigs, ₹200-₹350/hr).
  - `velocity-vr`: 4 VR Arenas (Cyberpunk Pod, Zombie Free-Roam, ₹250/hr).
  - `city-turf`: 3 Box Cricket & Football Turfs (7v7 Turf Arena, ₹800-₹1200/hr).

---

## 📊 Summary of Stage 6 Execution

| Milestone | Scope | Build Status |
| :--- | :--- | :--- |
| **Milestone 18** | Check-in, Cancellation & Auto-Refund Engine (`bookingService.ts`) | ✅ Verified |
| **Milestone 19** | Digital Pass & Scannable QR Code (`DigitalPassModal.jsx`) | ✅ Verified |
| **Milestone 20** | Admin Check-in Desk & Cancel/Refund Actions (`AdminDashboard.jsx`) | ✅ Verified |
| **Milestone 21** | 4-Venue Realistic Seeder (`seed.ts`) | ✅ Verified |
