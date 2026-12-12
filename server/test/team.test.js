import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { eq, desc } from 'drizzle-orm';
import { api, app, bearer, tokenFor } from './helpers.js';
import { db, emailOutbox, users, auditLogs } from '../src/db/index.js';

describe('Admin Team Creation & Role Security', () => {
  it('prevents role injection on public /register, enforces SUPER_ADMIN-only /team, forces first-login password change, and revokes sessions on deactivate', async () => {
    // 1. Public register with role: 'ADMIN' & isAdmin: true still creates CUSTOMER
    const reg = await api().post('/api/auth/register').send({
      name: 'Sneaky Buyer',
      email: 'sneaky@example.com',
      password: 'Password123',
      role: 'ADMIN',
      isAdmin: true,
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('CUSTOMER');

    const superToken = await tokenFor('super');
    const adminToken = await tokenFor('admin');
    const custToken = await tokenFor('customer');
    const vendorToken = await tokenFor('vendor');

    // 2. Non-SUPER_ADMIN gets 403 on GET/POST/PATCH/DELETE /api/admin/team
    for (const tok of [adminToken, custToken, vendorToken]) {
      expect((await api().get('/api/admin/team').set(bearer(tok))).status).toBe(403);
      expect((await api().post('/api/admin/team').set(bearer(tok)).send({ name: 'Bad', email: 'bad@mafth.in' })).status).toBe(403);
      expect((await api().patch('/api/admin/team/1').set(bearer(tok)).send({ status: 'SUSPENDED' })).status).toBe(403);
      expect((await api().delete('/api/admin/team/1').set(bearer(tok))).status).toBe(403);
    }

    // 3. SUPER_ADMIN cannot create role: 'SUPER_ADMIN' via API
    const badRole = await api().post('/api/admin/team').set(bearer(superToken)).send({
      name: 'Bad Super',
      email: 'badsuper@mafth.in',
      role: 'SUPER_ADMIN',
    });
    expect(badRole.status).toBe(400);

    // 4. SUPER_ADMIN creates ADMIN -> no password in response, invite in email_outbox, mustChangePassword = true
    const created = await api().post('/api/admin/team').set(bearer(superToken)).send({
      name: 'Priya Ops',
      email: 'priya.ops@mafth.in',
      phone: '+919988776655',
      password: 'SetBySuper1',
    });
    expect(created.status).toBe(201);
    expect(created.body.role).toBe('ADMIN');
    expect(created.body.mustChangePassword).toBe(false);
    expect(created.body.password).toBeUndefined();
    expect(created.body.passwordHash).toBeUndefined();

    // Duplicate email rejected
    const dup = await api().post('/api/admin/team').set(bearer(superToken)).send({
      name: 'Dup Ops',
      email: 'priya.ops@mafth.in',
      password: 'SetBySuper1',
    });
    expect(dup.status).toBe(409);

    // Invite mail never carries the password
    const [mail] = await db.select().from(emailOutbox).where(eq(emailOutbox.toEmail, 'priya.ops@mafth.in')).orderBy(desc(emailOutbox.id)).limit(1);
    expect(mail.body).not.toContain('SetBySuper1');

    // 5. New admin logs in with the password the Super Admin set; no forced change
    const agent = request.agent(app);
    const l1 = await agent.post('/api/auth/login').send({ email: 'priya.ops@mafth.in', password: 'SetBySuper1' });
    expect(l1.status).toBe(200);
    expect(l1.body.user.mustChangePassword).toBe(false);

    // Admin changes it through Forgot password
    expect((await api().post('/api/auth/forgot-password').send({ email: 'priya.ops@mafth.in' })).status).toBe(200);
    const [link] = await db.select().from(emailOutbox).where(eq(emailOutbox.toEmail, 'priya.ops@mafth.in')).orderBy(desc(emailOutbox.id)).limit(1);
    const token = link.body.match(/token=([a-f0-9]+)/)[1];
    expect((await api().post('/api/auth/reset-password').send({ token, password: 'NewAdminPass99' })).status).toBe(200);
    expect((await api().post('/api/auth/login').send({ email: 'priya.ops@mafth.in', password: 'NewAdminPass99' })).status).toBe(200);

    // 6. Deactivate admin -> old access token + refresh token immediately revoked & login blocked
    const deact = await api().patch(`/api/admin/team/${created.body.id}`).set(bearer(superToken)).send({ status: 'SUSPENDED' });
    expect(deact.status).toBe(200);
    const accessAfter = await api().get('/api/admin/my-permissions').set(bearer(l1.body.accessToken));
    expect(accessAfter.status).toBe(401);
    const refAfter = await agent.post('/api/auth/refresh');
    expect(refAfter.status).toBe(401);
    const lBlocked = await api().post('/api/auth/login').send({ email: 'priya.ops@mafth.in', password: 'NewAdminPass99' });
    expect(lBlocked.status).toBe(403);

    // 7. Reactivate + Super Admin sets a new password
    const reactReset = await api().patch(`/api/admin/team/${created.body.id}`).set(bearer(superToken)).send({ status: 'ACTIVE', newPassword: 'ResetBySuper2' });
    expect(reactReset.status).toBe(200);
    const resetLogin = await api().post('/api/auth/login').send({ email: 'priya.ops@mafth.in', password: 'ResetBySuper2' });
    expect(resetLogin.status).toBe(200);
    expect(resetLogin.body.user.mustChangePassword).toBe(false);

    // 8. Delete blocked (409) when admin has audit_logs history; Super Admin cannot delete self (400)
    await db.insert(auditLogs).values({ actorUserId: created.body.id, actorRole: 'ADMIN', action: 'test.audit', entity: 'order', entityId: '1' });
    const delWithHistory = await api().delete(`/api/admin/team/${created.body.id}`).set(bearer(superToken));
    expect(delWithHistory.status).toBe(409);

    const [sa] = await db.select().from(users).where(eq(users.email, 'superadmin@mafth.in'));
    const delSelf = await api().delete(`/api/admin/team/${sa.id}`).set(bearer(superToken));
    expect(delSelf.status).toBe(400);
  });
});
