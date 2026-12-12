import { describe, it, expect, beforeAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { api, bearer, tokenFor, login } from './helpers.js';
import { db, vendors, users, orders, subOrders, orderItems, products, rolePermissions } from '../src/db/index.js';

let vendorA, vendorB, tokB, orderA;
beforeAll(async () => {
  // Create vendor B through the REAL flow: application -> admin approval.
  const ap = await api().post('/api/vendor-applications').send({ businessName: 'Bravo Crafts', ownerName: 'Bela Rao', email: 'bela@bravo.test', categories: ['footwear', 'bags'], password: 'Bravo1234' });
  expect(ap.status).toBe(201);
  const adminTok = bearer(await tokenFor('admin'));
  const dec = await api().post(`/api/admin/applications/${ap.body.id}/decision`).set(adminTok).send({ decision: 'APPROVE' });
  expect(dec.status).toBe(200);
  tokB = bearer(await login('bela@bravo.test', 'Bravo1234'));
  [vendorA] = await db.select().from(vendors).where(eq(vendors.slug, 'rawat-heritage'));
  [vendorB] = await db.select().from(vendors).where(eq(vendors.slug, 'bravo-crafts'));
  // give vendor A a real order directly in the DB (checkout arrives in Phase 2)
  const [cust] = await db.select().from(users).where(eq(users.email, 'kabir.mehta@mafth.in'));
  const [prod] = await db.select().from(products).where(eq(products.vendorId, vendorA.id)).limit(1);
  const [o] = await db.insert(orders).values({ orderNo: 'MF-TEST-1', customerUserId: cust.id, address: {}, subtotalPaise: prod.pricePaise, totalPaidPaise: prod.pricePaise, status: 'PLACED', paymentStatus: 'PAID' });
  const [s] = await db.insert(subOrders).values({ orderId: o.insertId, vendorId: vendorA.id, subNo: 'MF-TEST-1-A', itemsTotalPaise: prod.pricePaise });
  await db.insert(orderItems).values({ orderId: o.insertId, subOrderId: s.insertId, productId: prod.id, vendorId: vendorA.id, title: prod.title, unitPricePaise: prod.pricePaise, quantity: 1, lineTotalPaise: prod.pricePaise });
  orderA = o.insertId;
});

describe('RBAC', () => {
  it('anonymous callers get 401 on every protected area', async () => {
    for (const p of ['/api/admin/orders', '/api/admin/customers', '/api/vendor/orders', '/api/orders', '/api/cart', '/api/admin/settings']) expect((await api().get(p)).status, p).toBe(401);
  });
  it('a customer cannot call admin or vendor routes', async () => {
    const c = bearer(await tokenFor('customer'));
    for (const p of ['/api/admin/orders', '/api/admin/customers', '/api/admin/applications', '/api/admin/settings', '/api/admin/audit', '/api/vendor/orders', '/api/vendor/products']) expect((await api().get(p).set(c)).status, p).toBe(403);
    expect((await api().post('/api/admin/customers/1/block').set(c).send({ blocked: true })).status).toBe(403);
  });
  it('a vendor cannot call admin routes or read customer-side order endpoints', async () => {
    const v = bearer(await tokenFor('vendor'));
    for (const p of ['/api/admin/orders', '/api/admin/applications', '/api/admin/customers', '/api/orders']) expect((await api().get(p).set(v)).status, p).toBe(403);
    expect((await api().get(`/api/orders/${orderA}`).set(v)).status).toBe(404);
  });
  it('a vendor sees ONLY their own orders - vendor B cannot read vendor A\'s orders', async () => {
    const mineA = await api().get('/api/vendor/orders').set(bearer(await tokenFor('vendor')));
    expect(mineA.status).toBe(200); expect(mineA.body.map((s) => s.subNo)).toContain('MF-TEST-1-A');
    expect(mineA.body.every((s) => s.vendorId === vendorA.id)).toBe(true);
    const mineB = await api().get('/api/vendor/orders').set(tokB);
    expect(mineB.status).toBe(200); expect(mineB.body).toHaveLength(0);
    expect(JSON.stringify(mineB.body)).not.toContain('MF-TEST-1');
  });
  it('a vendor cannot edit another vendor\'s product', async () => {
    const [p] = await db.select().from(products).where(eq(products.vendorId, vendorA.id)).limit(1);
    expect((await api().patch(`/api/vendor/products/${p.id}`).set(tokB).send({ stock: 9999 })).status).toBe(404);
    const [after] = await db.select().from(products).where(eq(products.id, p.id)); expect(after.stock).toBe(p.stock);
  });
  it('a customer can read only their own order; another customer gets 404', async () => {
    expect((await api().get(`/api/orders/${orderA}`).set(bearer(await tokenFor('customer')))).status).toBe(200);
    expect((await api().get(`/api/orders/${orderA}`).set(bearer(await tokenFor('customer2')))).status).toBe(404);
    expect((await api().get('/api/orders').set(bearer(await tokenFor('customer2')))).body).toHaveLength(0);
  });
  it('super-admin-only endpoints reject ADMIN; ADMIN follows the permission matrix', async () => {
    const ad = bearer(await tokenFor('admin')); const sa = bearer(await tokenFor('super'));
    expect((await api().get('/api/admin/settings').set(ad)).status).toBe(403);
    expect((await api().get('/api/admin/audit').set(ad)).status).toBe(403);
    expect((await api().get('/api/admin/settings').set(sa)).status).toBe(200);
    expect((await api().get('/api/admin/orders').set(ad)).status).toBe(200);
    await db.update(rolePermissions).set({ canView: false }).where(eq(rolePermissions.module, 'orders'));
    expect((await api().get('/api/admin/orders').set(ad)).status).toBe(403); // revoked server-side
    expect((await api().get('/api/admin/orders').set(sa)).status).toBe(200); // super admin unaffected
    await db.update(rolePermissions).set({ canView: true }).where(eq(rolePermissions.module, 'orders'));
  });
  it('admin can block/unblock a customer and it is audited', async () => {
    const ad = bearer(await tokenFor('admin')); const sa = bearer(await tokenFor('super'));
    const cust = (await api().get('/api/admin/customers').set(ad)).body.find((c) => c.email === 'isha@mafth.in');
    expect((await api().post(`/api/admin/customers/${cust.id}/block`).set(ad).send({ blocked: true, reason: 'test' })).status).toBe(200);
    expect((await api().get('/api/admin/customers').set(ad)).body.find((c) => c.id === cust.id).status).toBe('BLOCKED');
    await api().post(`/api/admin/customers/${cust.id}/block`).set(ad).send({ blocked: false });
    const log = (await api().get('/api/admin/audit').set(sa)).body.map((l) => l.action);
    expect(log).toContain('customer.block'); expect(log).toContain('customer.unblock');
  });
});

describe('seller onboarding -> approval -> storefront', () => {
  it('enforces allowed categories, approval queue, then goes live', async () => {
    const body = (department) => ({ title: 'Bravo Test Sandal', department, pricePaise: 149900, mrpPaise: 199900, stock: 5, images: ['https://example.com/a.jpg'] });
    expect((await api().post('/api/vendor/products').set(tokB).send(body('electronics'))).status).toBe(403); // not an approved category
    expect((await api().post('/api/vendor/products').set(tokB).send({ ...body('footwear'), mrpPaise: 100 })).status).toBe(400); // mrp < price
    const add = await api().post('/api/vendor/products').set(tokB).send(body('footwear'));
    expect(add.status).toBe(201); expect(add.body.status).toBe('PENDING');
    expect((await api().get(`/api/catalog/products/${add.body.slug}`)).status).toBe(404); // not visible yet
    const ad = bearer(await tokenFor('admin'));
    expect((await api().post(`/api/admin/products/${add.body.id}/decision`).set(tokB).send({ decision: 'APPROVE' })).status).toBe(403); // vendor cannot self-approve
    expect((await api().post(`/api/admin/products/${add.body.id}/decision`).set(ad).send({ decision: 'APPROVE' })).status).toBe(200);
    const live = await api().get(`/api/catalog/products/${add.body.slug}`); expect(live.status).toBe(200); expect(live.body.pricePaise).toBe(149900);
  });
  it('a pending/suspended vendor cannot log into the vendor panel', async () => {
    const ap = await api().post('/api/vendor-applications').send({ businessName: 'Pending Co', ownerName: 'Pat', email: 'pat@pending.test', categories: ['bags'], password: 'Pending123' });
    expect(ap.status).toBe(201);
    expect((await api().post('/api/auth/login').send({ email: 'pat@pending.test', password: 'Pending123' })).status).toBe(401); // no user exists until approved
    expect((await api().post(`/api/admin/applications/${ap.body.id}/decision`).set(bearer(await tokenFor('admin'))).send({ decision: 'REJECT', note: 'incomplete' })).status).toBe(200);
    expect((await api().post('/api/auth/login').send({ email: 'pat@pending.test', password: 'Pending123' })).status).toBe(401);
  });
});
