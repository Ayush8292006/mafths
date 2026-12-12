import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { api, bearer, tokenFor } from './helpers.js';
import { db, orders, refunds } from '../src/db/index.js';

describe('Influencer Link Tracking', () => {
  it('enforces RBAC and Admin permission toggle, creates influencer, tracks deduped visits, attributes orders, handles Razorpay pending vs paid, return+refund, and excludes cancelled orders', async () => {
    const superToken = await tokenFor('super');
    const adminToken = await tokenFor('admin');
    const custToken = await tokenFor('customer');
    const vendorToken = await tokenFor('vendor');

    // 1. Customer & Vendor get 403 on all /api/admin/influencers* routes
    for (const tok of [custToken, vendorToken]) {
      expect((await api().get('/api/admin/influencers').set(bearer(tok))).status).toBe(403);
      expect((await api().post('/api/admin/influencers').set(bearer(tok)).send({ name: 'X', code: 'XXX1' })).status).toBe(403);
      expect((await api().patch('/api/admin/influencers/1').set(bearer(tok)).send({ status: 'PAUSED' })).status).toBe(403);
      expect((await api().get('/api/admin/influencers/1').set(bearer(tok))).status).toBe(403);
    }

    // Admin is blocked (403) when influencers permission is off
    expect((await api().get('/api/admin/influencers').set(bearer(adminToken))).status).toBe(403);

    // Super Admin grants influencers view + edit to ADMIN
    await api().patch('/api/admin/permissions/ADMIN').set(bearer(superToken)).send({ module: 'influencers', action: 'view', allowed: true });
    await api().patch('/api/admin/permissions/ADMIN').set(bearer(superToken)).send({ module: 'influencers', action: 'edit', allowed: true });
    expect((await api().get('/api/admin/influencers').set(bearer(adminToken))).status).toBe(200);

    // 2. Create influencer + duplicate code check
    const c1 = await api().post('/api/admin/influencers').set(bearer(superToken)).send({ name: 'Riya Sharma', code: 'RIYA20', notes: 'IG' });
    expect(c1.status).toBe(201);
    expect(c1.body.code).toBe('RIYA20');
    const cDup = await api().post('/api/admin/influencers').set(bearer(superToken)).send({ name: 'Dup', code: 'RIYA20' });
    expect(cDup.status).toBe(409);

    // 3. Visit tracking + 30-min dedupe + fake code silently 204
    expect((await api().post('/api/ref/visit').send({ code: 'FAKE99', visitorId: 'v-1', landingPath: '/' })).status).toBe(204);
    expect((await api().post('/api/ref/visit').send({ code: 'RIYA20', visitorId: 'v-1', landingPath: '/' })).status).toBe(204);
    expect((await api().post('/api/ref/visit').send({ code: 'RIYA20', visitorId: 'v-1', landingPath: '/shops' })).status).toBe(204);
    expect((await api().post('/api/ref/visit').send({ code: 'RIYA20', visitorId: 'v-2', landingPath: '/' })).status).toBe(204);

    // 4. COD order attribution on checkout + cancel exclusion
    const prods = await api().get('/api/catalog/products?pageSize=2');
    const pid = prods.body.items[0].id;
    await api().delete('/api/cart').set(bearer(custToken));
    await api().post('/api/cart/items').set(bearer(custToken)).send({ productId: pid, size: 'Standard', color: 'Default', quantity: 1 });
    const ord = await api().post('/api/checkout/create-order').set(bearer(custToken)).send({
      paymentMethod: 'COD',
      coinsToRedeem: 0,
      referralCode: 'RIYA20',
      address: { name: 'Kabir', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
    });
    expect(ord.status).toBe(201);
    expect(ord.body.order.influencerId).toBe(c1.body.id);

    const list1 = await api().get('/api/admin/influencers').set(bearer(superToken));
    const inf1 = list1.body.influencers.find((x) => x.id === c1.body.id);
    expect(inf1.visits).toBe(2);
    expect(inf1.uniqueVisitors).toBe(2);
    expect(inf1.orders).toBe(1);
    expect(inf1.revenuePaise).toBeGreaterThan(0);

    await api().post(`/api/orders/${ord.body.order.id}/cancel`).set(bearer(custToken)).send({ reasonCode: 'CHANGE_OF_MIND', refundDestination: 'WALLET' });
    const list2 = await api().get('/api/admin/influencers').set(bearer(superToken));
    const inf2 = list2.body.influencers.find((x) => x.id === c1.body.id);
    expect(inf2.orders).toBe(0);
    expect(inf2.revenuePaise).toBe(0);

    // 5. Razorpay ONLINE order: PENDING_PAYMENT does NOT count; PAID/PLACED counts; PROCESSED refund reduces revenue
    await api().delete('/api/cart').set(bearer(custToken));
    await api().post('/api/cart/items').set(bearer(custToken)).send({ productId: pid, size: 'Standard', color: 'Default', quantity: 1 });
    const onlineOrd = await api().post('/api/checkout/create-order').set(bearer(custToken)).send({
      paymentMethod: 'ONLINE',
      coinsToRedeem: 0,
      referralCode: 'RIYA20',
      address: { name: 'Kabir', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
    });
    expect(onlineOrd.status).toBe(201);
    expect(onlineOrd.body.order.status).toBe('PENDING_PAYMENT');

    // While PENDING_PAYMENT (e.g. popup closed / payment failed), orders = 0
    const listPending = await api().get('/api/admin/influencers').set(bearer(superToken));
    expect(listPending.body.influencers.find((x) => x.id === c1.body.id).orders).toBe(0);

    // Simulate payment captured & order completed, then partial refund (return + refund)
    const oid = onlineOrd.body.order.id;
    const paidPaise = onlineOrd.body.order.totalPaidPaise;
    await db.update(orders).set({ status: 'COMPLETED', paymentStatus: 'PAID' }).where(eq(orders.id, oid));

    const listPaid = await api().get('/api/admin/influencers').set(bearer(superToken));
    const infPaid = listPaid.body.influencers.find((x) => x.id === c1.body.id);
    expect(infPaid.orders).toBe(1);
    expect(infPaid.revenuePaise).toBe(paidPaise);

    const partialRefund = Math.floor(paidPaise / 2);
    await db.insert(refunds).values({
      orderId: oid,
      customerUserId: onlineOrd.body.order.customerUserId,
      amountPaise: partialRefund,
      destination: 'WALLET',
      status: 'PROCESSED',
      idempotencyKey: `test-inf-refund-${oid}`,
      reason: 'Return refund',
      processedAt: new Date(),
    });
    const listRefunded = await api().get('/api/admin/influencers').set(bearer(superToken));
    expect(listRefunded.body.influencers.find((x) => x.id === c1.body.id).revenuePaise).toBe(paidPaise - partialRefund);

    // 6. Pause influencer -> visits not counted
    await api().patch(`/api/admin/influencers/${c1.body.id}`).set(bearer(superToken)).send({ status: 'PAUSED' });
    await api().post('/api/ref/visit').send({ code: 'RIYA20', visitorId: 'v-3', landingPath: '/' });
    const list3 = await api().get('/api/admin/influencers').set(bearer(superToken));
    expect(list3.body.influencers.find((x) => x.id === c1.body.id).visits).toBe(2);

    // Detail endpoint
    const det = await api().get(`/api/admin/influencers/${c1.body.id}`).set(bearer(superToken));
    expect(det.status).toBe(200);
    expect(det.body.influencer.code).toBe('RIYA20');
  });
});
