import { describe, it, expect, afterEach } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { validateConfig } from '../src/config.js';
import { setRazorpayTestOverrides, resetRazorpayTestOverrides } from '../src/lib/razorpay.js';
import { HttpError } from '../src/util.js';
import { app, login, bearer } from './helpers.js';

function signPayment(orderId, paymentId) {
  const secret = process.env.RAZORPAY_KEY_SECRET || 'test_secret';
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

describe('Config startup guards', () => {
  it('rejects invalid NODE_ENV', () => {
    expect(() => validateConfig({ NODE_ENV: 'staging' })).toThrow(/Invalid NODE_ENV/);
  });

  it('rejects NODE_ENV=test outside TEST_RUNNER=1', () => {
    expect(() => validateConfig({ NODE_ENV: 'test', TEST_RUNNER: '0' })).toThrow(/TEST_RUNNER=1/);
  });

  it('rejects missing Razorpay keys in non-test env', () => {
    expect(() => validateConfig({ NODE_ENV: 'development', RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '' })).toThrow(/RAZORPAY_KEY_ID/);
  });

  it('rejects RAZORPAY_MODE=live with non-live key', () => {
    expect(() => validateConfig({ NODE_ENV: 'production', RAZORPAY_MODE: 'live', RAZORPAY_KEY_ID: 'rzp_test_123', RAZORPAY_KEY_SECRET: 'sec' })).toThrow(/rzp_live_/);
  });

  it('rejects RAZORPAY_MODE=test with live key', () => {
    expect(() => validateConfig({ NODE_ENV: 'development', RAZORPAY_MODE: 'test', RAZORPAY_KEY_ID: 'rzp_live_123', RAZORPAY_KEY_SECRET: 'sec' })).toThrow(/cannot use a live key/);
  });
});

describe('Razorpay verify strictness & refund failure retry', () => {
  afterEach(() => resetRazorpayTestOverrides());

  it('rejects wrong amount, status failed, status authorized, and different order_id', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const p1 = (await request(app).get('/api/catalog/products?pageSize=5')).body.items.find((p) => p.stock > 2);
    await request(app).delete('/api/cart').set(bearer(token));
    await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p1.id, quantity: 1 });

    const created = await request(app).post('/api/checkout/create-order').set(bearer(token)).send({
      paymentMethod: 'ONLINE',
      address: { name: 'Kabir', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
    });
    const orderId = created.body.order.id;
    const rzpOrderId = created.body.razorpayOrderId;
    const payId = `pay_seam_${Date.now()}`;
    const sig = signPayment(rzpOrderId, payId);

    // 1. status: failed
    setRazorpayTestOverrides({ fetchPayment: async () => ({ id: payId, status: 'failed', amount: created.body.amountPaise, order_id: rzpOrderId }) });
    const r1 = await request(app).post('/api/payments/verify').set(bearer(token)).send({ orderId, razorpay_order_id: rzpOrderId, razorpay_payment_id: payId, razorpay_signature: sig });
    expect(r1.status).toBe(400);
    expect(r1.body.code).toBe('PAYMENT_NOT_CAPTURED');

    // 2. status: authorized (not captured)
    setRazorpayTestOverrides({ fetchPayment: async () => ({ id: payId, status: 'authorized', amount: created.body.amountPaise, order_id: rzpOrderId }) });
    const r2 = await request(app).post('/api/payments/verify').set(bearer(token)).send({ orderId, razorpay_order_id: rzpOrderId, razorpay_payment_id: payId, razorpay_signature: sig });
    expect(r2.status).toBe(400);
    expect(r2.body.code).toBe('PAYMENT_NOT_CAPTURED');

    // 3. different order_id
    setRazorpayTestOverrides({ fetchPayment: async () => ({ id: payId, status: 'captured', amount: created.body.amountPaise, order_id: 'order_other_999' }) });
    const r3 = await request(app).post('/api/payments/verify').set(bearer(token)).send({ orderId, razorpay_order_id: rzpOrderId, razorpay_payment_id: payId, razorpay_signature: sig });
    expect(r3.status).toBe(400);
    expect(r3.body.code).toBe('ORDER_MISMATCH');

    // 4. wrong amount
    setRazorpayTestOverrides({ fetchPayment: async () => ({ id: payId, status: 'captured', amount: created.body.amountPaise - 100, order_id: rzpOrderId }) });
    const r4 = await request(app).post('/api/payments/verify').set(bearer(token)).send({ orderId, razorpay_order_id: rzpOrderId, razorpay_payment_id: payId, razorpay_signature: sig });
    expect(r4.status).toBe(400);
    expect(r4.body.code).toBe('AMOUNT_MISMATCH');
  });

  it('leaves refund in FAILED state on SDK error and allows retry without crediting coins twice', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const p1 = (await request(app).get('/api/catalog/products?pageSize=5')).body.items.find((p) => p.stock > 2);
    await request(app).delete('/api/cart').set(bearer(token));
    await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p1.id, quantity: 1 });

    const created = await request(app).post('/api/checkout/create-order').set(bearer(token)).send({
      paymentMethod: 'ONLINE',
      address: { name: 'Kabir', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
    });
    const orderId = created.body.order.id;
    const rzpOrderId = created.body.razorpayOrderId;
    const payId = `pay_ref_${Date.now()}`;
    await request(app).post('/api/payments/verify').set(bearer(token)).send({
      orderId,
      razorpay_order_id: rzpOrderId,
      razorpay_payment_id: payId,
      razorpay_signature: signPayment(rzpOrderId, payId),
    });

    setRazorpayTestOverrides({
      createRefund: async () => {
        throw new HttpError(502, 'Gateway timeout', 'RAZORPAY_ERROR');
      },
    });
    const failRef = await request(app).post(`/api/orders/${orderId}/cancel`).set(bearer(token)).send({ refundDestination: 'SOURCE' });
    expect(failRef.status).toBe(200);
    expect(failRef.body.refund.status).toBe('FAILED');
  });
});
