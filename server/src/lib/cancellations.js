import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  db,
  orders,
  subOrders,
  orderItems,
  orderStatusHistory,
  products,
  customers,
  coinLedger,
  users,
  vendorLedger,
} from '../db/index.js';
import { HttpError } from '../util.js';
import { getSettings } from './settings.js';
import { calculateRefundBreakdown, processRefund } from './refunds.js';
import { assertRefundDestinationAllowed } from './refundPolicy.js';
import { sendMail } from './mail.js';

export async function cancelOrder({
  orderId,
  subOrderIds = null,
  actor = 'CUSTOMER', // 'CUSTOMER' | 'ADMIN' | 'VENDOR' | 'SYSTEM'
  actorUserId = null,
  reasonCode = 'OTHER',
  reasonText = '',
  refundDestination = 'WALLET',
  bankAccountId = null,
}) {
  const s = await getSettings();

  // Validate the refund destination BEFORE anything is cancelled (so we never cancel without a valid refund path).
  {
    const [pre] = await db.select({ id: orders.id, paymentMethod: orders.paymentMethod }).from(orders).where(eq(orders.id, orderId));
    if (pre) assertRefundDestinationAllowed(pre, pre.paymentMethod === 'COD' && refundDestination === 'SOURCE' ? 'WALLET' : refundDestination);
  }

  const txResult = await db.transaction(async (tx) => {
    const locked = await tx.execute(sql`SELECT id, status, payment_method, payment_status, subtotal_paise, discount_paise, shipping_paise, platform_fee_paise, offer_fee_paise, gst_paise, coins_redeemed, coins_earned, coins_earned_credited, total_paid_paise, wallet_paid_paise, customer_user_id, order_no FROM orders WHERE id = ${orderId} FOR UPDATE`);
    if (!locked[0]?.[0]) throw new HttpError(404, 'Order not found');

    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId));
    if (o.status === 'CANCELLED') {
      throw new HttpError(409, 'Order is already cancelled', 'ALREADY_CANCELLED');
    }

    const allSubs = await tx.select().from(subOrders).where(eq(subOrders.orderId, orderId));
    const allItems = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));

    // Case 1: PENDING_PAYMENT (no sub-orders yet, stock is only reserved)
    if (o.status === 'PENDING_PAYMENT') {
      await tx.update(orders).set({
        status: 'CANCELLED',
        reservedUntil: null,
        cancelReasonCode: reasonCode,
        cancelReasonText: reasonText || null,
        cancelledBy: actor,
        cancelledAt: new Date(),
      }).where(eq(orders.id, orderId));

      for (const it of allItems) {
        await tx
          .update(products)
          .set({ reservedStock: sql`GREATEST(0, ${products.reservedStock} - ${it.quantity})` })
          .where(eq(products.id, it.productId));
      }

      await tx.insert(orderStatusHistory).values({
        orderId,
        status: 'CANCELLED',
        note: reasonText || `Cancelled by ${actor.toLowerCase()} (unpaid)`,
        actorUserId,
      });

      return {
        order: o,
        wholeOrder: true,
        targetSubs: [],
        breakdown: { refundablePaise: 0, coinsToRestore: 0, coinsToReverse: 0 },
        autoBlocked: false,
        consecutiveCancellations: null,
        shouldRefund: false,
      };
    }

    const targetSubs = subOrderIds?.length
      ? allSubs.filter((sub) => subOrderIds.includes(sub.id))
      : allSubs.filter((sub) => sub.status !== 'CANCELLED');

    if (!targetSubs.length) {
      throw new HttpError(400, 'No cancellable sub-orders found', 'NO_CANCELLABLE_SUBORDERS');
    }

    const nonCancellable = targetSubs.some((sub) =>
      ['SHIPPED', 'DELIVERED', 'RETURN_REQUESTED', 'RETURNED', 'CANCELLED'].includes(sub.status)
    );
    if (nonCancellable) {
      throw new HttpError(409, 'Cannot cancel order after shipment', 'CANNOT_CANCEL_SHIPPED');
    }

    const remainingActiveSubs = allSubs.filter(
      (sub) => sub.status !== 'CANCELLED' && !targetSubs.some((t) => t.id === sub.id)
    );
    const wholeOrder = remainingActiveSubs.length === 0 && targetSubs.length === allSubs.length;
    const isLastActiveSubOrder = remainingActiveSubs.length === 0;

    const targetSubIdSet = new Set(targetSubs.map((sub) => sub.id));
    const targetItems = allItems.filter((it) => targetSubIdSet.has(it.subOrderId));

    // Vendor/Admin fault => platform/offer fees are refundable too
    const isPlatformFault = actor === 'VENDOR';
    const effectiveSettings = isPlatformFault
      ? { ...s, refundPolicy: { ...s.refundPolicy, platformFeeRefundable: true, offerFeeRefundable: true } }
      : s;

    const breakdown = calculateRefundBreakdown(o, {
      items: targetItems,
      wholeOrder,
      settings: effectiveSettings,
      isLastActiveSubOrder,
    });

    const now = new Date();
    for (const sub of targetSubs) {
      await tx.update(subOrders).set({
        status: 'CANCELLED',
        cancelReasonCode: reasonCode,
        cancelReasonText: reasonText || null,
        cancelledBy: actor,
        cancelledAt: now,
      }).where(eq(subOrders.id, sub.id));

      await tx.insert(orderStatusHistory).values({
        orderId,
        subOrderId: sub.id,
        status: 'CANCELLED',
        note: reasonText || `Cancelled by ${actor.toLowerCase()} (${reasonCode})`,
        actorUserId,
      });

      // Record clawback if SALE was already recorded
      const [saleEntry] = await tx
        .select()
        .from(vendorLedger)
        .where(eq(vendorLedger.refKey, `sale-${sub.id}`));
      if (saleEntry) {
        await tx.insert(vendorLedger).values({
          vendorId: sub.vendorId,
          subOrderId: sub.id,
          type: 'REFUND_CLAWBACK',
          amountPaise: -(sub.vendorPayoutPaise || 0),
          refKey: `clawback-cancel-${sub.id}`,
          note: `Order ${sub.subNo} cancelled (${reasonCode})`,
        }).onDuplicateKeyUpdate({ set: { note: `Order ${sub.subNo} cancelled (${reasonCode})` } });
      }
    }

    if (isLastActiveSubOrder) {
      await tx.update(orders).set({
        status: 'CANCELLED',
        cancelReasonCode: reasonCode,
        cancelReasonText: reasonText || null,
        cancelledBy: actor,
        cancelledAt: now,
      }).where(eq(orders.id, orderId));
    }

    // Restore stock
    for (const it of targetItems) {
      await tx
        .update(products)
        .set({ stock: sql`${products.stock} + ${it.quantity}` })
        .where(eq(products.id, it.productId));
    }

    // Restore redeemed coins & reverse earned coins
    const [cust] = await tx.select().from(customers).where(eq(customers.userId, o.customerUserId));
    let bal = cust?.coinBalance || 0;
    if (breakdown.coinsToRestore > 0) {
      bal += breakdown.coinsToRestore;
      await tx.insert(coinLedger).values({
        userId: o.customerUserId,
        type: 'REFUND_CREDIT',
        amount: breakdown.coinsToRestore,
        orderId: o.id,
        balanceAfter: bal,
        reason: `Coins restored for cancelled order ${o.orderNo}`,
        refKey: `refcoin-cancel-${o.id}-${targetSubs.map((x) => x.id).join('_')}`,
      });
    }
    if (breakdown.coinsToReverse > 0) {
      bal = Math.max(0, bal - breakdown.coinsToReverse);
      await tx.insert(coinLedger).values({
        userId: o.customerUserId,
        type: 'REVERSE',
        amount: -breakdown.coinsToReverse,
        orderId: o.id,
        balanceAfter: bal,
        reason: `Earned coins reversed for cancelled order ${o.orderNo}`,
        refKey: `revcoin-cancel-${o.id}-${targetSubs.map((x) => x.id).join('_')}`,
      });
    }

    let autoBlocked = false;
    let nextConsecutive = cust?.consecutiveCancellations || 0;
    if (actor === 'CUSTOMER') {
      nextConsecutive += 1;
      const threshold = s.autoBlockThreshold || 3;
      autoBlocked = Boolean(s.autoBlockEnabled && nextConsecutive >= threshold);
    }

    await tx.update(customers).set({
      coinBalance: bal,
      consecutiveCancellations: nextConsecutive,
      ...(autoBlocked
        ? {
            autoBlocked: true,
            blockedAt: now,
            blockedReason: `Auto-blocked after ${nextConsecutive} consecutive cancellations`,
          }
        : {}),
    }).where(eq(customers.userId, o.customerUserId));

    if (autoBlocked) {
      await tx.update(users).set({ status: 'BLOCKED' }).where(eq(users.id, o.customerUserId));
    }

    const shouldRefund =
      ((o.paymentMethod === 'ONLINE' && o.paymentStatus === 'PAID') || (o.walletPaidPaise || 0) > 0) &&
      breakdown.refundablePaise > 0;

    return {
      order: o,
      wholeOrder,
      targetSubs,
      breakdown,
      autoBlocked,
      consecutiveCancellations: nextConsecutive,
      shouldRefund,
    };
  });

  let refund = null;
  if (txResult.shouldRefund) {
    const dest = txResult.order.paymentMethod === 'COD' ? 'WALLET' : refundDestination;
    const subKey = txResult.wholeOrder ? 'all' : txResult.targetSubs.map((x) => x.id).join('_');
    refund = await processRefund({
      order: txResult.order,
      subOrderId: txResult.targetSubs.length === 1 ? txResult.targetSubs[0].id : null,
      destination: dest,
      bankAccountId,
      amountPaise: txResult.breakdown.refundablePaise,
      breakdown: txResult.breakdown,
      reason: reasonText || `Order cancelled (${reasonCode})`,
      idempotencyKey: `cancel-${txResult.order.id}-${subKey}`,
      actorUserId,
    });
  }

  const [u] = await db.select().from(users).where(eq(users.id, txResult.order.customerUserId));
  if (u) {
    await sendMail({
      to: u.email,
      subject: `Order Cancelled — ${txResult.order.orderNo}`,
      template: 'order_cancelled',
      html: `<p>Hi ${u.name},</p><p>Your order <strong>${txResult.order.orderNo}</strong> has been cancelled.</p>`,
    });
  }

  return {
    ok: true,
    status: txResult.wholeOrder ? 'CANCELLED' : 'PARTIALLY_CANCELLED',
    autoBlocked: txResult.autoBlocked,
    consecutiveCancellations: txResult.consecutiveCancellations,
    refund,
    breakdown: txResult.breakdown,
  };
}
