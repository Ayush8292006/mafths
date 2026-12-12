import { Router } from 'express';
import { and, eq, desc, sql } from 'drizzle-orm';
import {
  db,
  orders,
  subOrders,
  orderItems,
  orderStatusHistory,
  vendors,
  products,
  carts,
  cartItems,
  customers,
  coinLedger,
  users,
  returns,
  refunds,
} from '../db/index.js';
import { asyncH, HttpError, validate, z, attachIdParamGuard } from '../util.js';
import { requireAuth, requireRole } from '../middleware.js';
import { getSettings } from '../lib/settings.js';
import { audit } from '../lib/audit.js';
import { calculateRefundBreakdown } from '../lib/refunds.js';
import { cancelOrder } from '../lib/cancellations.js';
import { assertRefundDestinationAllowed } from '../lib/refundPolicy.js';
import { computeCartPricing } from './checkout.js';
import { sendMail } from '../lib/mail.js';

export const ordersRouter = Router();
ordersRouter.use(requireAuth);
attachIdParamGuard(ordersRouter, 'id');

async function hydrate(order) {
  const [subs, items, history, retRows, refRows] = await Promise.all([
    db.select().from(subOrders).where(eq(subOrders.orderId, order.id)),
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, order.id)),
    db.select().from(returns).where(eq(returns.orderId, order.id)),
    db.select().from(refunds).where(eq(refunds.orderId, order.id)),
  ]);
  return {
    ...order,
    subOrders: subs.map((s) => ({ ...s, items: items.filter((i) => i.subOrderId === s.id) })),
    items,
    history,
    returns: retRows,
    refunds: refRows,
  };
}

// Customers: only their own. Admin/Super admin: any. Vendors: no direct access (use /api/vendor/orders -> own sub-orders only).
ordersRouter.get('/', asyncH(async (req, res) => {
  if (req.user.role !== 'CUSTOMER') throw new HttpError(403, 'Forbidden', 'FORBIDDEN');
  const rows = await db.select().from(orders).where(eq(orders.customerUserId, req.user.id)).orderBy(desc(orders.id));
  res.json(await Promise.all(rows.map(hydrate)));
}));

ordersRouter.get('/:id', asyncH(async (req, res) => {
  const [o] = await db.select().from(orders).where(eq(orders.id, Number(req.params.id)));
  if (!o) throw new HttpError(404, 'Order not found');
  const mine = req.user.role === 'CUSTOMER' && o.customerUserId === req.user.id;
  if (!mine && !['ADMIN', 'SUPER_ADMIN'].includes(req.user.role)) throw new HttpError(404, 'Order not found');
  res.json(await hydrate(o));
}));

const createOrderSchema = z.object({
  address: z.object({
    name: z.string().min(2).max(100),
    phone: z.string().min(6).max(20),
    addressLine: z.string().min(4).max(300),
    city: z.string().min(2).max(80),
    state: z.string().min(2).max(80),
    pincode: z.string().min(4).max(12),
  }),
  paymentMethod: z.enum(['COD']).default('COD'),
  coinsToRedeem: z.number().int().min(0).default(0),
});

ordersRouter.post('/', requireRole('CUSTOMER'), validate(createOrderSchema), asyncH(async (req, res) => {
  const p = await computeCartPricing(req.user.id, req.body.coinsToRedeem, false);
  if (!p.settings.codEnabled) throw new HttpError(400, 'Cash on Delivery is currently disabled', 'COD_DISABLED');

  const orderNo = `MAF-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
  const totalDiscount = p.discountPaise + p.coinDiscountPaise;

  const createdOrder = await db.transaction(async (tx) => {
    for (const { i, p: prod } of p.rows) {
      const [upd] = await tx
        .update(products)
        .set({ stock: sql`${products.stock} - ${i.quantity}` })
        .where(and(eq(products.id, prod.id), sql`${products.stock} - ${products.reservedStock} >= ${i.quantity}`));
      if (!upd.affectedRows) {
        throw new HttpError(409, `Insufficient stock for ${prod.title}`, 'OUT_OF_STOCK');
      }
    }

    if (p.coinsRedeemed > 0) {
      const nextBal = (p.cust?.coinBalance || 0) - p.coinsRedeemed;
      await tx.update(customers).set({ coinBalance: nextBal }).where(eq(customers.userId, req.user.id));
      await tx.insert(coinLedger).values({
        userId: req.user.id,
        type: 'REDEEM',
        amount: -p.coinsRedeemed,
        balanceAfter: nextBal,
        reason: `Redeemed on order ${orderNo}`,
        refKey: `redeem-${orderNo}`,
      });
    }

    const [ordRes] = await tx.insert(orders).values({
      orderNo,
      customerUserId: req.user.id,
      address: req.body.address,
      subtotalPaise: p.subtotalPaise,
      discountPaise: p.discountPaise,
      shippingPaise: p.shippingPaise,
      platformFeePaise: p.platformFeePaise,
      offerFeePaise: p.offerFeePaise,
      gstPaise: p.gstPaise,
      coinsRedeemed: p.coinsRedeemed,
      totalPaidPaise: p.totalPaidPaise,
      paymentMethod: 'COD',
      paymentStatus: 'COD_PENDING',
      status: 'PLACED',
      coinsEarned: p.coinsEarned,
      coinsEarnedCredited: false,
    });
    const orderId = ordRes.insertId;

    const byVendor = new Map();
    for (const row of p.rows) {
      const list = byVendor.get(row.v.id) || [];
      list.push(row);
      byVendor.set(row.v.id, list);
    }

    let idx = 1;
    let allocatedDiscount = 0;
    let itemCounter = 0;
    const totalItemsCount = p.rows.length;

    for (const [vendorId, vRows] of byVendor.entries()) {
      const vendor = vRows[0].v;
      const itemsTotalPaise = vRows.reduce((sum, { i, p: prod }) => sum + prod.pricePaise * i.quantity, 0);
      const commissionPaise = Math.round((itemsTotalPaise * (vendor.commissionBps || 1000)) / 10000);
      const vendorPayoutPaise = itemsTotalPaise - commissionPaise;
      const [subRes] = await tx.insert(subOrders).values({
        orderId,
        vendorId,
        subNo: `${orderNo}-V${idx++}`,
        status: 'PLACED',
        itemsTotalPaise,
        shippingPaise: 0,
        commissionPaise,
        vendorPayoutPaise,
      });
      const subOrderId = subRes.insertId;

      for (const { i, p: prod } of vRows) {
        itemCounter++;
        const lineTotal = prod.pricePaise * i.quantity;
        const share = itemCounter === totalItemsCount
          ? Math.max(0, totalDiscount - allocatedDiscount)
          : (p.subtotalPaise > 0 ? Math.round((totalDiscount * lineTotal) / p.subtotalPaise) : 0);
        allocatedDiscount += share;

        await tx.insert(orderItems).values({
          orderId,
          subOrderId,
          productId: prod.id,
          vendorId,
          title: prod.title,
          image: prod.images?.[0] || null,
          size: i.size,
          color: i.color,
          unitPricePaise: prod.pricePaise,
          quantity: i.quantity,
          lineTotalPaise: lineTotal,
          discountSharePaise: share,
        });
      }

      await tx.insert(orderStatusHistory).values({
        orderId,
        subOrderId,
        status: 'PLACED',
        note: 'Order placed (COD)',
        actorUserId: req.user.id,
      });
    }

    await tx.delete(cartItems).where(eq(cartItems.cartId, p.cart.id));
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId));
    return o;
  });

  await audit(req, 'order.create', 'order', createdOrder.id, { orderNo, totalPaidPaise: p.totalPaidPaise });
  res.status(201).json(await hydrate(createdOrder));
}));

ordersRouter.get('/:id/refund-preview', requireRole('CUSTOMER'), asyncH(async (req, res) => {
  const orderId = Number(req.params.id);
  const [o] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.customerUserId, req.user.id)));
  if (!o) throw new HttpError(404, 'Order not found');
  const s = await getSettings();
  const subOrderId = req.query.subOrderId ? Number(req.query.subOrderId) : null;
  if (subOrderId) {
    const subs = await db.select().from(subOrders).where(eq(subOrders.orderId, orderId));
    const activeSubs = subs.filter((sub) => sub.status !== 'CANCELLED');
    const items = await db.select().from(orderItems).where(and(eq(orderItems.orderId, orderId), eq(orderItems.subOrderId, subOrderId)));
    const isLastActiveSubOrder = activeSubs.length <= 1;
    return res.json(calculateRefundBreakdown(o, { items, wholeOrder: false, settings: s, isLastActiveSubOrder }));
  }
  res.json(calculateRefundBreakdown(o, { wholeOrder: true, settings: s }));
}));

const cancelSchema = z.object({
  subOrderIds: z.array(z.number().int().positive()).optional(),
  reasonCode: z.string().min(2).max(50).default('CHANGE_OF_MIND'),
  reasonText: z.string().max(300).optional(),
  reason: z.string().max(300).optional(),
  refundDestination: z.enum(['SOURCE', 'WALLET', 'BANK', 'COINS']).optional(),
  refundTo: z.enum(['source', 'wallet', 'bank', 'coins']).optional(),
  bankAccountId: z.number().int().positive().optional(),
});

ordersRouter.post('/:id/cancel', requireRole('CUSTOMER'), validate(cancelSchema), asyncH(async (req, res) => {
  const orderId = Number(req.params.id);
  const [o] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.customerUserId, req.user.id)));
  if (!o) throw new HttpError(404, 'Order not found');

  const rawDest = req.body.refundDestination || (req.body.refundTo ? req.body.refundTo.toUpperCase() : 'WALLET');
  const destination = rawDest === 'COINS' ? 'WALLET' : rawDest;
  if (o.paymentMethod === 'COD' && destination === 'SOURCE') {
    throw new HttpError(400, 'COD orders can only be refunded as MAFTH Coins / Wallet', 'COD_COINS_ONLY');
  }
  assertRefundDestinationAllowed(o, destination);
  const reasonText = req.body.reasonText || req.body.reason || '';
  if (req.body.reasonCode === 'OTHER' && reasonText.trim().length < 3) {
    throw new HttpError(400, 'Please provide a reason note', 'NOTE_REQUIRED');
  }

  const result = await cancelOrder({
    orderId,
    subOrderIds: req.body.subOrderIds || null,
    actor: 'CUSTOMER',
    actorUserId: req.user.id,
    reasonCode: req.body.reasonCode,
    reasonText,
    refundDestination: destination,
    bankAccountId: req.body.bankAccountId || null,
  });

  await audit(req, 'order.cancel', 'order', orderId, { reasonCode: req.body.reasonCode, destination, refundId: result.refund?.id || null });
  res.json(result);
}));

const PHOTO_REQUIRED_REASONS = new Set(['DEFECTIVE', 'WRONG_ITEM', 'DAMAGED_IN_TRANSIT', 'NOT_AS_DESCRIBED']);

ordersRouter.post('/:id/returns', requireRole('CUSTOMER'), validate(z.object({
  orderItemId: z.number().int().positive(),
  quantity: z.number().int().min(1).default(1),
  reasonCode: z.string().min(2).max(50).default('OTHER'),
  reasonText: z.string().max(500).optional(),
  reason: z.string().max(500).optional(),
  refundDestination: z.enum(['SOURCE', 'WALLET', 'BANK', 'COINS']).default('WALLET'),
  bankAccountId: z.number().int().positive().optional(),
  images: z.array(z.string()).max(4).optional(),
})), asyncH(async (req, res) => {
  const orderId = Number(req.params.id);
  const [o] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.customerUserId, req.user.id)));
  if (!o) throw new HttpError(404, 'Order not found');

  const dest = req.body.refundDestination === 'COINS' ? 'WALLET' : req.body.refundDestination;
  if (o.paymentMethod === 'COD' && dest === 'SOURCE') {
    throw new HttpError(400, 'COD orders cannot be refunded to original source', 'COD_SOURCE_NOT_ALLOWED');
  }
  assertRefundDestinationAllowed(o, dest);
  if (dest === 'BANK' && !req.body.bankAccountId) {
    throw new HttpError(400, 'Bank account is required for bank transfer refund', 'BANK_ACCOUNT_REQUIRED');
  }

  const [item] = await db.select().from(orderItems).where(and(eq(orderItems.id, req.body.orderItemId), eq(orderItems.orderId, orderId)));
  if (!item) throw new HttpError(404, 'Order item not found');

  const [sub] = await db.select().from(subOrders).where(eq(subOrders.id, item.subOrderId));
  if (!sub || sub.status === 'CANCELLED') {
    throw new HttpError(409, 'Item was cancelled and cannot be returned', 'ITEM_CANCELLED');
  }
  if (sub.status !== 'DELIVERED') {
    throw new HttpError(409, 'Returns are only allowed after delivery', 'NOT_DELIVERED');
  }

  const s = await getSettings();
  const windowDays = s.returnWindowDays ?? 7;
  if (sub.deliveredAt) {
    const deadline = new Date(sub.deliveredAt).getTime() + windowDays * 24 * 60 * 60 * 1000;
    if (Date.now() > deadline) {
      throw new HttpError(409, `Return window of ${windowDays} days has expired`, 'RETURN_WINDOW_EXPIRED');
    }
  }

  const existingReturns = await db.select().from(returns).where(eq(returns.orderItemId, item.id));
  const openReturns = existingReturns.filter((r) => ['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'RECEIVED'].includes(r.status));
  if (openReturns.length > 0) {
    throw new HttpError(409, 'An open return already exists for this item', 'DUPLICATE_RETURN');
  }
  const availableQty = item.quantity - (item.refundedQty || 0);
  if (req.body.quantity > availableQty) {
    throw new HttpError(400, `Only ${availableQty} unit(s) eligible for return`, 'QTY_EXCEEDED');
  }

  if (PHOTO_REQUIRED_REASONS.has(req.body.reasonCode) && (!req.body.images || req.body.images.length === 0)) {
    throw new HttpError(400, 'At least 1 photo is required for this return reason', 'PHOTO_REQUIRED');
  }

  const reasonText = req.body.reasonText || req.body.reason || req.body.reasonCode;

  const ret = await db.transaction(async (tx) => {
    const [retRes] = await tx.insert(returns).values({
      orderId,
      subOrderId: item.subOrderId,
      orderItemId: item.id,
      quantity: req.body.quantity,
      reasonCode: req.body.reasonCode,
      reasonText,
      reason: reasonText,
      images: req.body.images || [],
      status: 'REQUESTED',
      refundDestination: dest,
      bankAccountId: dest === 'BANK' ? req.body.bankAccountId : null,
    });

    await tx.update(subOrders).set({ status: 'RETURN_REQUESTED' }).where(eq(subOrders.id, item.subOrderId));
    await tx.insert(orderStatusHistory).values({
      orderId,
      subOrderId: item.subOrderId,
      status: 'RETURN_REQUESTED',
      note: reasonText,
      actorUserId: req.user.id,
    });

    const [created] = await tx.select().from(returns).where(eq(returns.id, retRes.insertId));
    return created;
  });

  res.status(201).json(ret);
}));
