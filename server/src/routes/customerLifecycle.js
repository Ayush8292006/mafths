import { Router } from 'express';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import {
  db,
  cancelReasons,
  returnReasons,
  returns,
  refunds,
  orders,
  subOrders,
  orderItems,
  orderStatusHistory,
  customerBankAccounts,
} from '../db/index.js';
import { asyncH, HttpError, validate, z, attachIdParamGuard } from '../util.js';
import { requireAuth, requireRole } from '../middleware.js';
import { getWalletSummary } from '../lib/wallet.js';
import { encryptSecret, serializeBankAccount, validateBankPayload } from '../lib/bankAccounts.js';
import { WD_MIN_PAISE, cancelWithdrawalByUser, getWithdrawable, listUserWithdrawals, publicWithdrawal, requestWithdrawal } from '../lib/withdrawals.js';
import { audit } from '../lib/audit.js';
import { buildReturnTimeline } from '../lib/returnTimeline.js';

export const customerLifecycleRouter = Router();
attachIdParamGuard(customerLifecycleRouter, 'id');

// Public / authenticated reason lists
customerLifecycleRouter.get('/cancel-reasons', asyncH(async (_req, res) => {
  const rows = await db.select().from(cancelReasons).where(eq(cancelReasons.enabled, true)).orderBy(cancelReasons.sort);
  res.json(rows);
}));

customerLifecycleRouter.get('/return-reasons', asyncH(async (_req, res) => {
  const rows = await db.select().from(returnReasons).where(eq(returnReasons.enabled, true)).orderBy(returnReasons.sort);
  res.json(rows);
}));

// Customer wallet
customerLifecycleRouter.get('/wallet', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const summary = await getWalletSummary(req.user.id, { page: req.query.page, limit: req.query.limit });
  res.json(summary);
}));

// Customer refunds
customerLifecycleRouter.get('/refunds', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const myOrders = await db.select({ id: orders.id, orderNo: orders.orderNo }).from(orders).where(eq(orders.customerUserId, req.user.id));
  if (!myOrders.length) return res.json([]);
  const orderMap = new Map(myOrders.map((o) => [o.id, o.orderNo]));
  const rows = await db
    .select()
    .from(refunds)
    .where(inArray(refunds.orderId, myOrders.map((o) => o.id)))
    .orderBy(desc(refunds.id));
  res.json(rows.map((r) => ({ ...r, orderNo: orderMap.get(r.orderId) || null })));
}));

// Customer returns (with Flipkart-style tracking timeline)
async function withTimelines(rows, orderRows) {
  if (!rows.length) return [];
  const orderMap = new Map(orderRows.map((o) => [o.id, o]));
  const refundRows = await db.select().from(refunds).where(inArray(refunds.returnId, rows.map((r) => r.id)));
  const refundByReturn = new Map(refundRows.map((r) => [r.returnId, r]));
  const itemRows = await db.select({ id: orderItems.id, title: orderItems.title, image: orderItems.image }).from(orderItems).where(inArray(orderItems.id, rows.map((r) => r.orderItemId)));
  const itemMap = new Map(itemRows.map((i) => [i.id, i]));
  const history = await db.select().from(orderStatusHistory).where(inArray(orderStatusHistory.orderId, [...new Set(rows.map((r) => r.orderId))]));
  return rows.map((r) => {
    const ord = orderMap.get(r.orderId);
    const refund = refundByReturn.get(r.id) || null;
    const item = itemMap.get(r.orderItemId) || null;
    const hist = history.filter((h) => h.orderId === r.orderId && h.subOrderId === r.subOrderId && String(h.status).startsWith('RETURN_'));
    return {
      ...r,
      orderNo: ord?.orderNo || null,
      paymentMethod: ord?.paymentMethod || null,
      item: item ? { title: item.title, image: item.image } : null,
      refund: refund ? { id: refund.id, amountPaise: refund.amountPaise, destination: refund.destination, status: refund.status, createdAt: refund.createdAt, processedAt: refund.processedAt } : null,
      tracking: buildReturnTimeline({ ret: r, order: ord, refund, history: hist, itemTitle: item?.title || 'your item' }),
    };
  });
}

customerLifecycleRouter.get('/returns', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const myOrders = await db.select().from(orders).where(eq(orders.customerUserId, req.user.id));
  if (!myOrders.length) return res.json([]);
  const rows = await db
    .select()
    .from(returns)
    .where(inArray(returns.orderId, myOrders.map((o) => o.id)))
    .orderBy(desc(returns.id));
  res.json(await withTimelines(rows, myOrders));
}));

customerLifecycleRouter.get('/returns/:id', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const [ret] = await db.select().from(returns).where(eq(returns.id, Number(req.params.id)));
  if (!ret) throw new HttpError(404, 'Return not found');
  const [ord] = await db.select().from(orders).where(and(eq(orders.id, ret.orderId), eq(orders.customerUserId, req.user.id)));
  if (!ord) throw new HttpError(404, 'Return not found');
  const [full] = await withTimelines([ret], [ord]);
  res.json(full);
}));

customerLifecycleRouter.post('/returns/:id/cancel', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const [ret] = await db.select().from(returns).where(eq(returns.id, Number(req.params.id)));
  if (!ret) throw new HttpError(404, 'Return not found');
  const [ord] = await db.select().from(orders).where(and(eq(orders.id, ret.orderId), eq(orders.customerUserId, req.user.id)));
  if (!ord) throw new HttpError(404, 'Return not found');
  if (!['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED'].includes(ret.status)) {
    throw new HttpError(409, 'Return cannot be cancelled after pickup', 'CANNOT_CANCEL_RETURN');
  }

  await db.transaction(async (tx) => {
    await tx.update(returns).set({ status: 'CANCELLED' }).where(eq(returns.id, ret.id));
    await tx.update(subOrders).set({ status: 'DELIVERED' }).where(eq(subOrders.id, ret.subOrderId));
    await tx.insert(orderStatusHistory).values({
      orderId: ret.orderId,
      subOrderId: ret.subOrderId,
      status: 'RETURN_CANCELLED',
      note: 'Return cancelled by customer',
      actorUserId: req.user.id,
    });
  });

  res.json({ ok: true, status: 'CANCELLED' });
}));

// Customer bank accounts
customerLifecycleRouter.get('/profile/bank-accounts', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const rows = await db
    .select()
    .from(customerBankAccounts)
    .where(and(eq(customerBankAccounts.userId, req.user.id), isNull(customerBankAccounts.deletedAt)))
    .orderBy(desc(customerBankAccounts.isDefault), desc(customerBankAccounts.id));
  res.json(rows.map((r) => serializeBankAccount(r, { reveal: false })));
}));

const bankAccountSchema = z.object({
  type: z.enum(['BANK', 'UPI']),
  holderName: z.string().min(2).max(150),
  bankName: z.string().max(120).optional(),
  accountNumber: z.string().optional(),
  confirmAccountNumber: z.string().optional(),
  ifsc: z.string().optional(),
  upiId: z.string().optional(),
  isDefault: z.boolean().optional(),
});

customerLifecycleRouter.post('/profile/bank-accounts', requireAuth, requireRole('CUSTOMER'), validate(bankAccountSchema), asyncH(async (req, res) => {
  const existing = await db
    .select()
    .from(customerBankAccounts)
    .where(and(eq(customerBankAccounts.userId, req.user.id), isNull(customerBankAccounts.deletedAt)));

  if (existing.length >= 3) {
    throw new HttpError(409, 'Maximum 3 saved bank/UPI accounts allowed', 'MAX_BANK_ACCOUNTS');
  }

  const parsed = validateBankPayload(req.body);
  const makeDefault = req.body.isDefault || existing.length === 0;

  const created = await db.transaction(async (tx) => {
    if (makeDefault) {
      await tx.update(customerBankAccounts).set({ isDefault: false }).where(eq(customerBankAccounts.userId, req.user.id));
    }
    const [ins] = await tx.insert(customerBankAccounts).values({
      userId: req.user.id,
      type: parsed.type,
      holderName: parsed.holderName,
      bankName: parsed.bankName,
      accountNumberEnc: parsed.accountNumber ? encryptSecret(parsed.accountNumber) : null,
      accountLast4: parsed.accountLast4,
      ifsc: parsed.ifsc,
      upiIdEnc: parsed.upiId ? encryptSecret(parsed.upiId) : null,
      isDefault: makeDefault,
    });
    const [row] = await tx.select().from(customerBankAccounts).where(eq(customerBankAccounts.id, ins.insertId));
    return row;
  });

  res.status(201).json(serializeBankAccount(created, { reveal: false }));
}));

customerLifecycleRouter.patch('/profile/bank-accounts/:id/default', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const id = Number(req.params.id);
  const [acc] = await db
    .select()
    .from(customerBankAccounts)
    .where(and(eq(customerBankAccounts.id, id), eq(customerBankAccounts.userId, req.user.id), isNull(customerBankAccounts.deletedAt)));
  if (!acc) throw new HttpError(404, 'Bank account not found');

  await db.transaction(async (tx) => {
    await tx.update(customerBankAccounts).set({ isDefault: false }).where(eq(customerBankAccounts.userId, req.user.id));
    await tx.update(customerBankAccounts).set({ isDefault: true }).where(eq(customerBankAccounts.id, id));
  });
  res.json({ ok: true });
}));

customerLifecycleRouter.delete('/profile/bank-accounts/:id', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const id = Number(req.params.id);
  const [acc] = await db
    .select()
    .from(customerBankAccounts)
    .where(and(eq(customerBankAccounts.id, id), eq(customerBankAccounts.userId, req.user.id), isNull(customerBankAccounts.deletedAt)));
  if (!acc) throw new HttpError(404, 'Bank account not found');

  await db.update(customerBankAccounts).set({ deletedAt: new Date(), isDefault: false }).where(eq(customerBankAccounts.id, id));
  res.json({ ok: true });
}));


// ---- Wallet -> bank / UPI withdrawals (COD refunds only; admin transfers after review) ----
customerLifecycleRouter.get('/wallet/withdrawals', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const w = await getWithdrawable(req.user.id);
  res.json({ ...w, minPaise: WD_MIN_PAISE(), requests: await listUserWithdrawals(req.user.id) });
}));

customerLifecycleRouter.post('/wallet/withdrawals', requireAuth, requireRole('CUSTOMER'), validate(z.object({
  bankAccountId: z.number().int().positive(),
  amountPaise: z.number().int().positive(),
  idempotencyKey: z.string().min(8).max(100).optional(),
})), asyncH(async (req, res) => {
  const wd = await requestWithdrawal({
    userId: req.user.id,
    bankAccountId: req.body.bankAccountId,
    amountPaise: req.body.amountPaise,
    idempotencyKey: req.body.idempotencyKey ? `${req.user.id}-${req.body.idempotencyKey}` : undefined,
  });
  await audit(req, 'withdrawal.request', 'withdrawal', wd.id, { amountPaise: wd.amountPaise });
  res.status(201).json(publicWithdrawal(wd));
}));

customerLifecycleRouter.post('/wallet/withdrawals/:id/cancel', requireAuth, requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const wd = await cancelWithdrawalByUser(req.user.id, Number(req.params.id));
  await audit(req, 'withdrawal.cancel', 'withdrawal', wd.id);
  res.json(publicWithdrawal(wd));
}));
