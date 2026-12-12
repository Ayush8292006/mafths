import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  X,
  RotateCcw,
  Coins,
  Package,
  Ban,
} from 'lucide-react';
import { api, normalizeStatus } from '../../lib/api';
import { useAuthStore } from '../../store/useAuthStore';
import { formatPrice, cn } from '../../lib/utils';

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Found a better price elsewhere',
  'Delivery time is too long',
  'Need to change shipping address / size',
  'Changed my mind',
];

const STATUS_PILL = {
  Placed: 'bg-marigold-100 text-marigold-700',
  Packed: 'bg-blue-50 text-blue-700',
  Shipped: 'bg-blue-100 text-blue-800',
  Delivered: 'bg-brand-50 text-brand-700',
  Cancelled: 'bg-red-50 text-red-700',
  'Return Requested': 'bg-red-50 text-red-700',
};

const STEP_INDEX = { Placed: 1, Packed: 2, Shipped: 3, Delivered: 4 };

export default function OrderHistoryList() {
  const { user } = useAuthStore();
  const [orders, setOrders] = useState([]);
  const [profile, setProfile] = useState(null);
  const [settings, setSettings] = useState({ supportEmail: 'care@mafth.in', autoBlockEnabled: true, autoBlockThreshold: 3 });

  const loadOrders = () => {
    api.get('/orders').then((rows) => {
      setOrders((rows || []).map((o) => ({
        ...o,
        id: o.id,
        orderNo: o.orderNo,
        customerId: o.customerUserId,
        status: normalizeStatus(o.status),
        amount: Math.round((o.totalPaidPaise || 0) / 100),
        payment: o.paymentMethod,
        product: o.items?.[0]?.title || `Order ${o.orderNo}`,
        image: o.items?.[0]?.image || '/images/logo.jpg',
        qty: (o.items || []).reduce((s, i) => s + (i.quantity || 1), 0) || 1,
        vendor: o.subOrders?.length > 1 ? `${o.subOrders.length} sellers` : 'MAFTH Seller',
        date: o.createdAt || new Date().toISOString(),
      })));
    }).catch(() => {});
  };

  useEffect(() => {
    loadOrders();
    api.get('/profile').then((p) => setProfile(p)).catch(() => {});
    api.get('/public-settings').then((s) => s && setSettings(s)).catch(() => {});
  }, []);

  const customers = profile ? [{ id: user?.id, status: profile.autoBlocked ? 'Blocked' : 'Active', consecutiveCancellations: profile.consecutiveCancellations }] : [];
  const cancelOrder = async (orderId, payload) => {
    const res = await api.post(`/orders/${orderId}/cancel`, {
      reasonCode: payload.reasonCode || 'CHANGE_OF_MIND',
      reasonText: payload.reason || payload.note || '',
      refundDestination: payload.refundTo === 'source' ? 'SOURCE' : payload.refundTo === 'bank' ? 'BANK' : 'WALLET',
    });
    loadOrders();
    api.get('/profile').then((p) => setProfile(p)).catch(() => {});
    let refundSummary = 'No payment was deducted (Cash on Delivery). Any redeemed coins have been restored.';
    if (res.refund) {
      const amt = `₹${((res.refund.amountPaise || 0) / 100).toFixed(2)}`;
      if (res.refund.status === 'FAILED') {
        refundSummary = `Gateway refund of ${amt} failed. Please retry or switch to MAFTH Wallet from Order Details.`;
      } else if (res.refund.destination === 'WALLET') {
        refundSummary = `${amt} has been credited instantly to your MAFTH Wallet.`;
      } else if (res.refund.destination === 'BANK') {
        refundSummary = `Refund of ${amt} queued for Bank/UPI transfer (5–7 working days).`;
      } else {
        refundSummary = `Refund of ${amt} initiated to your original payment method (5–7 working days).`;
      }
    }
    return { ...res, refundSummary };
  };
  const requestReturn = async (orderId, payload) => {
    const res = await api.post(`/orders/${orderId}/returns`, payload);
    loadOrders();
    return res;
  };

  const [filter, setFilter] = useState('All');
  const [expandedId, setExpandedId] = useState(null);
  const [cancelModalOrder, setCancelModalOrder] = useState(null);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);
  const [cancelNote, setCancelNote] = useState('');
  const [refundTo, setRefundTo] = useState('source');
  const [cancelError, setCancelError] = useState('');
  const [feedback, setFeedback] = useState('');

  const customerId = user?.id;
  const customerRec = customers.find((c) => c.id === customerId);
  const myOrders = orders.filter((o) => o.customerId === customerId);

  const threshold = settings.autoBlockThreshold || 3;
  const consec = customerRec?.consecutiveCancellations || 0;
  const showNearBlockWarning = settings.autoBlockEnabled && customerRec?.status !== 'Blocked' && consec >= threshold - 1 && consec > 0;

  const filtered = myOrders.filter((o) => {
    if (filter === 'Active') return ['Placed', 'Packed', 'Shipped'].includes(o.status);
    if (filter === 'Delivered') return o.status === 'Delivered';
    if (filter === 'Cancelled') return ['Cancelled', 'Return Requested'].includes(o.status);
    return true;
  });

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelModalOrder) return;
    setCancelError('');
    try {
      const res = await cancelOrder(
        cancelModalOrder.id,
        { reason: cancelReason, note: cancelNote, cancelledBy: 'Customer', refundTo },
        { name: user?.name || 'Customer', roleLabel: 'Customer' }
      );
      if (res) {
        setFeedback(
          res.autoBlocked
            ? `Order ${cancelModalOrder.orderNo} cancelled. Your account has been restricted due to repeated cancellations.`
            : `Order ${cancelModalOrder.orderNo} cancelled. ${res.refundSummary}`
        );
        setCancelModalOrder(null);
        setCancelNote('');
      }
    } catch (err) {
      setCancelError(err?.message || 'Unable to cancel this order.');
      loadOrders();
    }
  };

  return (
    <div className="space-y-4">
      {/* Account blocked notice */}
      {customerRec?.status === 'Blocked' && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2.5">
          <Ban className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div>
            <strong className="block font-bold">Account Restricted</strong>
            Your account is restricted due to repeated cancellations. Contact support at{' '}
            <a href={`mailto:${settings.supportEmail}`} className="underline font-semibold">
              {settings.supportEmail}
            </a>
            .
          </div>
        </div>
      )}

      {/* N-1 cancellation warning */}
      {showNearBlockWarning && (
        <div className="p-3.5 rounded-lg bg-marigold-50 border border-marigold-300 text-xs text-marigold-800 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 text-marigold-700" />
          <span>
            <strong>Heads up:</strong> You have {consec} recent cancellation{consec > 1 ? 's' : ''}. One more cancellation may restrict your account.
          </span>
        </div>
      )}

      {feedback && (
        <div className="p-3 rounded-lg bg-brand-50 border border-brand-200 text-xs text-brand-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="p-0.5 hover:text-black">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {['All', 'Active', 'Delivered', 'Cancelled'].map((tab) => {
          const count =
            tab === 'All'
              ? myOrders.length
              : tab === 'Active'
              ? myOrders.filter((o) => ['Placed', 'Packed', 'Shipped'].includes(o.status)).length
              : tab === 'Delivered'
              ? myOrders.filter((o) => o.status === 'Delivered').length
              : myOrders.filter((o) => ['Cancelled', 'Return Requested'].includes(o.status)).length;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors',
                filter === tab
                  ? 'bg-brand-700 text-white border-brand-700'
                  : 'bg-white text-grey-700 border-mist-300 hover:border-brand-600'
              )}
            >
              {tab} <span className="opacity-70 ml-1">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Compact Order Rows ("In Short") */}
      {filtered.length === 0 ? (
        <div className="p-10 text-center bg-mist-50 border border-mist-300 rounded-xl space-y-2">
          <Package className="w-8 h-8 text-grey-400 mx-auto" />
          <p className="text-sm font-semibold text-black">No orders in "{filter}"</p>
          <Link to="/" className="text-xs font-semibold text-brand-700 underline">
            Continue shopping
          </Link>
        </div>
      ) : (
        <div className="divide-y divide-mist-200 border border-mist-300 rounded-xl bg-white overflow-hidden">
          {filtered.map((ord) => {
            const isOpen = expandedId === ord.id;
            const extraItems = (ord.items?.length || 1) - 1;
            const hasShippedSub = (ord.subOrders || []).some((s) => ['SHIPPED', 'DELIVERED'].includes(String(s.status || '').toUpperCase()));
            const canCancel = !hasShippedSub && (ord.status === 'Placed' || ord.status === 'Packed');
            const canReturn = ord.status === 'Shipped' || ord.status === 'Delivered';
            const step = STEP_INDEX[ord.status] || 0;

            return (
              <div key={ord.id}>
                {/* Compact Row Header */}
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : ord.id)}
                  className="w-full p-3.5 sm:p-4 flex items-center gap-3 sm:gap-4 text-left hover:bg-mist-50 transition-colors"
                >
                  <div className="relative flex-shrink-0">
                    <img
                      src={ord.image}
                      alt={ord.product}
                      width={48}
                      height={56}
                      onError={(e) => { e.currentTarget.src = '/images/logo.jpg'; }}
                      className="w-12 h-14 rounded-md object-cover bg-mist-100 border border-mist-200"
                    />
                    {extraItems > 0 && (
                      <span className="absolute -bottom-1 -right-1 px-1.5 py-0.2 rounded-full bg-brand-900 text-white text-[9px] font-bold">
                        +{extraItems}
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs font-bold text-black">{ord.id}</span>
                      <span className="text-[11px] text-grey-500">
                        {new Date(ord.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-bold',
                          STATUS_PILL[ord.status] || 'bg-grey-100 text-grey-700'
                        )}
                      >
                        {ord.status}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm font-medium text-black truncate mt-0.5">{ord.product}</p>
                    <p className="text-[11px] text-grey-500 truncate">
                      Sold by <span className="font-semibold text-brand-700">{ord.vendor}</span> · {ord.payment}
                    </p>
                  </div>

                  <div className="text-right flex-shrink-0 flex items-center gap-2">
                    <div>
                      <div className="text-sm font-bold text-black">{formatPrice(ord.amount)}</div>
                    </div>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-grey-400" /> : <ChevronDown className="w-4 h-4 text-grey-400" />}
                  </div>
                </button>

                {/* Expanded Details & Timeline */}
                {isOpen && (
                  <div className="px-4 pb-4 pt-2 bg-mist-50/70 border-t border-mist-200 space-y-4 text-xs">
                    {/* Tracking Timeline */}
                    {step > 0 && (
                      <div className="grid grid-cols-4 gap-2 text-center text-[11px] pt-1">
                        {['Placed', 'Packed', 'Shipped', 'Delivered'].map((label, idx) => {
                          const done = idx + 1 <= step;
                          return (
                            <div key={label}>
                              <div className={cn('h-1.5 rounded-full mb-1.5', done ? 'bg-brand-700' : 'bg-mist-300')} />
                              <span className={done ? 'font-bold text-black' : 'text-grey-400'}>{label}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Line items */}
                    {ord.items?.length > 0 && (
                      <div className="space-y-1.5">
                        {ord.items.map((it, idx) => {
                          const qty = it.quantity ?? it.qty ?? 1;
                          const linePrice = it.lineTotalPaise != null
                            ? Math.round(it.lineTotalPaise / 100)
                            : it.unitPricePaise != null
                            ? Math.round((it.unitPricePaise * qty) / 100)
                            : Math.round((it.price || 0) * qty);
                          return (
                            <div key={idx} className="flex items-center justify-between gap-3 bg-white p-2.5 rounded-lg border border-mist-200">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={it.image || ord.image || '/images/logo.jpg'}
                                  alt={it.title}
                                  onError={(e) => { e.currentTarget.src = '/images/logo.jpg'; }}
                                  className="w-10 h-10 rounded object-cover border border-mist-200 flex-shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="font-medium text-black truncate">{it.title}</p>
                                  <p className="text-[11px] text-grey-500">Qty: {qty} · Size: {it.size || 'Standard'}</p>
                                </div>
                              </div>
                              <span className="font-bold text-black flex-shrink-0">{formatPrice(linePrice)}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Cancellation details if cancelled (Flipkart-style) */}
                    {ord.status === 'Cancelled' && (
                      <div className="p-4 rounded-xl bg-white border border-red-200 space-y-3">
                        <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                          <div>
                            <div className="h-1.5 rounded-full mb-1.5 bg-brand-700" />
                            <span className="font-bold text-black">Order Placed</span>
                          </div>
                          <div>
                            <div className="h-1.5 rounded-full mb-1.5 bg-red-600" />
                            <span className="font-bold text-red-700">Cancelled</span>
                          </div>
                          <div>
                            <div className="h-1.5 rounded-full mb-1.5 bg-brand-700" />
                            <span className="font-bold text-brand-700">
                              {ord.payment === 'COD' ? 'No Payment Deducted' : 'Refund Processed'}
                            </span>
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-red-50/70 text-red-900 space-y-1">
                          <div className="font-bold text-xs">
                            Order Cancelled ({ord.orderNo})
                          </div>
                          <p className="text-[11px] text-red-800">
                            {ord.cancelReasonText || ord.cancelReason || 'Cancelled as per customer request.'}
                          </p>
                          <p className="text-[11px] text-grey-700 pt-1">
                            {ord.payment === 'COD'
                              ? 'Since this was a Cash on Delivery order, no amount was charged.'
                              : 'Your refund has been initiated to your chosen destination (MAFTH Wallet / Original Payment Method / Bank Account).'}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-mist-200">
                      <span className="text-[11px] text-grey-500">
                        {ord.coinsRedeemed > 0 ? `Used ${ord.coinsRedeemed} MAFTH Coins · ` : ''}
                        Payment: <strong>{ord.payment}</strong>
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/orders/${ord.id}`} className="btn-primary !py-1.5 !px-3 text-xs">
                          View Order Details
                        </Link>
                        {ord.status === 'Pending Payment' && (
                          <Link to="/checkout" className="btn-primary text-xs py-1.5 px-3">
                            Retry payment
                          </Link>
                        )}
                        {canCancel && (
                          <Link
                            to={`/orders/${ord.id}/cancel`}
                            className="btn-ghost !py-1.5 !px-3 text-xs hover:!border-red-500 hover:!text-red-600"
                          >
                            Cancel order
                          </Link>
                        )}
                        <Link to={`/help?orderId=${ord.id}`} className="btn-ghost text-xs py-1.5 px-3">
                          Need help with this order?
                        </Link>
                        {canReturn && (
                          <button
                            type="button"
                            onClick={() => requestReturn(ord.id, 'Customer requested return', { name: user?.name || 'Customer', roleLabel: 'Customer' })}
                            className="btn-ghost !py-1.5 !px-3 text-xs"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Request return
                          </button>
                        )}
                        <Link to={`/help?order=${ord.id}`} className="text-brand-700 font-semibold hover:underline">
                          Need help?
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Cancel Order Modal */}
      {cancelModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setCancelModalOrder(null)} />
          <form
            onSubmit={handleConfirmCancel}
            className="relative bg-white rounded-xl border border-mist-300 shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-black">Cancel Order {cancelModalOrder.id}</h3>
                <p className="text-xs text-grey-500 mt-0.5 truncate max-w-[300px]">{cancelModalOrder.product}</p>
              </div>
              <button type="button" onClick={() => setCancelModalOrder(null)} className="p-1 rounded hover:bg-mist-100" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>

            {showNearBlockWarning && (
              <div className="p-2.5 rounded bg-marigold-50 border border-marigold-300 text-[11px] text-marigold-800">
                Warning: Cancelling this order may automatically restrict your account due to repeated cancellations.
              </div>
            )}

            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Reason for cancellation *</span>
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                required
                className="input mt-1 text-xs"
              >
                {CANCEL_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Additional note (optional)</span>
              <textarea
                value={cancelNote}
                onChange={(e) => setCancelNote(e.target.value)}
                placeholder="Any extra details…"
                className="input mt-1 min-h-[64px] text-xs"
              />
            </label>

            {/* Refund preview */}
            <div className="p-3 rounded-lg bg-mist-50 border border-mist-200 text-xs space-y-2">
              <div className="font-bold text-black">Refund details</div>
              {cancelModalOrder.payment === 'COD' ? (
                <p className="text-grey-600">Cash on Delivery order — no payment was collected, so nothing to refund.</p>
              ) : (
                <>
                  <p className="text-grey-600">
                    Prepaid amount <strong>{formatPrice(cancelModalOrder.amount)}</strong> will be refunded:
                  </p>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="refundTo" checked={refundTo === 'source'} onChange={() => setRefundTo('source')} className="accent-brand-700" />
                      <span>Original payment source (3–5 business days)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="refundTo" checked={refundTo === 'coins'} onChange={() => setRefundTo('coins')} className="accent-brand-700" />
                      <span>Instant refund to MAFTH Coins (+{cancelModalOrder.amount} coins)</span>
                    </label>
                  </div>
                </>
              )}
              {cancelModalOrder.coinsRedeemed > 0 && (
                <p className="text-brand-700 font-semibold">
                  +{cancelModalOrder.coinsRedeemed} redeemed MAFTH Coins will be refunded immediately.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-mist-200">
              <button type="button" onClick={() => setCancelModalOrder(null)} className="btn-ghost text-xs">
                Keep order
              </button>
              <button type="submit" className="px-4 py-2 rounded-md bg-red-600 text-white text-xs font-bold hover:bg-red-700">
                Confirm Cancellation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
