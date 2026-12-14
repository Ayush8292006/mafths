import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import { authenticate, errorHandler } from './middleware.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { cartRouter } from './routes/cart.js';
import { applyRouter, vendorRouter } from './routes/vendor.js';
import { adminRouter } from './routes/admin.js';
import { adminLifecycleRouter } from './routes/adminLifecycle.js';
import { refRouter, adminInfluencersRouter } from './routes/influencers.js';
import { adminWithdrawalsRouter } from './routes/adminWithdrawals.js';
import { ordersRouter } from './routes/orders.js';
import { supportRouter } from './routes/support.js';
import { profileRouter } from './routes/profile.js';
import { checkoutRouter } from './routes/checkout.js';
import { paymentsRouter, webhookHandler } from './routes/payments.js';
import { customerLifecycleRouter } from './routes/customerLifecycle.js';
import { getSettings } from './lib/settings.js';
import { db, customers, users } from './db/index.js';
import { eq, desc, and } from 'drizzle-orm';
import { asyncH } from './util.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: config.frontendOrigin, credentials: true }));
  if (config.env !== 'test') app.use(pinoHttp({ logger }));
  // Razorpay webhook MUST be mounted BEFORE express.json() so it can verify the raw body.
  app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), webhookHandler);
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  const limiter = (windowMs, max) => rateLimit({ windowMs, limit: config.env === 'test' ? 10000 : max, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests, slow down' } });
  app.use('/api', limiter(60_000, 300));
  app.use('/api/auth/login', limiter(15 * 60_000, 20));
  app.use('/api/auth/register', limiter(60 * 60_000, 20));
  app.use('/api/auth/forgot-password', limiter(60 * 60_000, 10));
  app.use(authenticate);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/public-settings', asyncH(async (_req, res) => { const s = await getSettings(); res.json({ platformName: s.platformName, supportEmail: s.supportEmail, codEnabled: s.codEnabled, coinsEnabled: s.coinsEnabled, coinRedemptionCap: s.coinRedemptionCap, coinEarnRate: s.coinEarnRate, coinExpiryDays: s.coinExpiryDays, coinSignupBonus: s.coinSignupBonus, coinReviewBonus: s.coinReviewBonus, returnWindowDays: s.returnWindowDays, payoutCycle: s.payoutCycle || 'Weekly', razorpayMode: config.razorpay.keyId.startsWith('rzp_live_') ? 'live' : 'test' }); }));
  app.get('/api/leaderboard', asyncH(async (_req, res) => {
    const rows = await db
      .select({ userId: customers.userId, name: users.name, points: customers.coinBalance })
      .from(customers)
      .innerJoin(users, eq(users.id, customers.userId))
      .where(and(eq(users.role, 'CUSTOMER'), eq(users.status, 'ACTIVE')))
      .orderBy(desc(customers.coinBalance))
      .limit(20);
    res.json(rows.map((r, i) => ({ rank: i + 1, userId: r.userId, name: r.name, points: r.points })));
  }));
  app.use('/api/auth', authRouter);
  app.use('/api/catalog', catalogRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/vendor-applications', applyRouter);
  app.use('/api/vendor', vendorRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/checkout', checkoutRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/support', supportRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/ref', refRouter);
  app.use('/api/admin/influencers', adminInfluencersRouter);
  app.use('/api/admin/withdrawals', adminWithdrawalsRouter);
  app.use('/api/admin', adminLifecycleRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', customerLifecycleRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);
  return app;
}
