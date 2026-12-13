import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/server/app.ts';
import { getRepository, resetRepositoryCacheForTest } from '../src/server/db/repository.ts';
import { buildBookingTimeline } from '../src/lib/bookingTimeline.ts';
import { getBookingStatusBadgeClasses } from '../src/components/BookingStatusBadge.tsx';
import { generateRentalAgreement } from '../src/lib/rentalAgreementHtml.ts';
import { generateRentalAgreementPdfBytes } from '../src/lib/rentalAgreementPdf.ts';
import { categorizeAdminQueues, filterAndSortAdminBookings } from '../src/lib/adminOperations.ts';
import type { BookingRecord, MaintenanceRecordDto, VehicleRecord } from '../src/server/types.ts';

async function apiReq(
  urlPath: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
) {
  const headers = new Headers();
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }

  const req = new Request(`http://localhost:3000${urlPath}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const res = await app.fetch(req);
  const data = await res.json();
  return { status: res.status, body: data };
}

async function simulateVerifiedPaymentForTest(
  bookingId: string,
  token: string,
  method: 'CARD' | 'LANKAQR' | 'BANK_TRANSFER' = 'CARD'
) {
  const session = await apiReq('/api/auth/me', { token });
  assert.equal(session.status, 200);
  const repo = getRepository();
  const data = await repo.confirmPaymentAtomic({
    bookingId,
    actorUserId: session.body.data.user.id,
    isAdmin: session.body.data.user.role === 'ADMIN',
    method,
    provider: 'TEST_SIMULATOR',
  });
  return { status: 200, body: { data } };
}


function makeSampleBooking(overrides: Partial<BookingRecord> = {}): BookingRecord {
  const now = new Date('2026-12-05T09:00:00.000Z');
  return {
    id: 'bk-1',
    bookingCode: 'DRV-2026-8841',
    userId: 'usr-1',
    vehicleId: 'veh-1',
    pickupLocationId: 'loc-cmb',
    dropoffLocationId: 'loc-cmb',
    pickupAt: '2026-12-06T09:00:00.000Z',
    dropoffAt: '2026-12-09T09:00:00.000Z',
    driverOption: 'SELF_DRIVE',
    status: 'CONFIRMED',
    baseAmountLkr: 72000,
    extrasAmountLkr: 4500,
    discountAmountLkr: 0,
    taxAmountLkr: 3825,
    totalAmountLkr: 80325,
    depositAmountLkr: 45000,
    currency: 'LKR',
    notes: 'Flight UL504',
    cancelledAt: null,
    cancellationReason: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    user: {
      id: 'usr-1',
      fullName: 'Kasun Jayawardena',
      email: 'kasun@drivora.lk',
      phone: '+94771234567',
    },
    vehicle: {
      id: 'veh-1',
      plateNumber: 'WP CAR-4421',
      vin: 'JTM1122334455',
      make: 'Toyota',
      model: 'Corolla Cross Hybrid',
      year: 2024,
      transmission: 'AUTOMATIC',
      fuelType: 'HYBRID',
      seats: 5,
      luggageCapacity: 3,
      dailyRateLkr: 24000,
      securityDepositLkr: 45000,
      mileageKm: 18400,
      status: 'AVAILABLE',
      isFeatured: true,
      categoryId: 'cat-suv',
      locationId: 'loc-cmb',
      features: ['Apple CarPlay', 'Reverse Camera'],
      description: 'Hybrid compact SUV.',
      images: [],
    },
    pickupLocation: {
      id: 'loc-cmb',
      code: 'CMB',
      name: 'Bandaranaike Intl Airport (BIA)',
      city: 'Katunayake',
      district: 'Gampaha',
      address: 'Arrival Terminal Counter 4',
      openingHours: '24/7',
      lat: 7.1808,
      lng: 79.8841,
      isActive: true,
    },
    dropoffLocation: {
      id: 'loc-cmb',
      code: 'CMB',
      name: 'Bandaranaike Intl Airport (BIA)',
      city: 'Katunayake',
      district: 'Gampaha',
      address: 'Arrival Terminal Counter 4',
      openingHours: '24/7',
      lat: 7.1808,
      lng: 79.8841,
      isActive: true,
    },
    extras: [
      {
        id: 'bex-1',
        extraId: 'ext-wifi',
        code: 'POCKET_WIFI',
        name: '4G Pocket WiFi Router',
        quantity: 3,
        unitPriceLkr: 1500,
        totalPriceLkr: 4500,
      },
    ],
    payments: [
      {
        id: 'pay-1',
        amountLkr: 80325,
        method: 'CARD',
        status: 'SUCCEEDED',
        provider: 'PAYHERE_LK',
        transactionRef: 'TXN-992184',
        paidAt: '2026-12-05T09:05:00.000Z',
      },
    ],
    refunds: [],
    ...overrides,
  };
}

describe('DRIVORA Customer Experience & Operations Upgrade Suite', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.DIRECT_URL;
    delete process.env.ADMIN_BOOTSTRAP_SECRET;
    process.env.NODE_ENV = 'test';
    process.env.VERCEL = '0';
    resetRepositoryCacheForTest();
  });

  it('persists notifications across booking request, payment, pickup/return reminders, cancellation & refund, and marks read', async () => {
    const adminReg = await apiReq('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: { email: 'ops-notif@drivora.lk', password: 'AdminPassword123!', fullName: 'Ops Lead' },
    });
    const adminToken = adminReg.body.data.token as string;

    const custReg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: { email: 'driver-notif@drivora.lk', password: 'DriverPassword123!', fullName: 'Amaya Silva' },
    });
    const custToken = custReg.body.data.token as string;

    const meta = await apiReq('/api/vehicles/meta');
    const vehicles = await apiReq('/api/vehicles');
    const vehicleA = vehicles.body.data[0];
    const vehicleB = vehicles.body.data[1];
    const hub = meta.body.data.locations[0];

    // 1. Booking within 6 hours -> triggers BOOKING_REQUESTED, PAYMENT_RECEIVED, BOOKING_CONFIRMED, and PICKUP_REMINDER
    const pickupSoon = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    const dropoffSoon = new Date(Date.now() + 27 * 60 * 60 * 1000).toISOString();

    const bk1 = await apiReq('/api/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: vehicleA.id,
        pickupLocationId: hub.id,
        dropoffLocationId: hub.id,
        pickupAt: pickupSoon,
        dropoffAt: dropoffSoon,
        driverOption: 'SELF_DRIVE',
        extraIds: [],
      },
    });
    assert.equal(bk1.status, 201);

    const paid1 = await simulateVerifiedPaymentForTest(bk1.body.data.id, custToken, 'LANKAQR');
    assert.equal(paid1.status, 200);

    // Fetch notifications -> should sync PICKUP_REMINDER once idempotently
    const notifsAfterPay = await apiReq('/api/notifications', { token: custToken });
    assert.equal(notifsAfterPay.status, 200);
    const typesAfterPay = notifsAfterPay.body.data.map((n: { type: string }) => n.type);
    assert.ok(typesAfterPay.includes('BOOKING_REQUESTED'));
    assert.ok(typesAfterPay.includes('PAYMENT_RECEIVED'));
    assert.ok(typesAfterPay.includes('BOOKING_CONFIRMED'));
    assert.ok(typesAfterPay.includes('PICKUP_REMINDER'));

    // Re-fetching must not duplicate PICKUP_REMINDER
    const notifsRepeat = await apiReq('/api/notifications', { token: custToken });
    const pickupReminders = notifsRepeat.body.data.filter((n: { type: string }) => n.type === 'PICKUP_REMINDER');
    assert.equal(pickupReminders.length, 1);

    // Cancel booking 1 -> creates BOOKING_CANCELLED & REFUND_STATUS
    const cancelled1 = await apiReq(`/api/bookings/${bk1.body.data.id}/cancel`, {
      method: 'POST',
      token: custToken,
      body: { reason: 'Itinerary shifted' },
    });
    assert.equal(cancelled1.status, 200);

    // 2. Active trip with dropoff due soon -> triggers RETURN_REMINDER
    const pickupActive = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const dropoffDue = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const bk2 = await apiReq('/api/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: vehicleB.id,
        pickupLocationId: hub.id,
        dropoffLocationId: hub.id,
        pickupAt: pickupActive,
        dropoffAt: dropoffDue,
        driverOption: 'SELF_DRIVE',
        extraIds: [],
      },
    });
    assert.equal(bk2.status, 201);

    await simulateVerifiedPaymentForTest(bk2.body.data.id, custToken, 'CARD');
    const started2 = await apiReq(`/api/admin/bookings/${bk2.body.data.id}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'ACTIVE' },
    });
    assert.equal(started2.status, 200);

    const notifsFinal = await apiReq('/api/notifications', { token: custToken });
    const finalTypes = notifsFinal.body.data.map((n: { type: string }) => n.type);
    assert.ok(finalTypes.includes('BOOKING_CANCELLED'));
    assert.ok(finalTypes.includes('REFUND_STATUS'));
    assert.ok(finalTypes.includes('RETURN_REMINDER'));

    // Mark single notification read + mark all read
    const unreadBefore = notifsFinal.body.data.filter((n: { isRead: boolean }) => !n.isRead);
    assert.ok(unreadBefore.length >= 2);
    const markOne = await apiReq(`/api/notifications/${unreadBefore[0].id}/read`, {
      method: 'PATCH',
      token: custToken,
    });
    assert.equal(markOne.status, 200);

    const afterOne = await apiReq('/api/notifications', { token: custToken });
    const unreadAfterOne = afterOne.body.data.filter((n: { isRead: boolean }) => !n.isRead);
    assert.equal(unreadAfterOne.length, unreadBefore.length - 1);

    const markAll = await apiReq('/api/notifications/read-all', { method: 'POST', token: custToken });
    assert.equal(markAll.status, 200);

    const afterAll = await apiReq('/api/notifications', { token: custToken });
    const unreadAfterAll = afterAll.body.data.filter((n: { isRead: boolean }) => !n.isRead);
    assert.equal(unreadAfterAll.length, 0);
  });

  it('builds deterministic BookingTimeline showing only verified booking and payment stages', () => {
    const pending = makeSampleBooking({ status: 'PENDING_PAYMENT', payments: [], refunds: [] });
    const pendingKeys = buildBookingTimeline(pending).map((s) => s.key);
    assert.deepEqual(pendingKeys, ['booking_requested']);

    const confirmedUnpaid = makeSampleBooking({ status: 'CONFIRMED', payments: [], refunds: [] });
    assert.deepEqual(
      buildBookingTimeline(confirmedUnpaid).map((s) => s.key),
      ['booking_requested', 'booking_confirmed', 'vehicle_ready_for_pickup']
    );

    const confirmedPaid = makeSampleBooking({ status: 'CONFIRMED' });
    assert.deepEqual(
      buildBookingTimeline(confirmedPaid).map((s) => s.key),
      ['booking_requested', 'booking_confirmed', 'payment_completed', 'vehicle_ready_for_pickup']
    );

    const completed = makeSampleBooking({ status: 'COMPLETED' });
    assert.deepEqual(
      buildBookingTimeline(completed).map((s) => s.key),
      [
        'booking_requested',
        'booking_confirmed',
        'payment_completed',
        'vehicle_ready_for_pickup',
        'rental_active',
        'vehicle_returned',
        'rental_completed',
      ]
    );

    const cancelledRefunded = makeSampleBooking({
      status: 'CANCELLED',
      cancellationReason: 'Plan changed',
      cancelledAt: '2026-12-05T12:00:00.000Z',
      payments: [
        {
          id: 'pay-1',
          amountLkr: 80325,
          method: 'CARD',
          status: 'REFUNDED',
          provider: 'PAYHERE_LK',
          transactionRef: 'TXN-992184',
          paidAt: '2026-12-05T09:05:00.000Z',
        },
      ],
      refunds: [
        {
          id: 'ref-1',
          amountLkr: 80325,
          reason: 'Plan changed',
          status: 'PROCESSED',
          refundRef: 'RFD-1122',
          processedAt: '2026-12-05T12:00:00.000Z',
        },
      ],
    });
    assert.deepEqual(
      buildBookingTimeline(cancelledRefunded).map((s) => s.key),
      ['booking_requested', 'payment_completed', 'booking_cancelled']
    );
  });

  it('generates valid standards-compliant PDF bytes for digital rental agreements with Draft notice and real booking data', () => {
    const booking = makeSampleBooking();
    const pdfBytes = generateRentalAgreementPdfBytes(booking, {
      id: 'prof-1',
      userId: 'usr-1',
      nicOrPassport: '199421800451',
      driverLicenseNo: 'B4419201',
      licenseExpiry: null,
      address: 'Colombo 07',
      emergencyContact: '+94770001111',
      licenseDocKey: null,
      kycStatus: 'VERIFIED',
      city: 'Colombo',
    });

    const text = new TextDecoder('latin1').decode(pdfBytes);
    assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF header must start with %PDF-1.4');
    assert.ok(text.trimEnd().endsWith('%%EOF'), 'PDF trailer must end with %%EOF');
    assert.ok(text.includes('xref\n'), 'PDF must contain xref table');
    assert.ok(text.includes('DRAFT SAMPLE AGREEMENT'), 'PDF must clearly mark sample agreement as draft');
    assert.ok(text.includes('DRV-2026-8841'), 'PDF must embed real booking reference');
    assert.ok(text.includes('WP CAR-4421'), 'PDF must embed vehicle plate number');
    assert.ok(text.includes('Kasun Jayawardena'), 'PDF must embed customer name');
    assert.ok(text.includes('B4419201'), 'PDF must embed customer driver license');
    assert.ok(text.includes('Renter Signature:'), 'PDF must include signature fields');
  });

  it('formats booking data into a structured printable HTML template via generateRentalAgreement(booking) with HTML escaping', () => {
    const booking = makeSampleBooking({
      notes: '<script>alert("xss")</script> Late arrival UL504',
    });

    const html = generateRentalAgreement(booking);
    assert.ok(html.startsWith('<!doctype html>'), 'Template must start with HTML5 doctype');
    assert.ok(html.includes('@media print'), 'Template must include printable media stylesheet');
    assert.ok(html.includes('DRV-2026-8841'), 'Template must include booking reference');
    assert.ok(html.includes('WP CAR-4421'), 'Template must include vehicle plate number');
    assert.ok(html.includes('Kasun Jayawardena'), 'Template must include customer name');
    assert.ok(html.includes('Bandaranaike Intl Airport (BIA)'), 'Template must include pickup/return hub');
    assert.ok(html.includes('DRAFT SAMPLE AGREEMENT'), 'Template must preserve draft notice');
    assert.ok(html.includes('Renter Signature'), 'Template must include signature block');
    assert.ok(!html.includes('<script>alert("xss")</script>'), 'Dynamic fields must be HTML-escaped');
    assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'), 'Escaped note must be preserved safely');
  });

  it('maps booking statuses to distinct color-coded badge classes for light and dark modes', () => {
    const confirmed = getBookingStatusBadgeClasses('CONFIRMED');
    const pending = getBookingStatusBadgeClasses('PENDING_PAYMENT');
    const active = getBookingStatusBadgeClasses('ACTIVE');
    const completed = getBookingStatusBadgeClasses('COMPLETED');
    const cancelled = getBookingStatusBadgeClasses('CANCELLED');

    assert.ok(confirmed.includes('bg-[#ECFDF5]'));
    assert.ok(pending.includes('bg-[#FFFBEB]'));
    assert.ok(active.includes('bg-[#F0FDFA]'));
    assert.ok(completed.includes('bg-[#F3F3EF]'));
    assert.ok(cancelled.includes('bg-[#FEF2F2]'));
  });

  it('categorizes Admin daily operations queues, overdue returns, maintenance queue, and ledger search/filter/sort', () => {
    const refNow = new Date(2026, 11, 10, 14, 0, 0); // Dec 10, 2026 14:00 local

    const pickupToday = makeSampleBooking({
      id: 'b-pickup',
      bookingCode: 'DRV-PICKUP',
      status: 'CONFIRMED',
      pickupAt: new Date(2026, 11, 10, 16, 0, 0).toISOString(),
      dropoffAt: new Date(2026, 11, 12, 10, 0, 0).toISOString(),
      totalAmountLkr: 50000,
    });

    const returnToday = makeSampleBooking({
      id: 'b-return',
      bookingCode: 'DRV-RETURN',
      status: 'ACTIVE',
      pickupAt: new Date(2026, 11, 8, 10, 0, 0).toISOString(),
      dropoffAt: new Date(2026, 11, 10, 18, 0, 0).toISOString(),
      totalAmountLkr: 70000,
    });

    const overdueActive = makeSampleBooking({
      id: 'b-overdue',
      bookingCode: 'DRV-OVERDUE',
      status: 'ACTIVE',
      pickupAt: new Date(2026, 11, 7, 9, 0, 0).toISOString(),
      dropoffAt: new Date(2026, 11, 10, 11, 0, 0).toISOString(), // 3 hours overdue
      totalAmountLkr: 95000,
    });

    const pendingHold = makeSampleBooking({
      id: 'b-pending',
      bookingCode: 'DRV-PENDING',
      status: 'PENDING_PAYMENT',
      pickupLocationId: 'loc-kdy',
      dropoffLocationId: 'loc-kdy',
      pickupAt: new Date(2026, 11, 15, 9, 0, 0).toISOString(),
      dropoffAt: new Date(2026, 11, 17, 9, 0, 0).toISOString(),
      totalAmountLkr: 40000,
    });

    const fleet: VehicleRecord[] = [
      {
        ...pickupToday.vehicle!,
        id: 'veh-maint',
        plateNumber: 'WP MNT-9090',
        status: 'MAINTENANCE',
      },
      {
        ...pickupToday.vehicle!,
        id: 'veh-ok',
        plateNumber: 'WP OK-1010',
        status: 'AVAILABLE',
      },
    ];

    const maint: MaintenanceRecordDto[] = [
      {
        id: 'mnt-1',
        vehicleId: 'veh-maint',
        vehicleName: 'Toyota Corolla Cross Hybrid',
        title: '40,000km Hybrid Battery Check',
        description: 'Scheduled diagnostic',
        serviceCenter: 'Colombo Workshop',
        costLkr: 35000,
        odometerKm: 40100,
        scheduledAt: refNow.toISOString(),
        completedAt: null,
        status: 'IN_PROGRESS',
        createdAt: refNow.toISOString(),
      },
    ];

    const queues = categorizeAdminQueues(
      [pickupToday, returnToday, overdueActive, pendingHold],
      fleet,
      maint,
      refNow
    );

    assert.deepEqual(queues.todaysPickups.map((b) => b.id), ['b-pickup']);
    assert.deepEqual(queues.todaysReturns.map((b) => b.id), ['b-overdue', 'b-return']);
    assert.deepEqual(queues.pendingReservations.map((b) => b.id), ['b-pending']);
    assert.deepEqual(queues.activeRentals.map((b) => b.id), ['b-overdue', 'b-return']);
    assert.equal(queues.overdueReturns.length, 1);
    assert.equal(queues.overdueReturns[0].booking.id, 'b-overdue');
    assert.equal(queues.overdueReturns[0].overdueHours, 3);
    assert.equal(queues.vehiclesRequiringMaintenance.length, 1);
    assert.equal(queues.vehiclesRequiringMaintenance[0].vehicle.id, 'veh-maint');

    // Filter & sort ledger
    const sortedByValue = filterAndSortAdminBookings(
      [pickupToday, returnToday, overdueActive, pendingHold],
      {
        search: '',
        statusFilter: 'ALL',
        queuePreset: 'ALL',
        locationId: '',
        sort: 'TOTAL_DESC',
        now: refNow,
      }
    );
    assert.deepEqual(
      sortedByValue.map((b) => b.id),
      ['b-overdue', 'b-return', 'b-pickup', 'b-pending']
    );

    const kandySearch = filterAndSortAdminBookings(
      [pickupToday, returnToday, overdueActive, pendingHold],
      {
        search: 'drv-pending',
        statusFilter: 'PENDING_PAYMENT',
        queuePreset: 'PENDING',
        locationId: 'loc-kdy',
        sort: 'PICKUP_ASC',
        now: refNow,
      }
    );
    assert.deepEqual(kandySearch.map((b) => b.id), ['b-pending']);
  });
});
