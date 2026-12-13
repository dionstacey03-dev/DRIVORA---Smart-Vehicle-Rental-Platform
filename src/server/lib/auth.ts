import crypto from 'node:crypto';
import type { Context } from 'hono';
import { AppError, ForbiddenError, UnauthorizedError, type AuthUser } from '../types.ts';
import { getRepository, isProductionRuntime } from '../db/repository.ts';

let ephemeralFallbackSecret: string | null = null;

function getAuthSecret(): string {
  const envSecret = process.env.AUTHENTICATION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (isProductionRuntime()) {
    throw new AppError(
      503,
      'AUTH_MISCONFIGURED',
      'AUTHENTICATION_SECRET environment variable (16+ characters) must be configured in production.'
    );
  }
  if (!ephemeralFallbackSecret) {
    ephemeralFallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralFallbackSecret;
}

export function verifyTimingSafeEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

export interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
  jti: string;
}

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function signSessionToken(userId: string, customJti?: string): { token: string; payload: SessionPayload } {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: userId,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
    jti: customJti ?? crypto.randomUUID(),
  };

  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const data = `${headerB64}.${payloadB64}`;
  const signature = crypto
    .createHmac('sha256', getAuthSecret())
    .update(data)
    .digest('base64url');

  return { token: `${data}.${signature}`, payload };
}

export async function issueSessionToken(userId: string): Promise<string> {
  const { token, payload } = signSessionToken(userId);
  const repo = getRepository();
  await repo.createSession({
    userId,
    jti: payload.jti,
    expiresAt: new Date(payload.exp * 1000),
  });
  return token;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const segments = token.split('.');
    if (segments.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = segments;
    const data = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto
      .createHmac('sha256', getAuthSecret())
      .update(data)
      .digest('base64url');

    const sigBuf = Buffer.from(sigB64);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.sub || !parsed.jti || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractAuthCredential(c: Context): { token: string | null; source: 'bearer' | 'cookie' | null } {
  const authHeader = c.req.header('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, source: 'bearer' };
  }

  const cookieHeader = c.req.header('cookie');
  if (cookieHeader) {
    const cookies = cookieHeader.split(';');
    for (const raw of cookies) {
      const idx = raw.indexOf('=');
      if (idx === -1) continue;
      const name = raw.slice(0, idx).trim();
      if (name === 'drivora_session') {
        const val = decodeURIComponent(raw.slice(idx + 1).trim());
        if (val) return { token: val, source: 'cookie' };
      }
    }
  }

  return { token: null, source: null };
}

export async function resolveAuthenticatedUser(c: Context): Promise<AuthUser | null> {
  const { token } = extractAuthCredential(c);
  if (!token) return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  // Always check persistent revocation state AND load authoritative role/active status from DB
  const repo = getRepository();
  const isActiveSession = await repo.isSessionActive(payload.jti, payload.sub);
  if (!isActiveSession) {
    return null;
  }

  const user = await repo.findUserById(payload.sub);
  if (!user || !user.isActive) {
    return null;
  }
  return user;
}

export async function revokeCurrentSession(c: Context): Promise<void> {
  const { token } = extractAuthCredential(c);
  if (!token) return;
  const payload = verifySessionToken(token);
  if (!payload) return;
  const repo = getRepository();
  await repo.revokeSession(payload.jti);
}

export async function requireAuth(c: Context): Promise<AuthUser> {
  const user = await resolveAuthenticatedUser(c);
  if (!user) {
    throw new UnauthorizedError('Sign in required to access this resource.');
  }
  return user;
}

export async function requireAdmin(c: Context): Promise<AuthUser> {
  const user = await requireAuth(c);
  if (user.role !== 'ADMIN') {
    throw new ForbiddenError('Administrator privileges are required for this operation.');
  }
  return user;
}

export async function requirePartnerOrAdmin(c: Context): Promise<AuthUser> {
  const user = await requireAuth(c);
  if (user.role !== 'PARTNER' && user.role !== 'ADMIN') {
    throw new ForbiddenError('Vehicle partner or administrator access is required.');
  }
  return user;
}

function isHttpsContext(c: Context): boolean {
  const proto = c.req.header('x-forwarded-proto');
  if (proto === 'https') return true;
  if (c.req.url.startsWith('https://')) return true;
  if (process.env.VERCEL === '1') return true;
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && appUrl.startsWith('https://')) return true;
  return false;
}

export function setSessionCookie(c: Context, token: string): void {
  const secureAttrs = isHttpsContext(c) ? 'Secure; SameSite=None; Partitioned; ' : 'SameSite=Lax; ';
  c.header(
    'Set-Cookie',
    `drivora_session=${encodeURIComponent(token)}; Path=/; HttpOnly; ${secureAttrs}Max-Age=${SESSION_TTL_SECONDS}`
  );
}

export function clearSessionCookie(c: Context): void {
  const secureAttrs = isHttpsContext(c) ? 'Secure; SameSite=None; Partitioned; ' : 'SameSite=Lax; ';
  c.header('Set-Cookie', `drivora_session=; Path=/; HttpOnly; ${secureAttrs}Max-Age=0`);
}
