import { db, settings } from '../db/index.js';

export const DEFAULT_SETTINGS = {
  platformName: 'MAFTH', supportEmail: 'care@mafth.in', defaultCommissionBps: 1200, payoutCycle: 'Weekly',
  codEnabled: true, codLimitPaise: 500000, vendorSelfSignup: true, maintenanceMode: false,
  // fees / tax (paise & basis points)
  platformFeePaise: 2000, offerFeePaise: 0, gstBps: 1800, shippingPaise: 0, freeShippingAbovePaise: 0,
  // coins
  coinsEnabled: true, coinEarnRate: 2, coinRedemptionCap: 20, coinSignupBonus: 100, coinReviewBonus: 25, coinExpiryDays: 180, refundCoinBonusPct: 0,
  // auto-block
  autoBlockEnabled: true, autoBlockThreshold: 3, autoBlockWindowDays: 30,
  // returns & refunds & wallet
  returnWindowDays: 7, reservationMinutes: 15, returnShippingDeductionPaise: 0, returnAutoRejectDays: 14,
  walletEnabled: true, walletPayAtCheckout: true, walletWithdrawEnabled: false,
  bankRefundEnabled: true, bankRefundMinPaise: 0, bankRefundSlaDays: 5,
  refundPolicy: {
    platformFeeRefundable: false,
    offerFeeRefundable: false,
    platformFeeOnPartialCancel: 'once',
    proportionalShippingOnFullCancel: true,
    gstOnRefundableAmount: true,
  },
  seoTitle: 'MAFTH — Every brand has an origin. Discover yours.',
  seoDescription: 'Discover verified independent Indian brands across fashion, footwear, horology, home ceramics, and electronics on MAFTH.',
};

let cache = null; let cachedAt = 0;
export async function getSettings(force = false) {
  if (!force && cache && Date.now() - cachedAt < 3000) return cache;
  const rows = await db.select().from(settings);
  cache = { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  cachedAt = Date.now();
  return cache;
}
export async function updateSettings(patch) {
  const allowed = Object.keys(DEFAULT_SETTINGS);
  for (const [k, v] of Object.entries(patch)) {
    if (!allowed.includes(k)) continue;
    await db.insert(settings).values({ key: k, value: v }).onDuplicateKeyUpdate({ set: { value: v } });
  }
  return getSettings(true);
}
