import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository } from '../db/repository.ts';
import { requireAuth } from '../lib/auth.ts';
import { readPrivateAssetFromBlob, uploadAssetToBlob } from '../lib/blob.ts';
import { ForbiddenError, NotFoundError, ValidationError } from '../types.ts';

export const bookingRoutes = new Hono();
export const paymentRoutes = new Hono();
export const customerRoutes = new Hono();
export const notificationRoutes = new Hono();

const createBookingSchema = z.object({
  vehicleId: z.string().min(1),
  pickupLocationId: z.string().min(1),
  dropoffLocationId: z.string().min(1),
  pickupAt: z.string().datetime(),
  dropoffAt: z.string().datetime(),
  driverOption: z.enum(['SELF_DRIVE', 'WITH_CHAUFFEUR']).default('SELF_DRIVE'),
  extraIds: z.array(z.string()).default([]),
  notes: z.string().max(500).optional(),
  promoCode: z.string().max(40).optional(),
  redeemLoyaltyPoints: z.number().int().min(0).max(50000).optional(),
  insuranceOptionCode: z.string().max(40).optional(),
  delivery: z
    .object({
      locationType: z.enum(['HUB', 'AIRPORT_BIA', 'HOTEL', 'TOURIST_SPOT', 'CUSTOM_ADDRESS']).default('HUB'),
      addressLine: z.string().max(240).optional(),
      hotelName: z.string().max(120).optional(),
      flightNumber: z.string().max(40).optional(),
      arrivalAt: z.string().datetime().optional(),
      instructions: z.string().max(400).optional(),
      meetAndGreet: z.boolean().optional(),
    })
    .optional(),
});

bookingRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const list = await repo.listBookingsForUser(user.id);
  return c.json({ ok: true, data: list });
});

bookingRoutes.post('/', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = createBookingSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid reservation request.', parsed.error.flatten());
  }

  const pickupAt = new Date(parsed.data.pickupAt);
  const dropoffAt = new Date(parsed.data.dropoffAt);
  if (dropoffAt <= pickupAt) {
    throw new ValidationError('Drop-off timestamp must be strictly after pickup timestamp.');
  }

  const repo = getRepository();
  const booking = await repo.createBookingAtomic({
    userId: user.id,
    vehicleId: parsed.data.vehicleId,
    pickupLocationId: parsed.data.pickupLocationId,
    dropoffLocationId: parsed.data.dropoffLocationId,
    pickupAt,
    dropoffAt,
    driverOption: parsed.data.driverOption,
    extraIds: parsed.data.extraIds,
    notes: parsed.data.notes,
    promoCode: parsed.data.promoCode,
    redeemLoyaltyPoints: parsed.data.redeemLoyaltyPoints,
    insuranceOptionCode: parsed.data.insuranceOptionCode,
    delivery: parsed.data.delivery
      ? {
          ...parsed.data.delivery,
          arrivalAt: parsed.data.delivery.arrivalAt
            ? new Date(parsed.data.delivery.arrivalAt)
            : undefined,
        }
      : undefined,
  });

  return c.json({ ok: true, data: booking }, 201);
});

bookingRoutes.get('/:id', async (c) => {
  const user = await requireAuth(c);
  const id = c.req.param('id');
  const repo = getRepository();
  const booking = await repo.getBookingById(id);
  if (!booking) throw new NotFoundError('Reservation not found.');
  if (booking.userId !== user.id && user.role !== 'ADMIN') {
    throw new ForbiddenError('You do not have permission to view this reservation.');
  }
  return c.json({ ok: true, data: booking });
});

const cancelSchema = z.object({
  reason: z.string().min(3).max(300).default('Customer requested cancellation'),
});

bookingRoutes.post('/:id/cancel', async (c) => {
  const user = await requireAuth(c);
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const parsed = cancelSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid cancellation reason.', parsed.error.flatten());
  }

  const repo = getRepository();
  const cancelled = await repo.cancelBookingAtomic({
    bookingId: id,
    actorUserId: user.id,
    isAdmin: user.role === 'ADMIN',
    reason: parsed.data.reason,
  });

  return c.json({ ok: true, data: cancelled });
});

paymentRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const bookings = await repo.listPaymentsForUser(user.id);
  const payments = bookings.flatMap((b) =>
    (b.payments ?? []).map((p) => ({
      ...p,
      bookingId: b.id,
      bookingCode: b.bookingCode,
      vehicleName: b.vehicle ? `${b.vehicle.make} ${b.vehicle.model}` : undefined,
    }))
  );
  return c.json({ ok: true, data: payments });
});

const confirmPaymentSchema = z.object({
  bookingId: z.string().min(1),
  method: z.enum(['CARD', 'LANKAQR', 'BANK_TRANSFER']).default('CARD'),
  provider: z.string().max(40).default('PAYHERE_LK'),
});

paymentRoutes.post('/confirm', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = confirmPaymentSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid payment confirmation payload.', parsed.error.flatten());
  }

  const repo = getRepository();
  const updated = await repo.confirmPaymentAtomic({
    bookingId: parsed.data.bookingId,
    actorUserId: user.id,
    isAdmin: user.role === 'ADMIN',
    method: parsed.data.method,
    provider: parsed.data.provider,
  });

  return c.json({ ok: true, data: updated });
});

customerRoutes.get('/profile', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const profile = await repo.getCustomerProfile(user.id);
  return c.json({ ok: true, data: profile });
});

const profileUpdateSchema = z.object({
  nationalityType: z.enum(['SRI_LANKAN', 'FOREIGN']).optional(),
  nicOrPassport: z.string().min(5).max(32).optional(),
  driverLicenseNo: z.string().min(5).max(32).optional(),
  licenseExpiry: z.string().optional(),
  address: z.string().min(4).max(240).optional(),
  city: z.string().min(2).max(80).optional(),
  emergencyContact: z.string().min(6).max(60).optional(),
});

customerRoutes.put('/profile', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid customer profile details.', parsed.error.flatten());
  }

  const repo = getRepository();
  const updated = await repo.upsertCustomerProfile(user.id, {
    ...parsed.data,
    kycStatus: parsed.data.driverLicenseNo && parsed.data.nicOrPassport ? 'PENDING_REVIEW' : undefined,
  });

  return c.json({ ok: true, data: updated });
});

const additionalDriversSchema = z.object({
  drivers: z
    .array(
      z.object({
        id: z.string().min(1),
        fullName: z.string().min(2).max(120),
        nationalityType: z.enum(['SRI_LANKAN', 'FOREIGN']),
        nicOrPassport: z.string().min(4).max(40),
        driverLicenseNo: z.string().min(4).max(40),
        licenseExpiry: z.string().nullable().default(null),
      })
    )
    .max(4),
});

customerRoutes.put('/additional-drivers', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = additionalDriversSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid additional drivers list.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.updateAdditionalDrivers(user.id, parsed.data.drivers);
  return c.json({ ok: true, data: updated });
});

const privateDocSchema = z.object({
  docCategory: z.enum(['LICENSE', 'NIC', 'PASSPORT']).default('LICENSE'),
  filename: z.string().min(3).max(120),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  dataBase64: z.string().min(10),
});

customerRoutes.post('/documents', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = privateDocSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid identity document payload.', parsed.error.flatten());
  }

  const stored = await uploadAssetToBlob({
    filename: parsed.data.filename,
    contentType: parsed.data.contentType,
    dataBase64: parsed.data.dataBase64,
    folder: 'kyc-private',
    isPrivate: true,
  });

  const repo = getRepository();
  const patch =
    parsed.data.docCategory === 'NIC'
      ? { nicDocKey: stored.blobKey, nicDocContentType: stored.contentType }
      : parsed.data.docCategory === 'PASSPORT'
        ? { passportDocKey: stored.blobKey, passportDocContentType: stored.contentType }
        : { licenseDocKey: stored.blobKey, licenseDocContentType: stored.contentType };

  const profile = await repo.upsertCustomerProfile(user.id, {
    ...patch,
    kycStatus: 'PENDING_REVIEW',
  });

  return c.json({
    ok: true,
    data: {
      profile,
      docCategory: parsed.data.docCategory,
      storageProvider: stored.storageProvider,
      isPrivate: true,
    },
  });
});

customerRoutes.get('/documents', async (c) => {
  const user = await requireAuth(c);
  const category = (c.req.query('category') || 'LICENSE').toUpperCase();
  const repo = getRepository();
  const profile = await repo.getCustomerProfile(user.id);
  const docKey =
    category === 'NIC'
      ? profile?.nicDocKey
      : category === 'PASSPORT'
        ? profile?.passportDocKey
        : profile?.licenseDocKey;
  const docContentType =
    category === 'NIC'
      ? profile?.nicDocContentType
      : category === 'PASSPORT'
        ? profile?.passportDocContentType
        : profile?.licenseDocContentType;

  if (!docKey) {
    throw new NotFoundError(`No ${category} KYC document has been uploaded.`);
  }

  const asset = await readPrivateAssetFromBlob(docKey);
  c.header('Content-Type', docContentType || asset.contentType);
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Content-Disposition', `inline; filename="drivora-kyc-${category.toLowerCase()}"`);
  return c.body(new Uint8Array(asset.buffer));
});

notificationRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const items = await repo.listNotifications(user.id);
  return c.json({ ok: true, data: items });
});

notificationRoutes.patch('/:id/read', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  await repo.markNotificationRead(user.id, c.req.param('id'));
  return c.json({ ok: true, data: { read: true } });
});

notificationRoutes.post('/read-all', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  await repo.markAllNotificationsRead(user.id);
  return c.json({ ok: true, data: { readAll: true } });
});
