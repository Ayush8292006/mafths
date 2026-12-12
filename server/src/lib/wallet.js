import { desc, eq, sql } from 'drizzle-orm';
import { db, wallets, walletTransactions } from '../db/index.js';
import { HttpError } from '../util.js';

export async function getOrCreateWallet(userId, tx = db) {
  const [existing] = await tx.select().from(wallets).where(eq(wallets.userId, userId));
  if (existing) return existing;
  await tx.insert(wallets).values({ userId, balancePaise: 0 }).onDuplicateKeyUpdate({ set: { userId } });
  const [created] = await tx.select().from(wallets).where(eq(wallets.userId, userId));
  return created;
}

export async function creditWallet({
  userId,
  amountPaise,
  type = 'REFUND_CREDIT',
  orderId = null,
  refundId = null,
  refKey,
  reason = 'Wallet credit',
}, externalTx = null) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new HttpError(400, 'Credit amount must be a positive integer in paise', 'INVALID_AMOUNT');
  }
  if (!refKey) throw new HttpError(400, 'refKey is required', 'MISSING_REF_KEY');

  const run = async (tx) => {
    const [dup] = await tx.select().from(walletTransactions).where(eq(walletTransactions.refKey, refKey));
    if (dup) return dup;

    await getOrCreateWallet(userId, tx);
    const locked = await tx.execute(sql`SELECT id, balance_paise FROM wallets WHERE user_id = ${userId} FOR UPDATE`);
    const currentBal = Number(locked[0]?.[0]?.balance_paise ?? 0);
    const nextBal = currentBal + amountPaise;

    await tx.update(wallets).set({ balancePaise: nextBal }).where(eq(wallets.userId, userId));
    const [ins] = await tx.insert(walletTransactions).values({
      userId,
      type,
      amountPaise,
      balanceAfterPaise: nextBal,
      orderId,
      refundId,
      refKey,
      reason,
    });
    const [row] = await tx.select().from(walletTransactions).where(eq(walletTransactions.id, ins.insertId));
    return row;
  };

  return externalTx ? run(externalTx) : db.transaction(run);
}

export async function debitWallet({
  userId,
  amountPaise,
  type = 'ORDER_PAYMENT',
  orderId = null,
  refKey,
  reason = 'Wallet payment',
}, externalTx = null) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new HttpError(400, 'Debit amount must be a positive integer in paise', 'INVALID_AMOUNT');
  }
  if (!refKey) throw new HttpError(400, 'refKey is required', 'MISSING_REF_KEY');

  const run = async (tx) => {
    const [dup] = await tx.select().from(walletTransactions).where(eq(walletTransactions.refKey, refKey));
    if (dup) return dup;

    await getOrCreateWallet(userId, tx);
    const locked = await tx.execute(sql`SELECT id, balance_paise FROM wallets WHERE user_id = ${userId} FOR UPDATE`);
    const currentBal = Number(locked[0]?.[0]?.balance_paise ?? 0);
    if (currentBal < amountPaise) {
      throw new HttpError(409, 'Insufficient wallet balance', 'INSUFFICIENT_WALLET_BALANCE');
    }
    const nextBal = currentBal - amountPaise;

    await tx.update(wallets).set({ balancePaise: nextBal }).where(eq(wallets.userId, userId));
    const [ins] = await tx.insert(walletTransactions).values({
      userId,
      type,
      amountPaise: -amountPaise,
      balanceAfterPaise: nextBal,
      orderId,
      refKey,
      reason,
    });
    const [row] = await tx.select().from(walletTransactions).where(eq(walletTransactions.id, ins.insertId));
    return row;
  };

  return externalTx ? run(externalTx) : db.transaction(run);
}

export async function getWalletSummary(userId, { page = 1, limit = 20 } = {}) {
  const wallet = await getOrCreateWallet(userId);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;

  const transactions = await db
    .select()
    .from(walletTransactions)
    .where(eq(walletTransactions.userId, userId))
    .orderBy(desc(walletTransactions.id))
    .limit(safeLimit)
    .offset(offset);

  return {
    balancePaise: wallet.balancePaise,
    transactions,
    page: safePage,
    limit: safeLimit,
  };
}
