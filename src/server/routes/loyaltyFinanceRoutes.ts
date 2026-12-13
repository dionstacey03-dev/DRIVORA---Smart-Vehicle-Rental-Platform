import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository } from '../db/repository.ts';
import { requireAdmin, requireAuth } from '../lib/auth.ts';
import { readPrivateAssetFromBlob, uploadAssetToBlob } from '../lib/blob.ts';
import { DEFAULT_BUSINESS_CONFIGS } from '../lib/domainHelpers.ts';
import { NotFoundError, ValidationError } from '../types.ts';

export const rewardsRoutes = new Hono();
export const depositRoutes = new Hono();
export const finesRoutes = new Hono();
export const currencyRoutes = new Hono();

// ---- Module 5: DRIVORA Rewards & Loyalty ----
rewardsRoutes.get('/config', async (c) => {
  const repo = getRepository();
  const config = await repo.getBusinessConfig('loyalty', DEFAULT_BUSINESS_CONFIGS.loyalty);
  return c.json({ ok: true, data: config });
});

rewardsRoutes.get('/me', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const [account, config] = await Promise.all([
    repo.getOrCreateLoyaltyAccount(user.id),
    repo.getBusinessConfig('loyalty', DEFAULT_BUSINESS_CONFIGS.loyalty),
  ]);
  return c.json({ ok: true, data: { account, config } });
});

const applyReferralSchema = z.object({
  referralCode: z.string().min(4).max(40),
});

rewardsRoutes.post('/apply-referral', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = applyReferralSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Please enter a valid DRIVORA referral code.', parsed.error.flatten());
  }
  const repo = getRepository();
  const account = await repo.applyReferralCode(user.id, parsed.data.referralCode);
  return c.json({ ok: true, data: account });
});

rewardsRoutes.get('/admin/accounts', async (c) => {
  await requireAdmin(c);
  const repo = getRepository();
  const list = await repo.listAllLoyaltyAccounts();
  return c.json({ ok: true, data: list });
});

const adjustPointsSchema = z.object({
  userId: z.string().min(1),
  deltaPoints: z.number().int().min(-50000).max(50000).refine((n) => n !== 0, {
    message: 'Point adjustment must be non-zero.',
  }),
  reason: z.string().min(3).max(200),
  referenceKey: z.string().min(3).max(120).optional(),
});

rewardsRoutes.post('/admin/adjust', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = adjustPointsSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid loyalty adjustment payload.', parsed.error.flatten());
  }
  const repo = getRepository();
  const account = await repo.adjustLoyaltyPoints({
    userId: parsed.data.userId,
    actorUserId: admin.id,
    deltaPoints: parsed.data.deltaPoints,
    reason: parsed.data.reason,
    referenceKey: parsed.data.referenceKey || `ADMIN:${admin.id}:${Date.now()}`,
  });
  return c.json({ ok: true, data: account });
});

// ---- Module 12: Automated Deposit Ledger ----
depositRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const list = await repo.listDeposits(user.role === 'ADMIN' ? undefined : user.id);
  return c.json({ ok: true, data: list });
});

const updateDepositSchema = z.object({
  action: z.enum([
    'REQUIRED',
    'COLLECTED',
    'HELD',
    'RELEASED',
    'REFUNDED',
    'PARTIALLY_REFUNDED',
    'DEDUCTED',
    'DISPUTED',
    'RECONCILED',
  ]),
  amountLkr: z.number().int().min(0).max(2000000).optional(),
  deductionReason: z.string().max(400).optional(),
  evidenceInspectionId: z.string().max(80).optional(),
  refundRef: z.string().max(120).optional(),
  note: z.string().max(400).optional(),
});

depositRoutes.patch('/:bookingId', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = updateDepositSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid deposit ledger action.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.updateDepositAdmin(admin.id, c.req.param('bookingId'), parsed.data);
  return c.json({ ok: true, data: updated });
});

// ---- Module 13: Traffic Fines & Violations ----
finesRoutes.get('/', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const bookingId = c.req.query('bookingId') || undefined;
  const list = await repo.listTrafficFines({
    bookingId,
    userId: user.role === 'ADMIN' ? undefined : user.id,
  });
  return c.json({ ok: true, data: list });
});

const createFineSchema = z.object({
  bookingId: z.string().min(1),
  fineRef: z.string().min(3).max(80),
  violation: z.string().min(3).max(240),
  occurredAt: z.string().datetime(),
  amountLkr: z.number().int().min(500).max(1000000),
  supportingDoc: z
    .object({
      filename: z.string().min(3).max(120),
      contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
      dataBase64: z.string().min(10),
    })
    .optional(),
});

finesRoutes.post('/', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = createFineSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid traffic fine record.', parsed.error.flatten());
  }

  let supportingDocKey: string | undefined;
  let supportingDocContentType: string | undefined;
  if (parsed.data.supportingDoc) {
    const stored = await uploadAssetToBlob({
      filename: parsed.data.supportingDoc.filename,
      contentType: parsed.data.supportingDoc.contentType,
      dataBase64: parsed.data.supportingDoc.dataBase64,
      folder: 'fines-private',
      isPrivate: true,
    });
    supportingDocKey = stored.blobKey;
    supportingDocContentType = stored.contentType;
  }

  const repo = getRepository();
  const created = await repo.createTrafficFineAdmin(admin.id, {
    bookingId: parsed.data.bookingId,
    fineRef: parsed.data.fineRef,
    violation: parsed.data.violation,
    occurredAt: new Date(parsed.data.occurredAt),
    amountLkr: parsed.data.amountLkr,
    supportingDocKey,
    supportingDocContentType,
  });

  return c.json({ ok: true, data: created }, 201);
});

finesRoutes.get('/:id/document', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const fine = await repo.getTrafficFineById(c.req.param('id'));
  if (!fine || !fine.supportingDocKey) {
    throw new NotFoundError('Supporting traffic fine notice not found.');
  }
  if (user.role !== 'ADMIN' && fine.userId !== user.id) {
    throw new ValidationError('Unauthorized access to traffic fine document.');
  }
  const asset = await readPrivateAssetFromBlob(fine.supportingDocKey);
  c.header('Content-Type', fine.supportingDocContentType || asset.contentType);
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  return c.body(new Uint8Array(asset.buffer));
});

const disputeFineSchema = z.object({
  disputeNote: z.string().min(6).max(600),
});

finesRoutes.post('/:id/dispute', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = disputeFineSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Please provide a clear dispute reason.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.disputeTrafficFineCustomer(
    user.id,
    c.req.param('id'),
    parsed.data.disputeNote
  );
  return c.json({ ok: true, data: updated });
});

const updateFineSchema = z.object({
  status: z.enum([
    'RECORDED',
    'UNDER_REVIEW',
    'CUSTOMER_NOTIFIED',
    'PAYMENT_PENDING',
    'PAID',
    'DISPUTED',
    'RESOLVED',
  ]),
  resolutionNote: z.string().max(600).optional(),
});

finesRoutes.patch('/:id', async (c) => {
  const admin = await requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const parsed = updateFineSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid traffic fine update.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.updateTrafficFineAdmin(admin.id, c.req.param('id'), parsed.data);
  return c.json({ ok: true, data: updated });
});

// ---- Module 15: Multi-Currency Display Config ----
currencyRoutes.get('/', async (c) => {
  const repo = getRepository();
  const config = await repo.getBusinessConfig('currency', DEFAULT_BUSINESS_CONFIGS.currency);
  return c.json({ ok: true, data: config });
});
