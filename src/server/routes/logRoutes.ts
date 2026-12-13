import crypto from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import { resolveAuthenticatedUser } from '../lib/auth.ts';
import { logger } from '../lib/logger.ts';
import { AppError, ValidationError } from '../types.ts';

export const logRoutes = new Hono();

const MAX_CLIENT_ERROR_PAYLOAD_BYTES = 32 * 1024; // 32 KB strict cap

const clientErrorSchema = z.object({
  source: z
    .enum(['react-error-boundary', 'window-error', 'unhandled-rejection'])
    .default('react-error-boundary'),
  name: z.string().trim().min(1).max(120).default('Error'),
  message: z.string().trim().min(1).max(1000),
  stack: z.string().max(8000).optional(),
  componentStack: z.string().max(8000).optional(),
  url: z.string().max(2000).optional(),
  route: z.string().max(500).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  viewport: z
    .object({
      width: z.number().int().min(0).max(20000),
      height: z.number().int().min(0).max(20000),
    })
    .optional(),
  timestamp: z.string().datetime().optional(),
});

function sanitizeSingleLine(value: string | undefined, maxLen: number): string | undefined {
  if (!value) return undefined;
  // Strip ASCII control characters and newlines to prevent log forging
  const cleaned = value.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

function sanitizeMultiline(value: string | undefined, maxLen: number): string | undefined {
  if (!value) return undefined;
  // Preserve newlines/tabs for stack readability while removing unsafe control bytes
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+/g, '').trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

function sanitizeClientUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  const cleaned = sanitizeSingleLine(rawUrl, 2000);
  if (!cleaned) return undefined;

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    // Strip query parameters and hash fragments that could carry sensitive tokens
    return `${parsed.origin}${parsed.pathname}`.slice(0, 500);
  } catch {
    if (cleaned.startsWith('/')) {
      return cleaned.split(/[?#]/)[0]?.slice(0, 500);
    }
    return undefined;
  }
}

logRoutes.post('/client-error', async (c) => {
  const declaredLength = Number(c.req.header('content-length') || '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_CLIENT_ERROR_PAYLOAD_BYTES) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'Client error payload exceeds the 32 KB limit.');
  }

  const rawText = await c.req.text();
  if (Buffer.byteLength(rawText, 'utf8') > MAX_CLIENT_ERROR_PAYLOAD_BYTES) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'Client error payload exceeds the 32 KB limit.');
  }

  let body: unknown = null;
  try {
    body = rawText ? JSON.parse(rawText) : null;
  } catch {
    throw new ValidationError('Invalid JSON payload for client error log.');
  }

  const parsed = clientErrorSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid client error payload.', parsed.error.flatten());
  }

  // Optional verified session attribution (never trust caller-supplied user identity; never fail logging)
  let verifiedUserId: string | undefined;
  let verifiedUserRole: string | undefined;
  try {
    const user = await resolveAuthenticatedUser(c);
    if (user) {
      verifiedUserId = user.id;
      verifiedUserRole = user.role;
    }
  } catch {
    // Ignore DB/auth lookup errors so frontend crash telemetry still succeeds
  }

  const eventId = crypto.randomUUID();
  const data = parsed.data;

  logger.error('client_runtime_error', {
    eventId,
    reqId: c.res.headers.get('X-Request-Id') || undefined,
    source: data.source,
    name: sanitizeSingleLine(data.name, 120) || 'Error',
    message: sanitizeSingleLine(data.message, 1000) || 'Unknown client error',
    stack: sanitizeMultiline(data.stack, 4000),
    componentStack: sanitizeMultiline(data.componentStack, 4000),
    url: sanitizeClientUrl(data.url),
    route: sanitizeSingleLine(data.route, 300),
    theme: data.theme,
    viewport: data.viewport,
    clientTimestamp: data.timestamp,
    userId: verifiedUserId,
    userRole: verifiedUserRole,
    userAgent: sanitizeSingleLine(c.req.header('user-agent'), 300),
  });

  c.header('Cache-Control', 'private, no-store');
  return c.json(
    {
      ok: true,
      data: {
        logged: true,
        eventId,
      },
    },
    202
  );
});
