import { Router } from 'express';
import { and, eq, sql } from 'drizzle-orm';
import {
  db,
  carts,
  cartItems,
  products,
  vendors,
  customers,
  users,
  orders,
  subOrders,
  orderItems,
  orderStatusHistory,
  payments,
  coinLedger,
  wallets,
  walletTransactions,
  influencers,
} from '../db/index.js';
import { asyncH, HttpError, validate, z } from '../util.js';
import { requireAuth, requireRole } from '../middleware.js';
import { getSettings } from '../lib/settings.js';
import { config } from '../config.js';
import { createRazorpayOrder } from '../lib/razorpay.js';
import { audit } from '../lib/audit.js';
import { sendMail } from '../lib/mail.js';

export const checkoutRouter = Router();
checkoutRouter.use(requireAuth, requireRole('CUSTOMER'));

export async function computeCartPricing(userId, requestedCoins = 0, useWallet = false) {
  const s = await getSettings();
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  const [cust] = await db.select().from(customers).where(eq(customers.userId, userId));
  if (!u || u.status === 'BLOCKED' || cust?.autoBlocked) {
    throw new HttpError(403, cust?.blockedReason || 'Your account is blocked from placing orders', 'ACCOUNT_BLOCKED');
  }

  const [cart] = await db.select().from(carts).where(eq(carts.userId, userId));
  if (!cart) throw new HttpError(400, 'Your cart is empty', 'EMPTY_CART');

  const rows = await db
    .select({ i: cartItems, p: products, v: vendors })
    .from(cartItems)
    .innerJoin(products, eq(cartItems.productId, products.id))
    .innerJoin(vendors, eq(products.vendorId, vendors.id))
    .where(eq(cartItems.cartId, cart.id));

  if (!rows.length) throw new HttpError(400, 'Your cart is empty', 'EMPTY_CART');

  for (const { i, p, v } of rows) {
    if (p.status !== 'APPROVED' || p.deletedAt || v.status !== 'ACTIVE') {
      throw new HttpError(409, `${p.title} is no longer available`, 'PRODUCT_UNAVAILABLE');
    }
    if (p.stock - p.reservedStock < i.quantity) {
      throw new HttpError(409, `Insufficient stock for ${p.title}`, 'OUT_OF_STOCK');
    }
  }

  const subtotalPaise = rows.reduce((sum, { i, p }) => sum + p.pricePaise * i.quantity, 0);
  const discountPaise = 0;
  const shippingPaise = subtotalPaise >= 99900 ? 0 : 4900;
  const platformFeePaise = s.platformFeePaise ?? 1500;
  const offerFeePaise = s.offerFeePaise ?? 500;
  const gstPaise = Math.round(subtotalPaise * 0.05);

  const preCoinTotalPaise = subtotalPaise - discountPaise + shippingPaise + platformFeePaise + offerFeePaise + gstPaise;
  const maxCoinsByCap = Math.floor((subtotalPaise * (s.coinRedemptionCap || 20)) / 10000);
  const coinsRedeemed = s.coinsEnabled
    ? Math.max(0, Math.min(requestedCoins || 0, cust?.coinBalance || 0, maxCoinsByCap))
    : 0;
  const coinDiscountPaise = coinsRedeemed * 100;
  const afterCoinsPaise = Math.max(0, preCoinTotalPaise - coinDiscountPaise);
  const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, userId));
  const walletBalancePaise = wallet?.balancePaise || 0;
  const walletUsedPaise = useWallet ? Math.min(walletBalancePaise, afterCoinsPaise) : 0;
  const totalPaidPaise = Math.max(0, afterCoinsPaise - walletUsedPaise);
  const coinsEarned = s.coinsEnabled ? Math.floor((totalPaidPaise / 100) * ((s.coinEarnRatePct || 2) / 100)) : 0;

  return {
    settings: s,
    cart,
    rows,
    cust,
    subtotalPaise,
    discountPaise,
    shippingPaise,
    platformFeePaise,
    offerFeePaise,
    gstPaise,
    coinsRedeemed,
    coinDiscountPaise,
    walletBalancePaise,
    walletUsedPaise,
    totalPaidPaise,
    coinsEarned,
  };
}

checkoutRouter.post('/preview', validate(z.object({ coinsToRedeem: z.number().int().min(0).default(0), useWallet: z.boolean().default(false) })), asyncH(async (req, res) => {
  const p = await computeCartPricing(req.user.id, req.body.coinsToRedeem, req.body.useWallet);
  res.json({
    items: p.rows.map(({ i, p: prod, v }) => ({
      productId: prod.id,
      title: prod.title,
      vendorId: v.id,
      vendorName: v.name,
      quantity: i.quantity,
      unitPricePaise: prod.pricePaise,
      lineTotalPaise: prod.pricePaise * i.quantity,
    })),
    subtotalPaise: p.subtotalPaise,
    discountPaise: p.discountPaise,
    shippingPaise: p.shippingPaise,
    platformFeePaise: p.platformFeePaise,
    offerFeePaise: p.offerFeePaise,
    gstPaise: p.gstPaise,
    coinsRedeemed: p.coinsRedeemed,
    coinDiscountPaise: p.coinDiscountPaise,
    walletBalancePaise: p.walletBalancePaise,
    walletUsedPaise: p.walletUsedPaise,
    totalPaidPaise: p.totalPaidPaise,
    coinsEarned: p.coinsEarned,
    razorpayKeyId: config.razorpay.keyId,
    testMode: config.razorpay.keyId.startsWith('rzp_test_'),
  });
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
  paymentMethod: z.enum(['ONLINE', 'COD']).default('ONLINE'),
  coinsToRedeem: z.number().int().min(0).default(0),
  useWallet: z.boolean().default(false),
  referralCode: z.string().max(30).optional(),
});

checkoutRouter.post('/create-order', validate(createOrderSchema), asyncH(async (req, res) => {
  const p = await computeCartPricing(req.user.id, req.body.coinsToRedeem, req.body.useWallet);
  if (req.body.paymentMethod === 'COD' && !p.settings.codEnabled) {
    throw new HttpError(400, 'Cash on Delivery is currently disabled', 'COD_DISABLED');
  }

  let attributedInfluencerId = null;
  const rawRef = req.body.referralCode?.trim().toUpperCase();
  if (rawRef && /^[A-Z0-9-]{3,20}$/.test(rawRef)) {
    const [inf] = await db
      .select({ id: influencers.id, status: influencers.status })
      .from(influencers)
      .where(eq(influencers.code, rawRef));
    if (inf && inf.status === 'ACTIVE') attributedInfluencerId = inf.id;
  }

  const orderNo = `MAF-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  if (req.body.paymentMethod === 'COD' || p.totalPaidPaise === 0) {
    const createdOrder = await db.transaction(async (tx) => {
      for (const { i, p: prod } of p.rows) {
        const [upd] = await tx
          .update(products)
          .set({ stock: sql`${products.stock} - ${i.quantity}` })
          .where(and(eq(products.id, prod.id), sql`${products.stock} - ${products.reservedStock} >= ${i.quantity}`));
        if (!upd.affectedRows) throw new HttpError(409, `Insufficient stock for ${prod.title}`, 'OUT_OF_STOCK');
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
        paymentMethod: req.body.paymentMethod === 'COD' ? 'COD' : 'ONLINE',
        paymentStatus: p.totalPaidPaise === 0 ? 'PAID' : 'COD_PENDING',
        status: 'PLACED',
        influencerId: attributedInfluencerId,
        coinsEarned: p.coinsEarned,
        coinsEarnedCredited: false,
      });
      const orderId = ordRes.insertId;
      if (p.walletUsedPaise > 0) {
        const [wRow] = await tx.select().from(wallets).where(eq(wallets.userId, req.user.id));
        if (!wRow || wRow.balancePaise < p.walletUsedPaise) {
          throw new HttpError(409, 'Insufficient wallet balance', 'INSUFFICIENT_WALLET');
        }
        const nextWBal = wRow.balancePaise - p.walletUsedPaise;
        await tx.update(wallets).set({ balancePaise: nextWBal }).where(eq(wallets.userId, req.user.id));
        await tx.insert(walletTransactions).values({
          userId: req.user.id,
          type: 'ORDER_PAYMENT',
          amountPaise: -p.walletUsedPaise,
          balanceAfterPaise: nextWBal,
          orderId,
          refKey: `order-pay-${orderNo}`,
        });
      }
      const byVendor = new Map();
      for (const row of p.rows) {
        const list = byVendor.get(row.v.id) || [];
        list.push(row);
        byVendor.set(row.v.id, list);
      }
      let idx = 1;
      for (const [vendorId, vRows] of byVendor.entries()) {
        const vendor = vRows[0].v;
        const itemsTotalPaise = vRows.reduce((sum, { i, p: prod }) => sum + prod.pricePaise * i.quantity, 0);
        const commissionPaise = Math.round((itemsTotalPaise * (vendor.commissionBps || 1000)) / 10000);
        const [subRes] = await tx.insert(subOrders).values({
          orderId,
          vendorId,
          subNo: `${orderNo}-V${idx++}`,
          status: 'PLACED',
          itemsTotalPaise,
          shippingPaise: 0,
          commissionPaise,
          vendorPayoutPaise: itemsTotalPaise - commissionPaise,
        });
        for (const { i, p: prod } of vRows) {
          await tx.insert(orderItems).values({
            orderId,
            subOrderId: subRes.insertId,
            productId: prod.id,
            vendorId,
            title: prod.title,
            image: prod.images?.[0] || null,
            size: i.size,
            color: i.color,
            unitPricePaise: prod.pricePaise,
            quantity: i.quantity,
            lineTotalPaise: prod.pricePaise * i.quantity,
            discountSharePaise: 0,
          });
        }
        await tx.insert(orderStatusHistory).values({
          orderId,
          subOrderId: subRes.insertId,
          status: 'PLACED',
          note: 'Order placed (COD)',
          actorUserId: req.user.id,
        });
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, p.cart.id));
      const [o] = await tx.select().from(orders).where(eq(orders.id, orderId));
      return o;
    });
    await audit(req, 'order.create', 'order', createdOrder.id, { orderNo, paymentMethod: 'COD' });
    return res.status(201).json({ order: createdOrder, paymentMethod: 'COD' });
  }

  // ONLINE (Razorpay): reserve stock for 15 minutes and create PENDING_PAYMENT order
  const reservedUntil = new Date(Date.now() + 15 * 60_000);
  const pendingOrder = await db.transaction(async (tx) => {
    for (const { i, p: prod } of p.rows) {
      const [upd] = await tx
        .update(products)
        .set({ reservedStock: sql`${products.reservedStock} + ${i.quantity}` })
        .where(and(eq(products.id, prod.id), sql`${products.stock} - ${products.reservedStock} >= ${i.quantity}`));
      if (!upd.affectedRows) throw new HttpError(409, `Insufficient stock for ${prod.title}`, 'OUT_OF_STOCK');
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
      paymentMethod: 'ONLINE',
      paymentStatus: 'PENDING',
      status: 'PENDING_PAYMENT',
      influencerId: attributedInfluencerId,
      reservedUntil,
      coinsEarned: p.coinsEarned,
      coinsEarnedCredited: false,
    });
    const orderId = ordRes.insertId;
    if (p.walletUsedPaise > 0) {
      const [wRow] = await tx.select().from(wallets).where(eq(wallets.userId, req.user.id));
      if (!wRow || wRow.balancePaise < p.walletUsedPaise) {
        throw new HttpError(409, 'Insufficient wallet balance', 'INSUFFICIENT_WALLET');
      }
      const nextWBal = wRow.balancePaise - p.walletUsedPaise;
      await tx.update(wallets).set({ balancePaise: nextWBal }).where(eq(wallets.userId, req.user.id));
      await tx.insert(walletTransactions).values({
        userId: req.user.id,
        type: 'ORDER_PAYMENT',
        amountPaise: -p.walletUsedPaise,
        balanceAfterPaise: nextWBal,
        orderId,
        refKey: `order-pay-${orderNo}`,
      });
    }
    // Snapshot cart items into order_items (subOrderId assigned on verify)
    for (const { i, p: prod, v } of p.rows) {
      await tx.insert(orderItems).values({
        orderId,
        subOrderId: null,
        productId: prod.id,
        vendorId: v.id,
        title: prod.title,
        image: prod.images?.[0] || null,
        size: i.size,
        color: i.color,
        unitPricePaise: prod.pricePaise,
        quantity: i.quantity,
        lineTotalPaise: prod.pricePaise * i.quantity,
        discountSharePaise: 0,
      });
    }
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId));
    return o;
  });

  const rzpOrder = await createRazorpayOrder({ amountPaise: p.totalPaidPaise, receipt: pendingOrder.id });
  await db.update(orders).set({ razorpayOrderId: rzpOrder.id }).where(eq(orders.id, pendingOrder.id));
  await db.insert(payments).values({
    orderId: pendingOrder.id,
    razorpayOrderId: rzpOrder.id,
    amountPaise: p.totalPaidPaise,
    status: 'CREATED',
  });

  await audit(req, 'order.create_pending', 'order', pendingOrder.id, { orderNo, razorpayOrderId: rzpOrder.id });
  res.status(201).json({
    order: { ...pendingOrder, razorpayOrderId: rzpOrder.id },
    paymentMethod: 'ONLINE',
    razorpayOrderId: rzpOrder.id,
    amountPaise: p.totalPaidPaise,
    currency: 'INR',
    keyId: config.razorpay.keyId,
    testMode: config.razorpay.keyId.startsWith('rzp_test_'),
  });
}));
