import { Router } from 'express';
import { eq, desc } from 'drizzle-orm';
import { db, users, customers, coinLedger } from '../db/index.js';
import { asyncH } from '../util.js';
import { requireAuth, requireRole } from '../middleware.js';

export const profileRouter = Router();
profileRouter.use(requireAuth, requireRole('CUSTOMER'));

profileRouter.get('/', asyncH(async (req, res) => {
  const [[u], [cust], ledger] = await Promise.all([
    db.select().from(users).where(eq(users.id, req.user.id)),
    db.select().from(customers).where(eq(customers.userId, req.user.id)),
    db.select().from(coinLedger).where(eq(coinLedger.userId, req.user.id)).orderBy(desc(coinLedger.id)).limit(50),
  ]);
  res.json({
    user: { id: u.id, name: u.name, email: u.email, phone: u.phone, status: u.status, createdAt: u.createdAt },
    coinBalance: cust?.coinBalance ?? 0,
    consecutiveCancellations: cust?.consecutiveCancellations ?? 0,
    autoBlocked: Boolean(cust?.autoBlocked),
    blockedReason: cust?.blockedReason || null,
    coinLedger: ledger,
  });
}));
