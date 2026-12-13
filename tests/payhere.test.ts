import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  createPayHereCheckoutHash,
  formatPayHereAmount,
  getPayHereConfig,
  payHereApiBaseUrl,
  payHereCheckoutUrl,
  verifyPayHereNotification,
} from '../src/server/lib/payhere.ts';

describe('PayHere integration primitives', () => {
  const secret = 'test-merchant-secret';

  it('formats integer LKR amounts with exactly two decimal places', () => {
    assert.equal(formatPayHereAmount(12500), '12500.00');
    assert.throws(() => formatPayHereAmount(0));
    assert.throws(() => formatPayHereAmount(1.5));
  });

  it('generates a deterministic checkout hash using the documented parameter order', () => {
    const first = createPayHereCheckoutHash({
      merchantId: '1234567',
      merchantSecret: secret,
      orderId: 'DRV-1001',
      amount: '12500.00',
      currency: 'LKR',
    });
    assert.match(first, /^[A-F0-9]{32}$/);
    assert.equal(first, createPayHereCheckoutHash({
      merchantId: '1234567',
      merchantSecret: secret,
      orderId: 'DRV-1001',
      amount: '12500.00',
      currency: 'LKR',
    }));
  });

  it('verifies signed notifications and rejects tampering', () => {
    const notification = {
      merchant_id: '1234567',
      order_id: 'DRV-1001',
      payment_id: 'PH-9001',
      payhere_amount: '12500.00',
      payhere_currency: 'LKR',
      status_code: '2',
      method: 'VISA',
      md5sig: '',
    };
    const secretHash = crypto.createHash('md5').update(secret).digest('hex').toUpperCase();
    notification.md5sig = require('node:crypto')
      .createHash('md5')
      .update(notification.merchant_id + notification.order_id + notification.payhere_amount +
        notification.payhere_currency + notification.status_code + secretHash)
      .digest('hex').toUpperCase();
    assert.equal(verifyPayHereNotification(notification, { merchantId: '1234567', merchantSecret: secret }), true);
    assert.equal(verifyPayHereNotification({ ...notification, payhere_amount: '1.00' }, {
      merchantId: '1234567', merchantSecret: secret,
    }), false);
    assert.equal(verifyPayHereNotification(notification, { merchantId: 'wrong', merchantSecret: secret }), false);
  });

  it('rejects malformed signatures without throwing', () => {
    assert.equal(verifyPayHereNotification({
      merchant_id: '1234567', order_id: 'x', payment_id: 'y', payhere_amount: '1',
      payhere_currency: 'LKR', status_code: '2', md5sig: 'bad',
    }, { merchantId: '1234567', merchantSecret: secret }), false);
  });

  it('defaults to sandbox and requires complete configuration', () => {
    assert.equal(getPayHereConfig({
      PAYHERE_MERCHANT_ID: '1234567', PAYHERE_MERCHANT_SECRET: secret, APP_URL: 'https://example.com',
    }).mode, 'sandbox');
    assert.throws(() => getPayHereConfig({}));
    assert.throws(() => getPayHereConfig({
      PAYHERE_MERCHANT_ID: '1234567', PAYHERE_MERCHANT_SECRET: secret,
      APP_URL: 'http://example.com', PAYHERE_MODE: 'live',
    }));
  });

  it('selects sandbox and live endpoints', () => {
    assert.equal(payHereCheckoutUrl('sandbox'), 'https://sandbox.payhere.lk/pay/checkout');
    assert.equal(payHereCheckoutUrl('live'), 'https://www.payhere.lk/pay/checkout');
    assert.equal(payHereApiBaseUrl('sandbox'), 'https://sandbox.payhere.lk/merchant/v1');
  });
});
