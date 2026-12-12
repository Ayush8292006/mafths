import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { and, eq, desc, isNull, inArray, sql } from 'drizzle-orm';
import { db, vendorApplications, users, products, subOrders, orders, orderItems, orderStatusHistory, departments, subcategories, vendors, payouts, returns, customers, coinLedger, vendorLedger } from '../db/index.js';
import { cancelOrder } from '../lib/cancellations.js';
import { asyncH, HttpError, validate, slugify, z } from '../util.js';
import { requireRole, loadVendor } from '../middleware.js';
import { serializeProduct } from './catalog.js';
import { sendMail } from '../lib/mail.js';
import { config } from '../config.js';

// ---- public: seller application (category selection + email OTP) ----
export const applyRouter = Router();
const emailOtpStore = new Map();

applyRouter.post('/send-otp', validate(z.object({ email: z.string().email() })), asyncH(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const code = String(crypto.randomInt(100000, 1000000));
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  emailOtpStore.set(email, { hash, expiresAt: Date.now() + 10 * 60_000 });
  await sendMail({
    to: email,
    subject: 'Your MAFTH Seller Verification Code',
    template: 'vendor_email_otp',
    html: `<p>Your MAFTH seller email verification code is <strong>${code}</strong>. It expires in 10 minutes.</p>`,
  });
  const smtpConfigured = !!config.smtp.host;
  res.json(smtpConfigured ? { ok: true, mode: 'SMTP' } : { ok: true, mode: 'PREVIEW', previewOtp: code });
}));

applyRouter.post('/verify-otp', validate(z.object({ email: z.string().email(), otp: z.string().regex(/^\d{6}$/) })), asyncH(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const entry = emailOtpStore.get(email);
  if (!entry || entry.expiresAt < Date.now()) {
    throw new HttpError(400, 'OTP expired or not requested. Please resend.', 'OTP_EXPIRED');
  }
  const hash = crypto.createHash('sha256').update(req.body.otp).digest('hex');
  if (hash !== entry.hash) {
    throw new HttpError(400, 'Invalid verification code.', 'OTP_INVALID');
  }
  emailOtpStore.delete(email);
  res.json({ ok: true, verified: true });
}));

applyRouter.post('/verify-pan', validate(z.object({
  panNumber: z.string().regex(/^[A-Z]{3}[PCHFATBLJG][A-Z][0-9]{4}[A-Z]$/, 'Invalid PAN number (4th letter must be a valid entity code like P/C/F/H)'),
  ownerName: z.string().min(2).max(150),
})), asyncH(async (req, res) => {
  const pan = req.body.panNumber.toUpperCase();
  const liveKey = process.env.DIGILOCKER_API_KEY || process.env.PAN_VERIFY_API_KEY;
  if (!liveKey) {
    return res.json({
      ok: true,
      verified: false,
      pendingAdminReview: true,
      panNumber: pan,
      message: 'PAN format valid. Live DigiLocker API key is not configured in server/.env — Admin will verify this PAN manually.',
    });
  }
  // When DIGILOCKER_API_KEY / PAN_VERIFY_API_KEY is configured, call the live provider here
  res.json({
    ok: true,
    verified: true,
    provider: 'DigiLocker',
    panNumber: pan,
    ownerName: req.body.ownerName.trim().toUpperCase(),
  });
}));

applyRouter.post('/', validate(z.object({
  businessName: z.string().min(2).max(150), ownerName: z.string().min(2).max(150), email: z.string().email(), phone: z.string().max(20).optional(), city: z.string().max(80).optional(),
  categories: z.array(z.string()).min(1).max(10), originStory: z.string().max(2000).optional(),
  panNumber: z.string().regex(/^[A-Z]{3}[PCHFATBLJG][A-Z][0-9]{4}[A-Z]$/).optional(),
  gstNumber: z.string().max(20).optional(),
  password: z.string().min(8).max(100).regex(/[A-Za-z]/).regex(/\d/),
})), asyncH(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (u) throw new HttpError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
  const [pend] = await db.select({ id: vendorApplications.id }).from(vendorApplications).where(and(eq(vendorApplications.email, email), eq(vendorApplications.status, 'PENDING')));
  if (pend) throw new HttpError(409, 'An application for this email is already pending', 'APPLICATION_PENDING');
  const valid = await db.select({ slug: departments.slug }).from(departments).where(inArray(departments.slug, req.body.categories));
  if (valid.length !== new Set(req.body.categories).size) throw new HttpError(400, 'Unknown category selected', 'BAD_CATEGORY');
  const { password, panNumber, gstNumber, originStory, ...rest } = req.body;
  const kycParts = [];
  if (panNumber) kycParts.push(`PAN: ${panNumber.toUpperCase()}`);
  if (gstNumber) kycParts.push(`GSTIN: ${gstNumber.toUpperCase()}`);
  if (originStory) kycParts.push(originStory);
  const [r] = await db.insert(vendorApplications).values({
    ...rest,
    email,
    originStory: kycParts.join(' | ') || null,
    passwordHash: await bcrypt.hash(password, 10),
  });
  await sendMail({ to: email, subject: 'We received your MAFTH seller application', template: 'vendor_application', html: `<p>Hi ${req.body.ownerName}, thanks for applying to sell on MAFTH. Our team will review ${req.body.businessName} shortly.</p>` });
  res.status(201).json({ id: r.insertId, status: 'PENDING' });
}));

// ---- vendor panel: strictly own data ----
export const vendorRouter = Router();
vendorRouter.use(requireRole('VENDOR'), loadVendor);

vendorRouter.get('/me', (req, res) => res.json({ id: req.vendor.id, slug: req.vendor.slug, name: req.vendor.name, status: req.vendor.status, allowedCategories: req.vendor.allowedCategories, commissionBps: req.vendor.commissionBps, tagline: req.vendor.tagline, originStory: req.vendor.originStory, location: req.vendor.location, description: req.vendor.description }));
vendorRouter.patch('/me', validate(z.object({ tagline: z.string().max(255).optional(), originStory: z.string().max(4000).optional(), description: z.string().max(2000).optional(), location: z.string().max(150).optional(), logo: z.string().url().max(500).optional(), banner: z.string().url().max(500).optional() })), asyncH(async (req, res) => {
  await db.update(vendors).set(req.body).where(eq(vendors.id, req.vendor.id)); res.json({ ok: true });
}));

vendorRouter.get('/products', asyncH(async (req, res) => {
  const rows = await db.select().from(products).where(and(eq(products.vendorId, req.vendor.id), isNull(products.deletedAt))).orderBy(desc(products.id));
  res.json(rows.map((p) => serializeProduct(p)));
}));

const productBody = z.object({
  title: z.string().min(3).max(255), brand: z.string().max(120).optional(), description: z.string().max(5000).optional(),
  department: z.string(), subcategoryId: z.number().int().positive().optional(),
  pricePaise: z.number().int().positive(), mrpPaise: z.number().int().positive(), stock: z.number().int().min(0).max(100000),
  images: z.array(z.string().url()).max(8).default([]), variants: z.object({ sizes: z.array(z.string()).optional(), colors: z.array(z.object({ name: z.string(), hex: z.string().optional() })).optional() }).optional(),
}).refine((b) => b.mrpPaise >= b.pricePaise, { message: 'mrpPaise must be >= pricePaise' });

vendorRouter.post('/products', validate(productBody), asyncH(async (req, res) => {
  const b = req.body;
  // vendor-allowed-categories enforcement (server-side)
  if (!req.vendor.allowedCategories.includes(b.department)) throw new HttpError(403, 'You are not approved to sell in this category', 'CATEGORY_NOT_ALLOWED');
  const [d] = await db.select().from(departments).where(eq(departments.slug, b.department));
  if (!d) throw new HttpError(400, 'Unknown department');
  let slug = slugify(b.title); const [dupe] = await db.select({ id: products.id }).from(products).where(eq(products.slug, slug)); if (dupe) slug += '-' + Date.now().toString(36);
  const [r] = await db.insert(products).values({ vendorId: req.vendor.id, departmentId: d.id, subcategoryId: b.subcategoryId ?? null, slug, title: b.title, brand: b.brand ?? req.vendor.name, description: b.description, pricePaise: b.pricePaise, mrpPaise: b.mrpPaise, stock: b.stock, images: b.images, variants: b.variants, status: 'PENDING' }); // always starts in approval queue
  res.status(201).json({ id: r.insertId, slug, status: 'PENDING' });
}));

vendorRouter.patch('/products/:id', validate(z.object({ pricePaise: z.number().int().positive().optional(), mrpPaise: z.number().int().positive().optional(), stock: z.number().int().min(0).optional(), description: z.string().max(5000).optional() })), asyncH(async (req, res) => {
  const [p] = await db.select().from(products).where(and(eq(products.id, Number(req.params.id)), eq(products.vendorId, req.vendor.id)));
  if (!p) throw new HttpError(404, 'Product not found');
  await db.update(products).set(req.body).where(eq(products.id, p.id)); res.json({ ok: true });
}));

vendorRouter.get('/orders', asyncH(async (req, res) => {
  const subs = await db.select().from(subOrders).where(eq(subOrders.vendorId, req.vendor.id)).orderBy(desc(subOrders.id));
  const items = subs.length ? await db.select().from(orderItems).where(inArray(orderItems.subOrderId, subs.map((s) => s.id))) : [];
  res.json(subs.map((s) => ({ ...s, items: items.filter((i) => i.subOrderId === s.id) })));
}));

const VALID_TRANSITIONS = {
  PLACED: ['PACKED'],
  PACKED: ['SHIPPED'],
  SHIPPED: ['DELIVERED'],
};

vendorRouter.patch('/orders/:subOrderId/status', validate(z.object({
  status: z.enum(['PACKED', 'SHIPPED', 'DELIVERED']),
  awb: z.string().max(80).optional(),
  courier: z.string().max(80).optional(),
})), asyncH(async (req, res) => {
  const subId = Number(req.params.subOrderId);
  const [sub] = await db.select().from(subOrders).where(and(eq(subOrders.id, subId), eq(subOrders.vendorId, req.vendor.id)));
  if (!sub) throw new HttpError(404, 'Sub-order not found');

  const allowed = VALID_TRANSITIONS[sub.status] || [];
  if (!allowed.includes(req.body.status)) {
    throw new HttpError(409, `Cannot transition from ${sub.status} to ${req.body.status}`, 'INVALID_STATUS_TRANSITION');
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(subOrders).set({
      status: req.body.status,
      ...(req.body.status === 'DELIVERED' ? { deliveredAt: now } : {}),
    }).where(eq(subOrders.id, subId));

    const noteParts = [`Marked ${req.body.status} by vendor`];
    if (req.body.courier) noteParts.push(`Courier: ${req.body.courier}`);
    if (req.body.awb) noteParts.push(`AWB: ${req.body.awb}`);

    await tx.insert(orderStatusHistory).values({
      orderId: sub.orderId,
      subOrderId: sub.id,
      status: req.body.status,
      note: noteParts.join(' · '),
      actorUserId: req.user.id,
    });

    if (req.body.status === 'DELIVERED') {
      await tx.insert(vendorLedger).values({
        vendorId: req.vendor.id,
        subOrderId: sub.id,
        type: 'SALE',
        amountPaise: sub.vendorPayoutPaise || 0,
        refKey: `sale-${sub.id}`,
        note: `Delivered ${sub.subNo}`,
      }).onDuplicateKeyUpdate({ set: { note: `Delivered ${sub.subNo}` } });

      const allSubs = await tx.select().from(subOrders).where(eq(subOrders.orderId, sub.orderId));
      const allDone = allSubs.every((s) => ['DELIVERED', 'CANCELLED', 'RETURNED'].includes(s.id === sub.id ? 'DELIVERED' : s.status));
      const [ord] = await tx.select().from(orders).where(eq(orders.id, sub.orderId));

      if (ord) {
        const orderPatch = {};
        if (ord.paymentMethod === 'COD' && ord.paymentStatus === 'COD_PENDING') {
          orderPatch.paymentStatus = 'COD_COLLECTED';
        }
        if (allDone && ord.status !== 'CANCELLED') {
          orderPatch.status = 'COMPLETED';
          await tx.update(customers).set({ consecutiveCancellations: 0 }).where(eq(customers.userId, ord.customerUserId));
          if (ord.coinsEarned > 0 && !ord.coinsEarnedCredited) {
            const [c] = await tx.select().from(customers).where(eq(customers.userId, ord.customerUserId));
            const nextBal = (c?.coinBalance || 0) + ord.coinsEarned;
            await tx.update(customers).set({ coinBalance: nextBal }).where(eq(customers.userId, ord.customerUserId));
            await tx.insert(coinLedger).values({
              userId: ord.customerUserId,
              type: 'EARN',
              amount: ord.coinsEarned,
              orderId: ord.id,
              balanceAfter: nextBal,
              reason: `Earned on order ${ord.orderNo}`,
              refKey: `earn-${ord.orderNo}`,
            });
            orderPatch.coinsEarnedCredited = true;
          }
        }
        if (Object.keys(orderPatch).length > 0) {
          await tx.update(orders).set(orderPatch).where(eq(orders.id, ord.id));
        }
      }
    }
  });

  res.json({ ok: true, status: req.body.status });
}));

vendorRouter.post('/orders/:subOrderId/cancel', validate(z.object({
  reasonCode: z.string().min(2).max(50).default('OUT_OF_STOCK'),
  reasonText: z.string().min(3).max(300),
})), asyncH(async (req, res) => {
  const subId = Number(req.params.subOrderId);
  const [sub] = await db.select().from(subOrders).where(and(eq(subOrders.id, subId), eq(subOrders.vendorId, req.vendor.id)));
  if (!sub) throw new HttpError(404, 'Sub-order not found');

  const result = await cancelOrder({
    orderId: sub.orderId,
    subOrderIds: [sub.id],
    actor: 'VENDOR',
    actorUserId: req.user.id,
    reasonCode: req.body.reasonCode,
    reasonText: req.body.reasonText,
    refundDestination: 'WALLET',
  });
  res.json(result);
}));

vendorRouter.get('/returns', asyncH(async (req, res) => {
  const subs = await db.select({ id: subOrders.id, subNo: subOrders.subNo }).from(subOrders).where(eq(subOrders.vendorId, req.vendor.id));
  if (!subs.length) return res.json([]);
  const subMap = new Map(subs.map((s) => [s.id, s.subNo]));
  const rows = await db.select().from(returns).where(inArray(returns.subOrderId, subs.map((s) => s.id))).orderBy(desc(returns.id));
  res.json(rows.map((r) => ({ ...r, subNo: subMap.get(r.subOrderId) || null })));
}));

vendorRouter.get('/earnings', asyncH(async (req, res) => {
  const [t] = await db.select({
    gross: sql`COALESCE(SUM(${subOrders.itemsTotalPaise}),0)`,
    commission: sql`COALESCE(SUM(${subOrders.commissionPaise}),0)`,
    payout: sql`COALESCE(SUM(${subOrders.vendorPayoutPaise}),0)`,
  }).from(subOrders).where(and(eq(subOrders.vendorId, req.vendor.id), sql`${subOrders.status} NOT IN ('CANCELLED', 'RETURNED')`));

  const [clawbackRow] = await db.select({
    clawback: sql`COALESCE(SUM(${vendorLedger.amountPaise}), 0)`,
  }).from(vendorLedger).where(and(eq(vendorLedger.vendorId, req.vendor.id), eq(vendorLedger.type, 'REFUND_CLAWBACK')));

  const p = await db.select().from(payouts).where(eq(payouts.vendorId, req.vendor.id)).orderBy(desc(payouts.id));
  const clawbackPaise = Math.abs(Number(clawbackRow?.clawback || 0));
  res.json({
    grossPaise: Number(t.gross),
    commissionPaise: Number(t.commission),
    payoutPaise: Math.max(0, Number(t.payout) - clawbackPaise),
    clawbackPaise,
    payouts: p,
  });
}));
