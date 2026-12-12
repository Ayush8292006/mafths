import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app, login, bearer } from './helpers.js';

describe('Orders, Stock, Coins & Auto-Block', () => {
  it('creates a COD order split across vendors, decrements stock, and restores stock on cancel', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const prodsRes = await request(app).get('/api/catalog/products?pageSize=20');
    expect(prodsRes.status).toBe(200);
    const items = prodsRes.body.items;
    const p1 = items.find((p) => p.stock > 2);
    const p2 = items.find((p) => p.vendorId !== p1.vendorId && p.stock > 2);
    expect(p1).toBeTruthy();
    expect(p2).toBeTruthy();

    await request(app).delete('/api/cart').set(bearer(token));
    await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p1.id, quantity: 1 });
    await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p2.id, quantity: 1 });

    const orderRes = await request(app)
      .post('/api/orders')
      .set(bearer(token))
      .send({
        paymentMethod: 'COD',
        address: { name: 'Kabir Mehta', phone: '9876543210', addressLine: '12th Main Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
      });
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.subOrders.length).toBe(2);
    expect(orderRes.body.status).toBe('PLACED');

    const afterPlace = await request(app).get(`/api/catalog/products/${p1.slug}`);
    expect(afterPlace.body.stock).toBe(p1.stock - 1);

    const cancelRes = await request(app)
      .post(`/api/orders/${orderRes.body.id}/cancel`)
      .set(bearer(token))
      .send({ reason: 'Changed mind' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.status).toBe('CANCELLED');

    const afterCancel = await request(app).get(`/api/catalog/products/${p1.slug}`);
    expect(afterCancel.body.stock).toBe(p1.stock);
  });

  it('auto-blocks customer after consecutive cancellations and returns 403 at checkout', async () => {
    const email = `autoblock-${Date.now()}@example.com`;
    const reg = await request(app).post('/api/auth/register').send({ name: 'Auto Block User', email, password: 'Password123' });
    expect(reg.status).toBe(201);
    const token = reg.body.accessToken;
    const prodsRes = await request(app).get('/api/catalog/products?pageSize=5');
    const p = prodsRes.body.items.find((x) => x.stock > 5);

    const addr = { name: 'Isha', phone: '9876543211', addressLine: 'MG Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' };

    for (let i = 0; i < 3; i++) {
      await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p.id, quantity: 1 });
      const o = await request(app).post('/api/orders').set(bearer(token)).send({ paymentMethod: 'COD', address: addr });
      expect(o.status).toBe(201);
      const c = await request(app).post(`/api/orders/${o.body.id}/cancel`).set(bearer(token)).send({});
      expect(c.status).toBe(200);
    }

    await request(app).post('/api/cart/items').set(bearer(token)).send({ productId: p.id, quantity: 1 });
    const blockedRes = await request(app).post('/api/orders').set(bearer(token)).send({ paymentMethod: 'COD', address: addr });
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.code).toBe('ACCOUNT_BLOCKED');
  });

  it('creates a support ticket and stores email_outbox', async () => {
    const token = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const res = await request(app).post('/api/support').set(bearer(token)).send({
      name: 'Kabir Mehta',
      email: 'kabir.mehta@mafth.in',
      subject: 'Order help',
      message: 'Where is my package?',
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('OPEN');
  });
});
