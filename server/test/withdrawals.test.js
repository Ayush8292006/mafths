// COD return -> wallet credit -> bank withdrawal request -> admin one-click transfer.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { db, subOrders, withdrawalRequests, rolePermissions, users } from '../src/db/index.js';
import { app, bearer, tokenFor } from './helpers.js';
import { creditWallet } from '../src/lib/wallet.js';

const ADDRESS = { name: 'Asha', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' };
const BANK = { type: 'BANK', holderName: 'Asha Rao', bankName: 'HDFC Bank', accountNumber: '123456789012', confirmAccountNumber: '123456789012', ifsc: 'HDFC0001234' };
let token; let balance; let bankId; let adminTok; let superTok; let savedMin; let savedProvider;

async function register(tag) {
  const reg = await request(app).post('/api/auth/register').send({ name: `WD ${tag}`, email: `wd-${tag}-${Date.now()}@example.com`, password: 'Password123' });
  return { token: reg.body.accessToken, id: reg.body.user.id };
}
const wallet = async (t) => (await request(app).get('/api/wallet').set(bearer(t))).body.balancePaise;
const wds = async (t) => (await request(app).get('/api/wallet/withdrawals').set(bearer(t))).body;

beforeAll(async () => {
  savedMin = process.env.WITHDRAWAL_MIN_PAISE; savedProvider = process.env.PAYOUT_PROVIDER;
  process.env.WITHDRAWAL_MIN_PAISE = '100'; process.env.PAYOUT_PROVIDER = 'manual';
  adminTok = await tokenFor('admin'); superTok = await tokenFor('super');
  ({ token } = await register('main'));

  // COD order -> delivered -> return -> admin approve -> received => refund lands in WALLET
  const p = (await request(app).get('/api/catalog/products?pageSize=20')).body.items.find((x) => x.stock > 3);
  await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p.id, quantity: 1 });
  const created = await request(app).post('/api/checkout/create-order').set(bearer(token)).send({ paymentMethod: 'COD', address: ADDRESS });
  expect(created.status).toBe(201);
  const oid = created.body.order.id;
  await db.update(subOrders).set({ status: 'DELIVERED', deliveredAt: new Date() }).where(eq(subOrders.orderId, oid));
  const item = (await request(app).get(`/api/orders/${oid}`).set(bearer(token))).body.items[0];
  const ret = await request(app).post(`/api/orders/${oid}/returns`).set(bearer(token)).send({ orderItemId: item.id, quantity: 1, reasonCode: 'CHANGED_MIND', reason: 'changed mind', refundDestination: 'WALLET' });
  expect(ret.status).toBe(201);
  expect((await request(app).post(`/api/admin/returns/${ret.body.id}/decision`).set(bearer(adminTok)).send({ status: 'APPROVED' })).status).toBe(200);
  expect((await request(app).post(`/api/admin/returns/${ret.body.id}/decision`).set(bearer(adminTok)).send({ status: 'PICKUP_SCHEDULED' })).status).toBe(200);
  const rec = await request(app).post(`/api/admin/returns/${ret.body.id}/decision`).set(bearer(adminTok)).send({ status: 'PICKED_UP' });
  expect(rec.status).toBe(200);
  expect(rec.body.refund.destination).toBe('WALLET');
  expect(rec.body.refund.status).toBe('PROCESSED');
  balance = await wallet(token);
  bankId = (await request(app).post('/api/profile/bank-accounts').set(bearer(token)).send(BANK)).body.id;
});
afterAll(() => {
  if (savedMin === undefined) delete process.env.WITHDRAWAL_MIN_PAISE; else process.env.WITHDRAWAL_MIN_PAISE = savedMin;
  if (savedProvider === undefined) delete process.env.PAYOUT_PROVIDER; else process.env.PAYOUT_PROVIDER = savedProvider;
});

describe('COD refund -> wallet -> bank withdrawal', () => {
  it('COD return credited the wallet and it is withdrawable', async () => {
    expect(balance).toBeGreaterThan(200);
    const w = await wds(token);
    expect(w.withdrawablePaise).toBe(balance);
  });

  it('validation: below minimum, above withdrawable, foreign/unknown bank account', async () => {
    const low = await request(app).post('/api/wallet/withdrawals').set(bearer(token)).send({ bankAccountId: bankId, amountPaise: 50 });
    expect(low.status).toBe(400); expect(low.body.code).toBe('BELOW_MIN_WITHDRAWAL');
    const high = await request(app).post('/api/wallet/withdrawals').set(bearer(token)).send({ bankAccountId: bankId, amountPaise: balance + 100 });
    expect(high.status).toBe(409); expect(high.body.code).toBe('EXCEEDS_WITHDRAWABLE');
    const other = await register('other');
    const foreign = await request(app).post('/api/wallet/withdrawals').set(bearer(other.token)).send({ bankAccountId: bankId, amountPaise: 100 });
    expect(foreign.status).toBe(404);
  });

  it('request holds the amount, hides full bank details, blocks a 2nd open request, is idempotent', async () => {
    const first = Math.floor(balance / 2);
    const key = `idem-${Date.now()}-abc`;
    const r1 = await request(app).post('/api/wallet/withdrawals').set(bearer(token)).send({ bankAccountId: bankId, amountPaise: first, idempotencyKey: key });
    expect(r1.status).toBe(201);
    expect(r1.body.status).toBe('PENDING');
    expect(JSON.stringify(r1.body)).not.toContain('123456789012');
    expect(r1.body.bankSummary).toContain('9012');
    expect(await wallet(token)).toBe(balance - first); // held immediately
    const again = await request(app).post('/api/wallet/withdrawals').set(bearer(token)).send({ bankAccountId: bankId, amountPaise: first, idempotencyKey: key });
    expect(again.status).toBe(201); expect(again.body.id).toBe(r1.body.id); // same request, no double hold
    expect(await wallet(token)).toBe(balance - first);
    const second = await request(app).post('/api/wallet/withdrawals').set(bearer(token)).send({ bankAccountId: bankId, amountPaise: 100 });
    expect(second.status).toBe(409); expect(second.body.code).toBe('WITHDRAWAL_IN_PROGRESS');
    globalThis.__wd1 = r1.body.id; globalThis.__first = first;
  });

  it('RBAC: customer / vendor / admin-without-permission are blocked', async () => {
    for (const t of [token, await tokenFor('vendor'), adminTok]) {
      expect((await request(app).get('/api/admin/withdrawals').set(bearer(t))).status).toBe(403);
      expect((await request(app).post(`/api/admin/withdrawals/${globalThis.__wd1}/transfer`).set(bearer(t)).send({ utr: 'UTR123456' })).status).toBe(403);
    }
  });

  it('admin one-click transfer: UTR required, pays once, double click is a 409, wallet not touched again', async () => {
    const id = globalThis.__wd1;
    const list = await request(app).get('/api/admin/withdrawals?status=PENDING').set(bearer(superTok));
    expect(list.status).toBe(200);
    const row = list.body.items.find((x) => x.id === id);
    expect(row.bankSummary).not.toContain('123456789012');
    const noUtr = await request(app).post(`/api/admin/withdrawals/${id}/transfer`).set(bearer(superTok)).send({});
    expect(noUtr.status).toBe(400); expect(noUtr.body.code).toBe('UTR_REQUIRED');
    const reveal = await request(app).get(`/api/admin/withdrawals/${id}/reveal`).set(bearer(superTok));
    expect(reveal.body.destination.accountNumber).toBe('123456789012');
    const ok = await request(app).post(`/api/admin/withdrawals/${id}/transfer`).set(bearer(superTok)).send({ utr: 'UTR20261212001' });
    expect(ok.status).toBe(200); expect(ok.body.status).toBe('PAID'); expect(ok.body.utr).toBe('UTR20261212001');
    const dbl = await request(app).post(`/api/admin/withdrawals/${id}/transfer`).set(bearer(superTok)).send({ utr: 'UTR20261212001' });
    expect(dbl.status).toBe(409);
    expect(await wallet(token)).toBe(balance - globalThis.__first);
    const rej = await request(app).post(`/api/admin/withdrawals/${id}/reject`).set(bearer(superTok)).send({ reason: 'too late' });
    expect(rej.status).toBe(409); // a paid request can never be reversed
  });

  it('reject returns the money to the wallet (once); customer cancel does too', async () => {
    const before = await wallet(token);
    const r = await request(app).post('/api/wallet/withdrawals').set(bearer(token)).send({ bankAccountId: bankId, amountPaise: 100 });
    expect(r.status).toBe(201);
    expect(await wallet(token)).toBe(before - 100);
    const rej = await request(app).post(`/api/admin/withdrawals/${r.body.id}/reject`).set(bearer(superTok)).send({ reason: 'bank details unclear' });
    expect(rej.status).toBe(200); expect(rej.body.status).toBe('REJECTED');
    expect(await wallet(token)).toBe(before);
    expect((await request(app).post(`/api/admin/withdrawals/${r.body.id}/reject`).set(bearer(superTok)).send({ reason: 'again again' })).status).toBe(409);
    expect(await wallet(token)).toBe(before); // not credited twice

    const r2 = await request(app).post('/api/wallet/withdrawals').set(bearer(token)).send({ bankAccountId: bankId, amountPaise: 100 });
    const stranger = await register('stranger');
    expect((await request(app).post(`/api/wallet/withdrawals/${r2.body.id}/cancel`).set(bearer(stranger.token))).status).toBe(404);
    const c = await request(app).post(`/api/wallet/withdrawals/${r2.body.id}/cancel`).set(bearer(token));
    expect(c.status).toBe(200); expect(c.body.status).toBe('CANCELLED');
    expect(await wallet(token)).toBe(before);
  });

  it('money that did not come from a COD refund is NOT withdrawable', async () => {
    const u = await register('adjust');
    await creditWallet({ userId: u.id, amountPaise: 50000, type: 'ADMIN_ADJUST', refKey: `adj-${u.id}-${Date.now()}`, reason: 'test credit' });
    const w = await wds(u.token);
    expect(w.balancePaise).toBe(50000); expect(w.withdrawablePaise).toBe(0);
    const bank = (await request(app).post('/api/profile/bank-accounts').set(bearer(u.token)).send(BANK)).body.id;
    const r = await request(app).post('/api/wallet/withdrawals').set(bearer(u.token)).send({ bankAccountId: bank, amountPaise: 100 });
    expect(r.status).toBe(409); expect(r.body.code).toBe('EXCEEDS_WITHDRAWABLE');
  });

  it('admin with the withdrawals permission can transfer; mark-failed returns the money', async () => {
    await db.update(rolePermissions).set({ canView: true, canApprove: true }).where(eq(rolePermissions.module, 'withdrawals'));
    try {
      const before = await wallet(token);
      const r = await request(app).post('/api/wallet/withdrawals').set(bearer(token)).send({ bankAccountId: bankId, amountPaise: 100 });
      expect((await request(app).get('/api/admin/withdrawals').set(bearer(adminTok))).status).toBe(200);
      const f = await request(app).post(`/api/admin/withdrawals/${r.body.id}/mark-failed`).set(bearer(adminTok)).send({ reason: 'bank rejected account' });
      expect(f.status).toBe(200); expect(f.body.status).toBe('FAILED');
      expect(await wallet(token)).toBe(before);
    } finally {
      await db.update(rolePermissions).set({ canView: false, canApprove: false }).where(eq(rolePermissions.module, 'withdrawals'));
    }
  });
});
