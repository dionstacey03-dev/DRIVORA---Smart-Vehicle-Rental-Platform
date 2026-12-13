import crypto from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository } from '../db/repository.ts';
import { requireAdmin, requireAuth } from '../lib/auth.ts';
import { readPrivateAssetFromBlob, uploadAssetToBlob } from '../lib/blob.ts';
import { DEFAULT_BUSINESS_CONFIGS } from '../lib/domainHelpers.ts';
import { ForbiddenError, NotFoundError, ValidationError } from '../types.ts';

export const inspectionRoutes = new Hono();
export const handoverRoutes = new Hono();
export const incidentRoutes = new Hono();
export const roadsideRoutes = new Hono();
export const insuranceRoutes = new Hono();

// ---- 1.1 Digital Vehicle Inspections ----
inspectionRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const bookingId = c.req.query('bookingId') || undefined;
  const vehicleId = c.req.query('vehicleId') || undefined;
  const records = await repo.listInspections({
    bookingId,
    vehicleId,
    userId: user.role === 'ADMIN' ? undefined : user.id,
  });
  return c.json({ ok: true, data: records });
});

inspectionRoutes.get('/:id', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const inspection = await repo.getInspectionById(c.req.param('id'));
  if (!inspection) throw new NotFoundError('Inspection record not found.');
  if (user.role !== 'ADMIN' && inspection.customerId !== user.id) {
    throw new ForbiddenError('You do not have permission to view this inspection report.');
  }
  return c.json({ ok: true, data: inspection });
});

const upsertInspectionSchema = z.object({
  bookingId: z.string().min(1),
  inspectionType: z.enum(['PICKUP', 'RETURN']),
  odometerKm: z.number().int().min(0).max(2000000),
  fuelLevelPercent: z.number().int().min(0).max(100),
  conditionChecklist: z.object({
    tyresOk: z.boolean().default(true),
    exteriorOk: z.boolean().default(true),
    interiorOk: z.boolean().default(true),
    lightsSignalsOk: z.boolean().default(true),
    accessoriesComplete: z.boolean().default(true),
    cleanlinessOk: z.boolean().default(true),
    spareWheelPresent: z.boolean().default(true),
  }),
  damageRecords: z
    .array(
      z.object({
        id: z.string().min(1),
        section: z.string().min(1).max(60),
        severity: z.enum(['MINOR', 'MODERATE', 'MAJOR']),
        description: z.string().min(2).max(400),
        isNewAtReturn: z.boolean().default(false),
        estimatedRepairLkr: z.number().int().min(0).optional(),
      })
    )
    .default([]),
  notes: z.string().max(1000).optional(),
  staffAcknowledge: z.boolean().optional(),
});

inspectionRoutes.post('/', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = upsertInspectionSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid vehicle inspection payload.', parsed.error.flatten());
  }
  const repo = getRepository();
  const record = await repo.upsertInspectionAdmin(admin.id, parsed.data);
  return c.json({ ok: true, data: record }, 201);
});

const inspectionPhotoSchema = z.object({
  section: z.enum(['FRONT', 'REAR', 'LEFT', 'RIGHT', 'INTERIOR', 'ODOMETER', 'DAMAGE']),
  filename: z.string().min(3).max(120),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(10),
  caption: z.string().max(200).optional(),
});

inspectionRoutes.post('/:id/photos', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = inspectionPhotoSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid inspection photo upload.', parsed.error.flatten());
  }

  const stored = await uploadAssetToBlob({
    filename: parsed.data.filename,
    contentType: parsed.data.contentType,
    dataBase64: parsed.data.dataBase64,
    folder: 'inspections-private',
    isPrivate: true,
  });

  const repo = getRepository();
  const updated = await repo.attachInspectionPhotoAdmin(admin.id, c.req.param('id'), {
    id: crypto.randomUUID(),
    section: parsed.data.section,
    blobKey: stored.blobKey,
    contentType: stored.contentType,
    caption: parsed.data.caption,
    uploadedAt: new Date().toISOString(),
  });

  return c.json({ ok: true, data: updated }, 201);
});

inspectionRoutes.get('/:id/photos/:photoId', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const inspection = await repo.getInspectionById(c.req.param('id'));
  if (!inspection) throw new NotFoundError('Inspection record not found.');
  if (user.role !== 'ADMIN' && inspection.customerId !== user.id) {
    throw new ForbiddenError('Unauthorized access to private inspection photograph.');
  }

  const photo = inspection.photos.find((p) => p.id === c.req.param('photoId'));
  if (!photo) throw new NotFoundError('Inspection photograph not found.');

  const asset = await readPrivateAssetFromBlob(photo.blobKey);
  c.header('Content-Type', photo.contentType || asset.contentType);
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  return c.body(new Uint8Array(asset.buffer));
});

const ackSchema = z.object({
  note: z.string().max(400).optional(),
});

inspectionRoutes.post('/:id/acknowledge', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => ({}));
  const parsed = ackSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid acknowledgement note.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.acknowledgeInspectionCustomer({
    inspectionId: c.req.param('id'),
    customerUserId: user.id,
    note: parsed.data.note,
  });
  return c.json({ ok: true, data: updated });
});

// ---- 1.2 Staged Handover Checklists ----
handoverRoutes.get('/', async (c) => {
  await requireAdmin(c);
  const repo = getRepository();
  const records = await repo.listAllHandovers();
  return c.json({ ok: true, data: records });
});

handoverRoutes.get('/booking/:bookingId', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const booking = await repo.getBookingById(c.req.param('bookingId'));
  if (!booking) throw new NotFoundError('Booking not found.');
  if (user.role !== 'ADMIN' && booking.userId !== user.id) {
    throw new ForbiddenError('You do not have permission to view this handover status.');
  }
  const records = await repo.getBookingHandovers(booking.id);
  return c.json({ ok: true, data: records });
});

const advanceHandoverSchema = z.object({
  bookingId: z.string().min(1),
  phase: z.enum(['PICKUP', 'RETURN']),
  stepKey: z.string().min(2).max(60),
  notes: z.string().max(400).optional(),
});

handoverRoutes.post('/advance', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = advanceHandoverSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid handover progression payload.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.advanceHandoverStep({
    bookingId: parsed.data.bookingId,
    phase: parsed.data.phase,
    stepKey: parsed.data.stepKey,
    actorUserId: admin.id,
    isAdmin: true,
    notes: parsed.data.notes,
  });
  return c.json({ ok: true, data: updated });
});

// ---- 1.3 Incident Reports ----
incidentRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const bookingId = c.req.query('bookingId') || undefined;
  const list = await repo.listIncidents({
    bookingId,
    userId: user.role === 'ADMIN' ? undefined : user.id,
  });
  return c.json({ ok: true, data: list });
});

const createIncidentSchema = z.object({
  bookingId: z.string().min(1),
  category: z.enum([
    'ACCIDENT',
    'BREAKDOWN',
    'FLAT_TYRE',
    'MECHANICAL',
    'DAMAGE',
    'LOST_KEYS',
    'THEFT',
    'OTHER',
  ]),
  locationText: z.string().min(3).max(240),
  description: z.string().min(8).max(1500),
  occurredAt: z.string().datetime().optional(),
});

incidentRoutes.post('/', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = createIncidentSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid incident report details.', parsed.error.flatten());
  }
  const repo = getRepository();
  const created = await repo.createIncident(user.id, user.role === 'ADMIN', {
    bookingId: parsed.data.bookingId,
    category: parsed.data.category,
    locationText: parsed.data.locationText,
    description: parsed.data.description,
    occurredAt: parsed.data.occurredAt ? new Date(parsed.data.occurredAt) : new Date(),
  });
  return c.json({ ok: true, data: created }, 201);
});

const incidentPhotoSchema = z.object({
  filename: z.string().min(3).max(120),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(10),
});

incidentRoutes.post('/:id/photos', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = incidentPhotoSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid incident photo payload.', parsed.error.flatten());
  }
  const stored = await uploadAssetToBlob({
    filename: parsed.data.filename,
    contentType: parsed.data.contentType,
    dataBase64: parsed.data.dataBase64,
    folder: 'incidents-private',
    isPrivate: true,
  });

  const repo = getRepository();
  const updated = await repo.attachIncidentPhoto(user.id, user.role === 'ADMIN', c.req.param('id'), {
    id: crypto.randomUUID(),
    blobKey: stored.blobKey,
    contentType: stored.contentType,
    uploadedAt: new Date().toISOString(),
  });
  return c.json({ ok: true, data: updated }, 201);
});

incidentRoutes.get('/:id/photos/:photoId', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const incident = await repo.getIncidentById(c.req.param('id'));
  if (!incident) throw new NotFoundError('Incident report not found.');
  if (user.role !== 'ADMIN' && incident.reporterUserId !== user.id) {
    throw new ForbiddenError('Unauthorized access to incident photograph.');
  }
  const photo = incident.photoBlobKeys.find((p) => p.id === c.req.param('photoId'));
  if (!photo) throw new NotFoundError('Incident photograph not found.');
  const asset = await readPrivateAssetFromBlob(photo.blobKey);
  c.header('Content-Type', photo.contentType || asset.contentType);
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  return c.body(new Uint8Array(asset.buffer));
});

const updateIncidentSchema = z.object({
  status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
  assignedStaffUserId: z.string().nullable().optional(),
  resolutionNotes: z.string().max(1000).optional(),
});

incidentRoutes.patch('/:id', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = updateIncidentSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid incident update payload.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.updateIncidentAdmin(admin.id, c.req.param('id'), parsed.data);
  return c.json({ ok: true, data: updated });
});

// ---- 1.4 Roadside Assistance ----
roadsideRoutes.get('/config', async (c) => {
  const repo = getRepository();
  const config = await repo.getBusinessConfig('roadside', DEFAULT_BUSINESS_CONFIGS.roadside);
  return c.json({ ok: true, data: config });
});

roadsideRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const list = await repo.listRoadsideRequests(user.role === 'ADMIN' ? undefined : user.id);
  return c.json({ ok: true, data: list });
});

const createRoadsideSchema = z.object({
  bookingId: z.string().min(1),
  issueType: z.string().min(3).max(80),
  locationOptIn: z.boolean().default(false),
  sharedLocationText: z.string().max(240).optional(),
  sharedLat: z.number().min(5).max(11).optional(),
  sharedLng: z.number().min(79).max(83).optional(),
  contactPhone: z.string().max(40).optional(),
  notes: z.string().max(600).optional(),
});

roadsideRoutes.post('/', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = createRoadsideSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid roadside assistance request.', parsed.error.flatten());
  }
  const repo = getRepository();
  const created = await repo.createRoadsideRequest(user.id, {
    bookingId: parsed.data.bookingId,
    issueType: parsed.data.issueType,
    locationOptIn: parsed.data.locationOptIn,
    sharedLocationText: parsed.data.locationOptIn ? parsed.data.sharedLocationText : undefined,
    sharedLat: parsed.data.locationOptIn ? parsed.data.sharedLat : undefined,
    sharedLng: parsed.data.locationOptIn ? parsed.data.sharedLng : undefined,
    contactPhone: parsed.data.contactPhone,
    notes: parsed.data.notes,
  });
  return c.json({ ok: true, data: created }, 201);
});

const updateRoadsideSchema = z.object({
  status: z.enum(['REQUESTED', 'DISPATCH_PENDING', 'ASSISTED', 'RESOLVED', 'CANCELLED']),
  staffNotes: z.string().max(600).optional(),
});

roadsideRoutes.patch('/:id', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = updateRoadsideSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid roadside status update.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.updateRoadsideRequestAdmin(admin.id, c.req.param('id'), parsed.data);
  return c.json({ ok: true, data: updated });
});

// ---- 1.5 Insurance & Protection Plans ----
insuranceRoutes.get('/', async (c) => {
  const repo = getRepository();
  const config = await repo.getBusinessConfig('insurance', DEFAULT_BUSINESS_CONFIGS.insurance);
  return c.json({ ok: true, data: config });
});
