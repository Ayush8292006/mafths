import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app, login, bearer } from './helpers.js';

describe('Fixed ID validation, coins, permissions & keywords bugs', () => {
  it('returns 400 for non-numeric ids ("null", "abc") and 404 for 999999 (never 500)', async () => {
    const custToken = await login('kabir.mehta@mafth.in', 'Customer@12345');
    const adminToken = await login('admin@mafth.in', 'Admin@12345');

    for (const badId of ['null', 'abc']) {
      expect((await request(app).get(`/api/orders/${badId}`).set(bearer(custToken))).status).toBe(400);
      expect((await request(app).get(`/api/orders/${badId}/refund-preview`).set(bearer(custToken))).status).toBe(400);
      expect((await request(app).post(`/api/orders/${badId}/cancel`).set(bearer(custToken)).send({})).status).toBe(400);
      expect((await request(app).post(`/api/admin/returns/${badId}/decision`).set(bearer(adminToken)).send({ status: 'APPROVED' })).status).toBe(400);
      expect((await request(app).post(`/api/admin/support/${badId}/reply`).set(bearer(adminToken)).send({ reply: 'ok' })).status).toBe(400);
    }

    expect((await request(app).get('/api/orders/999999').set(bearer(custToken))).status).toBe(404);
    expect((await request(app).get('/api/orders/999999/refund-preview').set(bearer(custToken))).status).toBe(404);
    expect((await request(app).post('/api/orders/999999/cancel').set(bearer(custToken)).send({})).status).toBe(404);
    expect((await request(app).post('/api/admin/returns/999999/decision').set(bearer(adminToken)).send({ status: 'APPROVED' })).status).toBe(404);
    expect((await request(app).post('/api/admin/support/999999/reply').set(bearer(adminToken)).send({ reply: 'ok' })).status).toBe(404);
  });

  it('POST /api/admin/customers/:id/coins works with ADMIN_ADJUST', async () => {
    const adminToken = await login('admin@mafth.in', 'Admin@12345');
    const custs = (await request(app).get('/api/admin/customers').set(bearer(adminToken))).body;
    const res = await request(app)
      .post(`/api/admin/customers/${custs[0].id}/coins`)
      .set(bearer(adminToken))
      .send({ amount: 25, reason: 'Test adjust' });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('PATCH /api/admin/permissions/ADMIN updates permission and returns 400 on invalid payload', async () => {
    const superToken = await login('superadmin@mafth.in', 'Super@12345');
    const ok = await request(app)
      .patch('/api/admin/permissions/ADMIN')
      .set(bearer(superToken))
      .send({ module: 'orders', action: 'view', allowed: true });
    expect(ok.status).toBe(200);

    const bad = await request(app)
      .patch('/api/admin/permissions/ADMIN')
      .set(bearer(superToken))
      .send({ module: 'orders', action: 'invalid_action', allowed: true });
    expect(bad.status).toBe(400);
  });

  it('GET and PATCH /api/admin/keywords work for ADMIN token', async () => {
    const adminToken = await login('admin@mafth.in', 'Admin@12345');
    const list = await request(app).get('/api/admin/keywords').set(bearer(adminToken));
    expect(list.status).toBe(200);
    const kw = list.body.keywords[0];
    const patch = await request(app).patch(`/api/admin/keywords/${kw.id}`).set(bearer(adminToken)).send({ pinned: true });
    expect(patch.status).toBe(200);
  });
});
