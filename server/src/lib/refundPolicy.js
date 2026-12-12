// Central refund-destination policy (the REAL guard — the UI only mirrors it).
// Business rules:
//   * ONLINE orders: the customer picks MAFTH Wallet or the ORIGINAL payment method (card / UPI / netbanking, via Razorpay).
//   * COD orders: refunds always go to the MAFTH Wallet; the customer can then withdraw it to a bank / UPI (lib/withdrawals.js).
// Switches (read at call time so they can be flipped without a rebuild):
//   ALLOW_SOURCE_REFUND=false -> turn OFF refunds to the original payment method (default: ON for online orders)
//   ALLOW_BANK_REFUND=true    -> direct bank refunds (default OFF; COD uses the withdrawal flow instead)
import { HttpError } from '../util.js';

export const refundFlags = () => ({
  allowSource: process.env.ALLOW_SOURCE_REFUND !== 'false',
  allowBank: process.env.ALLOW_BANK_REFUND === 'true',
});

export function normalizeDestination(dest) {
  if (!dest || dest === 'COINS') return 'WALLET';
  return String(dest).toUpperCase();
}

/** Returns the normalized destination or throws a 400. Use at request time, BEFORE any state changes. */
export function assertRefundDestinationAllowed(order, requested) {
  const dest = normalizeDestination(requested);
  const flags = refundFlags();
  if (dest === 'WALLET') return 'WALLET';
  if (dest === 'SOURCE') {
    if (order?.paymentMethod === 'COD') {
      throw new HttpError(400, 'COD orders cannot be refunded to original source', 'COD_SOURCE_NOT_ALLOWED');
    }
    if (!flags.allowSource) {
      throw new HttpError(400, 'Refunds to the original payment method are switched off; the amount is credited to your MAFTH Wallet', 'REFUND_DESTINATION_NOT_ALLOWED');
    }
    return 'SOURCE';
  }
  if (dest === 'BANK') {
    if (!flags.allowBank) {
      throw new HttpError(400, 'Refunds are credited to your MAFTH Wallet. You can withdraw wallet money to your bank from the Wallet page.', 'REFUND_DESTINATION_NOT_ALLOWED');
    }
    return 'BANK';
  }
  throw new HttpError(400, 'Invalid refund destination', 'INVALID_REFUND_DESTINATION');
}

/** For rows saved earlier (legacy BANK/SOURCE): fall back to WALLET instead of failing. */
export function coerceStoredDestination(order, stored) {
  try {
    return assertRefundDestinationAllowed(order, stored);
  } catch {
    return 'WALLET';
  }
}
