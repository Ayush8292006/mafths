import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db, influencers, referralVisits, orders, refunds } from '../db/index.js';
import { asyncH, HttpError, validate, z } from '../util.js';
import { requirePermission } from '../middleware.js';
import { audit } from '../lib/audit.js';
import { config } from '../config.js';

const CODE_RE = /^[A-Z0-9-]{3,20}$/;

function generateCode(name) {
  const base = String(name || 'INF')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 12) || 'REF';
  const suffix = Math.floor(100 + Math.random() * 900);
  return `${base}-${suffix}`.slice(0, 20);
}

// ---- Public Referral Visit Tracking ----
export const refRouter = Router();
const visitLimiter = rateLimit({
  windowMs: 60_000,
  limit: config.env === 'test' ? 10000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' },
});

refRouter.post(
  '/visit',
  visitLimiter,
  validate(
    z.object({
      code: z.string().min(1).max(30),
      visitorId: z.string().min(3).max(80),
      landingPath: z.string().max(300).optional(),
    })
  ),
  asyncH(async (req, res) => {
    const code = req.body.code.trim().toUpperCase();
    if (!CODE_RE.test(code)) return res.status(204).end();

    const [inf] = await db
      .select({ id: influencers.id, status: influencers.status })
      .from(influencers)
      .where(eq(influencers.code, code));
    if (!inf || inf.status !== 'ACTIVE') return res.status(204).end();

    const thirtyMinsAgo = new Date(Date.now() - 30 * 60_000);
    const [recent] = await db
      .select({ id: referralVisits.id })
      .from(referralVisits)
      .where(
        and(
          eq(referralVisits.influencerId, inf.id),
          eq(referralVisits.visitorId, req.body.visitorId.trim()),
          gte(referralVisits.createdAt, thirtyMinsAgo)
        )
      )
      .limit(1);
    if (recent) return res.status(204).end();

    await db.insert(referralVisits).values({
      influencerId: inf.id,
      visitorId: req.body.visitorId.trim(),
      landingPath: (req.body.landingPath || '/').slice(0, 300),
    });
    return res.status(204).end();
  })
);

// ---- Admin / Super Admin Influencer Management ----
export const adminInfluencersRouter = Router();

adminInfluencersRouter.get(
  '/',
  requirePermission('influencers', 'view'),
  asyncH(async (_req, res) => {
    const list = await db.select().from(influencers).orderBy(desc(influencers.id));
    if (!list.length) return res.json({ influencers: [], totals: { visits: 0, orders: 0 } });

    const ids = list.map((i) => i.id);
    const visitRows = await db
      .select({
        influencerId: referralVisits.influencerId,
        visits: sql`COUNT(*)`.as('visits'),
        uniqueVisitors: sql`COUNT(DISTINCT ${referralVisits.visitorId})`.as('uniqueVisitors'),
      })
      .from(referralVisits)
      .where(inArray(referralVisits.influencerId, ids))
      .groupBy(referralVisits.influencerId);

    const orderRows = await db
      .select({
        id: orders.id,
        influencerId: orders.influencerId,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        totalPaidPaise: orders.totalPaidPaise,
      })
      .from(orders)
      .where(and(inArray(orders.influencerId, ids), ne(orders.status, 'CANCELLED'), ne(orders.status, 'PENDING_PAYMENT')));

    const orderIds = orderRows.map((o) => o.id);
    const refundRows = orderIds.length
      ? await db
          .select({ orderId: refunds.orderId, amountPaise: refunds.amountPaise })
          .from(refunds)
          .where(and(inArray(refunds.orderId, orderIds), eq(refunds.status, 'PROCESSED')))
      : [];

    const refundByOrder = new Map();
    for (const r of refundRows) {
      refundByOrder.set(r.orderId, (refundByOrder.get(r.orderId) || 0) + (r.amountPaise || 0));
    }

    const visitMap = new Map(visitRows.map((v) => [v.influencerId, { visits: Number(v.visits || 0), uniqueVisitors: Number(v.uniqueVisitors || 0) }]));
    const orderStats = new Map();
    for (const o of orderRows) {
      const cur = orderStats.get(o.influencerId) || { orders: 0, refundedOrders: 0, revenuePaise: 0 };
      if (o.paymentStatus === 'REFUNDED') {
        cur.refundedOrders += 1; // fully refunded / returned: not a sale any more
      } else {
        cur.orders += 1;
        cur.revenuePaise += Math.max(0, (o.totalPaidPaise || 0) - (refundByOrder.get(o.id) || 0));
      }
      orderStats.set(o.influencerId, cur);
    }

    let totalVisits = 0;
    let totalOrders = 0;
    const enriched = list.map((inf) => {
      const v = visitMap.get(inf.id) || { visits: 0, uniqueVisitors: 0 };
      const o = orderStats.get(inf.id) || { orders: 0, refundedOrders: 0, revenuePaise: 0 };
      totalVisits += v.visits;
      totalOrders += o.orders;
      const conversionPct = v.uniqueVisitors > 0 ? Math.min(100, Number(((o.orders / v.uniqueVisitors) * 100).toFixed(1))) : 0;
      return {
        ...inf,
        visits: v.visits,
        uniqueVisitors: v.uniqueVisitors,
        orders: o.orders,
        refundedOrders: o.refundedOrders,
        revenuePaise: o.revenuePaise,
        conversionPct,
      };
    });

    res.json({ influencers: enriched, totals: { visits: totalVisits, orders: totalOrders } });
  })
);

adminInfluencersRouter.post(
  '/',
  requirePermission('influencers', 'edit'),
  validate(
    z.object({
      name: z.string().min(2).max(150),
      code: z.string().max(30).optional(),
      notes: z.string().max(1000).optional(),
    })
  ),
  asyncH(async (req, res) => {
    const rawCode = req.body.code?.trim();
    let code = rawCode ? rawCode.toUpperCase() : generateCode(req.body.name);
    if (!rawCode) {
      // auto-generated codes: retry a few times instead of failing on a rare collision
      for (let i = 0; i < 5; i += 1) {
        const [taken] = await db.select({ id: influencers.id }).from(influencers).where(eq(influencers.code, code));
        if (!taken) break;
        code = generateCode(req.body.name);
      }
    }
    if (!CODE_RE.test(code)) {
      throw new HttpError(400, 'Code must be 3–20 characters (A-Z, 0-9, or -)', 'INVALID_CODE');
    }
    const [existing] = await db.select({ id: influencers.id }).from(influencers).where(eq(influencers.code, code));
    if (existing) throw new HttpError(409, `Code "${code}" already exists`, 'CODE_EXISTS');

    const [ins] = await db.insert(influencers).values({
      name: req.body.name.trim(),
      code,
      status: 'ACTIVE',
      notes: req.body.notes?.trim() || null,
      createdBy: req.user.id,
    });
    const [created] = await db.select().from(influencers).where(eq(influencers.id, ins.insertId));
    await audit(req, 'influencer.create', 'influencer', ins.insertId, { name: created.name, code: created.code });
    res.status(201).json(created);
  })
);

adminInfluencersRouter.patch(
  '/:id',
  requirePermission('influencers', 'edit'),
  validate(
    z.object({
      name: z.string().min(2).max(150).optional(),
      notes: z.string().max(1000).nullable().optional(),
      status: z.enum(['ACTIVE', 'PAUSED']).optional(),
    })
  ),
  asyncH(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid influencer id');
    const [existing] = await db.select().from(influencers).where(eq(influencers.id, id));
    if (!existing) throw new HttpError(404, 'Influencer not found');

    const patch = {};
    if (req.body.name !== undefined) patch.name = req.body.name.trim();
    if (req.body.notes !== undefined) patch.notes = req.body.notes === null ? null : req.body.notes.trim();
    if (req.body.status !== undefined) patch.status = req.body.status;
    if (Object.keys(patch).length > 0) {
      await db.update(influencers).set(patch).where(eq(influencers.id, id));
    }
    const action =
      req.body.status === 'PAUSED'
        ? 'influencer.pause'
        : req.body.status === 'ACTIVE'
        ? 'influencer.activate'
        : 'influencer.update';
    await audit(req, action, 'influencer', id, req.body);
    const [updated] = await db.select().from(influencers).where(eq(influencers.id, id));
    res.json(updated);
  })
);

adminInfluencersRouter.get(
  '/:id',
  requirePermission('influencers', 'view'),
  asyncH(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid influencer id');
    const [inf] = await db.select().from(influencers).where(eq(influencers.id, id));
    if (!inf) throw new HttpError(404, 'Influencer not found');

    const recentOrders = await db
      .select({
        id: orders.id,
        orderNo: orders.orderNo,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        totalPaidPaise: orders.totalPaidPaise,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(and(eq(orders.influencerId, id), ne(orders.status, 'PENDING_PAYMENT')))
      .orderBy(desc(orders.id))
      .limit(20);

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60_000);
    const visitsByDay = await db
      .select({
        day: sql`DATE(${referralVisits.createdAt})`.as('day'),
        visits: sql`COUNT(*)`.as('visits'),
        uniqueVisitors: sql`COUNT(DISTINCT ${referralVisits.visitorId})`.as('uniqueVisitors'),
      })
      .from(referralVisits)
      .where(and(eq(referralVisits.influencerId, id), gte(referralVisits.createdAt, thirtyDaysAgo)))
      .groupBy(sql`DATE(${referralVisits.createdAt})`)
      .orderBy(desc(sql`DATE(${referralVisits.createdAt})`));

    res.json({
      influencer: inf,
      recentOrders,
      visitsByDay: visitsByDay.map((v) => ({
        day: String(v.day).slice(0, 10),
        visits: Number(v.visits || 0),
        uniqueVisitors: Number(v.uniqueVisitors || 0),
      })),
    });
  })
);
