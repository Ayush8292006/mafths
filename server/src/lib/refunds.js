import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  db,
  refunds,
  payments,
  orders,
  subOrders,
  customers,
  coinLedger,
  users,
  customerBankAccounts,
} from '../db/index.js';
import { HttpError } from '../util.js';
import { createRazorpayRefund } from './razorpay.js';
import { sendMail } from './mail.js';
import { creditWallet } from './wallet.js';
import { getSettings } from './settings.js';
import { assertRefundDestinationAllowed } from './refundPolicy.js';

export async function updateOrderRefundAndPaymentStatus(orderId, tx = db) {
  const [ord] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!ord) return;

  const refRows = await tx.select().from(refunds).where(eq(refunds.orderId, orderId));
  const processedTotal = refRows
    .filter((r) => r.status === 'PROCESSED')
    .reduce((s, r) => s + r.amountPaise, 0);
  const hasPending = refRows.some((r) => r.status === 'PENDING' || r.status === 'INITIATED');
  const hasFailed = refRows.some((r) => r.status === 'FAILED');

  const maxAllowed = Math.max(
    0,
    ord.totalPaidPaise - (ord.platformFeePaise || 0) - (ord.offerFeePaise || 0)
  );

  let refundStatus = 'NONE';
  if (hasFailed && !hasPending && processedTotal === 0) refundStatus = 'FAILED';
  else if (hasPending) refundStatus = 'PENDING';
  else if (processedTotal > 0 && processedTotal >= maxAllowed) refundStatus = 'COMPLETE';
  else if (processedTotal > 0) refundStatus = 'PARTIAL';

  let paymentStatus = ord.paymentStatus;
  if (processedTotal > 0 && (ord.paymentStatus === 'PAID' || ord.paymentStatus === 'PARTIALLY_REFUNDED' || ord.paymentStatus === 'COD_COLLECTED')) {
    paymentStatus = processedTotal >= maxAllowed ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  }

  await tx.update(orders).set({ refundStatus, paymentStatus }).where(eq(orders.id, orderId));
  if (paymentStatus === 'REFUNDED' && ord.paymentMethod === 'ONLINE') {
    await tx.update(payments).set({ status: 'REFUNDED' }).where(eq(payments.orderId, orderId));
  }
}

export function calculateRefundBreakdown(
  order,
  {
    items = [],
    wholeOrder = true,
    settings = null,
    isLastActiveSubOrder = true,
    returnShippingDeductionPaise = 0,
  } = {}
) {
  const policy = settings?.refundPolicy || {
    platformFeeRefundable: false,
    offerFeeRefundable: false,
    platformFeeOnPartialCancel: 'once',
    proportionalShippingOnFullCancel: true,
    gstOnRefundableAmount: true,
  };

  const rawItemsTotal = wholeOrder
    ? order.subtotalPaise
    : items.reduce((sum, i) => sum + (i.lineTotalPaise || 0), 0);

  const discountSharePaise = wholeOrder
    ? (order.discountPaise || 0) + (order.coinsRedeemed || 0) * 100
    : items.reduce((sum, i) => sum + (i.discountSharePaise || 0), 0);

  const itemsPaise = Math.max(0, rawItemsTotal - discountSharePaise);
  const shippingPaise = wholeOrder ? (order.shippingPaise || 0) : 0;

  const gstRatio = order.subtotalPaise > 0 ? Math.min(1, rawItemsTotal / order.subtotalPaise) : 0;
  const gstPaise = policy.gstOnRefundableAmount !== false
    ? Math.round((order.gstPaise || 0) * gstRatio)
    : 0;

  let nonRefundablePlatformFeePaise = 0;
  let nonRefundableOfferFeePaise = 0;

  if (!policy.platformFeeRefundable) {
    if (wholeOrder || isLastActiveSubOrder) {
      nonRefundablePlatformFeePaise = order.platformFeePaise || 0;
    } else if (policy.platformFeeOnPartialCancel === 'proportional') {
      nonRefundablePlatformFeePaise = Math.round((order.platformFeePaise || 0) * gstRatio);
    }
  }
  if (!policy.offerFeeRefundable) {
    if (wholeOrder || isLastActiveSubOrder) {
      nonRefundableOfferFeePaise = order.offerFeePaise || 0;
    } else if (policy.platformFeeOnPartialCancel === 'proportional') {
      nonRefundableOfferFeePaise = Math.round((order.offerFeePaise || 0) * gstRatio);
    }
  }

  const maxRefundablePaise = Math.max(
    0,
    order.totalPaidPaise - nonRefundablePlatformFeePaise - nonRefundableOfferFeePaise
  );

  const refundablePlatformFeePaise = policy.platformFeeRefundable ? (order.platformFeePaise || 0) : 0;
  const refundableOfferFeePaise = policy.offerFeeRefundable ? (order.offerFeePaise || 0) : 0;

  const rawRefundable = Math.max(
    0,
    itemsPaise + shippingPaise + gstPaise + refundablePlatformFeePaise + refundableOfferFeePaise - (returnShippingDeductionPaise || 0)
  );
  const refundablePaise = Math.min(maxRefundablePaise, rawRefundable);

  const coinsToRestore = wholeOrder
    ? (order.coinsRedeemed || 0)
    : Math.round((order.coinsRedeemed || 0) * gstRatio);

  const coinsToReverse = order.coinsEarnedCredited
    ? (wholeOrder ? (order.coinsEarned || 0) : Math.round((order.coinsEarned || 0) * gstRatio))
    : 0;

  return {
    itemsPaise,
    discountSharePaise,
    shippingPaise,
    gstPaise,
    nonRefundablePlatformFeePaise,
    nonRefundableOfferFeePaise,
    returnShippingDeductionPaise: returnShippingDeductionPaise || 0,
    refundablePaise,
    coinsToRestore,
    coinsToReverse,
  };
}

export async function processRefund({
  order,
  subOrderId = null,
  orderItemId = null,
  returnId = null,
  destination,
  bankAccountId = null,
  amountPaise,
  breakdown = null,
  reason = 'Order refund',
  idempotencyKey,
  actorUserId = null,
}) {
  // Final backstop: whatever the caller passes, wallet-only unless the flags allow otherwise.
  const dest = assertRefundDestinationAllowed(order, destination);

  if (dest === 'BANK') {
    if (!bankAccountId) {
      throw new HttpError(400, 'Bank account is required for bank transfer refund', 'BANK_ACCOUNT_REQUIRED');
    }
    const [acc] = await db
      .select()
      .from(customerBankAccounts)
      .where(
        and(
          eq(customerBankAccounts.id, Number(bankAccountId)),
          eq(customerBankAccounts.userId, order.customerUserId),
          isNull(customerBankAccounts.deletedAt)
        )
      );
    if (!acc) throw new HttpError(404, 'Bank account not found', 'BANK_ACCOUNT_NOT_FOUND');
  }

  const [existing] = await db.select().from(refunds).where(eq(refunds.idempotencyKey, idempotencyKey));
  if (existing && existing.status !== 'FAILED') return existing;

  const s = await getSettings();
  const nonRefPlatform = s.refundPolicy?.platformFeeRefundable ? 0 : (order.platformFeePaise || 0);
  const nonRefOffer = s.refundPolicy?.offerFeeRefundable ? 0 : (order.offerFeePaise || 0);
  const maxAllowed = Math.max(0, order.totalPaidPaise - nonRefPlatform - nonRefOffer);

  const prevRows = await db
    .select({ total: sql`COALESCE(SUM(${refunds.amountPaise}), 0)` })
    .from(refunds)
    .where(sql`${refunds.orderId} = ${order.id} AND ${refunds.status} != 'FAILED'`);
  const alreadyRefunded = Number(prevRows[0]?.total || 0);
  if (alreadyRefunded + amountPaise > maxAllowed) {
    throw new HttpError(409, 'Refund amount exceeds maximum refundable total', 'OVER_REFUND');
  }

  // Step 1: Create or reset refund row as INITIATED before calling external gateway
  const initiatedRow = await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(refunds)
        .set({
          status: 'INITIATED',
          destination: dest,
          bankAccountId: dest === 'BANK' ? Number(bankAccountId) : null,
          failureReason: null,
          attempts: (existing.attempts || 0) + 1,
        })
        .where(eq(refunds.id, existing.id));
      const [r] = await tx.select().from(refunds).where(eq(refunds.id, existing.id));
      return r;
    }
    const [ins] = await tx.insert(refunds).values({
      orderId: order.id,
      subOrderId,
      orderItemId,
      returnId,
      amountPaise,
      destination: dest,
      bankAccountId: dest === 'BANK' ? Number(bankAccountId) : null,
      status: 'INITIATED',
      attempts: 1,
      idempotencyKey,
      reason,
      breakdown,
    });
    const [r] = await tx.select().from(refunds).where(eq(refunds.id, ins.insertId));
    return r;
  });

  let finalStatus = 'PENDING';
  let razorpayRefundId = null;
  let failureReason = null;

  if (dest === 'WALLET') {
    if (amountPaise > 0) {
      await creditWallet({
        userId: order.customerUserId,
        amountPaise,
        type: 'REFUND_CREDIT',
        orderId: order.id,
        refundId: initiatedRow.id,
        refKey: `refwallet-${idempotencyKey}`,
        reason: `Refund to MAFTH Wallet for ${order.orderNo}`,
      });
    }
    finalStatus = 'PROCESSED';
  } else if (dest === 'BANK') {
    finalStatus = 'PENDING';
  } else if (dest === 'SOURCE') {
    if (amountPaise <= 0) {
      finalStatus = 'PROCESSED';
    } else {
      const [pay] = await db.select().from(payments).where(eq(payments.orderId, order.id));
      if (!pay?.razorpayPaymentId) {
        failureReason = 'No captured Razorpay payment found for this order';
        await db
          .update(refunds)
          .set({ status: 'FAILED', failureReason })
          .where(eq(refunds.id, initiatedRow.id));
        await updateOrderRefundAndPaymentStatus(order.id);
        throw new HttpError(409, failureReason, 'NO_PAYMENT');
      }
      try {
        const rzpRef = await createRazorpayRefund({
          paymentId: pay.razorpayPaymentId,
          amountPaise,
          notes: { orderId: String(order.id), orderNo: order.orderNo, idempotencyKey },
        });
        razorpayRefundId = rzpRef.id;
        finalStatus = rzpRef.status === 'processed' ? 'PROCESSED' : 'PENDING';
      } catch (err) {
        failureReason = err.message || 'Razorpay refund failed';
        await db
          .update(refunds)
          .set({ status: 'FAILED', failureReason })
          .where(eq(refunds.id, initiatedRow.id));
        await updateOrderRefundAndPaymentStatus(order.id);
        const [u] = await db.select().from(users).where(eq(users.id, order.customerUserId));
        if (u) {
          await sendMail({
            to: u.email,
            subject: `Refund Action Needed — ${order.orderNo}`,
            template: 'refund_failed',
            html: `<p>Hi ${u.name},</p><p>Your refund of ₹${(amountPaise / 100).toFixed(2)} for <strong>${order.orderNo}</strong> could not be processed to your original payment method. Our team will retry it or you can switch to MAFTH Wallet / Bank transfer.</p>`,
          });
        }
        const [failedRow] = await db.select().from(refunds).where(eq(refunds.id, initiatedRow.id));
        return failedRow;
      }
    }
  }

  const updated = await db.transaction(async (tx) => {
    await tx
      .update(refunds)
      .set({
        status: finalStatus,
        razorpayRefundId,
        ...(finalStatus === 'PROCESSED' ? { processedAt: new Date(), processedBy: actorUserId } : {}),
      })
      .where(eq(refunds.id, initiatedRow.id));

    await updateOrderRefundAndPaymentStatus(order.id, tx);
    const [row] = await tx.select().from(refunds).where(eq(refunds.id, initiatedRow.id));
    return row;
  });

  const [u] = await db.select().from(users).where(eq(users.id, order.customerUserId));
  if (u) {
    const destLabel = dest === 'WALLET' ? 'MAFTH Wallet' : dest === 'BANK' ? 'Bank Account / UPI' : 'Original Payment Method';
    await sendMail({
      to: u.email,
      subject: `Refund ${finalStatus === 'PROCESSED' ? 'Processed' : 'Initiated'} — ${order.orderNo}`,
      template: finalStatus === 'PROCESSED' ? 'refund_processed' : 'refund_initiated',
      html: `<p>Hi ${u.name},</p><p>Your refund of <strong>₹${(amountPaise / 100).toFixed(2)}</strong> for order <strong>${order.orderNo}</strong> (${destLabel}) is <strong>${finalStatus}</strong>.</p>`,
    });
  }

  return updated;
}
