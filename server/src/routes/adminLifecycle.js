import { Router } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  db,
  refunds,
  returns,
  orders,
  subOrders,
  orderItems,
  orderStatusHistory,
  products,
  users,
  customers,
  coinLedger,
  customerBankAccounts,
  vendorLedger,
} from '../db/index.js';
import { asyncH, HttpError, validate, z, attachIdParamGuard } from '../util.js';
import { requireRole, requirePermission } from '../middleware.js';
import { audit } from '../lib/audit.js';
import { serializeBankAccount } from '../lib/bankAccounts.js';
import { calculateRefundBreakdown, processRefund, updateOrderRefundAndPaymentStatus } from '../lib/refunds.js';
import { cancelOrder } from '../lib/cancellations.js';
import { assertRefundDestinationAllowed, coerceStoredDestination } from '../lib/refundPolicy.js';
import { getSettings } from '../lib/settings.js';
import { sendMail } from '../lib/mail.js';

export const adminLifecycleRouter = Router();
adminLifecycleRouter.use(requireRole('ADMIN', 'SUPER_ADMIN'));
attachIdParamGuard(adminLifecycleRouter, 'id');

// ---- Refunds Queue ----
adminLifecycleRouter.get('/refunds', requirePermission('refunds', 'view'), asyncH(async (req, res) => {
  const { status, destination } = req.query;
  const rows = await db
    .select({
      r: refunds,
      orderNo: orders.orderNo,
      customerName: users.name,
      customerEmail: users.email,
    })
    .from(refunds)
    .innerJoin(orders, eq(refunds.orderId, orders.id))
    .innerJoin(users, eq(orders.customerUserId, users.id))
    .where(and(
      status ? eq(refunds.status, String(status)) : undefined,
      destination ? eq(refunds.destination, String(destination)) : undefined
    ))
    .orderBy(desc(refunds.id))
    .limit(200);

  res.json(rows.map((row) => ({
    ...row.r,
    orderNo: row.orderNo,
    paymentMethod: row.paymentMethod,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
  })));
}));

adminLifecycleRouter.get('/refunds/:id', requirePermission('refunds', 'view'), asyncH(async (req, res) => {
  const [ref] = await db.select().from(refunds).where(eq(refunds.id, Number(req.params.id)));
  if (!ref) throw new HttpError(404, 'Refund not found');
  const [ord] = await db.select().from(orders).where(eq(orders.id, ref.orderId));
  let bankAccount = null;
  if (ref.bankAccountId) {
    const [acc] = await db.select().from(customerBankAccounts).where(eq(customerBankAccounts.id, ref.bankAccountId));
    bankAccount = serializeBankAccount(acc, { reveal: false });
  }
  res.json({ ...ref, orderNo: ord?.orderNo || null, bankAccount });
}));

adminLifecycleRouter.post('/refunds/:id/reveal-bank', requirePermission('refunds', 'edit'), asyncH(async (req, res) => {
  const [ref] = await db.select().from(refunds).where(eq(refunds.id, Number(req.params.id)));
  if (!ref || !ref.bankAccountId) throw new HttpError(404, 'Bank account not linked to this refund');
  const [acc] = await db.select().from(customerBankAccounts).where(eq(customerBankAccounts.id, ref.bankAccountId));
  if (!acc) throw new HttpError(404, 'Bank account not found');
  await audit(req, 'refund.reveal_bank', 'refund', ref.id, { bankAccountId: acc.id });
  res.json(serializeBankAccount(acc, { reveal: true }));
}));

adminLifecycleRouter.post('/refunds/:id/mark-paid', requirePermission('refunds', 'edit'), validate(z.object({
  payoutReference: z.string().min(3).max(100),
})), asyncH(async (req, res) => {
  const [ref] = await db.select().from(refunds).where(eq(refunds.id, Number(req.params.id)));
  if (!ref) throw new HttpError(404, 'Refund not found');
  if (ref.status === 'PROCESSED') return res.json(ref);

  await db.transaction(async (tx) => {
    await tx.update(refunds).set({
      status: 'PROCESSED',
      payoutReference: req.body.payoutReference,
      processedBy: req.user.id,
      processedAt: new Date(),
    }).where(eq(refunds.id, ref.id));
    await updateOrderRefundAndPaymentStatus(ref.orderId, tx);
  });

  await audit(req, 'refund.mark_paid', 'refund', ref.id, { payoutReference: req.body.payoutReference });
  const [updated] = await db.select().from(refunds).where(eq(refunds.id, ref.id));
  res.json(updated);
}));

adminLifecycleRouter.post('/refunds/:id/mark-failed', requirePermission('refunds', 'edit'), validate(z.object({
  failureReason: z.string().min(3).max(300),
})), asyncH(async (req, res) => {
  const [ref] = await db.select().from(refunds).where(eq(refunds.id, Number(req.params.id)));
  if (!ref) throw new HttpError(404, 'Refund not found');

  await db.update(refunds).set({
    status: 'FAILED',
    failureReason: req.body.failureReason,
  }).where(eq(refunds.id, ref.id));
  await updateOrderRefundAndPaymentStatus(ref.orderId);
  await audit(req, 'refund.mark_failed', 'refund', ref.id, { failureReason: req.body.failureReason });
  res.json({ ok: true });
}));

adminLifecycleRouter.post('/refunds/:id/retry', requirePermission('refunds', 'edit'), asyncH(async (req, res) => {
  const [ref] = await db.select().from(refunds).where(eq(refunds.id, Number(req.params.id)));
  if (!ref) throw new HttpError(404, 'Refund not found');
  if (ref.status === 'PROCESSED') return res.json(ref);
  const [ord] = await db.select().from(orders).where(eq(orders.id, ref.orderId));
  if (!ord) throw new HttpError(404, 'Order not found');

  const retried = await processRefund({
    order: ord,
    subOrderId: ref.subOrderId,
    orderItemId: ref.orderItemId,
    returnId: ref.returnId,
    destination: coerceStoredDestination(ord, ref.destination),
    bankAccountId: ref.bankAccountId,
    amountPaise: ref.amountPaise,
    breakdown: ref.breakdown,
    reason: ref.reason || 'Admin retry',
    idempotencyKey: ref.idempotencyKey,
    actorUserId: req.user.id,
  });
  await audit(req, 'refund.retry', 'refund', ref.id, { status: retried.status });
  res.json(retried);
}));

adminLifecycleRouter.post('/refunds/:id/switch-to-wallet', requirePermission('refunds', 'edit'), asyncH(async (req, res) => {
  const [ref] = await db.select().from(refunds).where(eq(refunds.id, Number(req.params.id)));
  if (!ref) throw new HttpError(404, 'Refund not found');
  if (ref.status === 'PROCESSED') throw new HttpError(409, 'Refund already processed', 'ALREADY_PROCESSED');
  const [ord] = await db.select().from(orders).where(eq(orders.id, ref.orderId));
  if (!ord) throw new HttpError(404, 'Order not found');

  const switched = await processRefund({
    order: ord,
    subOrderId: ref.subOrderId,
    orderItemId: ref.orderItemId,
    returnId: ref.returnId,
    destination: 'WALLET',
    amountPaise: ref.amountPaise,
    breakdown: ref.breakdown,
    reason: `${ref.reason || 'Refund'} (switched to Wallet)`,
    idempotencyKey: ref.idempotencyKey,
    actorUserId: req.user.id,
  });
  await audit(req, 'refund.switch_to_wallet', 'refund', ref.id);
  res.json(switched);
}));

// ---- Returns Queue ----
adminLifecycleRouter.get('/returns', requirePermission('returns', 'view'), asyncH(async (req, res) => {
  const status = req.query.status;
  const rows = await db
    .select({
      r: returns,
      orderNo: orders.orderNo,
      paymentMethod: orders.paymentMethod,
      customerName: users.name,
      itemTitle: orderItems.title,
    })
    .from(returns)
    .innerJoin(orders, eq(returns.orderId, orders.id))
    .innerJoin(users, eq(orders.customerUserId, users.id))
    .innerJoin(orderItems, eq(returns.orderItemId, orderItems.id))
    .where(status ? eq(returns.status, String(status)) : undefined)
    .orderBy(desc(returns.id))
    .limit(200);

  res.json(rows.map((row) => ({
    ...row.r,
    orderNo: row.orderNo,
    customerName: row.customerName,
    itemTitle: row.itemTitle,
  })));
}));

adminLifecycleRouter.get('/returns/:id', requirePermission('returns', 'view'), asyncH(async (req, res) => {
  const [ret] = await db.select().from(returns).where(eq(returns.id, Number(req.params.id)));
  if (!ret) throw new HttpError(404, 'Return not found');
  const [ord] = await db.select().from(orders).where(eq(orders.id, ret.orderId));
  const [item] = await db.select().from(orderItems).where(eq(orderItems.id, ret.orderItemId));
  const [ref] = await db.select().from(refunds).where(eq(refunds.returnId, ret.id));
  res.json({ ...ret, orderNo: ord?.orderNo || null, item, refund: ref || null });
}));

// Return lifecycle (Flipkart-style). The refund is NEVER created before the item is picked up:
//   REQUESTED -> APPROVED -> PICKUP_SCHEDULED -> PICKED_UP (refund starts here, return becomes REFUNDED) -> RECEIVED (warehouse QC / restock)
const RETURN_FROM = {
  APPROVED: ['REQUESTED'],
  REJECTED: ['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED'],
  PICKUP_SCHEDULED: ['APPROVED'],
  PICKED_UP: ['APPROVED', 'PICKUP_SCHEDULED'],
  RECEIVED: ['REFUNDED'],
};
const rupeesText = (paise) => `₹${((paise || 0) / 100).toFixed(2)}`;

async function mailReturnUpdate(ret, subject, html) {
  const [ord] = await db.select({ customerUserId: orders.customerUserId, orderNo: orders.orderNo }).from(orders).where(eq(orders.id, ret.orderId));
  if (!ord) return;
  const [u] = await db.select().from(users).where(eq(users.id, ord.customerUserId));
  if (!u) return;
  await sendMail({ to: u.email, subject: `${subject} — ${ord.orderNo}`, template: 'return_update', html: `<p>Hi ${u.name},</p>${html}` });
}

adminLifecycleRouter.post('/returns/:id/decision', requirePermission('returns', 'edit'), validate(z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'RECEIVED']),
  note: z.string().max(500).optional(),
  pickupAwb: z.string().max(80).optional(),
  qcStatus: z.enum(['PENDING', 'PASSED', 'FAILED']).optional(),
  qcNote: z.string().max(500).optional(),
  resellable: z.boolean().default(true),
  refundDestination: z.enum(['WALLET', 'SOURCE']).optional(), // admin override (SOURCE = original payment method, online orders only)
})), asyncH(async (req, res) => {
  const retId = Number(req.params.id);
  const [ret] = await db.select().from(returns).where(eq(returns.id, retId));
  if (!ret) throw new HttpError(404, 'Return not found');
  const target = req.body.status;

  if (!RETURN_FROM[target].includes(ret.status)) {
    if (target === 'RECEIVED' || target === 'PICKED_UP') {
      throw new HttpError(409, 'The refund starts only after the item is picked up. Approve the return and schedule / mark the pickup first.', 'PICKUP_REQUIRED');
    }
    throw new HttpError(409, `Cannot move a return from ${ret.status} to ${target}`, 'INVALID_RETURN_TRANSITION');
  }

  const [ord] = await db.select().from(orders).where(eq(orders.id, ret.orderId));
  if (req.body.refundDestination) {
    const chosen = assertRefundDestinationAllowed(ord, req.body.refundDestination); // 400 before anything changes
    await db.update(returns).set({ refundDestination: chosen }).where(eq(returns.id, retId));
    ret.refundDestination = chosen;
  }

  const history = (status, note) => db.insert(orderStatusHistory).values({
    orderId: ret.orderId, subOrderId: ret.subOrderId, status: `RETURN_${status}`, note: note || `Return ${status.toLowerCase().replace('_', ' ')}`, actorUserId: req.user.id,
  });
  let refund = null;

  if (target === 'APPROVED') {
    await db.update(returns).set({ status: 'APPROVED', decisionNote: req.body.note ?? ret.decisionNote, decidedBy: req.user.id }).where(eq(returns.id, retId));
    await history('APPROVED', req.body.note);
    await mailReturnUpdate(ret, 'Return approved', '<p>Your return request has been <strong>approved</strong>. We will schedule a pickup from your delivery address. Please keep the item packed with its original tags and accessories.</p><p><strong>Your refund will be initiated after the item is picked up.</strong></p>');
  } else if (target === 'REJECTED') {
    const note = req.body.note || 'Return request was not approved';
    await db.update(returns).set({ status: 'REJECTED', decisionNote: note, decidedBy: req.user.id }).where(eq(returns.id, retId));
    await db.update(subOrders).set({ status: 'DELIVERED' }).where(eq(subOrders.id, ret.subOrderId));
    await history('REJECTED', note);
    await mailReturnUpdate(ret, 'Return request update', `<p>We could not approve your return request. Reason: ${note}.</p>`);
  } else if (target === 'PICKUP_SCHEDULED') {
    const awb = req.body.pickupAwb || ret.pickupAwb || `AWB${Date.now()}`;
    await db.update(returns).set({ status: 'PICKUP_SCHEDULED', pickupAwb: awb, pickupAt: new Date(), decidedBy: req.user.id, ...(req.body.note ? { decisionNote: req.body.note } : {}) }).where(eq(returns.id, retId));
    await history('PICKUP_SCHEDULED', req.body.note || `Pickup scheduled (${awb})`);
    await mailReturnUpdate(ret, 'Pickup scheduled', `<p>Your return pickup is <strong>scheduled</strong> (reference ${awb}). Please keep the item packed and ready.</p><p><strong>Your refund will be initiated once the item is picked up.</strong></p>`);
  } else if (target === 'PICKED_UP') {
    const [item] = await db.select().from(orderItems).where(eq(orderItems.id, ret.orderItemId));
    const [sub] = await db.select().from(subOrders).where(eq(subOrders.id, ret.subOrderId));
    const s = await getSettings();
    const deduction = ['CHANGED_MIND', 'SIZE_FIT_ISSUE'].includes(ret.reasonCode) ? (s.returnShippingDeductionPaise || 0) : 0;
    const itemSlice = item ? [{
      ...item,
      lineTotalPaise: item.unitPricePaise * ret.quantity,
      discountSharePaise: item.quantity > 0 ? Math.round(((item.discountSharePaise || 0) * ret.quantity) / item.quantity) : 0,
    }] : [];
    const breakdown = calculateRefundBreakdown(ord, { items: itemSlice, wholeOrder: false, settings: s, isLastActiveSubOrder: false, returnShippingDeductionPaise: deduction });

    // Refund first: if it throws, the return is left untouched and the admin can simply click again.
    if (breakdown.refundablePaise > 0) {
      const dest = coerceStoredDestination(ord, ret.refundDestination);
      refund = await processRefund({
        order: ord, subOrderId: ret.subOrderId, orderItemId: ret.orderItemId, returnId: ret.id,
        destination: dest === 'COINS' ? 'WALLET' : dest, bankAccountId: ret.bankAccountId,
        amountPaise: breakdown.refundablePaise, breakdown, reason: `Return #${ret.id} item picked up`,
        idempotencyKey: `return-${ret.id}`, actorUserId: req.user.id,
      });
    }

    await db.transaction(async (tx) => {
      await tx.update(returns).set({ status: 'REFUNDED', pickupAt: ret.pickupAt || new Date(), decidedBy: req.user.id, ...(req.body.note ? { decisionNote: req.body.note } : {}) }).where(eq(returns.id, retId));
      await tx.update(subOrders).set({ status: 'RETURNED' }).where(eq(subOrders.id, ret.subOrderId));
      if (item) await tx.update(orderItems).set({ refundedQty: (item.refundedQty || 0) + ret.quantity }).where(eq(orderItems.id, item.id));
      if (sub) {
        await tx.insert(vendorLedger).values({
          vendorId: sub.vendorId, subOrderId: sub.id, type: 'REFUND_CLAWBACK', amountPaise: -(sub.vendorPayoutPaise || 0),
          refKey: `clawback-ret-${ret.id}`, note: `Return #${ret.id} refunded`,
        }).onDuplicateKeyUpdate({ set: { note: `Return #${ret.id} refunded` } });
      }
      await tx.insert(orderStatusHistory).values({ orderId: ret.orderId, subOrderId: ret.subOrderId, status: 'RETURN_PICKED_UP', note: req.body.note || 'Item picked up', actorUserId: req.user.id });
    });

    const where = refund?.destination === 'SOURCE' ? 'your original payment method (it can take 5–7 working days to reflect)' : 'your MAFTH Wallet';
    await mailReturnUpdate(ret, 'Item picked up — refund initiated', refund
      ? `<p>We have <strong>picked up</strong> your item. Your refund of <strong>${rupeesText(refund.amountPaise)}</strong> has been <strong>initiated</strong> to ${where}.</p>`
      : '<p>We have <strong>picked up</strong> your item. No refundable amount applies to this return.</p>');
  } else if (target === 'RECEIVED') {
    if (ret.receivedAt) throw new HttpError(409, 'This return was already marked received', 'ALREADY_RECEIVED');
    const qcStatus = req.body.qcStatus || 'PASSED';
    const [item] = await db.select().from(orderItems).where(eq(orderItems.id, ret.orderItemId));
    if (qcStatus === 'PASSED' && req.body.resellable && item) {
      await db.update(products).set({ stock: sql`${products.stock} + ${ret.quantity}` }).where(eq(products.id, item.productId));
    }
    await db.update(returns).set({ receivedAt: new Date(), qcStatus, qcNote: req.body.qcNote ?? null, resellable: req.body.resellable, decidedBy: req.user.id }).where(eq(returns.id, retId));
    await history('RECEIVED', req.body.qcNote || `Item received at warehouse (QC ${qcStatus.toLowerCase()})`);
  }

  await audit(req, 'return.decision', 'return', retId, { status: target, refundId: refund?.id || null });
  res.json({ ok: true, status: target, refund });
}));

// ---- Admin Order Cancel ----
adminLifecycleRouter.post('/orders/:id/cancel', requirePermission('orders', 'edit'), validate(z.object({
  subOrderIds: z.array(z.number().int().positive()).optional(),
  reasonCode: z.string().min(2).max(50).default('OTHER'),
  reasonText: z.string().min(3).max(300),
  refundDestination: z.enum(['SOURCE', 'WALLET', 'BANK']).default('WALLET'),
  bankAccountId: z.number().int().positive().optional(),
})), asyncH(async (req, res) => {
  const result = await cancelOrder({
    orderId: Number(req.params.id),
    subOrderIds: req.body.subOrderIds || null,
    actor: 'ADMIN',
    actorUserId: req.user.id,
    reasonCode: req.body.reasonCode,
    reasonText: req.body.reasonText,
    refundDestination: req.body.refundDestination,
    bankAccountId: req.body.bankAccountId || null,
  });
  await audit(req, 'admin.order_cancel', 'order', req.params.id, { reasonCode: req.body.reasonCode });
  res.json(result);
}));

// ---- Cancellation Stats ----
adminLifecycleRouter.get('/cancellations/stats', requirePermission('orders', 'view'), asyncH(async (_req, res) => {
  const byReason = await db
    .select({ reasonCode: orders.cancelReasonCode, count: sql`COUNT(*)`.as('count') })
    .from(orders)
    .where(eq(orders.status, 'CANCELLED'))
    .groupBy(orders.cancelReasonCode);

  const byActor = await db
    .select({ cancelledBy: orders.cancelledBy, count: sql`COUNT(*)`.as('count') })
    .from(orders)
    .where(eq(orders.status, 'CANCELLED'))
    .groupBy(orders.cancelledBy);

  res.json({ byReason, byActor });
}));
