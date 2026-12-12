import { describe, it, expect, beforeAll } from 'vitest';
import { api, bearer, tokenFor } from './helpers.js';

let a, b, p1, p2;
beforeAll(async () => {
  a = bearer(await tokenFor('customer')); b = bearer(await tokenFor('customer2'));
  const r = await api().get('/api/catalog/products?pageSize=60&inStock=true'); const items = r.body.items;
  p1 = items[0]; p2 = items.find((x) => x.vendorId !== p1.vendorId);
});

describe('cart', () => {
  it('requires auth and the CUSTOMER role', async () => {
    expect((await api().get('/api/cart')).status).toBe(401);
    expect((await api().get('/api/cart').set(bearer(await tokenFor('vendor')))).status).toBe(403);
    expect((await api().get('/api/cart').set(bearer(await tokenFor('admin')))).status).toBe(403);
  });
  it('adds items from two vendors and computes totals server-side', async () => {
    await api().delete('/api/cart').set(a);
    await api().post('/api/cart/items').set(a).send({ productId: p1.id, quantity: 2 });
    const r = await api().post('/api/cart/items').set(a).send({ productId: p2.id, quantity: 1 });
    expect(r.status).toBe(201); expect(r.body.items).toHaveLength(2); expect(r.body.count).toBe(3);
    expect(r.body.subtotalPaise).toBe(p1.pricePaise * 2 + p2.pricePaise);
    expect(new Set(r.body.items.map((i) => i.product.vendorId)).size).toBe(2);
  });
  it('merges the same variant line and updates quantity / removes', async () => {
    const r = await api().post('/api/cart/items').set(a).send({ productId: p1.id, quantity: 1 });
    expect(r.body.items.find((i) => i.productId === p1.id).quantity).toBe(3);
    const line = r.body.items.find((i) => i.productId === p1.id);
    expect((await api().patch(`/api/cart/items/${line.id}`).set(a).send({ quantity: 1 })).body.items.find((i) => i.id === line.id).quantity).toBe(1);
    const del = await api().patch(`/api/cart/items/${line.id}`).set(a).send({ quantity: 0 }); expect(del.body.items.find((i) => i.id === line.id)).toBeUndefined();
  });
  it('never lets one customer touch another customer\'s cart lines', async () => {
    const mine = await api().post('/api/cart/items').set(a).send({ productId: p1.id });
    const line = mine.body.items.find((i) => i.productId === p1.id);
    expect((await api().patch(`/api/cart/items/${line.id}`).set(b).send({ quantity: 5 })).status).toBe(404);
    await api().delete(`/api/cart/items/${line.id}`).set(b);
    expect((await api().get('/api/cart').set(a)).body.items.some((i) => i.id === line.id)).toBe(true);
    expect((await api().get('/api/cart').set(b)).body.items).toHaveLength(0);
  });
  it('refuses quantity above available stock and invalid payloads', async () => {
    const r = await api().post('/api/cart/items').set(b).send({ productId: p1.id, quantity: 10 });
    if (p1.stock < 10) expect(r.status).toBe(409);
    expect((await api().post('/api/cart/items').set(b).send({ productId: p1.id, quantity: 0 })).status).toBe(400);
    expect((await api().post('/api/cart/items').set(b).send({ productId: 99999999 })).status).toBe(404);
  });
});
