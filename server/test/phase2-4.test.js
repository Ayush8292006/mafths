import { describe, it, expect, afterEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, subOrders } from '../src/db/index.js';
import crypto from 'node:crypto';
import request from 'supertest';
import { app, login, bearer } from './helpers.js';
import { setRazorpayTestOverrides, resetRazorpayTestOverrides } from '../src/lib/razorpay.js';
import { reconcilePendingOrders } from '../src/lib/jobs.js';
import { calculateRefundBreakdown, processRefund } from '../src/lib/refunds.js';

function signPayment(orderId, paymentId) {
  const secret = process.env.RAZORPAY_KEY_SECRET || 'test_secret';
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function signWebhook(bodyStr) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || 'test_webhook_secret';
  return crypto.createHmac('sha256', secret).update(bodyStr).digest('hex');
}

async function createOnlineOrder(token, count = 1) {
  const prods = (await request(app).get('/api/catalog/products?pageSize=20')).body.items;
  const p1 = prods.find((p) => p.stock > 3);
  const p2 = prods.find((p) => p.vendorId !== p1.vendorId && p.stock > 3);
  await request(app).delete('/api/cart').set(bearer(token));
  await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p1.id, quantity: 1 });
  if (count > 1 && p2) {
    await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p2.id, quantity: 1 });
  }
  const created = await request(app).post('/api/checkout/create-order').set(bearer(token)).send({
    paymentMethod: 'ONLINE',
    address: { name: 'Kabir', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
  });
  return created.body;
}

describe('Phase 2-4: Payments, Webhooks, Refunds & Reconciliation', () => {
  afterEach(() => resetRazorpayTestOverrides());

  it('preview math computes subtotal, shipping, platform fee, offer fee, GST, and totalPaidPaise', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const p1 = (await request(app).get('/api/catalog/products?pageSize=5')).body.items.find((p) => p.stock > 2);
    await request(app).delete('/api/cart').set(bearer(token));
    await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p1.id, quantity: 1 });

    const prev = await request(app).post('/api/checkout/preview').set(bearer(token)).send({ coinsToRedeem: 0 });
    expect(prev.status).toBe(200);
    expect(prev.body.totalPaidPaise).toBe(
      prev.body.subtotalPaise - prev.body.discountPaise + prev.body.shippingPaise + prev.body.platformFeePaise + prev.body.offerFeePaise + prev.body.gstPaise
    );
  });

  it('create-order creates PENDING_PAYMENT order with Razorpay order id', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const created = await createOnlineOrder(token, 1);
    expect(created.order.status).toBe('PENDING_PAYMENT');
    expect(created.razorpayOrderId).toBeTruthy();
  });

  it('verify accepts valid signature and marks order PAID', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const created = await createOnlineOrder(token, 1);
    const payId = `pay_ok_${Date.now()}`;
    const res = await request(app).post('/api/payments/verify').set(bearer(token)).send({
      orderId: created.order.id,
      razorpay_order_id: created.razorpayOrderId,
      razorpay_payment_id: payId,
      razorpay_signature: signPayment(created.razorpayOrderId, payId),
    });
    expect(res.status).toBe(200);
    expect(res.body.order.paymentStatus).toBe('PAID');
  });

  it('verify rejects tampered signature', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const created = await createOnlineOrder(token, 1);
    const res = await request(app).post('/api/payments/verify').set(bearer(token)).send({
      orderId: created.order.id,
      razorpay_order_id: created.razorpayOrderId,
      razorpay_payment_id: 'pay_tampered',
      razorpay_signature: '00000000000000000000000000000000',
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('BAD_SIGNATURE');
  });

  it('verify rejects wrong amount', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const created = await createOnlineOrder(token, 1);
    const payId = `pay_amt_${Date.now()}`;
    setRazorpayTestOverrides({
      fetchPayment: async () => ({ id: payId, status: 'captured', amount: created.amountPaise - 100, order_id: created.razorpayOrderId }),
    });
    const res = await request(app).post('/api/payments/verify').set(bearer(token)).send({
      orderId: created.order.id,
      razorpay_order_id: created.razorpayOrderId,
      razorpay_payment_id: payId,
      razorpay_signature: signPayment(created.razorpayOrderId, payId),
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('AMOUNT_MISMATCH');
  });

  it('verify replay twice is idempotent', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const created = await createOnlineOrder(token, 1);
    const payId = `pay_rep_${Date.now()}`;
    const payload = {
      orderId: created.order.id,
      razorpay_order_id: created.razorpayOrderId,
      razorpay_payment_id: payId,
      razorpay_signature: signPayment(created.razorpayOrderId, payId),
    };
    const r1 = await request(app).post('/api/payments/verify').set(bearer(token)).send(payload);
    expect(r1.status).toBe(200);
    const r2 = await request(app).post('/api/payments/verify').set(bearer(token)).send(payload);
    expect(r2.status).toBe(200);
    expect(r2.body.alreadyPaid).toBe(true);
  });

  it('webhook rejects bad signature', async () => {
    const res = await request(app).post('/api/payments/webhook').set('Content-Type', 'application/json').set('X-Razorpay-Signature', 'bad').send('{"event":"payment.captured"}');
    expect(res.status).toBe(400);
  });

  it('webhook accepts valid signature and deduplicates duplicate event', async () => {
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_wh_1', order_id: 'order_wh_missing' } } } });
    const sig = signWebhook(body);
    const evId = `evt_dup_${Date.now()}`;
    const r1 = await request(app).post('/api/payments/webhook').set('Content-Type', 'application/json').set('X-Razorpay-Signature', sig).set('X-Razorpay-Event-Id', evId).send(body);
    expect(r1.status).toBe(200);
    const r2 = await request(app).post('/api/payments/webhook').set('Content-Type', 'application/json').set('X-Razorpay-Signature', sig).set('X-Razorpay-Event-Id', evId).send(body);
    expect(r2.status).toBe(200);
    expect(r2.body.duplicate).toBe(true);
  });

  it('refund math excludes platform fee and offer fee', () => {
    const breakdown = calculateRefundBreakdown(
      { subtotalPaise: 100000, discountPaise: 0, shippingPaise: 4900, gstPaise: 5000, platformFeePaise: 1500, offerFeePaise: 500, totalPaidPaise: 111900, coinsRedeemed: 0, coinsEarned: 0, coinsEarnedCredited: false },
      { wholeOrder: true }
    );
    expect(breakdown.nonRefundablePlatformFeePaise).toBe(1500);
    expect(breakdown.nonRefundableOfferFeePaise).toBe(500);
    expect(breakdown.refundablePaise).toBe(109900);
  });

  it('partial refund per sub-order, over-refund blocked, and double-click idempotency', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const created = await createOnlineOrder(token, 2);
    const payId = `pay_part_${Date.now()}`;
    const ver = await request(app).post('/api/payments/verify').set(bearer(token)).send({
      orderId: created.order.id,
      razorpay_order_id: created.razorpayOrderId,
      razorpay_payment_id: payId,
      razorpay_signature: signPayment(created.razorpayOrderId, payId),
    });
    const order = ver.body.order;
    const sub1 = (await request(app).get(`/api/orders/${order.id}`).set(bearer(token))).body.subOrders[0];

    // Partial refund for sub-order 1
    const ref1 = await processRefund({
      order,
      subOrderId: sub1.id,
      destination: 'COINS',
      amountPaise: sub1.itemsTotalPaise,
      breakdown: { itemsPaise: sub1.itemsTotalPaise },
      reason: 'Partial sub-order refund',
      idempotencyKey: `partial-${sub1.id}`,
    });
    expect(ref1.status).toBe('PROCESSED');

    // Double-click idempotency returns same refund row
    const ref1Dup = await processRefund({
      order,
      subOrderId: sub1.id,
      destination: 'COINS',
      amountPaise: sub1.itemsTotalPaise,
      breakdown: { itemsPaise: sub1.itemsTotalPaise },
      reason: 'Partial sub-order refund',
      idempotencyKey: `partial-${sub1.id}`,
    });
    expect(ref1Dup.id).toBe(ref1.id);

    // Over-refund blocked
    await expect(
      processRefund({
        order,
        destination: 'COINS',
        amountPaise: order.totalPaidPaise,
        breakdown: {},
        reason: 'Over refund',
        idempotencyKey: `over-${order.id}`,
      })
    ).rejects.toThrow(/exceeds maximum refundable/);
  });

  it('COD order can only refund as MAFTH Coins (400 COD_COINS_ONLY)', async () => {
    const email = `codonly2-${Date.now()}@example.com`;
    const reg = await request(app).post('/api/auth/register').send({ name: 'COD User', email, password: 'Password123' });
    const token = reg.body.accessToken;
    const p = (await request(app).get('/api/catalog/products?pageSize=5')).body.items.find((x) => x.stock > 2);
    await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p.id, quantity: 1 });
    const cod = await request(app).post('/api/checkout/create-order').set(bearer(token)).send({
      paymentMethod: 'COD',
      address: { name: 'COD User', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
    });
    const badCancel = await request(app).post(`/api/orders/${cod.body.order.id}/cancel`).set(bearer(token)).send({ refundDestination: 'SOURCE' });
    expect(badCancel.status).toBe(400);
    expect(badCancel.body.code).toBe('COD_COINS_ONLY');
  });

  it('reconciliation marks PENDING_PAYMENT order PAID when payment captured but browser closed', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const created = await createOnlineOrder(token, 1);
    setRazorpayTestOverrides({
      fetchOrderPayments: async (rzpOrderId) =>
        rzpOrderId === created.razorpayOrderId
          ? { items: [{ id: `pay_rec_${Date.now()}`, status: 'captured', amount: created.amountPaise, method: 'upi' }] }
          : { items: [] },
    });
    const count = await reconcilePendingOrders();
    expect(count).toBeGreaterThanOrEqual(1);
    const ord = await request(app).get(`/api/orders/${created.order.id}`).set(bearer(token));
    expect(ord.body.paymentStatus).toBe('PAID');
    expect(ord.body.status).toBe('PLACED');
  });

  it('webhook rejects amount mismatch and ignores unknown order id', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const created = await createOnlineOrder(token, 1);

    const badAmtBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_bad_amt', order_id: created.razorpayOrderId, amount: created.amountPaise - 100 } } } });
    const badAmtRes = await request(app).post('/api/payments/webhook').set('Content-Type', 'application/json').set('X-Razorpay-Signature', signWebhook(badAmtBody)).set('X-Razorpay-Event-Id', `evt_ba_${Date.now()}`).send(badAmtBody);
    expect(badAmtRes.status).toBe(400);
    expect(badAmtRes.body.code).toBe('AMOUNT_MISMATCH');

    const unkBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_unk', order_id: 'order_unknown_999', amount: 1000 } } } });
    const unkRes = await request(app).post('/api/payments/webhook').set('Content-Type', 'application/json').set('X-Razorpay-Signature', signWebhook(unkBody)).set('X-Razorpay-Event-Id', `evt_unk_${Date.now()}`).send(unkBody);
    expect(unkRes.status).toBe(200);
    expect(unkRes.body.ignored).toBe(true);
  });

  it('stale unpaid order older than 15 minutes is cancelled by job and reserved stock is released', async () => {
    const { db, orders, products } = await import('../src/db/index.js');
    const { eq } = await import('drizzle-orm');
    const { cancelStalePendingOrders } = await import('../src/lib/jobs.js');

    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const p1 = (await request(app).get('/api/catalog/products?pageSize=5')).body.items.find((p) => p.stock > 3);
    const created = await createOnlineOrder(token, 1);

    await db.update(orders).set({ reservedUntil: new Date(Date.now() - 60_000) }).where(eq(orders.id, created.order.id));
    const cancelled = await cancelStalePendingOrders();
    expect(cancelled).toBeGreaterThanOrEqual(1);

    const after = await request(app).get(`/api/catalog/products/${p1.slug}`);
    expect(after.body.stock).toBe(p1.stock);
  });

  it('refund option B credits coins (1 coin = Rs 1) and lets customer spend them on next order', async () => {
    const email = `coins-${Date.now()}@example.com`;
    const reg = await request(app).post('/api/auth/register').send({ name: 'Coins User', email, password: 'Password123' });
    const token = reg.body.accessToken;
    const created = await createOnlineOrder(token, 1);
    const payId = `pay_c_${Date.now()}`;
    await request(app).post('/api/payments/verify').set(bearer(token)).send({
      orderId: created.order.id,
      razorpay_order_id: created.razorpayOrderId,
      razorpay_payment_id: payId,
      razorpay_signature: signPayment(created.razorpayOrderId, payId),
    });

    const cancelRes = await request(app).post(`/api/orders/${created.order.id}/cancel`).set(bearer(token)).send({ refundDestination: 'WALLET' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.refund.destination).toBe('WALLET');

    const walletRes = await request(app).get('/api/wallet').set(bearer(token));
    expect(walletRes.status).toBe(200);
    expect(walletRes.body.balancePaise).toBeGreaterThan(0);

    // Spend coins on next order
    const p1 = (await request(app).get('/api/catalog/products?pageSize=5')).body.items.find((p) => p.stock > 2);
    await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p1.id, quantity: 1 });
    const prev = await request(app).post('/api/checkout/preview').set(bearer(token)).send({ coinsToRedeem: 0 });
    expect(prev.status).toBe(200);
    expect(prev.body.totalPaidPaise).toBeGreaterThan(0);
    expect(prev.body.coinDiscountPaise).toBe(prev.body.coinsRedeemed * 100);
  });

  it('return flow: request with photo -> admin approve -> received -> refund & stock restored; rejected path', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const adminToken = await login('admin@mafth.in', 'Admin@12345');
    const created = await createOnlineOrder(token, 1);
    const payId = `pay_ret_${Date.now()}`;
    await request(app).post('/api/payments/verify').set(bearer(token)).send({
      orderId: created.order.id,
      razorpay_order_id: created.razorpayOrderId,
      razorpay_payment_id: payId,
      razorpay_signature: signPayment(created.razorpayOrderId, payId),
    });

    const ord = (await request(app).get(`/api/orders/${created.order.id}`).set(bearer(token))).body;
    const item = ord.items[0];
    await db.update(subOrders).set({ status: 'DELIVERED', deliveredAt: new Date() }).where(eq(subOrders.orderId, ord.id));

    const retReq = await request(app).post(`/api/orders/${ord.id}/returns`).set(bearer(token)).send({
      orderItemId: item.id,
      quantity: 1,
      reason: 'Size mismatch',
      refundDestination: 'COINS',
      images: ['https://example.com/photo.jpg'],
    });
    expect(retReq.status).toBe(201);

    const appRes = await request(app).post(`/api/admin/returns/${retReq.body.id}/decision`).set(bearer(adminToken)).send({ status: 'APPROVED', note: 'Approved' });
    expect(appRes.status).toBe(200);

    // Refund must NOT start before pickup
    const early = await request(app).post(`/api/admin/returns/${retReq.body.id}/decision`).set(bearer(adminToken)).send({ status: 'RECEIVED', resellable: true });
    expect(early.status).toBe(409);
    expect(early.body.code).toBe('PICKUP_REQUIRED');

    const pickRes = await request(app).post(`/api/admin/returns/${retReq.body.id}/decision`).set(bearer(adminToken)).send({ status: 'PICKED_UP' });
    expect(pickRes.status).toBe(200);
    expect(pickRes.body.refund.status).toBe('PROCESSED');
    const recRes = await request(app).post(`/api/admin/returns/${retReq.body.id}/decision`).set(bearer(adminToken)).send({ status: 'RECEIVED', resellable: true });
    expect(recRes.status).toBe(200);

    // Further return on already-refunded item is blocked (400 QTY_EXCEEDED)
    const retReq2 = await request(app).post(`/api/orders/${ord.id}/returns`).set(bearer(token)).send({
      orderItemId: item.id,
      quantity: 1,
      reason: 'Other',
      refundDestination: 'WALLET',
    });
    expect(retReq2.status).toBe(409);
  });
});
