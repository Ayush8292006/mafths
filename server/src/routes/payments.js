import { Router } from 'express';
import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import {
  db,
  orders,
  subOrders,
  orderItems,
  orderStatusHistory,
  payments,
  refunds,
  webhookEvents,
  products,
  vendors,
  customers,
  users,
  carts,
  cartItems,
  coinLedger,
} from '../db/index.js';
import { asyncH, HttpError, validate, z } from '../util.js';
import { requireAuth, requireRole } from '../middleware.js';
import { verifyPaymentSignature, verifyWebhookSignature, fetchRazorpayPayment, createRazorpayRefund } from '../lib/razorpay.js';
import { updateOrderRefundAndPaymentStatus } from '../lib/refunds.js';
import { sendMail } from '../lib/mail.js';
import { audit } from '../lib/audit.js';
import { config } from '../config.js';
import { logger } from '../lib/logger.js';

export const paymentsRouter = Router();

export async function finalizePaidOrder(orderId, { razorpayPaymentId, method = 'online', raw = null }) {
  const [existing] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!existing) throw new HttpError(404, 'Order not found');
  if (existing.paymentStatus === 'PAID' && existing.status !== 'PENDING_PAYMENT') {
    return { alreadyPaid: true, order: existing };
  }

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const vendorIds = [...new Set(items.map((i) => i.vendorId))];
  const vendorRows = vendorIds.length
    ? await db.select().from(vendors).where(sql`${vendors.id} IN (${sql.join(vendorIds.map((id) => sql`${id}`), sql`, `)})`)
    : [];
  const vendorMap = new Map(vendorRows.map((v) => [v.id, v]));

  const updatedOrder = await db.transaction(async (tx) => {
    await tx
      .update(orders)
      .set({ status: 'PLACED', paymentStatus: 'PAID', reservedUntil: null })
      .where(eq(orders.id, orderId));

    await tx
      .update(payments)
      .set({
        razorpayPaymentId,
        signatureVerified: true,
        method,
        status: 'CAPTURED',
        raw,
      })
      .where(eq(payments.orderId, orderId));

    // Decrement stock & release reservedStock
    for (const it of items) {
      await tx
        .update(products)
        .set({
          stock: sql`GREATEST(0, ${products.stock} - ${it.quantity})`,
          reservedStock: sql`GREATEST(0, ${products.reservedStock} - ${it.quantity})`,
        })
        .where(eq(products.id, it.productId));
    }

    // Deduct redeemed coins if any
    if (existing.coinsRedeemed > 0) {
      const [cust] = await tx.select().from(customers).where(eq(customers.userId, existing.customerUserId));
      const nextBal = Math.max(0, (cust?.coinBalance || 0) - existing.coinsRedeemed);
      await tx.update(customers).set({ coinBalance: nextBal }).where(eq(customers.userId, existing.customerUserId));
      await tx.insert(coinLedger).values({
        userId: existing.customerUserId,
        type: 'REDEEM',
        amount: -existing.coinsRedeemed,
        orderId,
        balanceAfter: nextBal,
        reason: `Redeemed on order ${existing.orderNo}`,
        refKey: `redeem-${existing.orderNo}`,
      });
    }

    // Split into per-vendor sub_orders
    const byVendor = new Map();
    for (const it of items) {
      const list = byVendor.get(it.vendorId) || [];
      list.push(it);
      byVendor.set(it.vendorId, list);
    }

    let idx = 1;
    for (const [vendorId, vItems] of byVendor.entries()) {
      const vendor = vendorMap.get(vendorId);
      const itemsTotalPaise = vItems.reduce((sum, i) => sum + i.lineTotalPaise, 0);
      const commissionPaise = Math.round((itemsTotalPaise * (vendor?.commissionBps || 1000)) / 10000);
      const [subRes] = await tx.insert(subOrders).values({
        orderId,
        vendorId,
        subNo: `${existing.orderNo}-V${idx++}`,
        status: 'PLACED',
        itemsTotalPaise,
        shippingPaise: 0,
        commissionPaise,
        vendorPayoutPaise: itemsTotalPaise - commissionPaise,
      });
      for (const it of vItems) {
        await tx.update(orderItems).set({ subOrderId: subRes.insertId }).where(eq(orderItems.id, it.id));
      }
      await tx.insert(orderStatusHistory).values({
        orderId,
        subOrderId: subRes.insertId,
        status: 'PLACED',
        note: 'Payment verified & order placed',
        actorUserId: existing.customerUserId,
      });
    }

    // Clear customer cart
    const [cart] = await tx.select().from(carts).where(eq(carts.userId, existing.customerUserId));
    if (cart) await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));

    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId));
    return o;
  });

  // Queue branded emails (customer + each vendor)
  const [custUser] = await db.select().from(users).where(eq(users.id, existing.customerUserId));
  if (custUser) {
    await sendMail({
      to: custUser.email,
      subject: `Order Confirmed — ${existing.orderNo}`,
      template: 'order_placed',
      html: `<p>Hi ${custUser.name},</p><p>Your order <strong>${existing.orderNo}</strong> (₹${(existing.totalPaidPaise / 100).toFixed(2)}) is confirmed.</p>`,
    });
  }
  for (const v of vendorRows) {
    const [vu] = await db.select().from(users).where(eq(users.id, v.userId));
    if (vu) {
      await sendMail({
        to: vu.email,
        subject: `New Order Received — ${existing.orderNo}`,
        template: 'vendor_new_order',
        html: `<p>Hi ${v.name},</p><p>You have a new order in <strong>${existing.orderNo}</strong>. Please pack and ship.</p>`,
      });
    }
  }

  return { alreadyPaid: false, order: updatedOrder };
}

const verifySchema = z.object({
  orderId: z.number().int().positive(),
  razorpay_order_id: z.string().min(5),
  razorpay_payment_id: z.string().min(5),
  razorpay_signature: z.string().min(10),
});

paymentsRouter.post('/verify', requireAuth, requireRole('CUSTOMER'), validate(verifySchema), asyncH(async (req, res) => {
  const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order || order.customerUserId !== req.user.id) throw new HttpError(404, 'Order not found');

  if (order.paymentStatus === 'PAID') {
    return res.json({ ok: true, alreadyPaid: true, order });
  }

  if (order.razorpayOrderId !== razorpay_order_id) {
    throw new HttpError(400, 'Razorpay order ID mismatch', 'ORDER_MISMATCH');
  }

  if (!verifyPaymentSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
    throw new HttpError(400, 'Invalid payment signature', 'BAD_SIGNATURE');
  }

  const rzpPay = await fetchRazorpayPayment(razorpay_payment_id);
  if (rzpPay.status !== 'captured') {
    throw new HttpError(400, `Payment not captured (status: ${rzpPay.status})`, 'PAYMENT_NOT_CAPTURED');
  }
  if (rzpPay.order_id && rzpPay.order_id !== order.razorpayOrderId) {
    throw new HttpError(400, 'Payment order_id mismatch', 'ORDER_MISMATCH');
  }
  if (rzpPay.amount != null && Number(rzpPay.amount) !== order.totalPaidPaise) {
    throw new HttpError(400, 'Payment amount mismatch', 'AMOUNT_MISMATCH');
  }

  const result = await finalizePaidOrder(orderId, {
    razorpayPaymentId: razorpay_payment_id,
    method: rzpPay.method || 'online',
    raw: rzpPay,
  });

  await audit(req, 'payment.verify', 'order', orderId, { razorpay_payment_id });
  res.json({ ok: true, ...result });
}));

export async function webhookHandler(req, res) {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body || {});
    const sig = req.headers['x-razorpay-signature'];
    if (!verifyWebhookSignature(rawBody, sig)) {
      return res.status(400).json({ error: 'Invalid webhook signature', code: 'BAD_SIGNATURE' });
    }

    const event = JSON.parse(rawBody);
    const eventId = String(req.headers['x-razorpay-event-id'] || crypto.createHash('sha256').update(rawBody).digest('hex'));
    const [dup] = await db.select().from(webhookEvents).where(eq(webhookEvents.eventId, eventId));
    if (dup) {
      return res.json({ ok: true, duplicate: true });
    }

    await db.insert(webhookEvents).values({ eventId, type: event.event || 'unknown', payload: event });

    const payEntity = event.payload?.payment?.entity;
    const refEntity = event.payload?.refund?.entity;

    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const rzpOrderId = payEntity?.order_id || event.payload?.order?.entity?.id;
      if (rzpOrderId) {
        const [ord] = await db.select().from(orders).where(eq(orders.razorpayOrderId, rzpOrderId));
        if (!ord) {
          logger.warn({ rzpOrderId, eventId }, 'Webhook for unknown razorpayOrderId');
          return res.json({ ok: true, ignored: true });
        }
        if (payEntity?.amount != null && Number(payEntity.amount) !== ord.totalPaidPaise) {
          logger.warn({ orderId: ord.id, expected: ord.totalPaidPaise, got: payEntity.amount }, 'Webhook amount mismatch');
          return res.status(400).json({ error: 'Webhook amount mismatch', code: 'AMOUNT_MISMATCH' });
        }
        if (config.env !== 'test' && payEntity?.id) {
          const rzpPay = await fetchRazorpayPayment(payEntity.id);
          if (rzpPay.status !== 'captured' || rzpPay.order_id !== ord.razorpayOrderId || Number(rzpPay.amount) !== ord.totalPaidPaise) {
            logger.warn({ orderId: ord.id, status: rzpPay.status, rzpOrderId: rzpPay.order_id, amount: rzpPay.amount }, 'Webhook Razorpay fetch mismatch');
            return res.status(400).json({ error: 'Razorpay payment verification mismatch', code: 'PAYMENT_MISMATCH' });
          }
        }
        if (ord.status === 'CANCELLED') {
          logger.warn({ orderId: ord.id, rzpOrderId }, 'Late payment.captured for CANCELLED order — auto-refunding');
          const payId = payEntity?.id;
          if (payId && ord.totalPaidPaise > 0) {
            try {
              const rzpRef = await createRazorpayRefund({
                paymentId: payId,
                amountPaise: ord.totalPaidPaise,
                notes: { orderId: String(ord.id), reason: 'late_capture_after_cancel' },
              });
              await db.insert(refunds).values({
                orderId: ord.id,
                amountPaise: ord.totalPaidPaise,
                destination: 'SOURCE',
                status: rzpRef.status === 'processed' ? 'PROCESSED' : 'PENDING',
                razorpayRefundId: rzpRef.id,
                idempotencyKey: `late-cap-${ord.id}-${payId}`,
                reason: 'Auto-refund: payment captured after order cancellation',
              });
              await updateOrderRefundAndPaymentStatus(ord.id);
            } catch (err) {
              logger.error({ err, orderId: ord.id }, 'Auto-refund failed for late capture');
            }
          }
          return res.json({ ok: true, autoRefunded: true });
        }
        if (ord.paymentStatus !== 'PAID') {
          await finalizePaidOrder(ord.id, {
            razorpayPaymentId: payEntity?.id || `wh_${Date.now()}`,
            method: payEntity?.method || 'online',
            raw: event,
          });
        }
      }
    } else if (event.event === 'payment.failed') {
      const rzpOrderId = payEntity?.order_id;
      if (rzpOrderId) {
        const [ord] = await db.select().from(orders).where(eq(orders.razorpayOrderId, rzpOrderId));
        if (ord && ord.paymentStatus === 'PENDING') {
          await db.update(orders).set({ paymentStatus: 'FAILED' }).where(eq(orders.id, ord.id));
          await db.update(payments).set({ status: 'FAILED', raw: event }).where(eq(payments.orderId, ord.id));
          const [u] = await db.select().from(users).where(eq(users.id, ord.customerUserId));
          if (u) {
            await sendMail({
              to: u.email,
              subject: `Payment Failed — ${ord.orderNo}`,
              template: 'payment_failed',
              html: `<p>Hi ${u.name},</p><p>Your payment for <strong>${ord.orderNo}</strong> failed. You can retry payment from My Orders.</p>`,
            });
          }
        }
      }
    } else if (event.event === 'refund.processed' && refEntity?.id) {
      const [ref] = await db.select().from(refunds).where(eq(refunds.razorpayRefundId, refEntity.id));
      if (ref) {
        await db.update(refunds).set({ status: 'PROCESSED', processedAt: new Date() }).where(eq(refunds.id, ref.id));
        await updateOrderRefundAndPaymentStatus(ref.orderId);
        const [ord] = await db.select().from(orders).where(eq(orders.id, ref.orderId));
        const [u] = ord ? await db.select().from(users).where(eq(users.id, ord.customerUserId)) : [];
        if (u) {
          await sendMail({
            to: u.email,
            subject: `Refund Credited — ${ord.orderNo}`,
            template: 'refund_processed',
            html: `<p>Hi ${u.name},</p><p>Your refund of ₹${(ref.amountPaise / 100).toFixed(2)} for <strong>${ord.orderNo}</strong> has been processed.</p>`,
          });
        }
      }
    } else if (event.event === 'refund.failed' && refEntity?.id) {
      const [ref] = await db.select().from(refunds).where(eq(refunds.razorpayRefundId, refEntity.id));
      if (ref) {
        await db.update(refunds).set({ status: 'FAILED', failureReason: refEntity.error_description || 'Gateway refund failed' }).where(eq(refunds.id, ref.id));
        await updateOrderRefundAndPaymentStatus(ref.orderId);
        const [ord] = await db.select().from(orders).where(eq(orders.id, ref.orderId));
        const [u] = ord ? await db.select().from(users).where(eq(users.id, ord.customerUserId)) : [];
        if (u) {
          await sendMail({
            to: u.email,
            subject: `Refund Failed — ${ord.orderNo}`,
            template: 'refund_failed',
            html: `<p>Hi ${u.name},</p><p>Your refund of ₹${(ref.amountPaise / 100).toFixed(2)} for <strong>${ord.orderNo}</strong> failed. Our team will retry or you can switch to Wallet/Bank.</p>`,
          });
        }
      }
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Webhook error' });
  }
}
