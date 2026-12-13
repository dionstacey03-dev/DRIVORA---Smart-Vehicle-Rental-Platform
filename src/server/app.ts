import { Hono } from 'hono';
import { getRepository, isProductionRuntime } from './db/repository.ts';
import { isDatabaseConfigured } from './db/client.ts';
import { extractAuthCredential } from './lib/auth.ts';
import { logger } from './lib/logger.ts';
import { AppError, ForbiddenError } from './types.ts';
import { authRoutes, userRoutes } from './routes/authRoutes.ts';
import {
  availabilityRoutes,
  pricingRoutes,
  reviewRoutes,
  vehicleRoutes,
} from './routes/catalogRoutes.ts';
import {
  bookingRoutes,
  customerRoutes,
  notificationRoutes,
  paymentRoutes,
} from './routes/bookingRoutes.ts';
import { adminRoutes } from './routes/adminRoutes.ts';
import { payhereRoutes } from './routes/payhereRoutes.ts';
import { aiRoutes } from './routes/aiRoutes.ts';
import { logRoutes } from './routes/logRoutes.ts';
import {
  handoverRoutes,
  incidentRoutes,
  inspectionRoutes,
  insuranceRoutes,
  roadsideRoutes,
} from './routes/trustSafetyRoutes.ts';
import { deliveryRoutes, verificationRoutes } from './routes/verificationDeliveryRoutes.ts';
import {
  currencyRoutes,
  depositRoutes,
  finesRoutes,
  rewardsRoutes,
} from './routes/loyaltyFinanceRoutes.ts';
import {
  adminExpansionRoutes,
  complianceRoutes,
  itineraryRoutes,
} from './routes/intelligenceComplianceRoutes.ts';
import { partnerRoutes } from './routes/partnerRoutes.ts';

export const app = new Hono().basePath('/api');

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isAllowedBrowserOrigin(originOrReferer: string, hostHeader: string | undefined, appUrl: string | undefined): boolean {
  try {
    const parsedOrigin = new URL(originOrReferer).origin;
    if (appUrl) {
      const expectedAppOrigin = new URL(appUrl).origin;
      if (parsedOrigin === expectedAppOrigin) return true;
    }
    if (hostHeader) {
      if (parsedOrigin === `https://${hostHeader}` || parsedOrigin === `http://${hostHeader}`) {
        return true;
      }
    }
    if (!isProductionRuntime()) {
      const hostname = new URL(originOrReferer).hostname;
      if (hostname === 'localhost' || hostname === '127.0.0.1') {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

// Request logging, CORS, CSRF origin defense & security headers
app.use('*', async (c, next) => {
  const start = Date.now();
  const reqId = c.req.header('x-vercel-id') || crypto.randomUUID();
  c.header('X-Request-Id', reqId);
  c.header('X-Content-Type-Options', 'nosniff');

  const origin = c.req.header('origin');
  const appUrl = process.env.APP_URL?.trim();
  const hostHeader = c.req.header('x-forwarded-host') || c.req.header('host');

  if (origin && isAllowedBrowserOrigin(origin, hostHeader, appUrl)) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }

  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204);
  }

  // CSRF check for cookie-authenticated state-changing requests
  if (MUTATING_METHODS.has(c.req.method)) {
    const { source } = extractAuthCredential(c);
    if (source === 'cookie') {
      const sourceOrigin = origin || c.req.header('referer');
      if (sourceOrigin && !isAllowedBrowserOrigin(sourceOrigin, hostHeader, appUrl)) {
        throw new ForbiddenError('Cross-origin cookie mutation rejected.');
      }
    }
  }

  await next();

  if (
    c.req.path.startsWith('/api/auth') ||
    c.req.path.startsWith('/api/customers') ||
    c.req.path.startsWith('/api/logs') ||
    c.req.path.startsWith('/api/inspections') ||
    c.req.path.startsWith('/api/handover') ||
    c.req.path.startsWith('/api/incidents') ||
    c.req.path.startsWith('/api/roadside') ||
    c.req.path.startsWith('/api/deliveries') ||
    c.req.path.startsWith('/api/rewards') ||
    c.req.path.startsWith('/api/deposits') ||
    c.req.path.startsWith('/api/fines') ||
    c.req.path.startsWith('/api/compliance') ||
    c.req.path.startsWith('/api/partners') ||
    c.req.path.startsWith('/api/itineraries') ||
    c.req.path.startsWith('/api/admin')
  ) {
    c.header('Cache-Control', 'private, no-store');
  }

  logger.info('http_request', {
    reqId,
    method: c.req.method,
    path: c.req.path,
    status: c.res.status,
    durationMs: Date.now() - start,
  });
});

// Health endpoint — reports genuine DB connectivity and fails with 503 if unavailable
app.get('/health', async (c) => {
  const started = Date.now();
  const neonConfigured = isDatabaseConfigured();
  const region = process.env.VERCEL_REGION || (isProductionRuntime() ? 'sin1' : 'local-dev');

  try {
    const repo = getRepository();
    const { categoriesCount } = await repo.healthCheck();
    return c.json({
      ok: true,
      data: {
        service: 'drivora-api',
        region,
        databaseMode: repo.mode,
        databaseConnected: true,
        neonConfigured,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim()),
        categoriesCount,
        latencyMs: Date.now() - started,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Database connectivity check failed.';
    logger.error('health_check_failed', { message, neonConfigured });
    return c.json(
      {
        ok: false,
        error: {
          code: error instanceof AppError ? error.code : 'HEALTH_CHECK_FAILED',
          message,
        },
        data: {
          service: 'drivora-api',
          region,
          databaseMode: neonConfigured ? 'neon-postgresql' : 'unconfigured',
          databaseConnected: false,
          neonConfigured,
          geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim()),
          latencyMs: Date.now() - started,
          timestamp: new Date().toISOString(),
        },
      },
      503
    );
  }
});

// Endpoint groups
app.route('/auth', authRoutes);
app.route('/users', userRoutes);
app.route('/vehicles', vehicleRoutes);
app.route('/availability', availabilityRoutes);
app.route('/pricing', pricingRoutes);
app.route('/reviews', reviewRoutes);
app.route('/bookings', bookingRoutes);
app.route('/payments', paymentRoutes);
app.route('/payments', payhereRoutes);
app.route('/customers', customerRoutes);
app.route('/notifications', notificationRoutes);
app.route('/admin', adminRoutes);
app.route('/admin', adminExpansionRoutes);
app.route('/ai', aiRoutes);
app.route('/logs', logRoutes);
app.route('/inspections', inspectionRoutes);
app.route('/handover', handoverRoutes);
app.route('/incidents', incidentRoutes);
app.route('/roadside', roadsideRoutes);
app.route('/insurance', insuranceRoutes);
app.route('/verification', verificationRoutes);
app.route('/deliveries', deliveryRoutes);
app.route('/rewards', rewardsRoutes);
app.route('/deposits', depositRoutes);
app.route('/fines', finesRoutes);
app.route('/currency', currencyRoutes);
app.route('/itineraries', itineraryRoutes);
app.route('/compliance', complianceRoutes);
app.route('/partners', partnerRoutes);

app.notFound((c) => {
  return c.json(
    {
      ok: false,
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: `Endpoint ${c.req.method} ${c.req.path} does not exist.`,
      },
    },
    404
  );
});

app.onError((err, c) => {
  if (err instanceof AppError) {
    return c.json(
      {
        ok: false,
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      },
      err.statusCode as 400 | 401 | 403 | 404 | 409 | 413 | 422 | 500 | 502 | 503
    );
  }

  logger.error('unhandled_api_error', {
    path: c.req.path,
    method: c.req.method,
    message: err instanceof Error ? err.message : 'Unknown error',
  });

  return c.json(
    {
      ok: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred. Please try again.',
      },
    },
    500
  );
});

export default app;
