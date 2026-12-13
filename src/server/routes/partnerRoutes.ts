import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository } from '../db/repository.ts';
import { requireAdmin, requireAuth, requirePartnerOrAdmin } from '../lib/auth.ts';
import { ForbiddenError, ValidationError } from '../types.ts';

export const partnerRoutes = new Hono();

const applyPartnerSchema = z.object({
  businessName: z.string().min(3).max(140),
  contactPhone: z.string().min(6).max(40),
  bankAccountSummary: z.string().max(180).optional(),
});

partnerRoutes.post('/apply', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = applyPartnerSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid vehicle partner application.', parsed.error.flatten());
  }
  const repo = getRepository();
  const partner = await repo.applyAsPartner(user.id, parsed.data);
  return c.json({ ok: true, data: partner }, 201);
});

partnerRoutes.get('/me', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const partner = await repo.getPartnerByUserId(user.id);
  if (!partner) {
    return c.json({
      ok: true,
      data: {
        partner: null,
        vehicles: [],
        bookings: [],
        payouts: [],
      },
    });
  }

  const [vehicles, bookings, payouts] = await Promise.all([
    repo.listPartnerVehicles(partner.id),
    repo.listPartnerBookings(partner.id),
    repo.listPartnerPayouts(partner.id),
  ]);

  return c.json({
    ok: true,
    data: {
      partner,
      vehicles,
      bookings,
      payouts,
    },
  });
});

const partnerVehicleSchema = z.object({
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
  imageUrl: z.string().optional(),
});

partnerRoutes.post('/vehicles', async (c) => {
  const user = await requirePartnerOrAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = partnerVehicleSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid partner vehicle listing.', parsed.error.flatten());
  }

  const repo = getRepository();
  const partner = await repo.getPartnerByUserId(user.id);
  if (!partner) {
    throw new ForbiddenError('Complete vehicle partner onboarding before listing a vehicle.');
  }
  if (partner.approvalStatus !== 'APPROVED') {
    throw new ForbiddenError(
      'Partner account must be APPROVED by DRIVORA operations before listing active fleet vehicles.'
    );
  }

  const vehicle = await repo.createVehicle(user.id, {
    ...parsed.data,
    partnerId: partner.id,
  });

  return c.json({ ok: true, data: vehicle }, 201);
});

partnerRoutes.get('/admin', async (c) => {
  await requireAdmin(c);
  const repo = getRepository();
  const [partners, payouts] = await Promise.all([
    repo.listPartnersAdmin(),
    repo.listPartnerPayouts(),
  ]);
  return c.json({ ok: true, data: { partners, payouts } });
});

const patchPartnerAdminSchema = z.object({
  approvalStatus: z.enum(['PENDING_REVIEW', 'APPROVED', 'SUSPENDED', 'REJECTED']),
  commissionPercent: z.number().min(0).max(50).optional(),
});

partnerRoutes.patch('/admin/:partnerId', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = patchPartnerAdminSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid partner approval decision.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.updatePartnerApprovalAdmin(
    admin.id,
    c.req.param('partnerId'),
    parsed.data
  );
  return c.json({ ok: true, data: updated });
});
