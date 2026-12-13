import crypto from 'node:crypto';

export type PayHereMode = 'sandbox' | 'live';

export interface PayHereConfig {
  merchantId: string;
  merchantSecret: string;
  mode: PayHereMode;
  appUrl: string;
}

export interface PayHereNotification {
  merchant_id: string;
  order_id: string;
  payment_id: string;
  payhere_amount: string;
  payhere_currency: string;
  status_code: string;
  md5sig: string;
  method?: string;
  status_message?: string;
}

export function getPayHereConfig(env: NodeJS.ProcessEnv = process.env): PayHereConfig {
  const merchantId = env.PAYHERE_MERCHANT_ID?.trim();
  const merchantSecret = env.PAYHERE_MERCHANT_SECRET?.trim();
  const appUrl = env.APP_URL?.trim();
  const mode = (env.PAYHERE_MODE?.trim().toLowerCase() || 'sandbox') as PayHereMode;

  if (!merchantId || !merchantSecret || !appUrl || !['sandbox', 'live'].includes(mode)) {
    throw new Error('PayHere is not configured. Set PAYHERE_MERCHANT_ID, PAYHERE_MERCHANT_SECRET, APP_URL and PAYHERE_MODE.');
  }
  const parsed = new URL(appUrl);
  if (mode === 'live' && parsed.protocol !== 'https:') {
    throw new Error('Live PayHere requires APP_URL to use HTTPS.');
  }
  return { merchantId, merchantSecret, mode, appUrl: parsed.origin };
}

function md5(value: string): string {
  return crypto.createHash('md5').update(value, 'utf8').digest('hex').toUpperCase();
}

export function formatPayHereAmount(amountLkr: number): string {
  if (!Number.isSafeInteger(amountLkr) || amountLkr <= 0) {
    throw new Error('PayHere amount must be a positive integer number of LKR.');
  }
  return amountLkr.toFixed(2);
}

export function createPayHereCheckoutHash(input: {
  merchantId: string;
  merchantSecret: string;
  orderId: string;
  amount: string;
  currency: string;
}): string {
  const secretHash = md5(input.merchantSecret);
  return md5(input.merchantId + input.orderId + input.amount + input.currency + secretHash);
}

export function verifyPayHereNotification(
  notification: PayHereNotification,
  config: Pick<PayHereConfig, 'merchantId' | 'merchantSecret'>
): boolean {
  if (
    notification.merchant_id !== config.merchantId ||
    !notification.order_id ||
    !notification.payment_id ||
    !/^\d+(?:\.\d{1,2})?$/.test(notification.payhere_amount) ||
    !/^[A-Z]{3}$/.test(notification.payhere_currency) ||
    !/^-?\d+$/.test(notification.status_code) ||
    !/^[A-Fa-f0-9]{32}$/.test(notification.md5sig)
  ) return false;

  const expected = md5(
    notification.merchant_id +
    notification.order_id +
    notification.payhere_amount +
    notification.payhere_currency +
    notification.status_code +
    md5(config.merchantSecret)
  );
  const received = notification.md5sig.toUpperCase();
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'));
}

export function payHereCheckoutUrl(mode: PayHereMode): string {
  return mode === 'live'
    ? 'https://www.payhere.lk/pay/checkout'
    : 'https://sandbox.payhere.lk/pay/checkout';
}

export function payHereApiBaseUrl(mode: PayHereMode): string {
  return mode === 'live' ? 'https://www.payhere.lk/merchant/v1' : 'https://sandbox.payhere.lk/merchant/v1';
}
