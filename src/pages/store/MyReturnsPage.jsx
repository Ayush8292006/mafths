import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { RotateCcw, Info, CheckCircle2 } from 'lucide-react';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/utils';
import ReturnTimeline from '../../components/storefront/ReturnTimeline';

const CANCELLABLE = ['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED'];

export default function MyReturnsPage() {
  const location = useLocation();
  const [returnsList, setReturnsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const justRequested = Boolean(location.state?.justRequested);

  const load = () => {
    setLoading(true);
    api.get('/returns').then((d) => setReturnsList(d || [])).catch((e) => setError(e.message || 'Could not load your returns')).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const cancelReturn = async (id) => {
    setError('');
    try {
      await api.post(`/returns/${id}/cancel`);
    } catch (e) {
      setError(e.message || 'Could not cancel this return');
    }
    load();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2"><RotateCcw className="w-5 h-5 text-brand-600" /> My Returns &amp; Refunds</h1>
        <Link to="/orders" className="text-sm text-brand-700 hover:underline">My Orders</Link>
      </div>

      {justRequested && (
        <div className="p-4 bg-green-50 border border-green-200 rounded-xl text-sm text-green-800 flex gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <div>
            <p className="font-semibold">Your return request has been placed.</p>
            <p className="text-xs">We will keep you updated here and by email. <b>Your refund will be initiated only after the item is picked up.</b></p>
          </div>
        </div>
      )}
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      {loading ? (
        <p className="text-sm text-gray-500">Loading returns...</p>
      ) : returnsList.length === 0 ? (
        <div className="bg-white border rounded-xl p-8 text-center text-sm text-gray-500">No return requests yet.</div>
      ) : (
        <div className="space-y-4">
          {returnsList.map((r) => (
            <div key={r.id} className="bg-white border rounded-xl p-4 space-y-4">
              <div className="flex gap-3">
                {r.item?.image && <img src={r.item.image} alt="" className="w-14 h-14 rounded-lg object-cover border" />}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-gray-900 truncate">{r.item?.title || `Return #${r.id}`}</p>
                  <p className="text-xs text-gray-500">Return #{r.id} · Order {r.orderNo || r.orderId} · Qty {r.quantity}</p>
                  <p className="text-xs text-gray-500">Reason: {String(r.reasonCode || r.reason || '').replace(/_/g, ' ').toLowerCase()}</p>
                </div>
                <div className="text-right">
                  <span className="text-xs px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 font-semibold whitespace-nowrap">{r.tracking?.headline || r.status}</span>
                  {r.refund && <p className="text-xs font-semibold text-gray-900 mt-1">{formatPrice(Math.round((r.refund.amountPaise || 0) / 100))}</p>}
                </div>
              </div>

              {r.tracking?.note && (
                <div className="flex gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" /> <span>{r.tracking.note}</span>
                </div>
              )}

              <ReturnTimeline tracking={r.tracking} />

              <div className="flex items-center justify-between">
                {r.refund && r.paymentMethod === 'COD' && r.refund.status === 'PROCESSED' && r.refund.destination === 'WALLET' ? (
                  <Link to="/wallet" className="text-xs text-brand-700 font-semibold hover:underline">Withdraw wallet money to your bank →</Link>
                ) : <span />}
                {CANCELLABLE.includes(r.status) && (
                  <button onClick={() => cancelReturn(r.id)} className="text-xs text-red-600 hover:underline">Cancel Return</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
