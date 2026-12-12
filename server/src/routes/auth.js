import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { and, eq, isNull, gt } from 'drizzle-orm';
import { db, users, customers, passwordResets, coinLedger, refreshTokens } from '../db/index.js';
import { signAccess, issueRefresh, consumeRefresh, clearRefresh, sha } from '../lib/auth.js';
import { HttpError, asyncH, validate, z } from '../util.js';
import { requireAuth } from '../middleware.js';
import { sendMail } from '../lib/mail.js';
import { getSettings } from '../lib/settings.js';
import { config } from '../config.js';

export const authRouter = Router();
const pw = z.string().min(8).max(100).regex(/[A-Za-z]/, 'needs a letter').regex(/\d/, 'needs a digit');
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, phone: u.phone, createdAt: u.createdAt || null, mustChangePassword: Boolean(u.mustChangePassword) });

authRouter.post('/register', validate(z.object({ name: z.string().min(2).max(100), email: z.string().email().max(190), phone: z.string().max(20).optional(), password: pw })), asyncH(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (exists) throw new HttpError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
  const [r] = await db.insert(users).values({ role: 'CUSTOMER', name: req.body.name, email, phone: req.body.phone, passwordHash: await bcrypt.hash(req.body.password, 10) });
  const s = await getSettings();
  const bonus = s.coinsEnabled ? s.coinSignupBonus : 0;
  await db.insert(customers).values({ userId: r.insertId, coinBalance: bonus });
  if (bonus > 0) await db.insert(coinLedger).values({ userId: r.insertId, type: 'BONUS', amount: bonus, balanceAfter: bonus, reason: 'Signup bonus', refKey: `signup-${r.insertId}`, expiresAt: new Date(Date.now() + s.coinExpiryDays * 86400e3) });
  const u = { id: r.insertId, role: 'CUSTOMER', name: req.body.name, email, phone: req.body.phone };
  await issueRefresh(res, u.id);
  res.status(201).json({ user: publicUser(u), accessToken: signAccess(u) });
}));

authRouter.post('/login', validate(z.object({ email: z.string().email(), password: z.string().min(1) })), asyncH(async (req, res) => {
  const [u] = await db.select().from(users).where(eq(users.email, req.body.email.toLowerCase()));
  const ok = u && !u.deletedAt && (await bcrypt.compare(req.body.password, u.passwordHash));
  if (!ok) throw new HttpError(401, 'Invalid email or password', 'BAD_CREDENTIALS');
  if (u.status === 'SUSPENDED' || u.status === 'BLOCKED') throw new HttpError(403, 'Account suspended', 'SUSPENDED');
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await issueRefresh(res, u.id);
  res.json({ user: publicUser(u), accessToken: signAccess(u) });
}));

authRouter.post('/refresh', asyncH(async (req, res) => {
  const userId = await consumeRefresh(req.cookies?.mafth_rt);
  // Do NOT clear the cookie here: with parallel refreshes (tabs / bootstrap + retry) the loser would wipe the winner's fresh cookie.
  if (!userId) throw new HttpError(401, 'Session expired', 'REFRESH_INVALID');
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u || u.deletedAt || u.status === 'SUSPENDED' || u.status === 'BLOCKED') throw new HttpError(401, 'Session expired', 'REFRESH_INVALID');
  await issueRefresh(res, u.id);
  res.json({ user: publicUser(u), accessToken: signAccess(u) });
}));

authRouter.post('/logout', asyncH(async (req, res) => {
  const raw = req.cookies?.mafth_rt;
  if (raw) await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.tokenHash, sha(raw)));
  clearRefresh(res); res.json({ ok: true });
}));

authRouter.get('/me', requireAuth, asyncH(async (req, res) => {
  const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
  res.json({ user: publicUser(u) });
}));

// Always 200 so the endpoint cannot be used to discover which emails have accounts.
authRouter.post('/forgot-password', validate(z.object({ email: z.string().email() })), asyncH(async (req, res) => {
  const [u] = await db.select().from(users).where(eq(users.email, req.body.email.toLowerCase()));
  if (u) {
    const raw = crypto.randomBytes(32).toString('hex');
    await db.insert(passwordResets).values({ userId: u.id, tokenHash: sha(raw), expiresAt: new Date(Date.now() + 3600e3) });
    const link = `${config.frontendOrigin}/reset-password?token=${raw}`;
    await sendMail({ to: u.email, subject: 'Reset your MAFTH password', title: 'Password reset', template: 'password_reset', html: `<p>Hi ${u.name},</p><p><a href="${link}">Reset your password</a> (valid for 1 hour). If you did not ask for this, ignore this email.</p>` });
  }
  res.json({ ok: true });
}));

authRouter.post('/reset-password', validate(z.object({ token: z.string().min(20), password: pw })), asyncH(async (req, res) => {
  const [t] = await db.select().from(passwordResets).where(and(eq(passwordResets.tokenHash, sha(req.body.token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())));
  if (!t) throw new HttpError(400, 'Reset link is invalid or expired', 'RESET_INVALID');
  await db.update(users).set({ passwordHash: await bcrypt.hash(req.body.password, 10), mustChangePassword: false }).where(eq(users.id, t.userId));
  await db.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, t.id));
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, t.userId));
  res.json({ ok: true });
}));

authRouter.post('/change-password', requireAuth, validate(z.object({ currentPassword: z.string().optional(), newPassword: pw })), asyncH(async (req, res) => {
  const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
  if (!u || u.deletedAt) throw new HttpError(404, 'User not found');
  if (!u.mustChangePassword) {
    if (!req.body.currentPassword || !(await bcrypt.compare(req.body.currentPassword, u.passwordHash))) {
      throw new HttpError(400, 'Current password is incorrect', 'BAD_PASSWORD');
    }
  }
  await db.update(users).set({ passwordHash: await bcrypt.hash(req.body.newPassword, 10), mustChangePassword: false }).where(eq(users.id, u.id));
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, u.id));
  await issueRefresh(res, u.id);
  const [updated] = await db.select().from(users).where(eq(users.id, u.id));
  res.json({ ok: true, user: publicUser(updated), accessToken: signAccess(updated) });
}));
