# ☁️ GameHubSoft™ — Cloud Platforms & Console Setup Guide ($0 Free Testing Phase)

This step-by-step guide walks you through every console and dashboard needed to test **GameHubSoft™** end-to-end at **$0 base cost**.

---

## 📋 Overview of Required Accounts & Consoles

| Service | Purpose | Cost | Setup Time |
| :--- | :--- | :--- | :--- |
| **1. Neon / Supabase** | Serverless PostgreSQL Database | **$0 / month** (Free tier) | 2 minutes |
| **2. Razorpay Dashboard** | Test Payments & UPI Simulation | **$0** (Free test mode) | 2 minutes |
| **3. Google Cloud Console** | Cloud Run Serverless Backend | **$0** (2M free requests/mo) | 5 minutes |
| **4. Firebase Console** | Google Authentication & Identity | **$0** (Spark Free plan) | 1 minute |
| **5. Email / SMTP (Optional)** | 6-digit OTPs & Booking Receipts | **$0** (Terminal preview or Gmail) | 2 minutes |

---

## 1️⃣ PostgreSQL Database Setup (Serverless Free Tier — Neon.tech)

> [!TIP]
> We recommend **Neon** (or **Supabase**) for testing because Google Cloud SQL costs \$10–\$15/month with no free tier. Neon provides an enterprise-grade Serverless PostgreSQL database for **$0/month** with zero card charges. When ready for enterprise production, you can switch to Google Cloud SQL with a single line change in `.env`.

### Step-by-step:
1. Go to **[https://neon.tech](https://neon.tech)** and sign in with GitHub or Google.
2. Click **"Create Project"**:
   - Project Name: `gamehubsoft`
   - Region: Select **Asia-Pacific (Singapore - `ap-southeast-1`)** or **Asia (Mumbai)** for lowest latency in India.
   - PostgreSQL version: `16` (default).
3. Click **"Create Project"**.
4. In the dashboard, copy the **Connection string**:
   ```
   postgresql://username:password@ep-xyz-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```
5. In your local backend folder (`d:\GameHubSoft\backend\`):
   - Create or edit `.env`:
     ```env
     PORT=8080
     NODE_ENV=development
     DATABASE_URL="postgresql://username:password@ep-xyz-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"
     MASTER_ADMIN_KEY="master_sec_dev_key_change_in_production"
     DEFAULT_RAZORPAY_KEY_ID="rzp_test_placeholder"
     DEFAULT_RAZORPAY_KEY_SECRET="placeholder_secret"
     DEFAULT_RAZORPAY_WEBHOOK_SECRET="whsec_placeholder"
     SLOT_HOLD_MINUTES=5
     ```
6. Push schema and seed initial data from terminal:
   ```bash
   cd d:\GameHubSoft\backend
   npx prisma db push
   npm run prisma:seed
   ```
   *This automatically creates all tables and provisions all 4 demo venues (`gamezone`, `apex-racing`, `velocity-vr`, `city-turf`).*

---

## 2️⃣ Razorpay Test Mode Setup

1. Go to **[https://dashboard.razorpay.com](https://dashboard.razorpay.com)** and log in.
2. In the top navbar or sidebar, toggle the switch from **Live Mode** to **Test Mode**.
3. In the left navigation menu, go to **Account & Settings** $\rightarrow$ **API Keys** (under Developer Controls).
4. Click **"Generate Test Key"**:
   - You will see:
     - `Key ID` (e.g., `rzp_test_XXXXXXXXXXXXXX`)
     - `Key Secret` (e.g., `YYYYYYYYYYYYYYYYYYYYYYYY`)
   - Download or copy these keys.
5. In your `backend/.env`:
   ```env
   DEFAULT_RAZORPAY_KEY_ID="rzp_test_XXXXXXXXXXXXXX"
   DEFAULT_RAZORPAY_KEY_SECRET="YYYYYYYYYYYYYYYYYYYYYYYY"
   ```
6. **(Optional) Configure Webhooks for Server-to-Server Confirmation**:
   - Go to **Account & Settings** $\rightarrow$ **Webhooks**.
   - Click **"Add New Webhook"**:
     - Webhook URL: `https://<your-cloud-run-url>/v1/webhooks/razorpay` (or ngrok URL for local testing).
     - Secret: Create a secret (e.g. `whsec_ghs_test_2026`).
     - Active Events: Check `order.paid` and `payment.captured`.
   - Update `DEFAULT_RAZORPAY_WEBHOOK_SECRET` in `.env`.

---

## 3️⃣ Firebase Console Setup (Google Authentication)

Your project already has Firebase credentials configured in `frontend/.env` for project `gamezone-ef4d0`.

### Checklist in Firebase Console:
1. Go to **[https://console.firebase.google.com](https://console.firebase.google.com)** and select `gamezone-ef4d0`.
2. Go to **Build** $\rightarrow$ **Authentication** $\rightarrow$ **Sign-in method**:
   - Verify that **Google** is enabled.
3. In Authentication $\rightarrow$ **Settings** $\rightarrow$ **Authorized domains**:
   - Verify that `localhost` is listed.
   - When you deploy your frontend to Vercel/Netlify/Firebase Hosting, click **"Add domain"** and add your frontend URL (e.g. `gamehubsoft.vercel.app`).

---

## 4️⃣ Email OTP Setup (Optional for Testing)

> [!NOTE]
> In development mode, **GameHubSoft automatically logs the 6-digit OTP into your backend terminal**, so you do not even need SMTP to test! If you want real emails delivered to test mailboxes, follow these 2 steps:

### Using Free Gmail App Password:
1. Go to your **Google Account** $\rightarrow$ **Security**.
2. Under "How you sign in to Google", ensure **2-Step Verification** is ON.
3. Search for **"App passwords"** $\rightarrow$ Create a new app named `GameHubSoft`.
4. Copy the generated 16-letter password (e.g. `abcd efgh ijkl mnop`).
5. In `backend/.env`:
   ```env
   SMTP_HOST="smtp.gmail.com"
   SMTP_PORT=587
   SMTP_USER="your-email@gmail.com"
   SMTP_PASS="abcdefghijklmnop"
   ```

---

## 5️⃣ Google Cloud Platform (Cloud Run Deployment)

When you are ready to deploy the backend live to Google Cloud Run:

### In Google Cloud Console:
1. Go to **[https://console.cloud.google.com](https://console.cloud.google.com)**.
2. Create or select your project (e.g. `gamehubsoft-prod`).
3. Enable the required APIs in the search bar:
   - **Cloud Run Admin API**
   - **Cloud Build API**
   - **Artifact Registry API**
4. Deploy using the included automated script:
   ```bash
   cd d:\GameHubSoft\backend
   # Log in to Google Cloud
   gcloud auth login
   gcloud config set project YOUR_PROJECT_ID

   # Run automated deploy script
   ./deploy.sh
   ```
5. Cloud Run will provide you with a permanent HTTPS URL (e.g. `https://gamehubsoft-backend-xxxxxx-uc.a.run.app`).
6. In Cloud Run console $\rightarrow$ Select your service $\rightarrow$ **Edit & Deploy New Revision** $\rightarrow$ **Variables & Secrets**:
   - Add your `DATABASE_URL`, `DEFAULT_RAZORPAY_KEY_ID`, `DEFAULT_RAZORPAY_KEY_SECRET`, and `MASTER_ADMIN_KEY`.

---

## 🚀 How to Run Local Testing Right Now (Step-by-Step)

### Terminal 1: Backend
```bash
cd d:\GameHubSoft\backend
# Create .env with your Neon DATABASE_URL
npx prisma db push
npm run prisma:seed
npm run dev
```
*Backend runs on `http://localhost:8080`*
*Open `http://localhost:8080/docs` to view the interactive OpenAPI playground.*

### Terminal 2: Frontend
```bash
cd d:\GameHubSoft\frontend
npm run dev
```
*Frontend runs on `http://localhost:5173`*

### Verification Checklist:
- [ ] Open `http://localhost:5173/stations` — stations load live with SSE indicator.
- [ ] Switch venue demo via Navbar (`Apex Racing`, `Velocity VR`, `City Turf`) — verifies instant multi-tenant re-theming.
- [ ] Select a slot and pay via **Points** — verifies 6-digit OTP verification.
- [ ] Click **"View Digital Pass"** — confirms scannable QR ticket generation.
- [ ] Open `http://localhost:5173/admin` — check in customer, verify financial accounting cards, and test CSV exports.
