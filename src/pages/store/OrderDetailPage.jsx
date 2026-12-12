import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Package, RotateCcw, XCircle, CheckCircle2, Clock } from 'lucide-react';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/utils';

// Short, Flipkart-style status line for a return, shown right under the item. Mirrors server/lib/returnTimeline.js.
function returnStatusLine(ret, refund) {
  if (!ret || ret.status === 'CANCELLED') return null;
  const toSource = (refund?.destination || ret.refundDestination) === 'SOURCE';
  if (ret.status === 'REJECTED') return { tone: 'red', title: 'Return rejected', text: ret.decisionNote || 'Your return request was not approved.' };
  if (refund?.status === 'PROCESSED') return { tone: 'green', title: 'Refund completed', text: toSource ? 'Sent to your original payment method. It can take 5–7 working days to show in your account.' : 'Added to your MAFTH Wallet.' };
  if (refund) return { tone: 'blue', title: 'Refund initiated', text: toSource ? 'Waiting for your bank to confirm (5–7 working days).' : 'Your refund is being processed.' };
  if (ret.status === 'PICKUP_SCHEDULED') return { tone: 'amber', title: 'Pickup scheduled', text: 'Keep the item packed. Your refund will be initiated only after the item is picked up.' };
  if (ret.status === 'APPROVED') return { tone: 'amber', title: 'Return approved', text: 'Pickup will be scheduled soon. Your refund will be initiated only after the item is picked up.' };
  return { tone: 'amber', title: 'Return requested', text: 'We are reviewing your request. Your refund will be initiated only after the item is picked up.' };
}
const TONES = { amber: 'bg-amber-50 border-amber-200 text-amber-800', green: 'bg-green-50 border-green-200 text-green-800', blue: 'bg-blue-50 border-blue-200 text-blue-800', red: 'bg-red-50 border-red-200 text-red-700' };
const DEST_LABEL = { WALLET: 'MAFTH Wallet', SOURCE: 'Original payment method', BANK: 'Bank account' };
const REFUND_LABEL = { PROCESSED: 'Completed', INITIATED: 'Initiated', PENDING: 'In progress', FAILED: 'Retrying' };

export default function OrderDetailPage() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api.get(`/orders/${id}`)
      .then((d) => setOrder(d))
      .catch((e) => setError(e.message || 'Failed to load order'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="max-w-4xl mx-auto p-6 text-sm text-gray-500">Loading order details...</div>;
  if (error || !order) return <div className="max-w-4xl mx-auto p-6 text-sm text-red-600">{error || 'Order not found'}</div>;

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/orders" className="inline-flex items-center gap-2 text-sm text-brand-700 hover:underline">
          <ArrowLeft className="w-4 h-4" /> Back to My Orders
        </Link>
        <span className="text-xs px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 font-semibold">{order.status}</span>
      </div>

      <div className="bg-white border rounded-xl p-5 space-y-2">
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-gray-900">Order {order.orderNo}</h1>
            <p className="text-xs text-gray-500">Placed on {new Date(order.createdAt).toLocaleString('en-IN')} · {order.paymentMethod} ({order.paymentStatus})</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-gray-500">Total Paid</p>
            <p className="text-lg font-bold text-gray-900">{formatPrice(Math.round((order.totalPaidPaise || 0) / 100))}</p>
          </div>
        </div>
        {order.cancelReasonCode && (
          <div className="mt-2 p-3 bg-red-50 border border-red-100 rounded-lg text-xs text-red-700">
            Cancelled by {order.cancelledBy} · Reason: {order.cancelReasonCode} {order.cancelReasonText ? `— ${order.cancelReasonText}` : ''}
          </div>
        )}
      </div>

      <div className="space-y-4">
        {(order.subOrders || []).map((sub) => {
          const canCancel = ['PLACED', 'PACKED'].includes(sub.status);
          const canReturn = sub.status === 'DELIVERED';
          return (
            <div key={sub.id} className="bg-white border rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-brand-600" />
                  <span className="font-semibold text-sm">{sub.subNo}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-700">{sub.status}</span>
                </div>
                <div className="flex items-center gap-2">
                  {canCancel && (
                    <Link to={`/orders/${order.id}/cancel?subOrderId=${sub.id}`} className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50">
                      <XCircle className="w-3.5 h-3.5" /> Cancel
                    </Link>
                  )}
                </div>
              </div>

              <div className="divide-y">
                {(sub.items || []).map((item) => {
                  const ret = (order.returns || []).filter((r) => r.orderItemId === item.id && r.status !== 'CANCELLED').sort((a, b) => b.id - a.id)[0];
                  const line = returnStatusLine(ret, ret ? (order.refunds || []).find((r) => r.returnId === ret.id) : null);
                  return (
                  <div key={item.id} className="py-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      {item.image && <img src={item.image} alt={item.title} className="w-12 h-12 rounded object-cover border" />}
                      <div>
                        <p className="text-sm font-medium text-gray-900">{item.title}</p>
                        <p className="text-xs text-gray-500">Qty: {item.quantity} · {item.size} · {item.color}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold">{formatPrice(Math.round((item.lineTotalPaise || 0) / 100))}</span>
                      {(order.returns || []).some((r) => r.orderItemId === item.id && r.status !== 'CANCELLED') && (
                        <Link to="/returns" className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-amber-200 text-amber-700 hover:bg-amber-50">
                          <RotateCcw className="w-3.5 h-3.5" /> Track return
                        </Link>
                      )}
                      {canReturn && item.quantity > (item.refundedQty || 0) && (
                        <Link to={`/orders/${order.id}/return/${item.id}`} className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-brand-200 text-brand-700 hover:bg-brand-50">
                          <RotateCcw className="w-3.5 h-3.5" /> Return
                        </Link>
                      )}
                    </div>
                  </div>
                  {line && (
                    <div className={`mt-2 p-2.5 rounded-lg border text-xs ${TONES[line.tone]}`}>
                      <p className="font-semibold">{line.title}</p>
                      <p>{line.text}</p>
                    </div>
                  )}
                  </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {(order.refunds || []).length > 0 && (
        <div className="bg-white border rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-gray-900">Refund Tracker</h2>
          <div className="space-y-2">
            {order.refunds.map((ref) => (
              <div key={ref.id} className="flex items-center justify-between p-3 rounded-lg bg-gray-50 text-xs">
                <div className="flex items-center gap-2">
                  {ref.status === 'PROCESSED' ? <CheckCircle2 className="w-4 h-4 text-green-600" /> : <Clock className="w-4 h-4 text-amber-600" />}
                  <div>
                    <p className="font-semibold text-gray-900">{formatPrice(Math.round((ref.amountPaise || 0) / 100))} → {DEST_LABEL[ref.destination] || ref.destination}</p>
                    <p className="text-gray-500">{ref.reason} {ref.payoutReference ? `· Ref: ${ref.payoutReference}` : ''}</p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded font-semibold bg-white border">{REFUND_LABEL[ref.status] || ref.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white border rounded-xl p-5 space-y-2 text-xs">
        <h2 className="text-sm font-bold text-gray-900 mb-2">Price Breakdown</h2>
        <div className="flex justify-between"><span>Items Subtotal</span><span>{formatPrice(Math.round((order.subtotalPaise || 0) / 100))}</span></div>
        <div className="flex justify-between"><span>Shipping</span><span>{formatPrice(Math.round((order.shippingPaise || 0) / 100))}</span></div>
        <div className="flex justify-between"><span>Platform Fee (non-refundable)</span><span>{formatPrice(Math.round((order.platformFeePaise || 0) / 100))}</span></div>
        <div className="flex justify-between"><span>Offer Fee (non-refundable)</span><span>{formatPrice(Math.round((order.offerFeePaise || 0) / 100))}</span></div>
        <div className="flex justify-between"><span>GST</span><span>{formatPrice(Math.round((order.gstPaise || 0) / 100))}</span></div>
        {order.coinsRedeemed > 0 && <div className="flex justify-between text-green-700"><span>Coins Redeemed</span><span>-{order.coinsRedeemed} coins</span></div>}
        <div className="flex justify-between font-bold text-sm border-t pt-2"><span>Total</span><span>{formatPrice(Math.round((order.totalPaidPaise || 0) / 100))}</span></div>
      </div>
    </div>
  );
}
