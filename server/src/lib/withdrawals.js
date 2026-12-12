// Wallet -> bank / UPI withdrawals.
// Flow: COD refund lands in the MAFTH Wallet -> customer asks to withdraw (amount is HELD immediately)
// -> admin checks the masked details and clicks "Approve & Transfer" -> PAID (UTR stored).
// Reject / cancel / failed payout reverses the hold. Every step is idempotent and race-safe.
import crypto from 'node:crypto';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, withdrawalRequests, customerBankAccounts, users } from '../db/index.js';
import { HttpError } from '../util.js';
import { creditWallet, debitWallet, getOrCreateWallet } from './wallet.js';
import { decryptSecret, encryptSecret, maskUpi, maskAccountNumber } from './bankAccounts.js';
import { sendMail } from './mail.js';
import { logger } from './logger.js';

export const WD_MIN_PAISE = () => Math.max(100, Number(process.env.WITHDRAWAL_MIN_PAISE || 10000));
export const payoutProvider = () => (process.env.PAYOUT_PROVIDER === 'razorpayx' ? 'razorpayx' : 'manual');
const OPEN = ['PENDING', 'PROCESSING'];
const rupees = (p) => `₹${(p / 100).toFixed(2)}`;

const num = (r) => Number(r?.[0]?.[0]?.s ?? 0);

/** Only money that came from COD refunds can be withdrawn, and never more than the live wallet balance. */
export async function getWithdrawable(userId, tx = db) {
  const wallet = await getOrCreateWallet(userId, tx);
  const credits = num(await tx.execute(sql`
    SELECT COALESCE(SUM(wt.amount_paise), 0) AS s
    FROM wallet_transactions wt JOIN orders o ON o.id = wt.order_id
    WHERE wt.user_id = ${userId} AND wt.type = 'REFUND_CREDIT' AND o.payment_method = 'COD'`));
  const holds = num(await tx.execute(sql`
    SELECT COALESCE(SUM(amount_paise), 0) AS s FROM wallet_transactions
    WHERE user_id = ${userId} AND type IN ('WITHDRAWAL_HOLD', 'WITHDRAWAL_REVERSAL')`)); // hold = negative, reversal = positive
  const eligible = Math.max(0, credits + holds);
  return { balancePaise: wallet.balancePaise, withdrawablePaise: Math.max(0, Math.min(wallet.balancePaise, eligible)) };
}

export function publicWithdrawal(r) {
  if (!r) return null;
  return {
    id: r.id, amountPaise: r.amountPaise, status: r.status, bankSummary: r.bankSummary,
    utr: r.utr, note: r.note, provider: r.provider, createdAt: r.createdAt, processedAt: r.processedAt,
  };
}

export async function listUserWithdrawals(userId) {
  const rows = await db.select().from(withdrawalRequests).where(eq(withdrawalRequests.userId, userId)).orderBy(desc(withdrawalRequests.id)).limit(50);
  return rows.map(publicWithdrawal);
}

function snapshotOf(acc) {
  const accountNumber = acc.accountNumberEnc ? decryptSecret(acc.accountNumberEnc) : null;
  const upiId = acc.upiIdEnc ? decryptSecret(acc.upiIdEnc) : null;
  const summary = acc.type === 'UPI'
    ? `UPI ${maskUpi(upiId)} · ${acc.holderName}`
    : `${acc.bankName || 'Bank'} ${maskAccountNumber(acc.accountLast4)} · ${acc.holderName}`;
  const snap = { type: acc.type, holderName: acc.holderName, bankName: acc.bankName, ifsc: acc.ifsc, accountNumber, upiId };
  return { enc: encryptSecret(JSON.stringify(snap)), summary: summary.slice(0, 200) };
}

export async function requestWithdrawal({ userId, bankAccountId, amountPaise, idempotencyKey }) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new HttpError(400, 'Invalid amount', 'INVALID_AMOUNT');
  if (amountPaise < WD_MIN_PAISE()) {
    throw new HttpError(400, `Minimum withdrawal is ${rupees(WD_MIN_PAISE())}`, 'BELOW_MIN_WITHDRAWAL');
  }
  const key = idempotencyKey || `wd-${userId}-${crypto.randomBytes(8).toString('hex')}`;
  const [dup] = await db.select().from(withdrawalRequests).where(eq(withdrawalRequests.idempotencyKey, key));
  if (dup) {
    if (dup.userId !== userId) throw new HttpError(409, 'Duplicate request key', 'DUPLICATE_KEY');
    return dup;
  }

  const [acc] = await db.select().from(customerBankAccounts).where(and(
    eq(customerBankAccounts.id, Number(bankAccountId)), eq(customerBankAccounts.userId, userId), isNull(customerBankAccounts.deletedAt)));
  if (!acc) throw new HttpError(404, 'Bank account not found', 'BANK_ACCOUNT_NOT_FOUND');
  const { enc, summary } = snapshotOf(acc);

  const created = await db.transaction(async (tx) => {
    await getOrCreateWallet(userId, tx);
    await tx.execute(sql`SELECT id FROM wallets WHERE user_id = ${userId} FOR UPDATE`); // serialises requests per user

    const open = await tx.select({ id: withdrawalRequests.id }).from(withdrawalRequests)
      .where(and(eq(withdrawalRequests.userId, userId), inArray(withdrawalRequests.status, OPEN)));
    if (open.length) throw new HttpError(409, 'You already have a withdrawal in progress', 'WITHDRAWAL_IN_PROGRESS');

    const { withdrawablePaise } = await getWithdrawable(userId, tx);
    if (amountPaise > withdrawablePaise) {
      throw new HttpError(409, `You can withdraw up to ${rupees(withdrawablePaise)}`, 'EXCEEDS_WITHDRAWABLE');
    }

    const [ins] = await tx.insert(withdrawalRequests).values({
      userId, bankAccountId: acc.id, amountPaise, bankSnapshot: enc, bankSummary: summary,
      status: 'PENDING', provider: payoutProvider(), idempotencyKey: key,
    });
    await debitWallet({
      userId, amountPaise, type: 'WITHDRAWAL_HOLD', refKey: `wdhold-${ins.insertId}`,
      reason: `Withdrawal request #${ins.insertId} to ${summary}`,
    }, tx);
    const [row] = await tx.select().from(withdrawalRequests).where(eq(withdrawalRequests.id, ins.insertId));
    return row;
  });

  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (u) {
    await sendMail({
      to: u.email, subject: `Withdrawal request received — ${rupees(amountPaise)}`, template: 'withdrawal_requested',
      html: `<p>Hi ${u.name},</p><p>We received your request to withdraw <strong>${rupees(amountPaise)}</strong> to ${summary}. We will review and transfer it shortly.</p>`,
    });
  }
  return created;
}

async function releaseHold(tx, wd, why) {
  await creditWallet({
    userId: wd.userId, amountPaise: wd.amountPaise, type: 'WITHDRAWAL_REVERSAL', refKey: `wdrev-${wd.id}`,
    reason: `Withdrawal #${wd.id} ${why} — amount returned to wallet`,
  }, tx);
}

/** Moves an OPEN request to a final/closed state and returns the hold, atomically. */
async function closeAndRelease(id, from, to, { note, actorUserId = null }) {
  return db.transaction(async (tx) => {
    const [res] = await tx.update(withdrawalRequests)
      .set({ status: to, note: note || null, processedBy: actorUserId, processedAt: new Date() })
      .where(and(eq(withdrawalRequests.id, id), inArray(withdrawalRequests.status, from)));
    if (res.affectedRows !== 1) throw new HttpError(409, 'Request is not open anymore', 'WITHDRAWAL_NOT_OPEN');
    const [wd] = await tx.select().from(withdrawalRequests).where(eq(withdrawalRequests.id, id));
    await releaseHold(tx, wd, to.toLowerCase());
    return wd;
  });
}

async function notify(wd, subject, body) {
  const [u] = await db.select().from(users).where(eq(users.id, wd.userId));
  if (u) await sendMail({ to: u.email, subject, template: `withdrawal_${wd.status.toLowerCase()}`, html: `<p>Hi ${u.name},</p>${body}` });
}

export async function cancelWithdrawalByUser(userId, id) {
  const [wd0] = await db.select().from(withdrawalRequests).where(and(eq(withdrawalRequests.id, id), eq(withdrawalRequests.userId, userId)));
  if (!wd0) throw new HttpError(404, 'Withdrawal not found');
  if (wd0.status !== 'PENDING') throw new HttpError(409, 'Only pending requests can be cancelled', 'WITHDRAWAL_NOT_OPEN');
  const wd = await closeAndRelease(id, ['PENDING'], 'CANCELLED', { note: 'Cancelled by customer', actorUserId: null });
  return wd;
}

export async function rejectWithdrawal(id, { reason, actorUserId }) {
  const wd = await closeAndRelease(id, ['PENDING', 'PROCESSING'], 'REJECTED', { note: reason, actorUserId });
  await notify(wd, `Withdrawal rejected — ${rupees(wd.amountPaise)}`, `<p>Your withdrawal of <strong>${rupees(wd.amountPaise)}</strong> could not be processed: ${reason}. The amount is back in your MAFTH Wallet.</p>`);
  return wd;
}

export async function failWithdrawal(id, { reason, actorUserId }) {
  const wd = await closeAndRelease(id, ['PENDING', 'PROCESSING'], 'FAILED', { note: reason, actorUserId });
  await notify(wd, `Withdrawal failed — ${rupees(wd.amountPaise)}`, `<p>The transfer of <strong>${rupees(wd.amountPaise)}</strong> failed (${reason}). The amount is back in your MAFTH Wallet; please check your bank details and try again.</p>`);
  return wd;
}

/** Admin-only: decrypts the destination so the admin can pay it (manual mode). Caller must audit this. */
export async function revealWithdrawalDestination(id) {
  const [wd] = await db.select().from(withdrawalRequests).where(eq(withdrawalRequests.id, id));
  if (!wd) throw new HttpError(404, 'Withdrawal not found');
  return { id: wd.id, amountPaise: wd.amountPaise, status: wd.status, destination: JSON.parse(decryptSecret(wd.bankSnapshot)) };
}

// ---- payout providers ----
async function razorpayxCall(path, body, idemKey) {
  const id = process.env.RAZORPAYX_KEY_ID; const secret = process.env.RAZORPAYX_KEY_SECRET;
  if (!id || !secret) throw new HttpError(500, 'RazorpayX keys are not configured', 'PAYOUT_NOT_CONFIGURED');
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      ...(idemKey ? { 'X-Payout-Idempotency': idemKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, json?.error?.description || 'Payout provider error', 'PAYOUT_PROVIDER_ERROR');
  return json;
}
const mapPayoutStatus = (s) => (s === 'processed' ? 'PAID' : ['reversed', 'cancelled', 'rejected', 'failed'].includes(s) ? 'FAILED' : 'PROCESSING');

async function razorpayxPayout(wd, dest) {
  const account = process.env.RAZORPAYX_ACCOUNT_NUMBER;
  if (!account) throw new HttpError(500, 'RAZORPAYX_ACCOUNT_NUMBER is not configured', 'PAYOUT_NOT_CONFIGURED');
  const contact = await razorpayxCall('/contacts', { name: dest.holderName, type: 'customer', reference_id: `user-${wd.userId}` });
  const fund = await razorpayxCall('/fund_accounts', dest.type === 'UPI'
    ? { contact_id: contact.id, account_type: 'vpa', vpa: { address: dest.upiId } }
    : { contact_id: contact.id, account_type: 'bank_account', bank_account: { name: dest.holderName, ifsc: dest.ifsc, account_number: dest.accountNumber } });
  const payout = await razorpayxCall('/payouts', {
    account_number: account, fund_account_id: fund.id, amount: wd.amountPaise, currency: 'INR',
    mode: dest.type === 'UPI' ? 'UPI' : 'IMPS', purpose: 'refund', queue_if_low_balance: true,
    reference_id: `wd-${wd.id}`, narration: 'MAFTH refund',
  }, wd.idempotencyKey);
  return { providerRef: payout.id, utr: payout.utr || null, status: mapPayoutStatus(payout.status) };
}

/** ONE CLICK for the admin. manual: needs the UTR the admin got after paying. razorpayx: pays automatically. */
export async function approveAndTransfer(id, { actorUserId, utr }) {
  const [wd] = await db.select().from(withdrawalRequests).where(eq(withdrawalRequests.id, id));
  if (!wd) throw new HttpError(404, 'Withdrawal not found');
  if (wd.status !== 'PENDING') throw new HttpError(409, 'Request is not pending', 'WITHDRAWAL_NOT_OPEN');
  const provider = payoutProvider();
  let out = { status: 'PAID', utr: utr || null, providerRef: null };

  if (provider === 'manual') {
    if (!utr || String(utr).trim().length < 6) throw new HttpError(400, 'Enter the UTR / transaction reference of the transfer you made', 'UTR_REQUIRED');
  }

  // claim the request first so a double click can never pay twice
  const [claim] = await db.update(withdrawalRequests)
    .set({ status: provider === 'manual' ? 'PAID' : 'PROCESSING', provider, utr: utr ? String(utr).trim() : null, processedBy: actorUserId, processedAt: new Date() })
    .where(and(eq(withdrawalRequests.id, id), eq(withdrawalRequests.status, 'PENDING')));
  if (claim.affectedRows !== 1) throw new HttpError(409, 'Request is not pending', 'WITHDRAWAL_NOT_OPEN');

  if (provider === 'razorpayx') {
    try {
      const dest = JSON.parse(decryptSecret(wd.bankSnapshot));
      out = await razorpayxPayout(wd, dest);
      if (out.status === 'FAILED') {
        await db.update(withdrawalRequests).set({ status: 'PROCESSING' }).where(eq(withdrawalRequests.id, id));
        await failWithdrawal(id, { reason: 'Payout was rejected by the bank/provider', actorUserId });
        throw new HttpError(502, 'Payout failed; amount returned to the customer wallet', 'PAYOUT_FAILED');
      }
      await db.update(withdrawalRequests).set({ status: out.status, providerRef: out.providerRef, utr: out.utr }).where(eq(withdrawalRequests.id, id));
    } catch (err) {
      if (err.code === 'PAYOUT_FAILED') throw err;
      // provider unreachable / misconfigured: nothing was paid -> put it back to PENDING for a retry
      logger.error({ err: err.message, id }, 'payout call failed');
      await db.update(withdrawalRequests).set({ status: 'PENDING', processedBy: null, processedAt: null, note: String(err.message).slice(0, 280) }).where(and(eq(withdrawalRequests.id, id), eq(withdrawalRequests.status, 'PROCESSING')));
      throw err;
    }
  }

  const [done] = await db.select().from(withdrawalRequests).where(eq(withdrawalRequests.id, id));
  if (done.status === 'PAID') {
    await notify(done, `Withdrawal paid — ${rupees(done.amountPaise)}`, `<p><strong>${rupees(done.amountPaise)}</strong> has been transferred to ${done.bankSummary}.${done.utr ? ` Reference (UTR): <strong>${done.utr}</strong>.` : ''}</p>`);
  }
  return done;
}

/** razorpayx: refresh a PROCESSING payout. */
export async function syncWithdrawal(id, { actorUserId }) {
  const [wd] = await db.select().from(withdrawalRequests).where(eq(withdrawalRequests.id, id));
  if (!wd) throw new HttpError(404, 'Withdrawal not found');
  if (wd.status !== 'PROCESSING' || !wd.providerRef) return wd;
  const p = await razorpayxCall(`/payouts/${wd.providerRef}`);
  const st = mapPayoutStatus(p.status);
  if (st === 'PAID') {
    await db.update(withdrawalRequests).set({ status: 'PAID', utr: p.utr || wd.utr, processedAt: new Date() }).where(and(eq(withdrawalRequests.id, id), eq(withdrawalRequests.status, 'PROCESSING')));
    const [done] = await db.select().from(withdrawalRequests).where(eq(withdrawalRequests.id, id));
    await notify(done, `Withdrawal paid — ${rupees(done.amountPaise)}`, `<p><strong>${rupees(done.amountPaise)}</strong> has been transferred to ${done.bankSummary}.</p>`);
    return done;
  }
  if (st === 'FAILED') return failWithdrawal(id, { reason: 'Payout failed at the bank/provider', actorUserId });
  return wd;
}

export async function listAdminWithdrawals({ status } = {}) {
  const q = db.select({ w: withdrawalRequests, name: users.name, email: users.email })
    .from(withdrawalRequests).innerJoin(users, eq(users.id, withdrawalRequests.userId));
  const rows = await (status ? q.where(eq(withdrawalRequests.status, status)) : q).orderBy(desc(withdrawalRequests.id)).limit(200);
  return rows.map(({ w, name, email }) => ({ ...publicWithdrawal(w), userId: w.userId, customerName: name, customerEmail: email }));
}
