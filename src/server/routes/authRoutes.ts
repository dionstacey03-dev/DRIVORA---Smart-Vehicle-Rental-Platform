import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository, isProductionRuntime } from '../db/repository.ts';
import {
  clearSessionCookie,
  hashPassword,
  issueSessionToken,
  requireAuth,
  resolveAuthenticatedUser,
  revokeCurrentSession,
  setSessionCookie,
  verifyPassword,
  verifyTimingSafeEqual,
} from '../lib/auth.ts';
import { ConflictError, ForbiddenError, UnauthorizedError, ValidationError } from '../types.ts';

const registerSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120),
  phone: z.string().min(7).max(24).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const bootstrapAdminSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(10).max(128),
  fullName: z.string().min(2).max(120),
  phone: z.string().min(7).max(24).optional(),
  bootstrapSecret: z.string().optional(),
});

const updateMeSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().min(7).max(24).optional(),
});

export const authRoutes = new Hono();
export const userRoutes = new Hono();

authRoutes.get('/bootstrap-status', async (c) => {
  const repo = getRepository();
  const adminCount = await repo.countAdmins();
  const configuredSecret = process.env.ADMIN_BOOTSTRAP_SECRET?.trim();
  const inProd = isProductionRuntime();
  const requiresSecret = Boolean(configuredSecret) || inProd;
  const bootstrapEnabled = inProd ? Boolean(configuredSecret && configuredSecret.length >= 12) : true;

  return c.json({
    ok: true,
    data: {
      adminClaimed: adminCount > 0,
      requiresSecret,
      bootstrapEnabled,
    },
  });
});

authRoutes.post('/bootstrap-admin', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = bootstrapAdminSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid administrator claim payload.', parsed.error.flatten());
  }

  const configuredSecret = process.env.ADMIN_BOOTSTRAP_SECRET?.trim();
  if (isProductionRuntime() && (!configuredSecret || configuredSecret.length < 12)) {
    throw new ForbiddenError(
      'Administrator bootstrap is disabled in production until ADMIN_BOOTSTRAP_SECRET (12+ chars) is configured.'
    );
  }

  if (configuredSecret) {
    const provided = parsed.data.bootstrapSecret?.trim() ?? '';
    if (!verifyTimingSafeEqual(provided, configuredSecret)) {
      throw new ForbiddenError('Invalid ADMIN_BOOTSTRAP_SECRET.');
    }
  }

  const repo = getRepository();
  const existingAdmins = await repo.countAdmins();
  if (existingAdmins > 0) {
    throw new ConflictError('An administrator account has already been provisioned.');
  }

  const passwordHash = hashPassword(parsed.data.password);
  const user = await repo.claimFirstAdmin({
    email: parsed.data.email,
    passwordHash,
    fullName: parsed.data.fullName,
    phone: parsed.data.phone,
    employeeCode: `ADM-${Math.floor(1000 + Math.random() * 9000)}`,
  });

  const token = await issueSessionToken(user.id);
  setSessionCookie(c, token);
  return c.json({ ok: true, data: { user, token } }, 201);
});

authRoutes.post('/register', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Please check your registration details.', parsed.error.flatten());
  }

  const repo = getRepository();
  const passwordHash = hashPassword(parsed.data.password);
  // Role is ALWAYS locked to CUSTOMER on public registration; client role claims are ignored
  const user = await repo.createUser({
    email: parsed.data.email,
    passwordHash,
    fullName: parsed.data.fullName,
    phone: parsed.data.phone,
    role: 'CUSTOMER',
  });

  const token = await issueSessionToken(user.id);
  setSessionCookie(c, token);
  return c.json({ ok: true, data: { user, token } }, 201);
});

authRoutes.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Valid email and password are required.');
  }

  const repo = getRepository();
  const found = await repo.findUserWithHashByEmail(parsed.data.email);
  if (!found || !found.isActive || !verifyPassword(parsed.data.password, found.passwordHash)) {
    throw new UnauthorizedError('Invalid email or password.');
  }

  const { passwordHash: _ph, ...safeUser } = found;
  const token = await issueSessionToken(safeUser.id);
  setSessionCookie(c, token);
  return c.json({ ok: true, data: { user: safeUser, token } });
});

authRoutes.post('/logout', async (c) => {
  await revokeCurrentSession(c);
  clearSessionCookie(c);
  return c.json({ ok: true, data: { loggedOut: true } });
});

authRoutes.get('/me', async (c) => {
  const user = await resolveAuthenticatedUser(c);
  if (!user) {
    return c.json({ ok: true, data: { user: null } });
  }
  return c.json({ ok: true, data: { user } });
});

userRoutes.get('/me', async (c) => {
  const user = await requireAuth(c);
  const repo = getRepository();
  const profile = await repo.getCustomerProfile(user.id);
  return c.json({ ok: true, data: { user, profile } });
});

userRoutes.patch('/me', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = updateMeSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid user update fields.', parsed.error.flatten());
  }
  const repo = getRepository();
  const updated = await repo.updateUser(user.id, parsed.data);
  return c.json({ ok: true, data: { user: updated } });
});
