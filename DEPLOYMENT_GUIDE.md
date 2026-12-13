# DRIVORA — Neon PostgreSQL, Prisma & Vercel Deployment Guide

This guide walks through provisioning **Neon Serverless PostgreSQL**, configuring **Prisma ORM** with PostgreSQL exclusion constraints and session revocation tables, configuring **Vercel Blob** (public fleet + private KYC storage) and **Google Gemini API** secrets, and deploying **DRIVORA** to **Vercel** (`sin1` Singapore region).

---

## 1. Creating the Neon PostgreSQL Database

1. Sign in to [Neon](https://neon.tech) and create a new project named **`drivora-prod`**.
2. Choose the **Singapore (`aws-ap-southeast-1`)** region so database round-trips align closely with Vercel's `sin1` function region.
3. From the Neon Dashboard **Connection Details** panel, copy two connection strings:
   - **Pooled connection string** (contains `-pooler` and `?sslmode=require`) -> use for `DATABASE_URL`.
   - **Direct connection string** (without `-pooler`, `?sslmode=require`) -> use for `DIRECT_URL`.

---

## 2. Installing & Configuring Prisma

Install dependencies and generate the Prisma Client:

```bash
npm install
npm run db:generate
```

Verify `prisma/schema.prisma` contains:
- `url = env("DATABASE_URL")`
- `directUrl = env("DIRECT_URL")`
- `@prisma/adapter-neon` runtime adapter configured in `src/server/db/client.ts`.

---

## 3. Applying Database Migrations & Seeding

Export your Neon URLs in your local terminal (or `.env`, never commit `.env`):

```bash
export DATABASE_URL="postgresql://..."
export DIRECT_URL="postgresql://..."
```

Apply the initial migration (creates all 19 relational tables including `user_sessions`, indexes, `pgcrypto` & `btree_gist` extensions, and the `bookings_no_overlapping_active_reservations` PostgreSQL exclusion constraint):

```bash
npm run db:migrate:deploy
```

Seed the Sri Lankan locations, categories, vehicles, extras, and pricing rules (idempotent):

```bash
npm run db:seed
```

Verify the exclusion constraint exists in Neon SQL Editor:

```sql
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conname = 'bookings_no_overlapping_active_reservations';
```

---

## 4. Configuring Environment Variables in Vercel

In your Vercel Project Settings -> **Environment Variables**, configure the following keys across **Development**, **Preview**, and **Production**:

| Variable | Scope | Required in Prod | Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | Server | Yes | Neon **pooled** connection string (`-pooler` + `?sslmode=require`) |
| `DIRECT_URL` | Server | Yes | Neon **direct** connection string (used by `prisma migrate deploy`) |
| `GEMINI_API_KEY` | Server | Yes (for AI) | Google Gemini API key (server-side only; never prefix with `VITE_`) |
| `AUTHENTICATION_SECRET` | Server | Yes | 32+ random bytes: `openssl rand -hex 32` |
| `ADMIN_BOOTSTRAP_SECRET` | Server | Yes | Secret (12+ chars) required to claim the first administrator account |
| `BLOB_READ_WRITE_TOKEN` | Server | Yes | Created automatically when attaching a Vercel Blob store |
| `APP_URL` | Server | Yes | Canonical HTTPS deployment origin (e.g. `https://drivora.vercel.app`) for CORS, CSRF and PayHere return URLs |
| `PAYHERE_MODE` | Server | Yes | `sandbox` for testing; change to `live` only after completing PayHere merchant onboarding and production verification |
| `PAYHERE_MERCHANT_ID` | Server | Yes | Merchant ID from PayHere Integrations |
| `PAYHERE_MERCHANT_SECRET` | Server | Yes | Domain-specific merchant secret; never expose to the browser |
| `PAYHERE_APP_ID` | Server | For refunds | PayHere API App ID used by the OAuth Refund API |
| `PAYHERE_APP_SECRET` | Server | For refunds | PayHere API App Secret used by the OAuth Refund API; server-side only |
| `VITE_API_BASE_URL` | Client | Optional | Leave empty `""` for same-origin `/api/*` calls |

Attach a **Vercel Blob** store (Storage -> Create Database -> Blob) to auto-populate `BLOB_READ_WRITE_TOKEN`. Private customer KYC documents are uploaded with `access: 'private'` and streamed only through authenticated `/api/customers/documents` and `/api/admin/customers/:userId/document` endpoints.

---

## 5. Connecting GitHub to Vercel

1. Push this repository to a GitHub repository.
2. In the Vercel Dashboard, click **Add New -> Project** and import your GitHub repository.
3. Configure separate **Development**, **Preview** (PR branches), and **Production** (`main` branch) environments with distinct Neon database branches if desired.
4. Keep **Framework Preset** as `Vite` (configured in `vercel.json`) and **Build Command** as `npm run build`.

---

## 6. Deploying the Application

Trigger a production deployment:

```bash
npx vercel --prod
```

Or push to `main` after linking GitHub to Vercel. `vercel.json` routes `/api/(.*)` to the Hono serverless handler at `api/index.ts` in `sin1` (Singapore) and serves the compiled Vite React frontend from `dist/`.

> Note on region latency: Start with `sin1` in `vercel.json` alongside Neon `aws-ap-southeast-1` (Singapore). Test `/api/health` latency; if your Neon branch is in `ap-south-1` (Mumbai), switch `regions` in `vercel.json` to `["bom1"]`.

---

## 7. Testing the Deployed API

Verify health, fleet loading, and AI grounding:

```bash
# 1. Health & database connection verification (returns 503 if Neon DB is unreachable)
curl -s https://YOUR_DEPLOYMENT_URL/api/health | jq

# 2. Fetch Sri Lankan fleet & hubs
curl -s https://YOUR_DEPLOYMENT_URL/api/vehicles | jq

# 3. Check real-time availability
curl -s "https://YOUR_DEPLOYMENT_URL/api/availability?pickupAt=2026-12-10T09:00:00Z&dropoffAt=2026-12-13T09:00:00Z" | jq

# 4. Server-authoritative LKR pricing quote
curl -s -X POST https://YOUR_DEPLOYMENT_URL/api/pricing/quote \
  -H "Content-Type: application/json" \
  -d '{"vehicleId":"VEHICLE_UUID","pickupAt":"2026-12-10T09:00:00Z","dropoffAt":"2026-12-13T09:00:00Z","driverOption":"SELF_DRIVE","extraIds":[]}' | jq
```

---

## 8. Verifying Database Persistence & Booking Concurrency

1. **First-Run Admin Claim**: Open the **Admin Console** button in the top navigation bar (or call `POST /api/auth/bootstrap-admin` with `ADMIN_BOOTSTRAP_SECRET`) to create the first verified administrator account (locked automatically once claimed).
2. **Persistence & Session Revocation Test**: Register a customer account, confirm `POST /api/auth/logout` revokes the token across all endpoints (`/api/auth/me` returns `user: null` even with the old Bearer token), create a booking and query `SELECT * FROM bookings;` in Neon SQL Editor. The customer starts PayHere checkout with `POST /api/payments/payhere/checkout` and the browser submits the returned form fields to the configured sandbox/live checkout URL. The public `POST /api/payments/confirm` endpoint remains disabled; only a verified PayHere server notification can settle a payment.
3. **Concurrency / Overlap Test**: Issue two simultaneous `POST /api/bookings` requests for the exact same `vehicleId` and overlapping `[pickupAt, dropoffAt)` window:
   - Request A commits inside `prisma.$transaction` and returns `201 Created`.
   - Request B is rejected atomically with `409 Conflict` either by the transactional overlap guard or PostgreSQL `SQLSTATE 23P01` (`bookings_no_overlapping_active_reservations`), leaving zero partially created bookings or orphaned payment rows.
4. **Half-Open Interval Boundary Test**: Create a booking ending at `2026-12-13T09:00:00Z` and another starting at `2026-12-13T09:00:00Z` on the same vehicle — both succeed because `tstzrange(pickup_at, dropoff_at, '[)')` is half-open.


## 9. PayHere Checkout, Notifications & Refunds

1. Start with a PayHere **Sandbox** account. Register the exact app domain under PayHere Integrations and obtain its domain-specific Merchant Secret.
2. Set `PAYHERE_MODE=sandbox`, `PAYHERE_MERCHANT_ID`, `PAYHERE_MERCHANT_SECRET` and `APP_URL` in Vercel Preview/Development environments. Never prefix these values with `VITE_`.
3. Ensure the public callback URL `https://YOUR_DEPLOYMENT_URL/api/payments/payhere/notify` is reachable from PayHere. PayHere sends this callback as `application/x-www-form-urlencoded`; it is not a browser redirect.
4. Customers must complete their phone, address and city in their profile. From a pending reservation they select **Pay with PayHere**. The server calculates the checkout hash and returns an allow-listed PayHere form; the browser redirects to PayHere.
5. The callback verifies PayHere's documented MD5 signature using constant-time comparison, merchant ID, LKR amount and payment currency. The booking is confirmed only when the callback is authentic and the 15-minute reservation hold is still valid. A verified payment received after the hold expires is recorded as successful and creates a pending refund request instead of confirming a potentially double-booked vehicle.
6. For automated refunds, create a PayHere API key/App in Settings > API Keys, whitelist the deployment domain, enable the **Automated Charging API** permission required by PayHere’s Refund API, and configure `PAYHERE_APP_ID` and `PAYHERE_APP_SECRET`. An administrator can submit an eligible pending refund using `POST /api/payments/refunds/:refundId/process`. The server obtains an OAuth access token and submits the refund. A successful provider response marks the refund processed; an ambiguous network outcome remains `PROCESSING` and must be reconciled in the PayHere merchant portal before any retry.
7. Verify successful, failed, cancelled, duplicate and late-notification flows in Sandbox before changing `PAYHERE_MODE` to `live`. Live mode requires HTTPS and a Merchant Secret approved for the exact production domain. Configure separate sandbox and live credentials in the matching Vercel environments.

**Important:** PayHere sends payment status only to the server-side `notify_url`. Never treat the browser's `return_url` as proof of payment. The current refund workflow intentionally requires an administrator to initiate a refund; it does not automatically refund every cancellation.
