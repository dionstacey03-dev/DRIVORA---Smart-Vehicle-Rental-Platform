import { Hono } from 'hono';
import { z } from 'zod';
import { getPrismaClient, isDatabaseConfigured } from '../db/client.ts';
import { requireAuth } from '../lib/auth.ts';
import {
  createPayHereCheckoutHash,
  formatPayHereAmount,
  getPayHereConfig,
  payHereApiBaseUrl,
  payHereCheckoutUrl,
  verifyPayHereNotification,
  type PayHereNotification,
} from '../lib/payhere.ts';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../types.ts';

export const payhereRoutes = new Hono();

function requirePayHereDatabase() {
  if (!isDatabaseConfigured()) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'PayHere requires the production PostgreSQL repository.');
  }
  return getPrismaClient();
}

const checkoutSchema = z.object({ bookingId: z.string().uuid() });

payhereRoutes.post('/payhere/checkout', async (c) => {
  const user = await requireAuth(c);
  const parsed = checkoutSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new ValidationError('A valid bookingId is required.');

  let config;
  try {
    config = getPayHereConfig();
  } catch {
    throw new AppError(503, 'PAYHERE_NOT_CONFIGURED', 'PayHere checkout is not configured for this environment.');
  }

  const db = requirePayHereDatabase();
  const booking = await db.booking.findUnique({
    where: { id: parsed.data.bookingId },
    include: {
      user: { include: { customerProfile: true } },
      payments: true,
    },
  });
  if (!booking) throw new NotFoundError('Reservation not found.');
  if (booking.userId !== user.id && user.role !== 'ADMIN') {
    throw new ForbiddenError('You can only pay for your own reservation.');
  }
  if (booking.status !== 'PENDING_PAYMENT' || !booking.paymentExpiresAt || booking.paymentExpiresAt <= new Date()) {
    throw new AppError(409, 'BOOKING_NOT_PAYABLE', 'This reservation is no longer awaiting payment. Please create a new reservation.');
  }

  const payment = booking.payments.find((item) => item.provider === 'PAYHERE_LK');
  if (!payment || payment.status === 'SUCCEEDED' || payment.status === 'REFUNDED') {
    throw new AppError(409, 'PAYMENT_NOT_PAYABLE', 'No payable pending transaction exists for this reservation.');
  }

  const profile = booking.user.customerProfile;
  const address = profile?.address?.trim();
  const city = profile?.city?.trim();
  const phone = booking.user.phone?.trim();
  if (!address || !city || !phone || !booking.user.email) {
    throw new ValidationError('Complete your phone number, address and city in your customer profile before checkout.');
  }

  if (payment.status === 'FAILED') {
    await db.payment.update({
      where: { id: payment.id },
      data: { status: 'PENDING', transactionRef: null, paidAt: null, metadata: null },
    });
  }

  const amount = formatPayHereAmount(payment.amountLkr);
  const orderId = payment.id;
  const currency = payment.currency || booking.currency || 'LKR';
  if (currency !== 'LKR') throw new ValidationError('DRIVORA PayHere checkout currently supports LKR only.');
  const nameParts = booking.user.fullName.trim().split(/\s+/);
  const firstName = nameParts.shift() || 'Customer';
  const lastName = nameParts.join(' ') || 'DRIVORA Customer';
  const fields: Record<string, string> = {
    merchant_id: config.merchantId,
    return_url: `${config.appUrl}/?payment=processing&booking=${encodeURIComponent(booking.id)}`,
    cancel_url: `${config.appUrl}/?payment=cancelled&booking=${encodeURIComponent(booking.id)}`,
    notify_url: `${config.appUrl}/api/payments/payhere/notify`,
    first_name: firstName,
    last_name: lastName,
    email: booking.user.email,
    phone,
    address,
    city,
    country: 'Sri Lanka',
    order_id: orderId,
    items: `DRIVORA Reservation ${booking.bookingCode}`,
    currency,
    amount,
    hash: createPayHereCheckoutHash({
      merchantId: config.merchantId,
      merchantSecret: config.merchantSecret,
      orderId,
      amount,
      currency,
    }),
  };

  return c.json({ ok: true, data: { action: payHereCheckoutUrl(config.mode), fields } });
});

payhereRoutes.post('/payhere/notify', async (c) => {
  let config;
  try {
    config = getPayHereConfig();
  } catch {
    throw new AppError(503, 'PAYHERE_NOT_CONFIGURED', 'PayHere notifications cannot be verified because the provider is not configured.');
  }

  const rawBody = await c.req.text();
  const params = new URLSearchParams(rawBody);
  const notification = Object.fromEntries(params.entries()) as unknown as PayHereNotification;
  if (!verifyPayHereNotification(notification, config)) {
    throw new AppError(400, 'INVALID_PAYHERE_SIGNATURE', 'PayHere notification signature is invalid.');
  }
  if (notification.payhere_currency !== 'LKR') {
    throw new AppError(400, 'INVALID_PAYHERE_CURRENCY', 'Unexpected payment currency.');
  }

  const db = getPrismaClient();
  await db.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: notification.order_id },
      include: { booking: true },
    });
    if (!payment || payment.provider !== 'PAYHERE_LK') {
      throw new NotFoundError('PayHere order was not found.');
    }
    const amountCents = Math.round(Number(notification.payhere_amount) * 100);
    if (!Number.isSafeInteger(amountCents) || amountCents !== payment.amountLkr * 100 || payment.currency !== notification.payhere_currency) {
      throw new AppError(400, 'PAYHERE_AMOUNT_MISMATCH', 'PayHere payment amount does not match the reservation.');
    }

    if (payment.status === 'SUCCEEDED' || payment.status === 'REFUNDED') {
      if (payment.transactionRef === notification.payment_id) return;
      throw new AppError(409, 'PAYHERE_DUPLICATE_ORDER', 'A different PayHere transaction has already settled this order.');
    }
    if (payment.transactionRef && payment.transactionRef !== notification.payment_id) {
      throw new AppError(409, 'PAYHERE_TRANSACTION_MISMATCH', 'A different PayHere transaction is already associated with this order.');
    }

    const statusCode = Number(notification.status_code);
    if (statusCode === 0) return;
    if (statusCode !== 2) {
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: 'FAILED',
          transactionRef: notification.payment_id,
          metadata: { provider: 'PAYHERE_LK', statusCode, statusMessage: notification.status_message ?? null, method: notification.method ?? null },
        },
      });
      return;
    }

    const now = new Date();
    const confirmed = await tx.booking.updateMany({
      where: {
        id: payment.bookingId,
        status: 'PENDING_PAYMENT',
        paymentExpiresAt: { gt: now },
      },
      data: { status: 'CONFIRMED', paymentExpiresAt: null },
    });
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'SUCCEEDED',
        transactionRef: notification.payment_id,
        paidAt: now,
        method: notification.method || 'PAYHERE',
        metadata: { provider: 'PAYHERE_LK', statusCode, statusMessage: notification.status_message ?? null },
      },
    });

    if (confirmed.count !== 1) {
      const existingRefund = await tx.refund.findFirst({
        where: { paymentId: payment.id, status: { in: ['PENDING', 'PROCESSING', 'PROCESSED'] } },
      });
      if (!existingRefund) {
        await tx.refund.create({
          data: {
            paymentId: payment.id,
            bookingId: payment.bookingId,
            amountLkr: payment.amountLkr,
            reason: 'Automatic refund required: PayHere payment arrived after the reservation hold expired.',
            status: 'PENDING',
          },
        });
      }
    }
  });

  return c.text('OK', 200);
});

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getPayHereAccessToken(mode: 'sandbox' | 'live'): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) return cachedToken.value;
  const appId = process.env.PAYHERE_APP_ID?.trim();
  const appSecret = process.env.PAYHERE_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    throw new AppError(503, 'PAYHERE_REFUND_NOT_CONFIGURED', 'PayHere refund API credentials are not configured.');
  }
  const authorization = Buffer.from(`${appId}:${appSecret}`).toString('base64');
  const response = await fetch(`${payHereApiBaseUrl(mode)}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authorization}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  });
  const payload = await response.json().catch(() => null) as { access_token?: string; expires_in?: number } | null;
  if (!response.ok || !payload?.access_token) {
    throw new AppError(502, 'PAYHERE_TOKEN_FAILED', 'Unable to authenticate with PayHere refund API.');
  }
  cachedToken = {
    value: payload.access_token,
    expiresAt: Date.now() + Math.max(60, Number(payload.expires_in) || 600) * 1000,
  };
  return cachedToken.value;
}

payhereRoutes.post('/refunds/:refundId/process', async (c) => {
  const user = await requireAuth(c);
  if (user.role !== 'ADMIN') throw new ForbiddenError('Administrator access is required to process refunds.');

  let config;
  try {
    config = getPayHereConfig();
  } catch {
    throw new AppError(503, 'PAYHERE_NOT_CONFIGURED', 'PayHere is not configured for this environment.');
  }

  const db = getPrismaClient();
  const refund = await db.refund.findUnique({
    where: { id: c.req.param('refundId') },
    include: { payment: true },
  });
  if (!refund) throw new NotFoundError('Refund request not found.');
  if (refund.status !== 'PENDING') {
    throw new AppError(409, 'REFUND_NOT_PENDING', 'Only pending refunds can be submitted to PayHere.');
  }
  if (refund.payment.provider !== 'PAYHERE_LK' || !refund.payment.transactionRef || refund.payment.status !== 'SUCCEEDED') {
    throw new AppError(409, 'REFUND_PAYMENT_NOT_ELIGIBLE', 'Refund requires a verified successful PayHere payment.');
  }

  const token = await getPayHereAccessToken(config.mode);
  const claimed = await db.refund.updateMany({
    where: { id: refund.id, status: 'PENDING' },
    data: { status: 'PROCESSING' },
  });
  if (claimed.count !== 1) throw new AppError(409, 'REFUND_ALREADY_CLAIMED', 'This refund is already being processed.');

  let response: Response;
  try {
    response = await fetch(`${payHereApiBaseUrl(config.mode)}/payment/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        payment_id: refund.payment.transactionRef,
        description: refund.reason.slice(0, 255),
      }),
    });
  } catch {
    // The provider may have received the request. Keep PROCESSING to prevent a duplicate refund.
    throw new AppError(502, 'PAYHERE_REFUND_OUTCOME_UNKNOWN', 'PayHere did not return a response. Refund remains PROCESSING; reconcile it in the PayHere merchant portal before retrying.');
  }

  const result = await response.json().catch(() => null) as { status?: number; msg?: string; data?: string | number | null } | null;
  if (!response.ok || !result || result.status !== 1) {
    await db.refund.update({
      where: { id: refund.id },
      data: { status: 'FAILED' },
    });
    throw new AppError(502, 'PAYHERE_REFUND_FAILED', result?.msg || 'PayHere could not process the refund.');
  }

  await db.$transaction(async (tx) => {
    await tx.refund.update({
      where: { id: refund.id },
      data: {
        status: 'PROCESSED',
        refundRef: result.data == null ? null : String(result.data),
        processedAt: new Date(),
      },
    });
    const processed = await tx.refund.aggregate({
      where: { paymentId: refund.paymentId, status: 'PROCESSED' },
      _sum: { amountLkr: true },
    });
    if ((processed._sum.amountLkr ?? 0) >= refund.payment.amountLkr) {
      await tx.payment.update({ where: { id: refund.paymentId }, data: { status: 'REFUNDED' } });
    }
  });

  return c.json({ ok: true, data: { refundId: refund.id, status: 'PROCESSED', providerRefundId: result.data ?? null } });
});
