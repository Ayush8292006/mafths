import { describe, it, expect } from 'vitest';
import Razorpay from 'razorpay';

const keyId = process.env.RAZORPAY_KEY_ID || '';
const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
const hasTestKeys = keyId.startsWith('rzp_test_') && Boolean(keySecret);

describe('Real Razorpay Test API integration', () => {
  it.skipIf(!hasTestKeys)('creates and fetches a real Razorpay test order using server/.env keys', async () => {
    const rz = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const created = await rz.orders.create({
      amount: 100,
      currency: 'INR',
      receipt: `vitest-${Date.now()}`,
    });
    expect(created.id).toMatch(/^order_/);
    expect(created.amount).toBe(100);

    const fetched = await rz.orders.fetch(created.id);
    expect(fetched.id).toBe(created.id);
    expect(fetched.currency).toBe('INR');
  });
});
