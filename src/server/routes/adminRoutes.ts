import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository } from '../db/repository.ts';
import { requireAdmin } from '../lib/auth.ts';
import { readPrivateAssetFromBlob, uploadAssetToBlob } from '../lib/blob.ts';
import { NotFoundError, ValidationError, type BookingStatus } from '../types.ts';

export const adminRoutes = new Hono();

// Protect every administrator route via server-verified database role check
adminRoutes.use('*', async (c, next) => {
  const admin = await requireAdmin(c);
  c.set('adminUser' as never, admin as never);
  await next();
});

adminRoutes.get('/dashboard', async (c) => {
  const repo = getRepository();
  const stats = await repo.getAdminDashboardStats();
  return c.json({ ok: true, data: stats });
});

adminRoutes.get('/fleet', async (c) => {
  const repo = getRepository();
  const vehicles = await repo.listVehicles({ includeInactive: true });
  return c.json({ ok: true, data: vehicles });
});

const createVehicleSchema = z.object({
  plateNumber: z.string().min(4).max(20),
  vin: z.string().min(6).max(36),
  make: z.string().min(2).max(60),
  model: z.string().min(1).max(80),
  year: z.number().int().min(2015).max(2027),
  transmission: z.enum(['AUTOMATIC', 'MANUAL']),
  fuelType: z.enum(['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC']),
  seats: z.number().int().min(1).max(15),
  luggageCapacity: z.number().int().min(0).max(12).default(3),
  dailyRateLkr: z.number().int().min(1000).max(500000),
  securityDepositLkr: z.number().int().min(5000).max(1000000),
  mileageKm: z.number().int().min(0).default(0),
  categoryId: z.string().min(1),
  locationId: z.string().min(1),
  features: z.array(z.string()).default([]),
  description: z.string().min(10).max(1000),
  isFeatured: z.boolean().optional(),
  imageUrl: z.string().optional(),
});

adminRoutes.post('/fleet', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = createVehicleSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid vehicle payload.', parsed.error.flatten());
  }

  const repo = getRepository();
  const created = await repo.createVehicle(admin.id, parsed.data);
  return c.json({ ok: true, data: created }, 201);
});

const updateVehicleSchema = z.object({
  dailyRateLkr: z.number().int().min(1000).max(500000).optional(),
  securityDepositLkr: z.number().int().min(5000).max(1000000).optional(),
  mileageKm: z.number().int().min(0).optional(),
  status: z.enum(['AVAILABLE', 'MAINTENANCE', 'RETIRED']).optional(),
  locationId: z.string().min(1).optional(),
  description: z.string().min(10).max(1000).optional(),
  isFeatured: z.boolean().optional(),
  isAdminBlocked: z.boolean().optional(),
  blockReason: z.string().max(240).nullable().optional(),
});

adminRoutes.patch('/fleet/:id', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = updateVehicleSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid vehicle update fields.', parsed.error.flatten());
  }

  const repo = getRepository();
  const updated = await repo.updateVehicle(admin.id, c.req.param('id'), parsed.data);
  return c.json({ ok: true, data: updated });
});

const uploadVehicleImageSchema = z.object({
  filename: z.string().min(3).max(120),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(10),
  altText: z.string().min(3).max(160),
  isPrimary: z.boolean().default(true),
});

adminRoutes.post('/fleet/:id/image', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = uploadVehicleImageSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid image upload payload.', parsed.error.flatten());
  }

  const stored = await uploadAssetToBlob({
    filename: parsed.data.filename,
    contentType: parsed.data.contentType,
    dataBase64: parsed.data.dataBase64,
    folder: 'vehicles',
    isPrivate: false,
  });

  const repo = getRepository();
  const vehicle = await repo.addVehicleImage(admin.id, c.req.param('id'), {
    url: stored.url,
    blobKey: stored.blobKey,
    altText: parsed.data.altText,
    isPrimary: parsed.data.isPrimary,
  });

  return c.json({ ok: true, data: vehicle });
});

adminRoutes.delete('/fleet/:id', async (c) => {
  const admin = await requireAdmin(c);
  const repo = getRepository();
  await repo.deleteVehicle(admin.id, c.req.param('id'));
  return c.json({ ok: true, data: { retired: true } });
});

adminRoutes.get('/maintenance', async (c) => {
  const vehicleId = c.req.query('vehicleId');
  const repo = getRepository();
  const records = await repo.listMaintenance(vehicleId || undefined);
  return c.json({ ok: true, data: records });
});

const createMaintenanceSchema = z.object({
  vehicleId: z.string().min(1),
  category: z.string().max(40).optional(),
  title: z.string().min(3).max(140),
  description: z.string().min(5).max(800),
  serviceCenter: z.string().min(2).max(140),
  technicianName: z.string().max(100).optional(),
  costLkr: z.number().int().min(0).max(5000000),
  odometerKm: z.number().int().min(0),
  nextServiceKm: z.number().int().min(0).optional(),
  nextServiceDueAt: z.string().datetime().optional(),
  downtimeHours: z.number().int().min(0).max(2000).optional(),
  scheduledAt: z.string().datetime(),
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED']).default('SCHEDULED'),
});

adminRoutes.post('/maintenance', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = createMaintenanceSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid maintenance record payload.', parsed.error.flatten());
  }

  const repo = getRepository();
  const record = await repo.createMaintenance(admin.id, {
    ...parsed.data,
    scheduledAt: new Date(parsed.data.scheduledAt),
    nextServiceDueAt: parsed.data.nextServiceDueAt
      ? new Date(parsed.data.nextServiceDueAt)
      : undefined,
  });
  return c.json({ ok: true, data: record }, 201);
});

const updateMaintenanceSchema = z.object({
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED']),
  costLkr: z.number().int().min(0).optional(),
  downtimeHours: z.number().int().min(0).max(2000).optional(),
});

adminRoutes.patch('/maintenance/:id', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = updateMaintenanceSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid maintenance status update.', parsed.error.flatten());
  }

  const repo = getRepository();
  const updated = await repo.updateMaintenance(admin.id, c.req.param('id'), parsed.data);
  return c.json({ ok: true, data: updated });
});

adminRoutes.get('/bookings', async (c) => {
  const status = c.req.query('status') as BookingStatus | undefined;
  const repo = getRepository();
  const bookings = await repo.listAllBookings(status || undefined);
  return c.json({ ok: true, data: bookings });
});

const updateBookingStatusSchema = z.object({
  status: z.enum(['PENDING_PAYMENT', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'CANCELLED']),
});

adminRoutes.patch('/bookings/:id/status', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = updateBookingStatusSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid booking status.', parsed.error.flatten());
  }

  const repo = getRepository();
  const updated = await repo.updateBookingStatusAdmin({
    bookingId: c.req.param('id'),
    actorUserId: admin.id,
    status: parsed.data.status,
  });
  return c.json({ ok: true, data: updated });
});

adminRoutes.get('/customers/verifications', async (c) => {
  await requireAdmin(c);
  const repo = getRepository();
  const list = await repo.listCustomerVerifications();
  return c.json({ ok: true, data: list });
});

const reviewKycSchema = z.object({
  kycStatus: z.enum([
    'UNVERIFIED',
    'PENDING_REVIEW',
    'VERIFIED',
    'REJECTED',
    'EXPIRED',
    'REQUIRES_ADDITIONAL_DOCUMENTS',
  ]),
  staffNotes: z.string().max(400).optional(),
});

adminRoutes.patch('/customers/:userId/kyc', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = reviewKycSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid KYC review update.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.reviewCustomerKycAdmin({
    customerUserId: c.req.param('userId'),
    adminUserId: admin.id,
    kycStatus: parsed.data.kycStatus,
    staffNotes: parsed.data.staffNotes,
  });
  return c.json({ ok: true, data: updated });
});

adminRoutes.get('/customers/:userId/document', async (c) => {
  await requireAdmin(c);
  const category = (c.req.query('category') || 'LICENSE').toUpperCase();
  const repo = getRepository();
  const profile = await repo.getCustomerProfile(c.req.param('userId'));
  const docKey =
    category === 'NIC'
      ? profile?.nicDocKey
      : category === 'PASSPORT'
        ? profile?.passportDocKey
        : profile?.licenseDocKey;
  const contentType =
    category === 'NIC'
      ? profile?.nicDocContentType
      : category === 'PASSPORT'
        ? profile?.passportDocContentType
        : profile?.licenseDocContentType;

  if (!docKey) {
    throw new NotFoundError(`Customer ${category} KYC document not found.`);
  }

  const asset = await readPrivateAssetFromBlob(docKey);
  c.header('Content-Type', contentType || asset.contentType);
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Content-Disposition', `inline; filename="customer-kyc-${category.toLowerCase()}"`);
  return c.body(new Uint8Array(asset.buffer));
});
