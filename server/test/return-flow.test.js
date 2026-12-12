// Flipkart-style return: no money moves until the item is PICKED UP; the customer sees every step.
import { describe, it, expect, beforeAll } from 'vitest';
import { eq, like } from 'drizzle-orm';
import request from 'supertest';
import { db, subOrders, emailOutbox } from '../src/db/index.js';
import { app, bearer, tokenFor } from './helpers.js';

const ADDRESS = { name: 'Rhea', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' };
let token; let adminTok; let ret; let orderId; let email;

async function deliveredCodReturn(tok) {
  const p = (await request(app).get('/api/catalog/products?pageSize=20')).body.items.find((x) => x.stock > 3);
  await request(app).delete('/api/cart').set(bearer(tok));
  await request(app).post('/api/cart/items').set(bearer(tok)).send({ productId: p.id, quantity: 1 });
  const created = await request(app).post('/api/checkout/create-order').set(bearer(tok)).send({ paymentMethod: 'COD', address: ADDRESS });
  const oid = created.body.order.id;
  await db.update(subOrders).set({ status: 'DELIVERED', deliveredAt: new Date() }).where(eq(subOrders.orderId, oid));
  const item = (await request(app).get(`/api/orders/${oid}`).set(bearer(tok))).body.items[0];
  const r = await request(app).post(`/api/orders/${oid}/returns`).set(bearer(tok)).send({ orderItemId: item.id, quantity: 1, reasonCode: 'CHANGED_MIND', reason: 'changed mind', refundDestination: 'WALLET' });
  expect(r.status).toBe(201);
  return { oid, ret: r.body };
}
const decide = (id, body) => request(app).post(`/api/admin/returns/${id}/decision`).set(bearer(adminTok)).send(body);
const wallet = async () => (await request(app).get('/api/wallet').set(bearer(token))).body.balancePaise;
const tracking = async (id) => (await request(app).get(`/api/returns/${id}`).set(bearer(token))).body;
const stepsDone = (t) => t.tracking.steps.filter((s) => s.done).map((s) => s.key);

beforeAll(async () => {
  email = `ret-flow-${Date.now()}@example.com`;
  token = (await request(app).post('/api/auth/register').send({ name: 'Rhea Flow', email, password: 'Password123' })).body.accessToken;
  adminTok = await tokenFor('admin');
  ({ oid: orderId, ret } = await deliveredCodReturn(token));
});

describe('return refund starts only after pickup', () => {
  it('right after the request: customer is told the refund starts after pickup, no money moved', async () => {
    const t = await tracking(ret.id);
    expect(t.tracking.headline).toBe('Return requested');
    expect(t.tracking.note).toMatch(/only after the item is picked up/i);
    expect(stepsDone(t)).toEqual(['REQUESTED']);
    expect(t.refund).toBeNull();
    expect(await wallet()).toBe(0);
  });

  it('admin cannot jump to pickup / received before approval', async () => {
    for (const status of ['PICKED_UP', 'RECEIVED', 'PICKUP_SCHEDULED']) {
      const r = await decide(ret.id, { status });
      expect(r.status, status).toBe(409);
    }
    expect(await wallet()).toBe(0);
  });

  it('approved -> pickup scheduled: customer sees each update, still no refund', async () => {
    expect((await decide(ret.id, { status: 'APPROVED' })).status).toBe(200);
    let t = await tracking(ret.id);
    expect(t.tracking.headline).toMatch(/approved/i);
    expect(stepsDone(t)).toEqual(['REQUESTED', 'APPROVED']);
    expect(t.tracking.note).toMatch(/only after the item is picked up/i);

    expect((await decide(ret.id, { status: 'PICKUP_SCHEDULED', pickupAwb: 'AWB-TEST-1' })).status).toBe(200);
    t = await tracking(ret.id);
    expect(stepsDone(t)).toEqual(['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED']);
    expect(t.tracking.steps.find((s) => s.key === 'PICKUP_SCHEDULED').message).toContain('AWB-TEST-1');
    expect(t.refund).toBeNull();
    expect(await wallet()).toBe(0);
    expect((await decide(ret.id, { status: 'RECEIVED' })).body.code).toBe('PICKUP_REQUIRED');
  });

  it('picked up -> refund initiated and completed to the wallet, with email; cannot refund twice', async () => {
    const r = await decide(ret.id, { status: 'PICKED_UP' });
    expect(r.status).toBe(200);
    expect(r.body.refund.destination).toBe('WALLET');
    expect(r.body.refund.status).toBe('PROCESSED');
    const bal = await wallet();
    expect(bal).toBe(r.body.refund.amountPaise);

    const t = await tracking(ret.id);
    expect(stepsDone(t)).toEqual(['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'REFUND_INITIATED', 'REFUND_COMPLETED']);
    expect(t.tracking.note).toBeNull();
    expect(t.tracking.steps.find((s) => s.key === 'REFUND_COMPLETED').message).toMatch(/withdraw/i); // COD hint

    const mails = await db.select().from(emailOutbox).where(like(emailOutbox.subject, 'Item picked up%'));
    expect(mails.some((m) => m.toEmail === email)).toBe(true);

    expect((await decide(ret.id, { status: 'PICKED_UP' })).status).toBe(409);
    expect(await wallet()).toBe(bal); // no double refund
  });

  it('warehouse receipt happens once and does not refund again', async () => {
    const bal = await wallet();
    const ok = await decide(ret.id, { status: 'RECEIVED', resellable: true });
    expect(ok.status).toBe(200);
    expect(ok.body.refund).toBeNull();
    expect((await decide(ret.id, { status: 'RECEIVED' })).body.code).toBe('ALREADY_RECEIVED');
    expect(await wallet()).toBe(bal);
  });

  it('customer can cancel a return until pickup, rejected returns show the reason', async () => {
    const a = await deliveredCodReturn(token);
    await decide(a.ret.id, { status: 'APPROVED' });
    await decide(a.ret.id, { status: 'PICKUP_SCHEDULED' });
    const bal = await wallet();
    const c = await request(app).post(`/api/returns/${a.ret.id}/cancel`).set(bearer(token));
    expect(c.status).toBe(200);
    expect((await tracking(a.ret.id)).tracking.headline).toBe('Return cancelled');
    expect(await wallet()).toBe(bal);
    expect((await decide(a.ret.id, { status: 'PICKED_UP' })).status).toBe(409);

    const b = await deliveredCodReturn(token);
    expect((await decide(b.ret.id, { status: 'REJECTED', note: 'Item shows signs of use' })).status).toBe(200);
    const t = await tracking(b.ret.id);
    expect(t.tracking.headline).toBe('Return rejected');
    expect(t.tracking.steps.at(-1).message).toContain('signs of use');
    expect(await wallet()).toBe(bal);
  });
});
