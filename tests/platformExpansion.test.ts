import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/server/app.ts';
import { getRepository, resetRepositoryCacheForTest } from '../src/server/db/repository.ts';

const PNG_1X1_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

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
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return { status: res.status, headers: res.headers, body: await res.json() };
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, body: null, raw: buffer };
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


describe('DRIVORA Ultimate Platform Expansion & BI Upgrade Suite', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.DIRECT_URL;
    delete process.env.ADMIN_BOOTSTRAP_SECRET;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    process.env.NODE_ENV = 'test';
    process.env.VERCEL = '0';
    resetRepositoryCacheForTest();
  });

  async function setupActors() {
    const adminReg = await apiReq('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: { email: 'ops-exp@drivora.lk', password: 'AdminPassword123!', fullName: 'DRIVORA Lead' },
    });
    assert.equal(adminReg.status, 201);

    const custReg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: { email: 'kavinda@drivora.lk', password: 'DriverPassword123!', fullName: 'Kavinda Perera' },
    });
    assert.equal(custReg.status, 201);

    const otherReg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: { email: 'other-user@drivora.lk', password: 'DriverPassword123!', fullName: 'Other User' },
    });
    assert.equal(otherReg.status, 201);

    const meta = await apiReq('/api/vehicles/meta');
    const vehicles = await apiReq('/api/vehicles');
    return {
      adminToken: adminReg.body.data.token as string,
      adminId: adminReg.body.data.user.id as string,
      custToken: custReg.body.data.token as string,
      custId: custReg.body.data.user.id as string,
      otherToken: otherReg.body.data.token as string,
      otherId: otherReg.body.data.user.id as string,
      vehicles: vehicles.body.data as Array<{ id: string; categoryId: string; locationId: string }>,
      locations: meta.body.data.locations as Array<{ id: string; code: string }>,
      categories: meta.body.data.categories as Array<{ id: string; slug: string }>,
    };
  }

  it('blocks booking when vehicle has EXPIRED compliance doc, scans expiries, and unblocks after renewal', async () => {
    const { adminToken, custToken, vehicles, locations } = await setupActors();
    const targetVehicle = vehicles[0];
    const hub = locations[0];

    const pastIso = new Date(Date.now() - 2 * 86400000).toISOString();
    const expiredDoc = await apiReq('/api/compliance', {
      method: 'POST',
      token: adminToken,
      body: {
        vehicleId: targetVehicle.id,
        docType: 'INSURANCE',
        title: 'Commercial Motor Policy 2025',
        referenceNumber: 'SLI-8812',
        expiresAt: pastIso,
      },
    });
    assert.equal(expiredDoc.status, 201);
    assert.equal(expiredDoc.body.data.status, 'EXPIRED');

    const scanRes = await apiReq('/api/compliance/scan-expiries', {
      method: 'POST',
      token: adminToken,
      body: { alertWindowDays: 30 },
    });
    assert.equal(scanRes.status, 200);
    assert.ok(scanRes.body.data.alertsGenerated >= 1);

    const pickupAt = new Date(Date.now() + 2 * 86400000).toISOString();
    const dropoffAt = new Date(Date.now() + 4 * 86400000).toISOString();
    const blockedBooking = await apiReq('/api/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: targetVehicle.id,
        pickupLocationId: hub.id,
        dropoffLocationId: hub.id,
        pickupAt,
        dropoffAt,
        driverOption: 'SELF_DRIVE',
        extraIds: [],
      },
    });
    assert.equal(blockedBooking.status, 409);
    assert.match(blockedBooking.body.error.message, /expired mandatory compliance/i);

    const futureIso = new Date(Date.now() + 180 * 86400000).toISOString();
    const renewed = await apiReq(`/api/compliance/${expiredDoc.body.data.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        expiresAt: futureIso,
        verify: true,
        renewalNotes: 'Renewed policy verified',
      },
    });
    assert.equal(renewed.status, 200);
    assert.equal(renewed.body.data.status, 'VALID');

    const okBooking = await apiReq('/api/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: targetVehicle.id,
        pickupLocationId: hub.id,
        dropoffLocationId: hub.id,
        pickupAt,
        dropoffAt,
        driverOption: 'SELF_DRIVE',
        extraIds: [],
      },
    });
    assert.equal(okBooking.status, 201);
  });

  it('computes dynamic pricing with promo ISLAND10 & BIA delivery fee, earns loyalty points on payment, and redeems points', async () => {
    const { custToken, vehicles, locations } = await setupActors();
    const vehicle = vehicles[0];
    const hub = locations[0];

    const pickupAt = new Date(Date.now() + 3 * 86400000).toISOString();
    const dropoffAt = new Date(Date.now() + 6 * 86400000).toISOString();

    const quote = await apiReq('/api/pricing/quote', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: vehicle.id,
        pickupAt,
        dropoffAt,
        driverOption: 'SELF_DRIVE',
        extraIds: [],
        pickupLocationId: hub.id,
        promoCode: 'ISLAND10',
        delivery: { locationType: 'AIRPORT_BIA', meetAndGreet: true },
      },
    });
    assert.equal(quote.status, 200);
    assert.ok(quote.body.data.deliveryFeeLkr > 0, 'BIA airport delivery + meet-and-greet should charge delivery fee');
    assert.ok(quote.body.data.promoDiscountLkr > 0, 'ISLAND10 promo code should apply discount');

    const bk1 = await apiReq('/api/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: vehicle.id,
        pickupLocationId: hub.id,
        dropoffLocationId: hub.id,
        pickupAt,
        dropoffAt,
        driverOption: 'SELF_DRIVE',
        extraIds: [],
        promoCode: 'ISLAND10',
        delivery: { locationType: 'AIRPORT_BIA', flightNumber: 'UL504', meetAndGreet: true },
      },
    });
    assert.equal(bk1.status, 201);
    assert.equal(bk1.body.data.deliveryFeeLkr, quote.body.data.deliveryFeeLkr);

    const paid1 = await simulateVerifiedPaymentForTest(bk1.body.data.id, custToken, 'CARD');
    assert.equal(paid1.status, 200);

    const rewardsRes = await apiReq('/api/rewards/me', { token: custToken });
    assert.equal(rewardsRes.status, 200);
    const earnedBalance = rewardsRes.body.data.account.pointsBalance as number;
    assert.ok(earnedBalance > 0, 'Payment confirmation must credit loyalty points');

    // Redeem 20 points on a second booking
    const redeemPts = Math.min(20, earnedBalance);
    const pickup2 = new Date(Date.now() + 10 * 86400000).toISOString();
    const dropoff2 = new Date(Date.now() + 12 * 86400000).toISOString();
    const bk2 = await apiReq('/api/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: vehicle.id,
        pickupLocationId: hub.id,
        dropoffLocationId: hub.id,
        pickupAt: pickup2,
        dropoffAt: dropoff2,
        driverOption: 'SELF_DRIVE',
        extraIds: [],
        redeemLoyaltyPoints: redeemPts,
      },
    });
    assert.equal(bk2.status, 201);
    assert.equal(bk2.body.data.loyaltyPointsRedeemed, redeemPts);
    assert.ok(bk2.body.data.loyaltyDiscountLkr > 0);
  });

  it('enforces staged handover gates, private inspection photo authorization, customer ack, deposit deduction rules, and completed-only 5-category reviews', async () => {
    const { adminToken, custToken, custId, otherToken, vehicles, locations } = await setupActors();
    const vehicle = vehicles[0];
    const hub = locations[0];

    const pickupAt = new Date(Date.now() + 1 * 86400000).toISOString();
    const dropoffAt = new Date(Date.now() + 3 * 86400000).toISOString();

    const bk = await apiReq('/api/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: vehicle.id,
        pickupLocationId: hub.id,
        dropoffLocationId: hub.id,
        pickupAt,
        dropoffAt,
        driverOption: 'SELF_DRIVE',
        extraIds: [],
      },
    });
    assert.equal(bk.status, 201);
    const bookingId = bk.body.data.id as string;

    await simulateVerifiedPaymentForTest(bookingId, custToken, 'CARD');

    // Review must be rejected before COMPLETED status
    const earlyReview = await apiReq('/api/reviews', {
      method: 'POST',
      token: custToken,
      body: {
        bookingId,
        rating: 5,
        ratingCondition: 5,
        ratingCleanliness: 5,
        ratingPickup: 5,
        ratingReturn: 5,
        ratingCommunication: 5,
        title: 'Great ride',
        comment: 'Smooth pickup and very clean interior.',
      },
    });
    assert.equal(earlyReview.status, 400);

    // Handover Step 1: BOOKING_CONFIRMED
    const step1 = await apiReq('/api/handover/advance', {
      method: 'POST',
      token: adminToken,
      body: { bookingId, phase: 'PICKUP', stepKey: 'BOOKING_CONFIRMED' },
    });
    assert.equal(step1.status, 200);

    // Step 2: KYC_ELIGIBILITY_CHECK must fail before customer KYC is VERIFIED
    const blockedKycStep = await apiReq('/api/handover/advance', {
      method: 'POST',
      token: adminToken,
      body: { bookingId, phase: 'PICKUP', stepKey: 'KYC_ELIGIBILITY_CHECK' },
    });
    assert.equal(blockedKycStep.status, 400);

    // Verify customer KYC
    const kycVerify = await apiReq(`/api/admin/customers/${custId}/kyc`, {
      method: 'PATCH',
      token: adminToken,
      body: { kycStatus: 'VERIFIED', staffNotes: 'DMT license verified' },
    });
    assert.equal(kycVerify.status, 200);

    for (const stepKey of ['KYC_ELIGIBILITY_CHECK', 'PAYMENT_VERIFIED', 'DELIVERY_DISPATCH', 'DEPOSIT_STATUS']) {
      const res = await apiReq('/api/handover/advance', {
        method: 'POST',
        token: adminToken,
        body: { bookingId, phase: 'PICKUP', stepKey },
      });
      assert.equal(res.status, 200, `Pickup step ${stepKey} should succeed`);
    }

    // Step 6 fails without digital pickup inspection
    const blockedPickupIns = await apiReq('/api/handover/advance', {
      method: 'POST',
      token: adminToken,
      body: { bookingId, phase: 'PICKUP', stepKey: 'PICKUP_INSPECTION' },
    });
    assert.equal(blockedPickupIns.status, 400);

    // Create PICKUP inspection + attach private photo + verify private access controls
    const pickupIns = await apiReq('/api/inspections', {
      method: 'POST',
      token: adminToken,
      body: {
        bookingId,
        inspectionType: 'PICKUP',
        odometerKm: 18500,
        fuelLevelPercent: 100,
        conditionChecklist: {
          tyresOk: true,
          exteriorOk: true,
          interiorOk: true,
          lightsSignalsOk: true,
          accessoriesComplete: true,
          cleanlinessOk: true,
          spareWheelPresent: true,
        },
        damageRecords: [],
        notes: 'Clean handover condition',
        staffAcknowledge: true,
      },
    });
    assert.equal(pickupIns.status, 201);
    const pickupInsId = pickupIns.body.data.id as string;

    const photoAttach = await apiReq(`/api/inspections/${pickupInsId}/photos`, {
      method: 'POST',
      token: adminToken,
      body: {
        section: 'FRONT',
        filename: 'front.png',
        contentType: 'image/png',
        dataBase64: PNG_1X1_BASE64,
        caption: 'Front bumper',
      },
    });
    assert.equal(photoAttach.status, 201);
    const photoId = photoAttach.body.data.photos[0].id as string;

    // Unrelated user rejected (403); booking customer & admin receive binary with private no-store
    const unauthPhoto = await apiReq(`/api/inspections/${pickupInsId}/photos/${photoId}`, {
      token: otherToken,
    });
    assert.equal(unauthPhoto.status, 403);

    const ownerPhoto = await apiReq(`/api/inspections/${pickupInsId}/photos/${photoId}`, {
      token: custToken,
    });
    assert.equal(ownerPhoto.status, 200);
    assert.equal(ownerPhoto.headers.get('cache-control'), 'private, no-store');

    const step6 = await apiReq('/api/handover/advance', {
      method: 'POST',
      token: adminToken,
      body: { bookingId, phase: 'PICKUP', stepKey: 'PICKUP_INSPECTION' },
    });
    assert.equal(step6.status, 200);

    // Step 7 requires customer acknowledgement
    const blockedCustAck = await apiReq('/api/handover/advance', {
      method: 'POST',
      token: adminToken,
      body: { bookingId, phase: 'PICKUP', stepKey: 'CUSTOMER_ACK' },
    });
    assert.equal(blockedCustAck.status, 400);

    const ackRes = await apiReq(`/api/inspections/${pickupInsId}/acknowledge`, {
      method: 'POST',
      token: custToken,
      body: { note: 'Condition noted accurately' },
    });
    assert.equal(ackRes.status, 200);

    for (const stepKey of ['CUSTOMER_ACK', 'STAFF_ACK', 'KEYS_HANDED_OVER']) {
      const res = await apiReq('/api/handover/advance', {
        method: 'POST',
        token: adminToken,
        body: { bookingId, phase: 'PICKUP', stepKey },
      });
      assert.equal(res.status, 200, `Pickup step ${stepKey} should succeed`);
    }

    // Create RETURN inspection + acknowledge + test deposit deduction requirement
    const returnIns = await apiReq('/api/inspections', {
      method: 'POST',
      token: adminToken,
      body: {
        bookingId,
        inspectionType: 'RETURN',
        odometerKm: 18940,
        fuelLevelPercent: 95,
        conditionChecklist: {
          tyresOk: true,
          exteriorOk: false,
          interiorOk: true,
          lightsSignalsOk: true,
          accessoriesComplete: true,
          cleanlinessOk: true,
          spareWheelPresent: true,
        },
        damageRecords: [
          {
            id: 'dmg-1',
            section: 'REAR',
            severity: 'MINOR',
            description: 'Small scuff on rear bumper',
            isNewAtReturn: true,
            estimatedRepairLkr: 5000,
          },
        ],
        staffAcknowledge: true,
      },
    });
    assert.equal(returnIns.status, 201);
    const returnInsId = returnIns.body.data.id as string;

    await apiReq(`/api/inspections/${returnInsId}/acknowledge`, {
      method: 'POST',
      token: custToken,
      body: { note: 'Return scuff acknowledged' },
    });

    // Deposit DEDUCTED without reason / evidence must be rejected (400)
    const missingReason = await apiReq(`/api/deposits/${bookingId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { action: 'DEDUCTED', amountLkr: 5000 },
    });
    assert.equal(missingReason.status, 400);

    const validDeduction = await apiReq(`/api/deposits/${bookingId}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        action: 'DEDUCTED',
        amountLkr: 5000,
        deductionReason: 'Minor rear bumper polish per return inspection',
        evidenceInspectionId: returnInsId,
      },
    });
    assert.equal(validDeduction.status, 200);
    assert.equal(validDeduction.body.data.deductedAmountLkr, 5000);

    for (const stepKey of [
      'RETURN_ARRIVAL',
      'ODOMETER_FUEL_RECORDED',
      'RETURN_INSPECTION',
      'DAMAGE_COMPARISON',
      'CUSTOMER_ACK',
      'STAFF_ACK',
      'EXTRAS_FINES_CHECK',
      'DEPOSIT_RECONCILED',
      'VEHICLE_READY_CHECK',
      'RENTAL_CLOSED',
    ]) {
      const res = await apiReq('/api/handover/advance', {
        method: 'POST',
        token: adminToken,
        body: { bookingId, phase: 'RETURN', stepKey },
      });
      assert.equal(res.status, 200, `Return step ${stepKey} should succeed`);
    }

    // Now booking is COMPLETED -> 5-category verified review succeeds & can be moderated
    const revRes = await apiReq('/api/reviews', {
      method: 'POST',
      token: custToken,
      body: {
        bookingId,
        rating: 5,
        ratingCondition: 5,
        ratingCleanliness: 5,
        ratingPickup: 4,
        ratingReturn: 5,
        ratingCommunication: 5,
        title: 'Excellent hybrid for Kandy trip',
        comment: 'Well maintained vehicle and transparent return inspection.',
      },
    });
    assert.equal(revRes.status, 201);
    assert.equal(revRes.body.data.isVerified, true);

    const modRes = await apiReq(`/api/admin/reviews/${revRes.body.data.id}/moderate`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        moderationStatus: 'APPROVED',
        adminResponse: 'Thank you for choosing DRIVORA Sri Lanka.',
      },
    });
    assert.equal(modRes.status, 200);
    assert.equal(modRes.body.data.adminResponse, 'Thank you for choosing DRIVORA Sri Lanka.');
  });

  it('prevents overlapping delivery staff assignments within 2 hours', async () => {
    const { adminToken, adminId, custToken, vehicles, locations } = await setupActors();
    const hub = locations[0];

    const slotA = new Date(Date.now() + 5 * 86400000);
    const slotAEnd = new Date(slotA.getTime() + 2 * 86400000);
    const slotB = new Date(slotA.getTime() + 45 * 60 * 1000); // 45 mins apart -> conflicts!
    const slotBEnd = new Date(slotB.getTime() + 2 * 86400000);

    const bkA = await apiReq('/api/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: vehicles[0].id,
        pickupLocationId: hub.id,
        dropoffLocationId: hub.id,
        pickupAt: slotA.toISOString(),
        dropoffAt: slotAEnd.toISOString(),
        driverOption: 'SELF_DRIVE',
        extraIds: [],
        delivery: { locationType: 'HOTEL', hotelName: 'Galle Face Hotel' },
      },
    });
    const bkB = await apiReq('/api/bookings', {
      method: 'POST',
      token: custToken,
      body: {
        vehicleId: vehicles[1].id,
        pickupLocationId: hub.id,
        dropoffLocationId: hub.id,
        pickupAt: slotB.toISOString(),
        dropoffAt: slotBEnd.toISOString(),
        driverOption: 'SELF_DRIVE',
        extraIds: [],
        delivery: { locationType: 'AIRPORT_BIA', flightNumber: 'SQ468' },
      },
    });
    assert.equal(bkA.status, 201);
    assert.equal(bkB.status, 201);

    const listRes = await apiReq('/api/deliveries', { token: adminToken });
    const deliveries = listRes.body.data as Array<{ id: string; bookingId: string }>;
    const delA = deliveries.find((d) => d.bookingId === bkA.body.data.id)!;
    const delB = deliveries.find((d) => d.bookingId === bkB.body.data.id)!;

    const assignA = await apiReq(`/api/deliveries/${delA.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        deliveryStatus: 'CONFIRMED',
        assignedStaffUserId: adminId,
        assignedStaffName: 'Runner Ruwan',
      },
    });
    assert.equal(assignA.status, 200);

    const conflictB = await apiReq(`/api/deliveries/${delB.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        deliveryStatus: 'CONFIRMED',
        assignedStaffUserId: adminId,
        assignedStaffName: 'Runner Ruwan',
      },
    });
    assert.equal(conflictB.status, 409);
  });

  it('enforces Vehicle Partner approval gate, isolated earnings/payouts, Traffic Fines dispute, and BI CSV export', async () => {
    const { adminToken, custToken, otherToken, categories, locations } = await setupActors();
    const cat = categories[0];
    const loc = locations[0];

    const applyRes = await apiReq('/api/partners/apply', {
      method: 'POST',
      token: custToken,
      body: {
        businessName: 'Serendib Fleet Partners',
        contactPhone: '+94771239988',
        bankAccountSummary: 'Sampath Bank ****4421',
      },
    });
    assert.equal(applyRes.status, 201);
    const partnerId = applyRes.body.data.id as string;
    assert.equal(applyRes.body.data.approvalStatus, 'PENDING_REVIEW');

    // Unapproved partner cannot list vehicle (403)
    const blockedList = await apiReq('/api/partners/vehicles', {
      method: 'POST',
      token: custToken,
      body: {
        plateNumber: 'WP PRT-9981',
        vin: 'PRT-VIN-9981001',
        make: 'Honda',
        model: 'Vezel e:HEV',
        year: 2024,
        transmission: 'AUTOMATIC',
        fuelType: 'HYBRID',
        seats: 5,
        dailyRateLkr: 22000,
        securityDepositLkr: 40000,
        categoryId: cat.id,
        locationId: loc.id,
        description: 'Partner owned hybrid SUV ready for island touring.',
      },
    });
    assert.equal(blockedList.status, 403);

    // Admin approves partner -> partner can list vehicle
    const approveRes = await apiReq(`/api/partners/admin/${partnerId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { approvalStatus: 'APPROVED', commissionPercent: 12 },
    });
    assert.equal(approveRes.status, 200);

    const allowedList = await apiReq('/api/partners/vehicles', {
      method: 'POST',
      token: custToken,
      body: {
        plateNumber: 'WP PRT-9981',
        vin: 'PRT-VIN-9981001',
        make: 'Honda',
        model: 'Vezel e:HEV',
        year: 2024,
        transmission: 'AUTOMATIC',
        fuelType: 'HYBRID',
        seats: 5,
        dailyRateLkr: 22000,
        securityDepositLkr: 40000,
        categoryId: cat.id,
        locationId: loc.id,
        description: 'Partner owned hybrid SUV ready for island touring.',
      },
    });
    assert.equal(allowedList.status, 201);
    const partnerVehicleId = allowedList.body.data.id as string;

    // Other customer rents the partner vehicle -> creates payout entry with PENDING_PROVIDER_CONFIG
    const pickupAt = new Date(Date.now() + 6 * 86400000).toISOString();
    const dropoffAt = new Date(Date.now() + 8 * 86400000).toISOString();
    const partnerBk = await apiReq('/api/bookings', {
      method: 'POST',
      token: otherToken,
      body: {
        vehicleId: partnerVehicleId,
        pickupLocationId: loc.id,
        dropoffLocationId: loc.id,
        pickupAt,
        dropoffAt,
        driverOption: 'SELF_DRIVE',
        extraIds: [],
      },
    });
    assert.equal(partnerBk.status, 201);
    await simulateVerifiedPaymentForTest(partnerBk.body.data.id, otherToken, 'LANKAQR');

    const partnerMe = await apiReq('/api/partners/me', { token: custToken });
    assert.equal(partnerMe.status, 200);
    assert.equal(partnerMe.body.data.vehicles.length, 1);
    assert.equal(partnerMe.body.data.bookings.length, 1);
    assert.equal(partnerMe.body.data.payouts.length, 1);
    assert.equal(partnerMe.body.data.payouts[0].status, 'PENDING_PROVIDER_CONFIG');

    // Traffic fine recorded by admin -> disputed by customer -> resolved by admin
    const fineRes = await apiReq('/api/fines', {
      method: 'POST',
      token: adminToken,
      body: {
        bookingId: partnerBk.body.data.id,
        fineRef: 'SLTP-2026-4410',
        violation: 'Southern Expressway Toll Camera Notice',
        occurredAt: pickupAt,
        amountLkr: 3500,
      },
    });
    assert.equal(fineRes.status, 201);
    const fineId = fineRes.body.data.id as string;

    const disputeRes = await apiReq(`/api/fines/${fineId}/dispute`, {
      method: 'POST',
      token: otherToken,
      body: { disputeNote: 'Timestamp was prior to our airport pickup release.' },
    });
    assert.equal(disputeRes.status, 200);
    assert.equal(disputeRes.body.data.status, 'DISPUTED');

    const resolveFine = await apiReq(`/api/fines/${fineId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'RESOLVED', resolutionNote: 'Confirmed pre-handover timing; waived.' },
    });
    assert.equal(resolveFine.status, 200);
    assert.equal(resolveFine.body.data.status, 'RESOLVED');

    // Admin BI Analytics JSON + CSV export
    const biJson = await apiReq('/api/admin/analytics', { token: adminToken });
    assert.equal(biJson.status, 200);
    assert.ok(biJson.body.data.confirmedRentalRevenueLkr > 0);
    assert.ok(Array.isArray(biJson.body.data.vehiclePerformance));

    const biCsv = await apiReq('/api/admin/analytics?format=csv', { token: adminToken });
    assert.equal(biCsv.status, 200);
    assert.equal(biCsv.headers.get('cache-control'), 'private, no-store');
    assert.match(biCsv.headers.get('content-type') || '', /text\/csv/);
    assert.ok(biCsv.raw?.toString('utf8').includes('GrossBookingRevenue'));
  });
});
