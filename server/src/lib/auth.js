import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { and, eq, isNull, gt } from 'drizzle-orm';
import { db, refreshTokens } from '../db/index.js';
import { config } from '../config.js';

export const REFRESH_DAYS = 14;
export const signAccess = (u) => jwt.sign({ sub: u.id, role: u.role }, config.jwtAccess, { expiresIn: '15m' });
export const verifyAccess = (t) => jwt.verify(t, config.jwtAccess);
export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function issueRefresh(res, userId) {
  const raw = crypto.randomBytes(48).toString('hex');
  const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86400e3);
  await db.insert(refreshTokens).values({ userId, tokenHash: sha(raw), expiresAt });
  res.cookie('mafth_rt', raw, { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/api/auth', expires: expiresAt });
}
export async function consumeRefresh(raw) {
  if (!raw) return null;
  const [t] = await db.select().from(refreshTokens).where(and(eq(refreshTokens.tokenHash, sha(raw)), isNull(refreshTokens.revokedAt), gt(refreshTokens.expiresAt, new Date())));
  if (!t) return null;
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.id, t.id)); // rotation
  return t.userId;
}
export const clearRefresh = (res) => res.clearCookie('mafth_rt', { path: '/api/auth' });
