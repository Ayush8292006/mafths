import { Router } from 'express';
import { and, eq, desc, isNull, sql, inArray } from 'drizzle-orm';
import { db, vendorApplications, users, vendors, products, customers, orders, subOrders, auditLogs, departments, rolePermissions, payouts, supportTickets, keywords, searchLogs, coinLedger, returns, refunds, orderItems, orderStatusHistory, refreshTokens } from '../db/index.js';
import crypto from 'node:crypto';
import { calculateRefundBreakdown, processRefund } from '../lib/refunds.js';
import { coerceStoredDestination } from '../lib/refundPolicy.js';
import { config } from '../config.js';
import { asyncH, HttpError, validate, slugify, z, attachIdParamGuard } from '../util.js';
import { requireRole, requirePermission } from '../middleware.js';
import { serializeProduct } from './catalog.js';
import { sendMail } from '../lib/mail.js';
import { audit } from '../lib/audit.js';
import { getSettings, updateSettings } from '../lib/settings.js';

export const adminRouter = Router();
adminRouter.use(requireRole('ADMIN', 'SUPER_ADMIN'));
attachIdParamGuard(adminRouter, 'id');
attachIdParamGuard(adminRouter, 'userId');

// ---- seller applications ----
adminRouter.get('/applications', requirePermission('applications', 'view'), asyncH(async (req, res) => {
  const rows = await db.select().from(vendorApplications).orderBy(desc(vendorApplications.id));
  res.json(rows.map(({ passwordHash, ...r }) => r));
}));
adminRouter.post('/applications/:id/decision', requirePermission('applications', 'approve'), validate(z.object({ decision: z.enum(['APPROVE', 'REJECT']), note: z.string().max(500).optional() })), asyncH(async (req, res) => {
  const [a] = await db.select().from(vendorApplications).where(eq(vendorApplications.id, Number(req.params.id)));
  if (!a) throw new HttpError(404, 'Application not found');
  if (a.status !== 'PENDING') throw new HttpError(409, 'Application already decided', 'ALREADY_DECIDED');
  if (req.body.decision === 'REJECT') {
    await db.update(vendorApplications).set({ status: 'REJECTED', decisionNote: req.body.note, decidedBy: req.user.id }).where(eq(vendorApplications.id, a.id));
    await sendMail({ to: a.email, subject: 'Your MAFTH seller application', template: 'vendor_rejected', html: `<p>Sorry, we could not approve ${a.businessName} at this time.</p><p>${req.body.note || ''}</p>` });
    await audit(req, 'application.reject', 'vendor_application', a.id);
    return res.json({ status: 'REJECTED' });
  }
  const s = await getSettings();
  const result = await db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ role: 'VENDOR', name: a.ownerName, email: a.email, phone: a.phone, passwordHash: a.passwordHash });
    let slug = slugify(a.businessName); const [d] = await tx.select({ id: vendors.id }).from(vendors).where(eq(vendors.slug, slug)); if (d) slug += '-' + u.insertId;
    const [v] = await tx.insert(vendors).values({ userId: u.insertId, slug, name: a.businessName, status: 'ACTIVE', commissionBps: s.defaultCommissionBps, allowedCategories: a.categories, location: a.city, originStory: a.originStory });
    await tx.update(vendorApplications).set({ status: 'APPROVED', decidedBy: req.user.id, vendorId: v.insertId, decisionNote: req.body.note }).where(eq(vendorApplications.id, a.id));
    return v.insertId;
  });
  await sendMail({ to: a.email, subject: 'Your MAFTH seller account is approved', template: 'vendor_approved', html: `<p>Welcome aboard, ${a.ownerName}! ${a.businessName} is approved. You can now log in and add products.</p>` });
  await audit(req, 'application.approve', 'vendor_application', a.id, { vendorId: result });
  res.json({ status: 'APPROVED', vendorId: result });
}));

// ---- product approval queue ----
adminRouter.get('/products', requirePermission('products', 'view'), asyncH(async (req, res) => {
  const status = req.query.status;
  const rows = await db.select({ p: products, vName: vendors.name }).from(products).innerJoin(vendors, eq(vendors.id, products.vendorId)).where(and(isNull(products.deletedAt), status ? eq(products.status, String(status)) : undefined)).orderBy(desc(products.id)).limit(500);
  res.json(rows.map((r) => serializeProduct(r.p, { vendorName: r.vName })));
}));
adminRouter.post('/products/:id/decision', requirePermission('products', 'approve'), validate(z.object({ decision: z.enum(['APPROVE', 'REJECT', 'DISABLE']), note: z.string().max(500).optional() })), asyncH(async (req, res) => {
  const status = { APPROVE: 'APPROVED', REJECT: 'REJECTED', DISABLE: 'DISABLED' }[req.body.decision];
  const [r] = await db.update(products).set({ status, rejectionNote: req.body.note ?? null }).where(eq(products.id, Number(req.params.id)));
  if (!r.affectedRows) throw new HttpError(404, 'Product not found');
  await audit(req, `product.${req.body.decision.toLowerCase()}`, 'product', req.params.id);
  res.json({ status });
}));

// ---- vendors ----
adminRouter.get('/vendors', requirePermission('vendors', 'view'), asyncH(async (_req, res) => res.json(await db.select().from(vendors).where(isNull(vendors.deletedAt)))));
adminRouter.patch('/vendors/:id', requirePermission('vendors', 'edit'), validate(z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']).optional(), commissionBps: z.number().int().min(0).max(5000).optional(), allowedCategories: z.array(z.string()).optional() })), asyncH(async (req, res) => {
  await db.update(vendors).set(req.body).where(eq(vendors.id, Number(req.params.id))); await audit(req, 'vendor.update', 'vendor', req.params.id, req.body); res.json({ ok: true });
}));

// ---- customers (block/unblock lives here; auto-block logic arrives with cancellations in Phase 3) ----
adminRouter.get('/customers', requirePermission('customers', 'view'), asyncH(async (_req, res) => {
  const rows = await db.select({ id: users.id, name: users.name, email: users.email, status: users.status, coinBalance: customers.coinBalance, consecutiveCancellations: customers.consecutiveCancellations, autoBlocked: customers.autoBlocked, blockedReason: customers.blockedReason }).from(customers).innerJoin(users, eq(users.id, customers.userId));
  res.json(rows);
}));
adminRouter.post('/customers/:userId/block', requirePermission('customers', 'edit'), validate(z.object({ blocked: z.boolean(), reason: z.string().max(255).optional() })), asyncH(async (req, res) => {
  const uid = Number(req.params.userId);
  await db.update(customers).set(req.body.blocked ? { blockedReason: req.body.reason || 'Blocked by admin', blockedAt: new Date(), autoBlocked: false } : { blockedReason: null, blockedAt: null, autoBlocked: false, consecutiveCancellations: 0 }).where(eq(customers.userId, uid));
  await db.update(users).set({ status: req.body.blocked ? 'BLOCKED' : 'ACTIVE' }).where(and(eq(users.id, uid), eq(users.role, 'CUSTOMER')));
  await audit(req, req.body.blocked ? 'customer.block' : 'customer.unblock', 'user', uid, req.body);
  res.json({ ok: true });
}));

// ---- orders ----
adminRouter.get('/orders', requirePermission('orders', 'view'), asyncH(async (_req, res) => {
  const rows = await db.select().from(orders).orderBy(desc(orders.id)).limit(200);
  res.json(rows);
}));

// ---- audit & super-admin only ----
adminRouter.get('/audit', requireRole('SUPER_ADMIN'), asyncH(async (_req, res) => res.json(await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(300))));
adminRouter.get('/settings', requireRole('SUPER_ADMIN'), asyncH(async (_req, res) => res.json(await getSettings(true))));
adminRouter.patch('/settings', requireRole('SUPER_ADMIN'), asyncH(async (req, res) => { const s = await updateSettings(req.body || {}); await audit(req, 'settings.update', 'settings', '', req.body); res.json(s); }));
adminRouter.get('/permissions', requireRole('SUPER_ADMIN'), asyncH(async (_req, res) => res.json(await db.select().from(rolePermissions))));
adminRouter.get('/my-permissions', requireRole('ADMIN', 'SUPER_ADMIN'), asyncH(async (req, res) => res.json(await db.select().from(rolePermissions).where(eq(rolePermissions.role, req.user.role)))));
adminRouter.post('/admins', requireRole('SUPER_ADMIN'), validate(z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(8) })), asyncH(async (req, res) => {
  const bcrypt = (await import('bcryptjs')).default;
  const [r] = await db.insert(users).values({ role: 'ADMIN', name: req.body.name, email: req.body.email.toLowerCase(), passwordHash: await bcrypt.hash(req.body.password, 10) });
  await audit(req, 'admin.create', 'user', r.insertId); res.status(201).json({ id: r.insertId });
}));

// ---- team management (SUPER_ADMIN only) ----
const adminPassword = z.string().min(8).max(100).regex(/[A-Za-z]/, 'needs a letter').regex(/\d/, 'needs a digit');

adminRouter.get('/team', requireRole('SUPER_ADMIN'), asyncH(async (_req, res) => {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      role: users.role,
      status: users.status,
      mustChangePassword: users.mustChangePassword,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(isNull(users.deletedAt), sql`${users.role} IN ('ADMIN', 'SUPER_ADMIN')`))
    .orderBy(desc(users.id));
  res.json(rows);
}));

adminRouter.post('/team', requireRole('SUPER_ADMIN'), validate(z.object({
  name: z.string().min(2).max(150),
  email: z.string().email().max(190),
  phone: z.string().max(20).optional(),
  role: z.string().optional(),
  password: adminPassword,
})), asyncH(async (req, res) => {
  if (req.body.role && req.body.role !== 'ADMIN') {
    throw new HttpError(400, 'Only ADMIN accounts can be created here', 'INVALID_ROLE');
  }
  const email = req.body.email.toLowerCase();
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (exists) throw new HttpError(409, 'An account with this email already exists', 'EMAIL_TAKEN');

  const bcrypt = (await import('bcryptjs')).default;
  const [r] = await db.insert(users).values({
    role: 'ADMIN',
    name: req.body.name.trim(),
    email,
    phone: req.body.phone?.trim() || null,
    passwordHash: await bcrypt.hash(req.body.password, 10),
    mustChangePassword: false,
  });

  await sendMail({
    to: email,
    subject: 'Your MAFTH Admin Account',
    title: 'Welcome to MAFTH Admin Team',
    template: 'admin_invite',
    html: `<p>Hi ${req.body.name.trim()},</p><p>Your MAFTH Admin account has been created. Sign in with this email and the password your Super Admin gives you.</p><p>To change it, use "Forgot password?" on the login page.</p>`,
  });

  await audit(req, 'admin.create', 'user', r.insertId, { email });
  res.status(201).json({
    id: r.insertId,
    name: req.body.name.trim(),
    email,
    phone: req.body.phone?.trim() || null,
    role: 'ADMIN',
    status: 'ACTIVE',
    mustChangePassword: false,
  });
}));

adminRouter.patch('/team/:id', requireRole('SUPER_ADMIN'), validate(z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  newPassword: adminPassword.optional(),
})), asyncH(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid user id');
  if (id === req.user.id) throw new HttpError(400, 'You cannot modify your own account', 'SELF_MODIFY_FORBIDDEN');
  const [target] = await db.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt)));
  if (!target) throw new HttpError(404, 'Team member not found');
  if (target.role === 'SUPER_ADMIN') throw new HttpError(403, 'Super Admin accounts cannot be modified here', 'SUPER_ADMIN_PROTECTED');

  if (req.body.status) {
    await db.update(users).set({ status: req.body.status }).where(eq(users.id, id));
    if (req.body.status === 'SUSPENDED') {
      await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, id));
    }
    await audit(req, req.body.status === 'SUSPENDED' ? 'admin.deactivate' : 'admin.reactivate', 'user', id);
  }

  if (req.body.newPassword) {
    const bcrypt = (await import('bcryptjs')).default;
    await db.update(users).set({ passwordHash: await bcrypt.hash(req.body.newPassword, 10), mustChangePassword: false }).where(eq(users.id, id));
    await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, id));
    await audit(req, 'admin.reset_password', 'user', id);
  }

  res.json({ ok: true });
}));

adminRouter.delete('/team/:id', requireRole('SUPER_ADMIN'), asyncH(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid user id');
  if (id === req.user.id) throw new HttpError(400, 'You cannot delete your own account', 'SELF_DELETE_FORBIDDEN');
  const [target] = await db.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt)));
  if (!target) throw new HttpError(404, 'Team member not found');
  if (target.role === 'SUPER_ADMIN') throw new HttpError(403, 'Super Admin accounts cannot be deleted', 'SUPER_ADMIN_PROTECTED');

  const [hasAudit] = await db.select({ id: auditLogs.id }).from(auditLogs).where(eq(auditLogs.actorUserId, id)).limit(1);
  const [hasRefund] = await db.select({ id: refunds.id }).from(refunds).where(eq(refunds.processedBy, id)).limit(1);
  if (hasAudit || hasRefund) {
    throw new HttpError(409, 'Cannot delete admin with audit or refund history — deactivate instead', 'ADMIN_HAS_HISTORY');
  }

  await db.update(users).set({ deletedAt: new Date(), status: 'SUSPENDED' }).where(eq(users.id, id));
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, id));
  await audit(req, 'admin.delete', 'user', id);
  res.json({ ok: true });
}));

// ---- payouts ----
adminRouter.get('/payouts', requirePermission('payouts', 'view'), asyncH(async (_req, res) => {
  const rows = await db.select({ p: payouts, vName: vendors.name }).from(payouts).innerJoin(vendors, eq(payouts.vendorId, vendors.id)).orderBy(desc(payouts.id)).limit(200);
  res.json(rows.map((r) => ({ ...r.p, vendorName: r.vName })));
}));
adminRouter.post('/payouts/:id/mark-paid', requirePermission('payouts', 'edit'), asyncH(async (req, res) => {
  await db.update(payouts).set({ status: 'PAID', paidAt: new Date(), reference: req.body?.reference || `TXN-${Date.now()}` }).where(eq(payouts.id, Number(req.params.id)));
  await audit(req, 'payout.mark_paid', 'payout', req.params.id);
  res.json({ ok: true });
}));

// ---- support ----
adminRouter.get('/support', requirePermission('support', 'view'), asyncH(async (_req, res) => {
  res.json(await db.select().from(supportTickets).orderBy(desc(supportTickets.id)).limit(200));
}));
adminRouter.post('/support/:id/reply', requirePermission('support', 'edit'), validate(z.object({ reply: z.string().min(2).max(4000), status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).default('RESOLVED') })), asyncH(async (req, res) => {
  const [t] = await db.select().from(supportTickets).where(eq(supportTickets.id, Number(req.params.id)));
  if (!t) throw new HttpError(404, 'Ticket not found');
  await db.update(supportTickets).set({ status: req.body.status, adminReply: req.body.reply, repliedBy: req.user.id, repliedAt: new Date() }).where(eq(supportTickets.id, t.id));
  await sendMail({ to: t.email, subject: `Re: ${t.subject}`, template: 'support_reply', html: `<p>Hi ${t.name},</p><p>${req.body.reply}</p>` });
  await audit(req, 'support.reply', 'support_ticket', t.id, { status: req.body.status });
  res.json({ ok: true });
}));

// ---- keywords ----
adminRouter.get('/keywords', requirePermission('keywords', 'view'), asyncH(async (_req, res) => {
  const [kw, logs] = await Promise.all([
    db.select().from(keywords).orderBy(desc(keywords.id)),
    db.select({ term: searchLogs.term, count: sql`COUNT(*)`.as('count'), zeroResults: sql`SUM(CASE WHEN ${searchLogs.resultCount} = 0 THEN 1 ELSE 0 END)`.as('zeroResults') }).from(searchLogs).groupBy(searchLogs.term).orderBy(desc(sql`count`)).limit(100),
  ]);
  res.json({ keywords: kw, logs });
}));
adminRouter.patch('/keywords/:id', requirePermission('keywords', 'edit'), validate(z.object({ pinned: z.boolean().optional(), hidden: z.boolean().optional() })), asyncH(async (req, res) => {
  await db.update(keywords).set(req.body).where(eq(keywords.id, Number(req.params.id)));
  await audit(req, 'keyword.update', 'keyword', req.params.id, req.body);
  res.json({ ok: true });
}));

// ---- departments ----
adminRouter.get('/departments', requireRole('SUPER_ADMIN'), asyncH(async (_req, res) => {
  res.json(await db.select().from(departments).orderBy(departments.sort));
}));
adminRouter.patch('/departments/:id', requireRole('SUPER_ADMIN'), validate(z.object({ enabled: z.boolean().optional(), commissionBps: z.number().int().min(0).max(5000).optional() })), asyncH(async (req, res) => {
  await db.update(departments).set(req.body).where(eq(departments.id, Number(req.params.id)));
  await audit(req, 'department.update', 'department', req.params.id, req.body);
  res.json({ ok: true });
}));

// ---- permissions ----
const PERM_COL = { view: 'canView', create: 'canCreate', edit: 'canEdit', delete: 'canDelete', approve: 'canApprove' };
adminRouter.patch('/permissions/:role', requireRole('SUPER_ADMIN'), asyncH(async (req, res) => {
  const mod = req.body?.module || req.body?.resource;
  const action = req.body?.action;
  const allowed = req.body?.allowed;
  const col = PERM_COL[action];
  if (!mod || !col || typeof allowed !== 'boolean') throw new HttpError(400, 'Invalid permission payload: expected { module, action, allowed }');
  const [upd] = await db.update(rolePermissions).set({ [col]: allowed }).where(and(eq(rolePermissions.role, req.params.role), eq(rolePermissions.module, mod)));
  if (!upd.affectedRows) {
    await db.insert(rolePermissions).values({ role: req.params.role, module: mod, [col]: allowed });
  }
  await audit(req, 'permission.update', 'role_permission', req.params.role, { module: mod, action, allowed });
  res.json({ ok: true });
}));

// ---- coins ----
adminRouter.post('/coins/mature', requirePermission('customers', 'edit'), asyncH(async (req, res) => {
  const pending = await db.select().from(orders).where(and(eq(orders.status, 'PLACED'), eq(orders.coinsEarnedCredited, false)));
  let matured = 0;
  for (const o of pending) {
    if (o.coinsEarned <= 0) continue;
    await db.transaction(async (tx) => {
      const [c] = await tx.select().from(customers).where(eq(customers.userId, o.customerUserId));
      const nextBal = (c?.coinBalance || 0) + o.coinsEarned;
      await tx.update(customers).set({ coinBalance: nextBal }).where(eq(customers.userId, o.customerUserId));
      await tx.insert(coinLedger).values({ userId: o.customerUserId, type: 'EARN', amount: o.coinsEarned, balanceAfter: nextBal, reason: `Earned on order ${o.orderNo}`, refKey: `earn-${o.orderNo}` });
      await tx.update(orders).set({ coinsEarnedCredited: true }).where(eq(orders.id, o.id));
    });
    matured++;
  }
  await audit(req, 'coins.mature', 'orders', '', { matured });
  res.json({ ok: true, matured });
}));

adminRouter.post('/customers/:userId/coins', requirePermission('customers', 'edit'), validate(z.object({ amount: z.number().int().min(-100000).max(100000), reason: z.string().min(2).max(200) })), asyncH(async (req, res) => {
  const uid = Number(req.params.userId);
  const [c] = await db.select().from(customers).where(eq(customers.userId, uid));
  if (!c) throw new HttpError(404, 'Customer not found');
  const nextBal = Math.max(0, c.coinBalance + req.body.amount);
  await db.update(customers).set({ coinBalance: nextBal }).where(eq(customers.userId, uid));
  await db.insert(coinLedger).values({ userId: uid, type: req.body.amount >= 0 ? 'ADMIN_ADJUST' : 'EXPIRE', amount: req.body.amount, balanceAfter: nextBal, reason: req.body.reason, refKey: `adj-${Date.now()}` });
  await audit(req, 'coins.adjust', 'user', uid, req.body);
  res.json({ ok: true, coinBalance: nextBal });
}));

// ---- returns ----
// ---- reset demo data (SUPER_ADMIN only, disabled in production) ----
adminRouter.post('/reset-demo', requireRole('SUPER_ADMIN'), asyncH(async (req, res) => {
  if (config.env === 'production') throw new HttpError(403, 'Disabled in production', 'FORBIDDEN');
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, ['src/db/reset.js'], { stdio: 'inherit', env: process.env });
  res.json({ ok: true });
}));
