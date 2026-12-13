import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository } from '../db/repository.ts';
import { requireAdmin, requireAuth, requirePartnerOrAdmin } from '../lib/auth.ts';
import { readPrivateAssetFromBlob, uploadAssetToBlob } from '../lib/blob.ts';
import { ForbiddenError, NotFoundError, ValidationError, type BookingStatus } from '../types.ts';

export const itineraryRoutes = new Hono();
export const complianceRoutes = new Hono();
export const adminExpansionRoutes = new Hono();

// ---- Module 6: Saved Itineraries ----
itineraryRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const list = await repo.listSavedItineraries(user.id);
  return c.json({ ok: true, data: list });
});

const createItinerarySchema = z.object({
  title: z.string().min(3).max(160),
  originCity: z.string().min(2).max(120),
  destinationCity: z.string().min(2).max(120),
  recommendedVehicleId: z.string().nullable().optional(),
  estimatedDays: z.number().int().min(1).max(30),
  estimatedBudgetLkr: z.number().int().min(0).max(50000000),
  aiNotes: z.string().max(1500).optional(),
  stops: z
    .array(
      z.object({
        day: z.number().int().min(1).max(30),
        location: z.string().min(1).max(160),
        highlights: z.string().min(1).max(400),
        accommodationArea: z.string().max(160).default(''),
        fuelOrChargeTip: z.string().max(240).default(''),
      })
    )
    .default([]),
});

itineraryRoutes.post('/', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = createItinerarySchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid itinerary payload.', parsed.error.flatten());
  }
  const repo = getRepository();
  const saved = await repo.createSavedItinerary(user.id, parsed.data);
  return c.json({ ok: true, data: saved }, 201);
});

itineraryRoutes.delete('/:id', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  await repo.deleteSavedItinerary(user.id, c.req.param('id'));
  return c.json({ ok: true, data: { deleted: true } });
});

// ---- Modules 8 & 16: Vehicle Compliance Documents & Expiry Scanning ----
complianceRoutes.get('/', async (c) => {
  const user = await requirePartnerOrAdmin(c);
  const repo = getRepository();
  const vehicleId = c.req.query('vehicleId') || undefined;
  const docs = await repo.listComplianceDocuments(vehicleId);
  if (user.role === 'ADMIN') {
    return c.json({ ok: true, data: docs });
  }
  const partner = await repo.getPartnerByUserId(user.id);
  if (!partner) {
    return c.json({ ok: true, data: [] });
  }
  const partnerVehicles = await repo.listPartnerVehicles(partner.id);
  const allowedVehicleIds = new Set(partnerVehicles.map((v) => v.id));
  return c.json({
    ok: true,
    data: docs.filter((d) => allowedVehicleIds.has(d.vehicleId)),
  });
});

const createComplianceSchema = z.object({
  vehicleId: z.string().min(1),
  docType: z.enum([
    'INSURANCE',
    'REVENUE_LICENCE',
    'EMISSION_CERT',
    'REGISTRATION',
    'PARTNER_AGREEMENT',
    'OTHER',
  ]),
  title: z.string().min(3).max(160),
  referenceNumber: z.string().max(80).optional(),
  issuedAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime(),
  renewalNotes: z.string().max(400).optional(),
  document: z
    .object({
      filename: z.string().min(3).max(120),
      contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
      dataBase64: z.string().min(10),
    })
    .optional(),
});

complianceRoutes.post('/', async (c) => {
  const user = await requirePartnerOrAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = createComplianceSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid compliance document payload.', parsed.error.flatten());
  }

  let blobKey: string | undefined;
  let contentType: string | undefined;
  if (parsed.data.document) {
    const stored = await uploadAssetToBlob({
      filename: parsed.data.document.filename,
      contentType: parsed.data.document.contentType,
      dataBase64: parsed.data.document.dataBase64,
      folder: 'compliance-private',
      isPrivate: true,
    });
    blobKey = stored.blobKey;
    contentType = stored.contentType;
  }

  const repo = getRepository();
  const created = await repo.createComplianceDocument(user.id, user.role === 'ADMIN', {
    vehicleId: parsed.data.vehicleId,
    docType: parsed.data.docType,
    title: parsed.data.title,
    referenceNumber: parsed.data.referenceNumber,
    blobKey,
    contentType,
    issuedAt: parsed.data.issuedAt ? new Date(parsed.data.issuedAt) : undefined,
    expiresAt: new Date(parsed.data.expiresAt),
    renewalNotes: parsed.data.renewalNotes,
  });
  return c.json({ ok: true, data: created }, 201);
});

complianceRoutes.get('/:id/document', async (c) => {
  const user = await requirePartnerOrAdmin(c);
  const repo = getRepository();
  const doc = await repo.getComplianceDocumentById(c.req.param('id'));
  if (!doc || !doc.blobKey) {
    throw new NotFoundError('Compliance document file not found.');
  }
  if (user.role !== 'ADMIN') {
    const partner = await repo.getPartnerByUserId(user.id);
    const partnerVehicles = partner ? await repo.listPartnerVehicles(partner.id) : [];
    if (!partnerVehicles.some((v) => v.id === doc.vehicleId)) {
      throw new ForbiddenError('Unauthorized access to compliance document.');
    }
  }
  const asset = await readPrivateAssetFromBlob(doc.blobKey);
  c.header('Content-Type', doc.contentType || asset.contentType);
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  return c.body(new Uint8Array(asset.buffer));
});

const patchComplianceSchema = z.object({
  status: z.enum(['VALID', 'EXPIRING_SOON', 'EXPIRED', 'PENDING_VERIFICATION']).optional(),
  expiresAt: z.string().datetime().optional(),
  renewalNotes: z.string().max(400).optional(),
  verify: z.boolean().optional(),
});

complianceRoutes.patch('/:id', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = patchComplianceSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid compliance update payload.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.verifyOrRenewComplianceAdmin(admin.id, c.req.param('id'), {
    status: parsed.data.status,
    expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : undefined,
    renewalNotes: parsed.data.renewalNotes,
    verify: parsed.data.verify,
  });
  return c.json({ ok: true, data: updated });
});

complianceRoutes.post('/scan-expiries', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => ({}));
  const windowDays =
    typeof body?.alertWindowDays === 'number' && body.alertWindowDays > 0
      ? Math.min(90, body.alertWindowDays)
      : 30;
  const repo = getRepository();
  const result = await repo.scanComplianceExpiriesAdmin(admin.id, windowDays);
  return c.json({ ok: true, data: result });
});

// ---- Modules 7, 9, 10, 17: Admin BI Analytics, Pricing Rules, Business Config & Review Moderation ----
adminExpansionRoutes.use('*', async (c, next) => {
  await requireAdmin(c);
  await next();
});

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

adminExpansionRoutes.get('/analytics', async (c) => {
  const fromRaw = c.req.query('from');
  const toRaw = c.req.query('to');
  const vehicleId = c.req.query('vehicleId') || undefined;
  const locationId = c.req.query('locationId') || undefined;
  const status = (c.req.query('status') as BookingStatus | undefined) || undefined;
  const format = c.req.query('format');

  const repo = getRepository();
  const report = await repo.getBusinessIntelligenceAnalytics({
    from: fromRaw ? new Date(fromRaw) : undefined,
    to: toRaw ? new Date(toRaw) : undefined,
    vehicleId,
    locationId,
    status,
  });

  if (format === 'csv') {
    const lines = [
      'Section,Metric,Label,AmountLKR,Count',
      `Summary,GrossBookingRevenue,All Non-Cancelled,${report.grossBookingRevenueLkr},${report.totalBookings}`,
      `Summary,ConfirmedRentalRevenue,Confirmed+Active+Completed,${report.confirmedRentalRevenueLkr},${report.completedBookings}`,
      `Summary,DepositsHeld,Security Deposits Held,${report.depositsHeldLkr},`,
      `Summary,DepositsDeducted,Security Deposits Deducted,${report.depositsDeductedLkr},`,
      `Summary,RefundsProcessed,Cancellation Refunds,${report.refundsProcessedLkr},${report.cancelledBookings}`,
      `Summary,MaintenanceExpense,Fleet Maintenance,${report.maintenanceExpenseLkr},`,
      `Summary,NetOperatingEstimate,Net Operating Estimate,${report.netOperatingEstimateLkr},`,
      ...report.vehiclePerformance.map(
        (v) =>
          `Vehicle,${escapeCsvCell(v.plateNumber)},${escapeCsvCell(v.name)},${v.revenueLkr},${v.bookingsCount}`
      ),
      ...report.locationPerformance.map(
        (l) =>
          `Location,${escapeCsvCell(l.code)},${escapeCsvCell(l.city)},${l.revenueLkr},${l.bookingsCount}`
      ),
    ];
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', 'attachment; filename="drivora-bi-analytics.csv"');
    c.header('Cache-Control', 'private, no-store');
    return c.body(lines.join('\n'));
  }

  return c.json({ ok: true, data: report });
});

adminExpansionRoutes.get('/pricing-rules', async (c) => {
  const repo = getRepository();
  const rules = await repo.listPricingRules(true);
  return c.json({ ok: true, data: rules });
});

const pricingRuleSchema = z.object({
  name: z.string().min(2).max(120),
  ruleType: z.string().max(40).default('STANDARD'),
  categoryId: z.string().nullable().default(null),
  locationId: z.string().nullable().default(null),
  promoCode: z.string().max(40).nullable().default(null),
  minDays: z.number().int().min(1).max(90).default(1),
  discountPercent: z.number().min(0).max(80).default(0),
  weekendSurchargePercent: z.number().min(0).max(100).default(0),
  seasonalPercent: z.number().min(-50).max(100).default(0),
  chauffeurDailyLkr: z.number().int().min(0).max(50000).default(6500),
  holidayDate: z.string().nullable().default(null),
  validFrom: z.string().nullable().default(null),
  validTo: z.string().nullable().default(null),
  priority: z.number().int().min(1).max(999).default(10),
  isActive: z.boolean().default(true),
});

adminExpansionRoutes.post('/pricing-rules', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = pricingRuleSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid pricing rule payload.', parsed.error.flatten());
  }
  const repo = getRepository();
  const created = await repo.createPricingRule(admin.id, parsed.data);
  return c.json({ ok: true, data: created }, 201);
});

adminExpansionRoutes.patch('/pricing-rules/:id', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = pricingRuleSchema.partial().safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid pricing rule update.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.updatePricingRule(admin.id, c.req.param('id'), parsed.data);
  return c.json({ ok: true, data: updated });
});

adminExpansionRoutes.delete('/pricing-rules/:id', async (c) => {
  const admin = await requireAdmin(c);
  const repo = getRepository();
  await repo.deletePricingRule(admin.id, c.req.param('id'));
  return c.json({ ok: true, data: { deleted: true } });
});

const ALLOWED_CONFIG_KEYS = new Set([
  'insurance',
  'roadside',
  'deliveryRates',
  'loyalty',
  'eligibility',
  'currency',
]);

adminExpansionRoutes.get('/settings/:key', async (c) => {
  const key = c.req.param('key');
  if (!ALLOWED_CONFIG_KEYS.has(key)) {
    throw new ValidationError('Unsupported business settings key.');
  }
  const repo = getRepository();
  const fallback =
    key === 'insurance'
      ? {}
      : {};
  const val = await repo.getBusinessConfig(key, fallback);
  return c.json({ ok: true, data: val });
});

adminExpansionRoutes.put('/settings/:key', async (c) => {
  const admin = await requireAdmin(c);
  const key = c.req.param('key');
  if (!ALLOWED_CONFIG_KEYS.has(key)) {
    throw new ValidationError('Unsupported business settings key.');
  }
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    throw new ValidationError('Settings value object is required.');
  }
  const repo = getRepository();
  const saved = await repo.setBusinessConfig(admin.id, key, body);
  return c.json({ ok: true, data: saved });
});

const moderateReviewSchema = z.object({
  moderationStatus: z.enum(['APPROVED', 'PENDING', 'HIDDEN']),
  adminResponse: z.string().max(600).optional(),
});

adminExpansionRoutes.patch('/reviews/:id/moderate', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = moderateReviewSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid review moderation payload.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.moderateReviewAdmin({
    reviewId: c.req.param('id'),
    adminUserId: admin.id,
    moderationStatus: parsed.data.moderationStatus,
    adminResponse: parsed.data.adminResponse,
  });
  return c.json({ ok: true, data: updated });
});
