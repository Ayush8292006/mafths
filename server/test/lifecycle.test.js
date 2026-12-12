import { describe, it, expect } from 'vitest';
import { calculateRefundBreakdown } from '../src/lib/refunds.js';
import { encryptSecret, decryptSecret, maskAccountNumber, maskUpi, validateBankPayload } from '../src/lib/bankAccounts.js';

describe('Refund breakdown calculation', () => {
  const order = {
    subtotalPaise: 100000, // ₹1000
    discountPaise: 0,
    shippingPaise: 4900,   // ₹49
    platformFeePaise: 2000, // ₹20
    offerFeePaise: 500,     // ₹5
    gstPaise: 5000,         // ₹50
    coinsRedeemed: 100,     // ₹100
    coinsEarned: 20,
    coinsEarnedCredited: true,
    totalPaidPaise: 102400, // 100000 + 4900 + 2000 + 500 + 5000 - 10000
  };

  it('deducts non-refundable platform & offer fees on whole-order cancel and restores coins', () => {
    const b = calculateRefundBreakdown(order, { wholeOrder: true });
    expect(b.nonRefundablePlatformFeePaise).toBe(2000);
    expect(b.nonRefundableOfferFeePaise).toBe(500);
    expect(b.refundablePaise).toBe(99900); // 102400 - 2500
    expect(b.coinsToRestore).toBe(100);
    expect(b.coinsToReverse).toBe(20);
  });

  it('respects settings.refundPolicy when platformFeeRefundable is true', () => {
    const b = calculateRefundBreakdown(order, {
      wholeOrder: true,
      settings: { refundPolicy: { platformFeeRefundable: true, offerFeeRefundable: true } },
    });
    expect(b.nonRefundablePlatformFeePaise).toBe(0);
    expect(b.nonRefundableOfferFeePaise).toBe(0);
    expect(b.refundablePaise).toBe(102400);
  });

  it('applies discountSharePaise and returnShippingDeductionPaise on partial return', () => {
    const b = calculateRefundBreakdown(order, {
      wholeOrder: false,
      isLastActiveSubOrder: false,
      items: [{ lineTotalPaise: 50000, discountSharePaise: 5000 }],
      returnShippingDeductionPaise: 4900,
    });
    expect(b.itemsPaise).toBe(45000);
    expect(b.gstPaise).toBe(2500);
    expect(b.refundablePaise).toBe(42600); // 45000 + 2500 - 4900
  });
});

describe('Bank account encryption & validation', () => {
  it('encrypts and decrypts account number with AES-256-GCM', () => {
    const enc = encryptSecret('123456789012');
    expect(enc).not.toContain('123456789012');
    expect(decryptSecret(enc)).toBe('123456789012');
  });

  it('masks account numbers and UPI IDs', () => {
    expect(maskAccountNumber('9012')).toBe('XXXXXX9012');
    expect(maskUpi('kabir.mehta@okaxis')).toBe('ka***@okaxis');
  });

  it('validates IFSC, account number, and confirmation match', () => {
    expect(() =>
      validateBankPayload({
        type: 'BANK',
        holderName: 'Kabir Mehta',
        accountNumber: '123456789012',
        confirmAccountNumber: '123456789012',
        ifsc: 'HDFC0001234',
      })
    ).not.toThrow();

    expect(() =>
      validateBankPayload({
        type: 'BANK',
        holderName: 'Kabir Mehta',
        accountNumber: '123456789012',
        confirmAccountNumber: '999999999999',
        ifsc: 'HDFC0001234',
      })
    ).toThrow();

    expect(() =>
      validateBankPayload({
        type: 'BANK',
        holderName: 'Kabir Mehta',
        accountNumber: '123456789012',
        confirmAccountNumber: '123456789012',
        ifsc: 'INVALID',
      })
    ).toThrow();
  });
});
