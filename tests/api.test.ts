import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import app from '../src/server/app.ts';
import { resetRepositoryCacheForTest } from '../src/server/db/repository.ts';
import { signSessionToken } from '../src/server/lib/auth.ts';
import { uploadAssetToBlob } from '../src/server/lib/blob.ts';

async function apiReq(
  urlPath: string,
  options: {
    method?: string;
    token?: string;
    cookie?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
) {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  if (options.cookie) {
    headers.set('Cookie', options.cookie);
  }

  const req = new Request(`http://localhost:3000${urlPath}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const res = await app.fetch(req);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, headers: res.headers, body: data };
}

// Valid minimal 1x1 PNG buffer (with authentic PNG magic header)
const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('DRIVORA API Production-Readiness Verification Suite', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.DIRECT_URL;
    delete process.env.ADMIN_BOOTSTRAP_SECRET;
    delete process.env.AUTHENTICATION_SECRET;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    process.env.NODE_ENV = 'test';
    process.env.VERCEL = '0';
    resetRepositoryCacheForTest();
  });

  it('health endpoint reports genuine mode and fails safely (503) in production without DATABASE_URL', async () => {
    const devHealth = await apiReq('/api/health');
    assert.equal(devHealth.status, 200);
    assert.equal(devHealth.body.ok, true);
    assert.equal(devHealth.body.data.databaseMode, 'local-preview-store');
    assert.equal(devHealth.body.data.databaseConnected, true);

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    resetRepositoryCacheForTest();
    try {
      const prodHealth = await apiReq('/api/health');
      assert.equal(prodHealth.status, 503);
      assert.equal(prodHealth.body.ok, false);
      assert.equal(prodHealth.body.error.code, 'DATABASE_UNAVAILABLE');
      assert.equal(prodHealth.body.data.databaseConnected, false);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      resetRepositoryCacheForTest();
    }
  });

  it('production mode rejects missing AUTHENTICATION_SECRET and missing BLOB_READ_WRITE_TOKEN safely', async () => {
    process.env.NODE_ENV = 'production';
    try {
      assert.throws(() => signSessionToken('user-123'), /AUTHENTICATION_SECRET/);
      await assert.rejects(
        () =>
          uploadAssetToBlob({
            filename: 'license.png',
            contentType: 'image/png',
            dataBase64: VALID_PNG_BASE64,
            folder: 'kyc-private',
            isPrivate: true,
          }),
        /BLOB_READ_WRITE_TOKEN/
      );
    } finally {
      process.env.NODE_ENV = 'test';
    }
  });

  it('enforces scrypt password verification, blocks client role escalation, and revokes sessions on logout', async () => {
    // Attempt to pass role: 'ADMIN' on public register -> must be ignored and locked to CUSTOMER
    const reg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'traveler@drivora.lk',
        password: 'StrongPassword123!',
        fullName: 'Nimali Perera',
        phone: '+94771234567',
        role: 'ADMIN',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.data.user.role, 'CUSTOMER');
    const token = reg.body.data.token as string;
    assert.ok(token);

    const meBeforeLogout = await apiReq('/api/auth/me', { token });
    assert.equal(meBeforeLogout.status, 200);
    assert.equal(meBeforeLogout.body.data.user.email, 'traveler@drivora.lk');

    // Wrong password rejected
    const badLogin = await apiReq('/api/auth/login', {
      method: 'POST',
      body: { email: 'traveler@drivora.lk', password: 'WrongPassword' },
    });
    assert.equal(badLogin.status, 401);

    // Tampered token rejected
    const tampered = `${token.slice(0, -4)}AAAA`;
    const tamperedMe = await apiReq('/api/auth/me', { token: tampered });
    assert.equal(tamperedMe.body.data.user, null);

    // Logout revokes token persistently across all endpoints (simulating separate serverless invocations)
    const logout = await apiReq('/api/auth/logout', { method: 'POST', token });
    assert.equal(logout.status, 200);
    assert.equal(logout.body.data.loggedOut, true);

    const meAfterLogout = await apiReq('/api/auth/me', { token });
    assert.equal(meAfterLogout.body.data.user, null);

    const protectedAfterLogout = await apiReq('/api/bookings', { token });
    assert.equal(protectedAfterLogout.status, 401);

    // Fresh login issues new active session
    const relogin = await apiReq('/api/auth/login', {
      method: 'POST',
      body: { email: 'traveler@drivora.lk', password: 'StrongPassword123!' },
    });
    assert.equal(relogin.status, 200);
    const newMe = await apiReq('/api/auth/me', { token: relogin.body.data.token });
    assert.equal(newMe.body.data.user.email, 'traveler@drivora.lk');
  });

  it('rejects cross-origin cookie-authenticated mutations (CSRF check)', async () => {
    const reg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'csrf@drivora.lk',
        password: 'StrongPassword123!',
        fullName: 'CSRF Tester',
      },
    });
    const token = reg.body.data.token as string;

    const crossSite = await apiReq('/api/users/me', {
      method: 'PATCH',
      cookie: `drivora_session=${encodeURIComponent(token)}`,
      headers: { Origin: 'https://malicious.example.com' },
      body: { fullName: 'Hijacked Name' },
    });
    assert.equal(crossSite.status, 403);

    const sameSite = await apiReq('/api/users/me', {
      method: 'PATCH',
      cookie: `drivora_session=${encodeURIComponent(token)}`,
      headers: { Origin: 'http://localhost:3000' },
      body: { fullName: 'Verified Name' },
    });
    assert.equal(sameSite.status, 200);
    assert.equal(sameSite.body.data.user.fullName, 'Verified Name');
  });

  it('protects admin bootstrap with secret in production, locks after first claim, and blocks customer access to /api/admin/*', async () => {
    process.env.ADMIN_BOOTSTRAP_SECRET = 'super-secret-bootstrap-2026';

    const statusBefore = await apiReq('/api/auth/bootstrap-status');
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.body.data.adminClaimed, false);
    assert.equal(statusBefore.body.data.requiresSecret, true);

    // Wrong secret rejected
    const badSecret = await apiReq('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        email: 'ops@drivora.lk',
        password: 'AdminPassword123!',
        fullName: 'Fleet Director',
        bootstrapSecret: 'wrong-secret',
      },
    });
    assert.equal(badSecret.status, 403);

    // Valid secret claims first admin
    const claimed = await apiReq('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        email: 'ops@drivora.lk',
        password: 'AdminPassword123!',
        fullName: 'Fleet Director',
        bootstrapSecret: 'super-secret-bootstrap-2026',
      },
    });
    assert.equal(claimed.status, 201);
    assert.equal(claimed.body.data.user.role, 'ADMIN');
    const adminToken = claimed.body.data.token as string;

    // Second bootstrap attempt blocked permanently (409)
    const secondClaim = await apiReq('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        email: 'rogue@drivora.lk',
        password: 'AdminPassword123!',
        fullName: 'Rogue Admin',
        bootstrapSecret: 'super-secret-bootstrap-2026',
      },
    });
    assert.equal(secondClaim.status, 409);

    // Customer cannot access /api/admin/*
    const cust = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'cust@drivora.lk',
        password: 'CustomerPassword123!',
        fullName: 'Regular Customer',
      },
    });
    const custToken = cust.body.data.token as string;

    const custDash = await apiReq('/api/admin/dashboard', { token: custToken });
    assert.equal(custDash.status, 403);

    const adminDash = await apiReq('/api/admin/dashboard', { token: adminToken });
    assert.equal(adminDash.status, 200);
    assert.ok(adminDash.body.data.fleetTotal >= 6);
  });

  it('computes authoritative LKR pricing, enforces half-open intervals, prevents concurrent overlaps, and handles payment + cancellation refunds atomically', async () => {
    const meta = await apiReq('/api/vehicles/meta');
    const vehicles = await apiReq('/api/vehicles');
    assert.equal(meta.status, 200);
    assert.equal(vehicles.status, 200);

    const vehicle = vehicles.body.data[0];
    const pickupLoc = meta.body.data.locations[0];
    const dropoffLoc = meta.body.data.locations[1];
    const wifiExtra = meta.body.data.extras.find((e: { code: string }) => e.code === 'POCKET_WIFI');

    // Verify 7-day multi-day discount + chauffeur + extra + 5% levy quote calculation
    const quoteRes = await apiReq('/api/pricing/quote', {
      method: 'POST',
      body: {
        vehicleId: vehicle.id,
        pickupAt: '2026-12-01T09:00:00Z',
        dropoffAt: '2026-12-08T09:00:00Z',
        driverOption: 'WITH_CHAUFFEUR',
        extraIds: [wifiExtra.id],
      },
    });
    assert.equal(quoteRes.status, 200);
    const q = quoteRes.body.data;
    assert.equal(q.days, 7);
    assert.equal(q.currency, 'LKR');
    assert.equal(q.baseAmountLkr, vehicle.dailyRateLkr * 7);
    assert.equal(q.discountAmountLkr, Math.round(q.baseAmountLkr * 0.1));
    assert.equal(q.chauffeurAmountLkr, 6500 * 7);
    assert.equal(q.extrasAmountLkr, wifiExtra.pricePerDayLkr * 7);
    const expectedSubtotal = q.baseAmountLkr + q.chauffeurAmountLkr + q.extrasAmountLkr - q.discountAmountLkr;
    assert.equal(q.taxAmountLkr, Math.round(expectedSubtotal * 0.05));
    assert.equal(q.totalAmountLkr, expectedSubtotal + q.taxAmountLkr);

    // Register two customers
    const custA = await apiReq('/api/auth/register', {
      method: 'POST',
      body: { email: 'a@drivora.lk', password: 'Password123!', fullName: 'Customer A' },
    });
    const custB = await apiReq('/api/auth/register', {
      method: 'POST',
      body: { email: 'b@drivora.lk', password: 'Password123!', fullName: 'Customer B' },
    });
    const tokenA = custA.body.data.token as string;
    const tokenB = custB.body.data.token as string;

    // Concurrent overlapping booking race test: 5 simultaneous requests for exact overlapping window
    const concurrentResults = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        apiReq('/api/bookings', {
          method: 'POST',
          token: idx % 2 === 0 ? tokenA : tokenB,
          body: {
            vehicleId: vehicle.id,
            pickupLocationId: pickupLoc.id,
            dropoffLocationId: dropoffLoc.id,
            pickupAt: '2026-12-10T09:00:00Z',
            dropoffAt: '2026-12-13T09:00:00Z',
            driverOption: 'SELF_DRIVE',
            extraIds: [wifiExtra.id],
            // Attempt client-side price tampering (must be ignored)
            totalAmountLkr: 1,
          },
        })
      )
    );

    const successes = concurrentResults.filter((r) => r.status === 201);
    const conflicts = concurrentResults.filter((r) => r.status === 409);
    assert.equal(successes.length, 1, 'Exactly one concurrent overlapping booking must succeed');
    assert.equal(conflicts.length, 4, 'All other conflicting reservations must fail with 409 Conflict');

    const winningBooking = successes[0].body.data;
    const winnerToken = winningBooking.userId === custA.body.data.user.id ? tokenA : tokenB;
    const otherToken = winnerToken === tokenA ? tokenB : tokenA;
    assert.ok(winningBooking.totalAmountLkr > 1000, 'Server must ignore client-supplied price');
    assert.ok(Date.parse(winningBooking.paymentExpiresAt) > Date.now(), 'Unpaid reservation must have a future payment expiry.');
    assert.ok(Date.parse(winningBooking.paymentExpiresAt) <= Date.now() + 16 * 60 * 1000, 'Payment hold must expire within 15 minutes.');

    // Half-open interval [pickupAt, dropoffAt): booking starting at exact dropoffAt succeeds!
    const backToBack = await apiReq('/api/bookings', {
      method: 'POST',
      token: otherToken,
      body: {
        vehicleId: vehicle.id,
        pickupLocationId: dropoffLoc.id,
        dropoffLocationId: pickupLoc.id,
        pickupAt: '2026-12-13T09:00:00Z',
        dropoffAt: '2026-12-15T09:00:00Z',
        driverOption: 'SELF_DRIVE',
        extraIds: [],
      },
    });
    assert.equal(backToBack.status, 201);

    // Cross-user booking access & cancellation blocked
    const snoop = await apiReq(`/api/bookings/${winningBooking.id}`, { token: otherToken });
    assert.equal(snoop.status, 403);
    const rogueCancel = await apiReq(`/api/bookings/${winningBooking.id}/cancel`, {
      method: 'POST',
      token: otherToken,
      body: { reason: 'Unauthorized attempt' },
    });
    assert.equal(rogueCancel.status, 403);

    // Client-side payment confirmation must not fabricate a successful provider transaction.
    const paid = await apiReq('/api/payments/confirm', {
      method: 'POST',
      token: winnerToken,
      body: { bookingId: winningBooking.id, method: 'CARD' },
    });
    assert.equal(paid.status, 503);
    assert.equal(paid.body.error.code, 'PAYMENT_PROVIDER_NOT_CONFIGURED');

    const stillPending = await apiReq(`/api/bookings/${winningBooking.id}`, { token: winnerToken });
    assert.equal(stillPending.status, 200);
    assert.equal(stillPending.body.data.status, 'PENDING_PAYMENT');
    assert.equal(stillPending.body.data.payments[0].status, 'PENDING');

    // Cancelling an unpaid reservation must not invent a refund or successful payment.
    const cancelled = await apiReq(`/api/bookings/${winningBooking.id}/cancel`, {
      method: 'POST',
      token: winnerToken,
      body: { reason: 'Customer changed travel plans' },
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data.status, 'CANCELLED');
    assert.equal(cancelled.body.data.payments[0].status, 'PENDING');
    assert.equal(cancelled.body.data.refunds.length, 0);

    // Cancelled window is immediately available again
    const availAfterCancel = await apiReq(
      `/api/availability?pickupAt=2026-12-10T09:00:00Z&dropoffAt=2026-12-13T09:00:00Z&vehicleId=${vehicle.id}`
    );
    assert.equal(availAfterCancel.status, 200);
    assert.equal(availAfterCancel.body.data[0].isAvailableForWindow, true);
  });

  it('validates MIME/magic-bytes, file size, and enforces private KYC document access control', async () => {
    const adminClaim = await apiReq('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        email: 'admin-kyc@drivora.lk',
        password: 'AdminPassword123!',
        fullName: 'KYC Admin',
      },
    });
    const adminToken = adminClaim.body.data.token as string;

    const custA = await apiReq('/api/auth/register', {
      method: 'POST',
      body: { email: 'kyc-a@drivora.lk', password: 'Password123!', fullName: 'KYC User A' },
    });
    const custB = await apiReq('/api/auth/register', {
      method: 'POST',
      body: { email: 'kyc-b@drivora.lk', password: 'Password123!', fullName: 'KYC User B' },
    });
    const tokenA = custA.body.data.token as string;
    const tokenB = custB.body.data.token as string;
    const userAId = custA.body.data.user.id as string;

    // 1. Reject spoofed magic bytes (HTML disguised as image/png)
    const spoofedPayload = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    const spoofedRes = await apiReq('/api/customers/documents', {
      method: 'POST',
      token: tokenA,
      body: {
        filename: 'fake.png',
        contentType: 'image/png',
        dataBase64: spoofedPayload,
      },
    });
    assert.equal(spoofedRes.status, 400);

    // 2. Reject payload > 5MB
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 32);
    oversized[0] = 0x89;
    oversized[1] = 0x50;
    oversized[2] = 0x4e;
    oversized[3] = 0x47;
    oversized[4] = 0x0d;
    oversized[5] = 0x0a;
    oversized[6] = 0x1a;
    oversized[7] = 0x0a;
    const oversizedRes = await apiReq('/api/customers/documents', {
      method: 'POST',
      token: tokenA,
      body: {
        filename: 'huge.png',
        contentType: 'image/png',
        dataBase64: oversized.toString('base64'),
      },
    });
    assert.equal(oversizedRes.status, 400);

    // 3. Valid PNG upload succeeds privately
    const validUpload = await apiReq('/api/customers/documents', {
      method: 'POST',
      token: tokenA,
      body: {
        filename: 'sl-license.png',
        contentType: 'image/png',
        dataBase64: VALID_PNG_BASE64,
      },
    });
    assert.equal(validUpload.status, 200);
    assert.equal(validUpload.body.data.isPrivate, true);

    // 4. Unauthenticated GET /api/customers/documents rejected (401)
    const unauthGet = await apiReq('/api/customers/documents');
    assert.equal(unauthGet.status, 401);

    // 5. Customer B cannot read Customer A's document via /api/customers/documents or admin endpoint
    const custBGetOwn = await apiReq('/api/customers/documents', { token: tokenB });
    assert.equal(custBGetOwn.status, 404);
    const custBAdminAttempt = await apiReq(`/api/admin/customers/${userAId}/document`, { token: tokenB });
    assert.equal(custBAdminAttempt.status, 403);

    // 6. Customer A & verified ADMIN can retrieve private document with no-store headers
    const ownerGet = await apiReq('/api/customers/documents', { token: tokenA });
    assert.equal(ownerGet.status, 200);
    assert.equal(ownerGet.headers.get('cache-control'), 'private, no-store');
    assert.equal(ownerGet.headers.get('content-type'), 'image/png');

    const adminGet = await apiReq(`/api/admin/customers/${userAId}/document`, { token: adminToken });
    assert.equal(adminGet.status, 200);
    assert.equal(adminGet.headers.get('cache-control'), 'private, no-store');
  });

  it('verifies PostgreSQL migration SQL contains btree_gist, half-open exclusion constraint, and user_sessions', () => {
    const migrationSql = fs.readFileSync(
      path.resolve(process.cwd(), 'prisma/migrations/0001_init/migration.sql'),
      'utf8'
    );
    assert.match(migrationSql, /CREATE EXTENSION IF NOT EXISTS "btree_gist"/);
    assert.match(migrationSql, /bookings_no_overlapping_active_reservations/);
    assert.match(migrationSql, /tstzrange\("pickup_at",\s*"dropoff_at",\s*'\[\)'\)\s*WITH\s*&&/);
    assert.match(migrationSql, /CREATE TABLE "user_sessions"/);
  });

  it('captures validated frontend crashes on POST /api/logs/client-error, strips URL queries, and rejects malformed or oversized payloads', async () => {
    // Capture console.error output cleanly to verify structured JSON log + query scrubbing
    const capturedLogs: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      capturedLogs.push(args.map((a) => String(a)).join(' '));
    };

    try {
      const valid = await apiReq('/api/logs/client-error', {
        method: 'POST',
        body: {
          source: 'react-error-boundary',
          name: 'TypeError',
          message: 'Cannot read properties of undefined\nFAKE_LOG_LINE',
          stack: 'TypeError: Cannot read properties of undefined\n    at FleetGrid (FleetGrid.tsx:42)',
          componentStack: '\n    in FleetGrid\n    in App',
          url: 'https://drivora.lk/fleet?secretToken=should-be-stripped#hash',
          route: '/fleet',
          theme: 'dark',
          viewport: { width: 1440, height: 900 },
          timestamp: new Date().toISOString(),
        },
      });
      assert.equal(valid.status, 202);
      assert.equal(valid.body.ok, true);
      assert.equal(valid.body.data.logged, true);
      assert.ok(typeof valid.body.data.eventId === 'string' && valid.body.data.eventId.length > 10);
      assert.equal(valid.headers.get('cache-control'), 'private, no-store');

      // Verify structured JSON log scrubbed query/hash from url & neutralized newline injection in single-line message
      assert.equal(capturedLogs.length, 1);
      const parsedLog = JSON.parse(capturedLogs[0]);
      assert.equal(parsedLog.event, 'client_runtime_error');
      assert.equal(parsedLog.meta.eventId, valid.body.data.eventId);
      assert.equal(parsedLog.meta.url, 'https://drivora.lk/fleet');
      assert.ok(!String(parsedLog.meta.message).includes('\n'));
      assert.ok(!capturedLogs[0].includes('should-be-stripped'));

      // Reject empty/invalid schema with 400
      const invalid = await apiReq('/api/logs/client-error', {
        method: 'POST',
        body: {
          source: 'unknown-source',
          message: '',
        },
      });
      assert.equal(invalid.status, 400);

      // Reject oversized payload (> 32 KB) with 413
      const huge = await apiReq('/api/logs/client-error', {
        method: 'POST',
        body: {
          source: 'window-error',
          name: 'RangeError',
          message: 'Oversized crash test',
          stack: 'x'.repeat(35 * 1024),
        },
      });
      assert.equal(huge.status, 413);
    } finally {
      console.error = origError;
    }
  });
});
