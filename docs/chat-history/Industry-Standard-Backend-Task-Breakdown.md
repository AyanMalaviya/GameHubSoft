# 📋 Enterprise Multi-Tenant Booking Engine — Detailed Task Breakdown

This roadmap breaks down the transition to the **Enterprise TypeScript + PostgreSQL (Prisma) + Razorpay** architecture into **6 self-contained milestones**. 

Each milestone is atomic and verified before moving to the next. If token limits or quota interruptions occur at any point, execution can resume immediately at the exact checkpoint.

---

## 🏗️ Architecture Blueprint

```mermaid
flowchart TD
    subgraph ClientLayer["1. Client Frontends (Any Website)"]
        GZ["GameZone Web App"]
        C2["Client 2 Web App"]
        SDK["Embedded JS Widget / API Client"]
    end

    subgraph APILayer["2. API Gateway & Core Service (Cloud Run / Node.js)"]
        MW["Auth & Tenant Middleware\n(X-API-Key / Tenant Isolation)"]
        SWAG["Swagger / OpenAPI (/docs)"]
        LOCK["5-Min Slot Hold Engine\n(Anti-Double-Booking)"]
        RZP["Razorpay Webhook Handler\n(HMAC Signature Verification)"]
    end

    subgraph DBLayer["3. Data & Persistence (PostgreSQL + Prisma)"]
        TENANTS[("Tenants Table")]
        STATIONS[("Stations Table")]
        BOOKINGS[("Bookings Table (State Machine)")]
        AUDIT[("Payment Ledger Table")]
    end

    ClientLayer -->|"REST API + X-API-Key"| MW
    MW --> LOCK
    LOCK --> BOOKINGS
    MW --> STATIONS
    RZP -->|"order.paid webhook"| AUDIT
    AUDIT --> BOOKINGS
```

---

## 📌 Milestone 1: Project Scaffolding & TypeScript Tooling
> **Goal**: Establish the compiled TypeScript environment, dependency tree, and Docker configuration in `d:\AccentureProjects\booking-backend\`.

- [ ] **Task 1.1: Package Definition (`package.json`)**
  - Modern ESM (`"type": "module"`), Node 20 LTS.
  - Dependencies: `fastify` (or `express`), `@prisma/client`, `zod`, `dotenv`, `cors`, `helmet`, `razorpay`, `@fastify/swagger`, `@fastify/swagger-ui`.
  - Dev Dependencies: `typescript`, `tsx`, `prisma`, `@types/node`.
  - Scripts: `build`, `start`, `dev` (with auto-reload via `tsx watch`), `db:migrate`, `db:seed`.
- [ ] **Task 1.2: TypeScript Configuration (`tsconfig.json`)**
  - Strict type checking (`strict: true`), ES2022 target, NodeNext module resolution.
- [ ] **Task 1.3: Environment Schema & Example (`.env.example`)**
  - `PORT=8080`, `DATABASE_URL`, `DIRECT_URL` (for migrations), `NODE_ENV`, `DEFAULT_TENANT_ID`.
- [ ] **Task 1.4: Containerization (`Dockerfile` & `.dockerignore`)**
  - Multi-stage Alpine container: Stage 1 builds TypeScript to `dist/`, Stage 2 runs production bundle.
- **Verification Criterion**: `npm run build` generates clean output; `node dist/index.js` boots with 0 errors.

---

## 📌 Milestone 2: Prisma ORM & PostgreSQL Relational Schema
> **Goal**: Replace unstructured document stores with an ACID-compliant relational schema supporting strict multi-tenancy.

- [ ] **Task 2.1: Prisma Schema Definition (`prisma/schema.prisma`)**
  - **`Tenant`**: `id`, `slug` (unique), `name`, `apiKeyHash`, `allowedOrigins` (String[]), `razorpayKeyId`, `razorpaySecretEncrypted`, `razorpayWebhookSecret`, `pricingConfig` (JSON), `createdAt`.
  - **`Station`**: `id`, `tenantId`, `name`, `type` (PS5, Racing, etc.), `hourlyRate`, `isActive`, `maxConcurrent`, `metadata` (JSON).
  - **`Booking`**: `id`, `tenantId`, `stationId`, `userId`, `customerName`, `customerPhone`, `startTime` (DateTime), `endTime` (DateTime), `status` (Enum: `HELD`, `CONFIRMED`, `CANCELLED`, `EXPIRED`), `holdExpiresAt` (DateTime), `totalAmount`, `razorpayOrderId`, `razorpayPaymentId`, `createdAt`.
  - **`PaymentAudit`**: `id`, `tenantId`, `bookingId`, `orderId`, `paymentId`, `signature`, `status`, `rawPayload` (JSON), `createdAt`.
  - **Indexes**: Composite index on `(tenantId, stationId, startTime, endTime)` for fast availability lookups.
- [ ] **Task 2.2: Prisma Client Singleton (`src/db/prisma.ts`)**
  - Connection pooling with automatic reconnection handling.
- [ ] **Task 2.3: Tenant Data Seeder (`prisma/seed.ts`)**
  - Generates initial `gamezone` tenant record with default API key and 14 stations.
- **Verification Criterion**: `npx prisma validate` passes; seed script populates test records.

---

## 📌 Milestone 3: Security, API Key Authentication & Tenant Isolation
> **Goal**: Ensure zero cross-tenant data contamination via cryptographic API keys.

- [ ] **Task 3.1: API Key Generator & Validator (`src/utils/apiKey.ts`)**
  - Generates cryptographically secure API keys (e.g., `gz_live_8fbc...`).
  - Stores SHA-256 hash in database; verifies incoming `X-API-Key` headers in constant time.
- [ ] **Task 3.2: Multi-Tenant Middleware (`src/middleware/tenant.ts`)**
  - Extracts `X-API-Key` (for server-to-server calls) or `X-Tenant-Slug` (for client website requests).
  - Validates requested origin against `tenant.allowedOrigins`.
  - Attaches `req.tenant` to request lifecycle.
- [ ] **Task 3.3: Tenant-Scoped Query Extension**
  - Prisma client extension that automatically scopes all queries by `tenantId`, preventing query leaks.
- [ ] **Task 3.4: Unified Error & Response System (`src/utils/response.ts`)**
  - JSend-compliant standard responses (`{ success: true, data: ... }` / `{ success: false, error: ... }`).
- **Verification Criterion**: Requests without a valid key receive `401 Unauthorized`; queries for Tenant A cannot return records belonging to Tenant B.

---

## 📌 Milestone 4: Concurrency Engine & 5-Minute Slot Hold Lock
> **Goal**: Prevent double-booking race conditions when multiple users attempt to reserve the same slot.

- [ ] **Task 4.1: Slot Calculation & Overlap Logic (`src/services/slotService.ts`)**
  - Generates discrete booking intervals for a station on a given date.
  - Determines availability: A slot is blocked if any booking has `status = 'CONFIRMED'` OR `(status = 'HELD' AND holdExpiresAt > NOW())`.
- [ ] **Task 4.2: Atomic Slot Reservation (`src/services/bookingService.ts`)**
  - Transactional lock: In a single database transaction, checks for existing overlaps; if clear, creates a booking with status `HELD` and `holdExpiresAt = NOW() + 5 minutes`.
- [ ] **Task 4.3: Hold Expiry Cleaner (`src/services/cleanupService.ts`)**
  - Automatic query filter and periodic cleanup task that marks abandoned holds as `EXPIRED`, returning stations to the available pool.
- **Verification Criterion**: Simulated parallel booking requests for the same slot result in exactly one successful `HELD` reservation; the second receives `409 Conflict`.

---

## 📌 Milestone 5: Production Razorpay Integration & Webhook Ledger
> **Goal**: Enable secure, idempotent payment handling that functions even if user browsers disconnect.

- [ ] **Task 5.1: Razorpay Order Creation (`src/services/paymentService.ts`)**
  - Invokes Razorpay Orders API using the tenant's individual credentials.
  - Links the generated `razorpay_order_id` to the `HELD` booking record.
- [ ] **Task 5.2: Asynchronous Webhook Endpoint (`src/routes/webhooks.ts`)**
  - Captures raw request payload.
  - Validates HMAC SHA-256 signature against the tenant's `razorpayWebhookSecret`.
  - Listens for `order.paid` and `payment.captured` events.
  - Idempotently transitions booking from `HELD` $\rightarrow$ `CONFIRMED`.
  - Writes audit record to `PaymentAudit` ledger.
- [ ] **Task 5.3: Synchronous Verification Fallback (`POST /v1/payments/verify`)**
  - Provides instant confirmation for the frontend redirect while the webhook ensures finality.
- **Verification Criterion**: Passing valid mock webhook signatures confirms the booking; invalid signatures are rejected with `400 Bad Request`.

---

## 📌 Milestone 6: OpenAPI / Swagger Documentation & Client Website SDK
> **Goal**: Allow third-party clients to view interactive API documentation and embed the booking engine.

- [ ] **Task 6.1: Swagger / OpenAPI UI (`/docs`)**
  - Interactive API playground showing all endpoints, headers (`X-API-Key`), request schemas, and responses.
- [ ] **Task 6.2: Complete Route Endpoints**
  - `GET /health`
  - `GET /v1/stations` (Station list + live slot availability)
  - `POST /v1/bookings/hold` (Reserve slot & generate Razorpay order)
  - `GET /v1/bookings/my-bookings` (User history)
  - `GET /v1/admin/bookings` (Admin dashboard view)
  - `PATCH /v1/admin/stations/:id` (Admin station status toggle)
- [ ] **Task 6.3: Client Integration Snippet (`src/sdk/client-embed.js`)**
  - A lightweight 2KB wrapper that any external client website can embed to talk to this backend.
- [ ] **Task 6.4: Frontend Sync (`gamezone/src/lib/api.js`)**
  - Connect the existing React/Vite app to the new endpoints.
- **Verification Criterion**: Navigating to `http://localhost:8080/docs` displays the full interactive API documentation.

---

## 📊 Progress Tracker

| Milestone | Scope | Status |
| :--- | :--- | :--- |
| **Milestone 1** | TypeScript Scaffolding, Tooling, Docker | ✅ Completed & Verified |
| **Milestone 2** | Prisma ORM & PostgreSQL Relational Schema | ✅ Completed & Verified |
| **Milestone 3** | Security, API Key Auth & Multi-Tenant Isolation | ✅ Completed & Verified |
| **Milestone 4** | Concurrency Engine & 5-Min Slot Hold Lock | ✅ Completed & Verified |
| **Milestone 5** | Razorpay Order Creation & Webhook Ledger | ✅ Completed & Verified |
| **Milestone 6** | Swagger /docs & Client Embed SDK | ✅ Completed & Verified |
