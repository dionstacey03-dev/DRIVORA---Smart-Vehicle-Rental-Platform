import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository } from '../db/repository.ts';
import { requireAdmin, requireAuth } from '../lib/auth.ts';
import { DEFAULT_BUSINESS_CONFIGS } from '../lib/domainHelpers.ts';
import { ValidationError } from '../types.ts';

export const verificationRoutes = new Hono();
export const deliveryRoutes = new Hono();

verificationRoutes.get('/checklists', async (c) => {
  const repo = getRepository();
  const eligibility = await repo.getBusinessConfig(
    'eligibility',
    DEFAULT_BUSINESS_CONFIGS.eligibility
  );
  return c.json({ ok: true, data: eligibility });
});

deliveryRoutes.get('/rates', async (c) => {
  const repo = getRepository();
  const rates = await repo.getBusinessConfig(
    'deliveryRates',
    DEFAULT_BUSINESS_CONFIGS.deliveryRates
  );
  return c.json({ ok: true, data: rates });
});

deliveryRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const list = await repo.listDeliveries(user.role === 'ADMIN' ? undefined : user.id);
  return c.json({ ok: true, data: list });
});

const updateDeliverySchema = z.object({
  deliveryStatus: z
    .enum([
      'REQUESTED',
      'CONFIRMED',
      'PREPARING',
      'DISPATCHED',
      'ARRIVED',
      'DELIVERED',
      'COLLECTED',
      'CANCELLED',
    ])
    .optional(),
  assignedStaffUserId: z.string().nullable().optional(),
  assignedStaffName: z.string().max(80).nullable().optional(),
  instructions: z.string().max(400).optional(),
});

deliveryRoutes.patch('/:id', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = updateDeliverySchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid delivery schedule update.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.updateDeliveryAdmin(admin.id, c.req.param('id'), parsed.data);
  return c.json({ ok: true, data: updated });
});
