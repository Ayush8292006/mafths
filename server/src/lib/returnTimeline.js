// Flipkart-style return tracking for the customer. Pure function: built from the return row, its refund row
// and the status history, so the UI never has to guess what happens next.
const money = (paise) => `₹${((paise || 0) / 100).toFixed(2)}`;
const firstAt = (history, status) => {
  const row = history.filter((h) => h.status === status).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))[0];
  return row ? row.createdAt : null;
};

export function buildReturnTimeline({ ret, order, refund, history = [], itemTitle = 'your item' }) {
  const isCod = order?.paymentMethod === 'COD';
  const toSource = (refund?.destination || ret.refundDestination) === 'SOURCE';
  const rejected = ret.status === 'REJECTED';
  const cancelled = ret.status === 'CANCELLED';
  const approvedAt = firstAt(history, 'RETURN_APPROVED');
  const scheduledAt = firstAt(history, 'RETURN_PICKUP_SCHEDULED') || ret.pickupAt;
  const pickedAt = firstAt(history, 'RETURN_PICKED_UP');
  const pickedUp = !!pickedAt || ret.status === 'REFUNDED' || ret.status === 'RECEIVED';
  const approved = !!approvedAt || ['APPROVED', 'PICKUP_SCHEDULED', 'REFUNDED', 'RECEIVED'].includes(ret.status);
  const scheduled = ['PICKUP_SCHEDULED', 'REFUNDED', 'RECEIVED'].includes(ret.status) || !!firstAt(history, 'RETURN_PICKUP_SCHEDULED');
  const refundStarted = !!refund;
  const refundDone = refund?.status === 'PROCESSED';
  const refundFailed = refund?.status === 'FAILED';
  const amount = refund ? money(refund.amountPaise) : null;
  const destLabel = toSource ? 'your original payment method' : 'your MAFTH Wallet';

  const steps = [
    { key: 'REQUESTED', title: 'Return requested', done: true, at: ret.createdAt, message: `We have received your return request for ${itemTitle}.` },
    {
      key: 'APPROVED', title: 'Return approved', done: approved, at: approvedAt,
      message: approved ? 'Your return is approved. We will pick the item up from your delivery address.' : 'We are reviewing your request. You will get an update soon.',
    },
    {
      key: 'PICKUP_SCHEDULED', title: 'Pickup scheduled', done: scheduled, at: scheduledAt,
      message: scheduled
        ? `Pickup is scheduled${ret.pickupAwb ? ` (reference ${ret.pickupAwb})` : ''}. Please keep the item packed with its original tags and accessories.`
        : 'We will schedule the pickup once your return is approved.',
    },
    {
      key: 'PICKED_UP', title: 'Item picked up', done: pickedUp, at: pickedAt,
      message: pickedUp ? 'We have picked up your item.' : 'Your refund will be initiated only after the item is picked up.',
    },
    {
      key: 'REFUND_INITIATED', title: 'Refund initiated', done: refundStarted, at: refund?.createdAt || null,
      message: refundStarted
        ? `${amount} is being refunded to ${destLabel}.`
        : 'Refund starts right after pickup.',
    },
    {
      key: 'REFUND_COMPLETED', title: 'Refund completed', done: refundDone, at: refund?.processedAt || null,
      message: refundDone
        ? (toSource ? `${amount} has been sent to your original payment method. It can take 5–7 working days to show in your account.` : `${amount} has been added to your MAFTH Wallet.${isCod ? ' You can withdraw it to your bank / UPI from the Wallet page.' : ''}`)
        : refundFailed ? 'The refund could not be completed yet. Our team is retrying and you will be notified.'
        : refundStarted ? (toSource ? 'Waiting for your bank to confirm (5–7 working days).' : 'Almost there.') : 'We will let you know when the money is on its way.',
      failed: refundFailed,
    },
  ];

  let visible = steps;
  if (rejected) {
    visible = [steps[0], { key: 'REJECTED', title: 'Return rejected', done: true, failed: true, at: firstAt(history, 'RETURN_REJECTED'), message: ret.decisionNote || 'Your return request was not approved.' }];
  } else if (cancelled) {
    visible = [steps[0], { key: 'CANCELLED', title: 'Return cancelled', done: true, failed: true, at: firstAt(history, 'RETURN_CANCELLED'), message: 'You cancelled this return request.' }];
  }

  const current = visible.find((s) => !s.done);
  let headline;
  if (rejected) headline = 'Return rejected';
  else if (cancelled) headline = 'Return cancelled';
  else if (refundDone) headline = toSource ? 'Refund sent to your original payment method' : 'Refund added to your wallet';
  else if (refundStarted) headline = 'Refund initiated';
  else if (pickedUp) headline = 'Item picked up';
  else if (scheduled) headline = 'Pickup scheduled';
  else if (approved) headline = 'Return approved — pickup coming up';
  else headline = 'Return requested';

  const note = (!rejected && !cancelled && !pickedUp)
    ? 'Your refund will be initiated only after the item is picked up.'
    : null;
  return { headline, note, steps: visible.map((s) => ({ ...s, current: current ? current.key === s.key : false })) };
}
