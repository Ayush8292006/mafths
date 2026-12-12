import { and, eq, isNotNull, lt, sql } from 'drizzle-orm';
import cron from 'node-cron';
import { db, orders, orderItems, orderStatusHistory, products } from '../db/index.js';
import { logger } from './logger.js';
import { fetchRazorpayOrderPayments } from './razorpay.js';
import { finalizePaidOrder } from '../routes/payments.js';

export async function cancelStalePendingOrders() {
  const stale = await db
    .select()
    .from(orders)
    .where(and(eq(orders.status, 'PENDING_PAYMENT'), lt(orders.reservedUntil, new Date())));

  let cancelled = 0;
  for (const o of stale) {
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id));
    await db.transaction(async (tx) => {
      await tx.update(orders).set({ status: 'CANCELLED', reservedUntil: null }).where(eq(orders.id, o.id));
      for (const it of items) {
        await tx
          .update(products)
          .set({ reservedStock: sql`GREATEST(0, ${products.reservedStock} - ${it.quantity})` })
          .where(eq(products.id, it.productId));
      }
      await tx.insert(orderStatusHistory).values({
        orderId: o.id,
        status: 'CANCELLED',
        note: 'Auto-cancelled after 15-minute payment timeout',
      });
    });
    cancelled++;
  }
  return cancelled;
}

export async function reconcilePendingOrders() {
  const pending = await db
    .select()
    .from(orders)
    .where(and(eq(orders.status, 'PENDING_PAYMENT'), isNotNull(orders.razorpayOrderId)));

  let reconciled = 0;
  for (const o of pending) {
    try {
      const res = await fetchRazorpayOrderPayments(o.razorpayOrderId);
      const captured = (res?.items || []).find(
        (p) => p.status === 'captured' && Number(p.amount) === o.totalPaidPaise
      );
      if (captured) {
        await finalizePaidOrder(o.id, {
          razorpayPaymentId: captured.id,
          method: captured.method || 'online',
          raw: captured,
        });
        reconciled++;
      }
    } catch (err) {
      logger.error({ err, orderId: o.id }, 'Reconciliation failed for order');
    }
  }
  return reconciled;
}

export function startScheduledJobs() {
  cron.schedule('*/2 * * * *', async () => {
    try {
      const n = await cancelStalePendingOrders();
      if (n > 0) logger.info({ cancelled: n }, 'Cancelled stale pending_payment orders');
      const r = await reconcilePendingOrders();
      if (r > 0) logger.info({ reconciled: r }, 'Reconciled pending_payment orders');
    } catch (err) {
      logger.error({ err }, 'Error in scheduled jobs');
    }
  });
}
