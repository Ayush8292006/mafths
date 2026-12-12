// Refund destination guard: online = Wallet or original source; COD = Wallet only; direct BANK refunds are off by default.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { db, orders, subOrders } from '../src/db/index.js';
import { app, bearer, tokenFor } from './helpers.js';
import { assertRefundDestinationAllowed, coerceStoredDestination } from '../src/lib/refundPolicy.js';

const saved = {};
beforeAll(() => {
  for (const k of ['ALLOW_SOURCE_REFUND', 'ALLOW_BANK_REFUND']) { saved[k] = process.env[k]; delete process.env[k]; } // defaults = OFF
});
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

const ADDRESS = { name: 'Kabir', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' };
async function codOrder(token) {
  const p = (await request(app).get('/api/catalog/products?pageSize=20')).body.items.find((x) => x.stock > 3);
  await request(app).delete('/api/cart').set(bearer(token));
  await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p.id, quantity: 1 });
  const created = await request(app).post('/api/checkout/create-order').set(bearer(token)).send({ paymentMethod: 'COD', address: ADDRESS });
  expect(created.status).toBe(201);
  return created.body.order;
}
async function newCustomer(tag) {
  const reg = await request(app).post('/api/auth/register').send({ name: `Policy ${tag}`, email: `policy-${tag}-${Date.now()}@example.com`, password: 'Password123' });
  return reg.body.accessToken;
}

describe('refund destination policy (unit)', () => {
  it('wallet / coins always allowed; online may use the original source; bank & COD-source blocked by default', () => {
    expect(assertRefundDestinationAllowed({ paymentMethod: 'ONLINE' }, 'WALLET')).toBe('WALLET');
    expect(assertRefundDestinationAllowed({ paymentMethod: 'ONLINE' }, 'COINS')).toBe('WALLET');
    expect(assertRefundDestinationAllowed({ paymentMethod: 'COD' }, undefined)).toBe('WALLET');
    expect(assertRefundDestinationAllowed({ paymentMethod: 'ONLINE' }, 'SOURCE')).toBe('SOURCE');
    expect(() => assertRefundDestinationAllowed({ paymentMethod: 'COD' }, 'SOURCE')).toThrow(/COD/);
    expect(() => assertRefundDestinationAllowed({ paymentMethod: 'ONLINE' }, 'BANK')).toThrow(/Wallet/);
    expect(() => assertRefundDestinationAllowed({ paymentMethod: 'ONLINE' }, 'CASH')).toThrow(/Invalid/);
  });
  it('ALLOW_SOURCE_REFUND=false switches the original-source option off; ALLOW_BANK_REFUND=true opens bank', () => {
    process.env.ALLOW_SOURCE_REFUND = 'false';
    try {
      expect(() => assertRefundDestinationAllowed({ paymentMethod: 'ONLINE' }, 'SOURCE')).toThrow(/switched off/);
    } finally { delete process.env.ALLOW_SOURCE_REFUND; }
    process.env.ALLOW_BANK_REFUND = 'true';
    try {
      expect(assertRefundDestinationAllowed({ paymentMethod: 'ONLINE' }, 'BANK')).toBe('BANK');
    } finally { delete process.env.ALLOW_BANK_REFUND; }
  });
  it('legacy stored BANK rows fall back to WALLET; SOURCE stays for online, not for COD', () => {
    expect(coerceStoredDestination({ paymentMethod: 'ONLINE' }, 'BANK')).toBe('WALLET');
    expect(coerceStoredDestination({ paymentMethod: 'ONLINE' }, 'SOURCE')).toBe('SOURCE');
    expect(coerceStoredDestination({ paymentMethod: 'COD' }, 'SOURCE')).toBe('WALLET');
  });
});

describe('refund destination policy (API)', () => {
  it('COD customer cancel: BANK and SOURCE rejected with 400, order stays active; WALLET works', async () => {
    const token = await newCustomer('cancel');
    const o1 = await codOrder(token);
    const bank = await request(app).post(`/api/orders/${o1.id}/cancel`).set(bearer(token)).send({ refundDestination: 'BANK', bankAccountId: 1 });
    expect(bank.status).toBe(400);
    expect(bank.body.code).toBe('REFUND_DESTINATION_NOT_ALLOWED');
    const src = await request(app).post(`/api/orders/${o1.id}/cancel`).set(bearer(token)).send({ refundDestination: 'SOURCE' });
    expect(src.status).toBe(400);
    const [still] = await db.select().from(orders).where(eq(orders.id, o1.id));
    expect(still.status).not.toBe('CANCELLED');
    const ok = await request(app).post(`/api/orders/${o1.id}/cancel`).set(bearer(token)).send({ refundDestination: 'WALLET' });
    expect(ok.status).toBe(200);
  });

  it('admin cancel with BANK is rejected BEFORE the order is cancelled', async () => {
    const token = await newCustomer('admincancel');
    const o = await codOrder(token);
    const admin = await tokenFor('admin');
    const res = await request(app).post(`/api/admin/orders/${o.id}/cancel`).set(bearer(admin)).send({ reasonText: 'test cancel', refundDestination: 'BANK', bankAccountId: 1 });
    expect(res.status).toBe(400);
    const [still] = await db.select().from(orders).where(eq(orders.id, o.id));
    expect(still.status).not.toBe('CANCELLED');
  });

  it('COD return request: BANK and SOURCE rejected, WALLET accepted', async () => {
    const token = await newCustomer('return');
    const o = await codOrder(token);
    await db.update(subOrders).set({ status: 'DELIVERED', deliveredAt: new Date() }).where(eq(subOrders.orderId, o.id));
    const item = (await request(app).get(`/api/orders/${o.id}`).set(bearer(token))).body.items[0];
    const base = { orderItemId: item.id, quantity: 1, reasonCode: 'CHANGED_MIND', reason: 'changed mind' };
    for (const dest of ['BANK', 'SOURCE']) {
      const r = await request(app).post(`/api/orders/${o.id}/returns`).set(bearer(token)).send({ ...base, refundDestination: dest, bankAccountId: 1 });
      expect(r.status, dest).toBe(400);
    }
    const ok = await request(app).post(`/api/orders/${o.id}/returns`).set(bearer(token)).send({ ...base, refundDestination: 'WALLET' });
    expect(ok.status).toBe(201);
    expect(ok.body.refundDestination).toBe('WALLET');
  });
});
