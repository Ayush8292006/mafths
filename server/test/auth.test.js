import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { api, app, bearer, tokenFor } from './helpers.js';
import { db, emailOutbox, users } from '../src/db/index.js';

describe('auth', () => {
  it('registers a customer (signup bonus), rejects duplicates and weak passwords', async () => {
    const ok = await api().post('/api/auth/register').send({ name: 'New Buyer', email: 'new.buyer@example.com', password: 'Passw0rdX' });
    expect(ok.status).toBe(201); expect(ok.body.user.role).toBe('CUSTOMER'); expect(ok.body.accessToken).toBeTruthy();
    expect(ok.headers['set-cookie'].join(';')).toMatch(/mafth_rt=.*HttpOnly/i);
    expect(ok.body.user.passwordHash).toBeUndefined();
    expect((await api().post('/api/auth/register').send({ name: 'Dup', email: 'NEW.buyer@example.com', password: 'Passw0rdX' })).status).toBe(409);
    expect((await api().post('/api/auth/register').send({ name: 'Weak', email: 'weak@example.com', password: 'short' })).status).toBe(400);
    const [u] = await db.select().from(users).where(eq(users.email, 'new.buyer@example.com'));
    expect(u.passwordHash).not.toContain('Passw0rdX'); // bcrypt hash only
  });
  it('logs in, rejects bad credentials with a generic message', async () => {
    const bad = await api().post('/api/auth/login').send({ email: 'kabir.mehta@mafth.in', password: 'wrong-pass1' });
    expect(bad.status).toBe(401);
    const none = await api().post('/api/auth/login').send({ email: 'nobody@example.com', password: 'wrong-pass1' });
    expect(none.body.error).toBe(bad.body.error);
    const t = await tokenFor('customer');
    const me = await api().get('/api/auth/me').set(bearer(t));
    expect(me.body.user.email).toBe('kabir.mehta@mafth.in');
  });
  it('rotates refresh tokens; a reused refresh token is rejected; logout revokes', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: 'isha@mafth.in', password: 'Customer@12345' });
    const r1 = await agent.post('/api/auth/refresh'); expect(r1.status).toBe(200); expect(r1.body.accessToken).toBeTruthy();
    const login = await request(app).post('/api/auth/login').send({ email: 'isha@mafth.in', password: 'Customer@12345' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    expect((await request(app).post('/api/auth/refresh').set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', cookie)).status).toBe(401); // reuse
    const l2 = await request(app).post('/api/auth/login').send({ email: 'isha@mafth.in', password: 'Customer@12345' });
    const c2 = l2.headers['set-cookie'][0].split(';')[0];
    await request(app).post('/api/auth/logout').set('Cookie', c2);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', c2)).status).toBe(401);
  });
  it('rejects tampered / garbage tokens', async () => {
    const t = await tokenFor('customer');
    expect((await api().get('/api/auth/me').set(bearer(t.slice(0, -3) + 'abc'))).status).toBe(401);
    expect((await api().get('/api/auth/me').set(bearer('garbage'))).status).toBe(401);
    expect((await api().get('/api/auth/me')).status).toBe(401);
  });
  it('forgot/reset password via emailed link; same response for unknown email', async () => {
    const unk = await api().post('/api/auth/forgot-password').send({ email: 'ghost@example.com' }); expect(unk.status).toBe(200);
    await api().post('/api/auth/register').send({ name: 'Reset Me', email: 'reset.me@example.com', password: 'OldPass123' });
    expect((await api().post('/api/auth/forgot-password').send({ email: 'reset.me@example.com' })).body).toEqual(unk.body);
    const [mail] = await db.select().from(emailOutbox).where(eq(emailOutbox.toEmail, 'reset.me@example.com'));
    expect(mail.status).toBe('PREVIEW');
    const token = /token=([a-f0-9]+)/.exec(mail.body)[1];
    expect((await api().post('/api/auth/reset-password').send({ token, password: 'NewPass123' })).status).toBe(200);
    expect((await api().post('/api/auth/reset-password').send({ token, password: 'Another123' })).status).toBe(400); // single use
    expect((await api().post('/api/auth/login').send({ email: 'reset.me@example.com', password: 'OldPass123' })).status).toBe(401);
    expect((await api().post('/api/auth/login').send({ email: 'reset.me@example.com', password: 'NewPass123' })).status).toBe(200);
  });
});
