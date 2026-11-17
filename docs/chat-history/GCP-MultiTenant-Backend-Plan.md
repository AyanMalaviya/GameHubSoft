# 🏗️ GCP Multi-Tenant Booking Backend — Architecture & Build Plan

> **Context**: Your current `gamezone` frontend is a React/Vite PWA using Firebase directly from the client. This plan replaces the direct Firebase calls with a proper **REST API backend** hosted on GCP, designed to serve **multiple clients (tenants)** without data mixing.

---

## 📐 Architecture Overview

```mermaid
flowchart TD
    subgraph Clients["Client Frontends (any website)"]
        GZ["GameZone Site\n(existing React)"]
        C2["Client 2 Site\n(copy-paste frontend)"]
        C3["Client 3 Site\n(custom frontend)"]
    end

    subgraph GCP["GCP Backend (shared infra)"]
        GCR["Cloud Run\nNode.js REST API\n(multi-tenant)"]
        FS["Firestore\n/tenants/{tenantId}/..."]
        SEC["Secret Manager\n(Razorpay keys per tenant)"]
        AUTH["Firebase Auth\n(shared, tenant-scoped)"]
        PUB["Pub/Sub\n(async events)"]
        LOG["Cloud Logging"]
    end

    subgraph RZP["Razorpay"]
        RZP_API["Razorpay API\n(per-tenant key pair)"]
    end

    GZ -->|"Firebase ID Token + X-Tenant-ID header"| GCR
    C2 -->|"Firebase ID Token + X-Tenant-ID header"| GCR
    C3 -->|"Firebase ID Token + X-Tenant-ID header"| GCR

    GCR --> FS
    GCR --> SEC
    GCR --> AUTH
    GCR --> PUB
    GCR --> RZP_API
    PUB --> LOG
```

---

## 🔐 Multi-Tenancy Strategy (Recommended: Shared Backend + Tenant-Scoped Data)

### Why this approach?
- One backend codebase, one deployment
- Zero data mixing (Firestore path + security rules enforce isolation)
- Each client gets their own **API key + Razorpay credentials**
- Easy to add/remove clients without redeployment
- Client-specific overrides possible via tenant config document

### How data isolation works

```
Firestore Root
└── tenants/
    ├── gamezone/           ← tenantId = "gamezone"
    │   ├── config          ← business settings, Razorpay key refs, pricing
    │   ├── stations/       ← PS5 stations, racing chairs, etc.
    │   ├── bookings/       ← bookings (uid scoped inside)
    │   └── users/          ← user profiles
    ├── client2/            ← tenantId = "client2"
    │   ├── config
    │   ├── stations/
    │   ├── bookings/
    │   └── users/
    └── ...
```

Every API call carries `X-Tenant-ID` header → backend enforces that queries **only touch that tenant's subtree**.

---

## 📁 Repository / Folder Structure

```
AccentureProjects/
├── gamezone/                    ← EXISTING frontend (stays as-is)
│   └── src/lib/api.js           ← REPLACE firebase calls → REST calls
│
└── booking-backend/             ← NEW standalone backend (copy-paste portable)
    ├── src/
    │   ├── config/
    │   │   └── firebase-admin.js       ← Admin SDK init
    │   ├── middleware/
    │   │   ├── auth.js                 ← Firebase token verification
    │   │   ├── tenant.js               ← Tenant-ID extraction & validation
    │   │   └── rateLimiter.js          ← Per-tenant rate limiting
    │   ├── routes/
    │   │   ├── tenants.js              ← Admin: manage tenant config
    │   │   ├── stations.js             ← GET/PATCH stations
    │   │   ├── bookings.js             ← CRUD bookings
    │   │   ├── payments.js             ← Razorpay order create + verify
    │   │   └── users.js                ← User profile management
    │   ├── services/
    │   │   ├── tenantService.js        ← Tenant config cache + lookup
    │   │   ├── bookingService.js       ← Booking business logic
    │   │   ├── paymentService.js       ← Razorpay integration
    │   │   └── stationService.js       ← Station availability logic
    │   ├── utils/
    │   │   ├── errors.js               ← Standardized error classes
    │   │   └── validators.js           ← Joi/Zod request validation
    │   └── app.js                      ← Express app entry
    ├── Dockerfile
    ├── .env.example
    ├── package.json
    └── deploy.sh                       ← One-command GCP deploy
```

---

## 🛣️ REST API Endpoints

### Auth middleware on all routes: `Authorization: Bearer <Firebase ID Token>`
### Tenant header on all routes: `X-Tenant-ID: gamezone`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check (no auth) |
| `GET` | `/v1/stations` | List all stations for tenant |
| `GET` | `/v1/stations/:id` | Single station + live slot availability |
| `PATCH` | `/v1/stations/:id` | Update station (admin only) |
| `GET` | `/v1/bookings` | My bookings (user-scoped) |
| `GET` | `/v1/bookings/all` | All bookings (admin only) |
| `POST` | `/v1/bookings` | Create a confirmed booking |
| `PATCH` | `/v1/bookings/:id` | Update booking (admin only) |
| `DELETE` | `/v1/bookings/:id` | Cancel/delete booking |
| `POST` | `/v1/payments/create-order` | Create Razorpay order |
| `POST` | `/v1/payments/verify` | Verify Razorpay signature + confirm booking |
| `GET` | `/v1/payments/history` | Payment history for user |
| `GET` | `/v1/users/me` | Get own profile |
| `PUT` | `/v1/users/me` | Update profile |
| **Admin** | | |
| `GET` | `/v1/admin/tenants` | List tenants (super-admin) |
| `POST` | `/v1/admin/tenants` | Create new tenant |
| `PATCH` | `/v1/admin/tenants/:id` | Update tenant config |

---

## 💳 Razorpay Integration Flow

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant BE as Backend (Cloud Run)
    participant RZP as Razorpay
    participant FS as Firestore

    FE->>BE: POST /v1/payments/create-order {stationId, slot, hours}
    BE->>FS: Validate slot availability (tenant-scoped)
    BE->>FS: Create pending booking doc
    BE->>RZP: Create order (tenant Razorpay key from Secret Manager)
    RZP-->>BE: { orderId, amount, currency }
    BE-->>FE: { orderId, keyId, amount, bookingId }

    FE->>RZP: Razorpay checkout (browser-side, uses keyId)
    RZP-->>FE: Payment success { razorpay_payment_id, razorpay_signature }

    FE->>BE: POST /v1/payments/verify { paymentId, orderId, signature, bookingId }
    BE->>BE: HMAC signature verification
    BE->>FS: Update booking status = "confirmed"
    BE-->>FE: { success: true, booking }
```

---

## 🔒 Security Design

| Concern | Solution |
|---------|----------|
| **Data isolation** | Firestore path `/tenants/{tenantId}/` + server-side tenant injection |
| **Auth** | Firebase ID Token verified server-side (not client-side Firestore rules) |
| **Razorpay keys** | Stored in GCP Secret Manager, fetched at runtime per tenant |
| **Admin vs User** | Custom claims on Firebase token (`role: "admin"`, `tenantId: "gamezone"`) |
| **Rate limiting** | express-rate-limit per tenant per IP |
| **Webhook security** | Razorpay webhook signature verification |
| **CORS** | Per-tenant allowed origins list in tenant config |

---

## ☁️ GCP Services Used

| Service | Purpose | Cost tier |
|---------|---------|-----------|
| **Cloud Run** | Host the Node.js REST API (scales to zero) | Free tier generous |
| **Firestore** | Multi-tenant data store | Free tier generous |
| **Firebase Auth** | User authentication (shared) | Free |
| **Secret Manager** | Razorpay API keys per tenant | ~$0.06/secret/month |
| **Cloud Build** | CI/CD pipeline | Free tier |
| **Artifact Registry** | Docker image storage | Small cost |
| **Cloud Logging** | Structured logs | Free tier |

---

## 🗂️ Step-by-Step Build Plan

### Phase 1 — Backend Scaffolding
- [ ] 1.1 Create `booking-backend/` folder with Express + Node.js setup
- [ ] 1.2 Firebase Admin SDK initialization
- [ ] 1.3 Tenant middleware (extract + validate `X-Tenant-ID`)
- [ ] 1.4 Auth middleware (verify Firebase ID token)
- [ ] 1.5 Standardized error handler + response format
- [ ] 1.6 Health check route

### Phase 2 — Tenant Management
- [ ] 2.1 Tenant config schema in Firestore
- [ ] 2.2 Seed initial `gamezone` tenant config
- [ ] 2.3 Tenant config caching (in-memory, 5min TTL)
- [ ] 2.4 Admin routes for tenant CRUD

### Phase 3 — Stations API
- [ ] 3.1 `GET /v1/stations` (tenant-scoped, with computed availability)
- [ ] 3.2 `GET /v1/stations/:id` (with current slot availability)
- [ ] 3.3 `PATCH /v1/stations/:id` (admin only)
- [ ] 3.4 Station availability computation (booked slots → free slots)

### Phase 4 — Bookings API
- [ ] 4.1 `POST /v1/bookings` (create confirmed booking)
- [ ] 4.2 `GET /v1/bookings` (user's own bookings)
- [ ] 4.3 `GET /v1/bookings/all` (admin: all bookings)
- [ ] 4.4 `PATCH /v1/bookings/:id` (admin: update)
- [ ] 4.5 `DELETE /v1/bookings/:id` (cancel)
- [ ] 4.6 Conflict detection (double-booking guard with Firestore transaction)

### Phase 5 — Razorpay Payment Flow
- [ ] 5.1 GCP Secret Manager setup (per-tenant Razorpay keys)
- [ ] 5.2 `POST /v1/payments/create-order`
- [ ] 5.3 `POST /v1/payments/verify` (HMAC check + booking confirmation)
- [ ] 5.4 Razorpay webhook handler (optional, for async confirmations)
- [ ] 5.5 `GET /v1/payments/history`

### Phase 6 — Users API
- [ ] 6.1 `GET /v1/users/me` (profile)
- [ ] 6.2 `PUT /v1/users/me` (update name, phone, etc.)

### Phase 7 — GCP Deployment
- [ ] 7.1 Dockerfile + .dockerignore
- [ ] 7.2 Cloud Build trigger (GitHub → auto-deploy)
- [ ] 7.3 Cloud Run service config (env vars, secrets, min-instances=0)
- [ ] 7.4 Firestore security rules (lock direct client access, all via API)
- [ ] 7.5 Custom domain mapping (optional)

### Phase 8 — Frontend Migration (gamezone)
- [ ] 8.1 Create `src/lib/api.js` in gamezone with axios base client
- [ ] 8.2 Replace `paymentStore.js` UPI simulation → real Razorpay checkout
- [ ] 8.3 Replace `useBookings.js` direct Firestore → API calls
- [ ] 8.4 Replace `useStationData.js` direct Firestore → API + polling/SSE
- [ ] 8.5 Add `.env` variable `VITE_API_URL` pointing to Cloud Run URL

---

## 🔧 Client Customization Flexibility

Each tenant has a `config` document in Firestore:

```json
{
  "tenantId": "gamezone",
  "name": "GameZone Pune",
  "allowedOrigins": ["https://gamezone.in", "http://localhost:5173"],
  "razorpayKeyId": "rzp_live_xxx",
  "razorpaySecretName": "gamezone-razorpay-secret",
  "pricing": {
    "ps5_per_hour": 100,
    "racing_per_hour": 150
  },
  "stationTypes": ["ps5", "racing"],
  "features": {
    "razorpay": true,
    "upiFallback": false,
    "guestBooking": false
  },
  "adminEmails": ["owner@gamezone.in"]
}
```

| Client wants... | How to handle |
|----------------|---------------|
| Different pricing | Update their `config` doc |
| Different payment gateway | Add `paymentGateway` field, service picks adapter |
| Extra booking fields | Schema is flexible (Firestore) |
| Fully custom backend | Copy `booking-backend/` folder, change env vars, deploy separately |
| Different auth | Swap auth middleware only |

---

## ❓ Open Questions Before Coding

> [!IMPORTANT]
> Please answer these before I start generating code, so nothing has to be rebuilt.

1. **Razorpay account** — Do you have a Razorpay account? Should each client have their own Razorpay account (separate key pairs) or one shared account?

2. **Real-time station updates** — The current app uses Firestore `onSnapshot` for live station status. With REST API, do you want:
   - **Polling** (simple, 5–10s interval) ✅ Recommended for start
   - **Server-Sent Events (SSE)** from Cloud Run (true real-time push)
   - **Hybrid**: Keep Firestore SDK only for real-time, use REST for mutations

3. **GCP / Firebase project** — Do you have an existing GCP project? Or should I include steps to create a new one?

4. **Admin detection** — Currently uses `adminSlug.js` (Firestore-based). Should I migrate to **Firebase custom claims** (`role: "admin"`) for better security?

5. **Existing data migration** — Should existing Firestore `bookings` and `stations` collections be migrated into `/tenants/gamezone/bookings/` and `/tenants/gamezone/stations/`? Or start fresh?

6. **Domain / hosting** — Where is the frontend currently deployed (Vercel based on `vercel.json`)? Should the backend also live under the same domain via a subdomain like `api.gamezone.in`?
