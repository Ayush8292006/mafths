import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { api } from '../../lib/api';

const BANK_REFUND_ENABLED = import.meta.env.VITE_ENABLE_BANK_REFUND === 'true';
const SOURCE_REFUND_ENABLED = import.meta.env.VITE_ENABLE_SOURCE_REFUND !== 'false'; // ON by default (online orders); mirror of server ALLOW_SOURCE_REFUND

export default function ReturnRequestPage() {
  const { id, itemId } = useParams();
  const navigate = useNavigate();

  const [order, setOrder] = useState(null);
  const [reasons, setReasons] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [reasonCode, setReasonCode] = useState('');
  const [reasonText, setReasonText] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [refundDestination, setRefundDestination] = useState('WALLET');
  const [bankAccountId, setBankAccountId] = useState('');
  const [imagesText, setImagesText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get(`/orders/${id}`),
      api.get('/return-reasons'),
      api.get('/profile/bank-accounts').catch(() => []),
    ]).then(([ord, rsn, banks]) => {
      setOrder(ord);
      setReasons(rsn || []);
      if (rsn?.length) setReasonCode(rsn[0].code);
      setBankAccounts(banks || []);
      if (banks?.length) setBankAccountId(String(banks[0].id));
      setRefundDestination(ord?.paymentMethod === 'ONLINE' && SOURCE_REFUND_ENABLED ? 'SOURCE' : 'WALLET');
    }).catch((e) => setError(e.message || 'Failed to load'));
  }, [id]);

  const item = order?.items?.find((i) => String(i.id) === String(itemId));
  const selectedReason = reasons.find((r) => r.code === reasonCode);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const images = imagesText.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 4);
      await api.post(`/orders/${id}/returns`, {
        orderItemId: Number(itemId),
        quantity: Number(quantity),
        reasonCode,
        reasonText,
        refundDestination,
        ...(refundDestination === 'BANK' && bankAccountId ? { bankAccountId: Number(bankAccountId) } : {}),
        images,
      });
      navigate('/returns', { state: { justRequested: true } });
    } catch (err) {
      setError(err.message || 'Return request failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (!order || !item) return <div className="max-w-2xl mx-auto p-6 text-sm text-gray-500">{error || 'Loading...'}</div>;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
      <Link to={`/orders/${id}`} className="inline-flex items-center gap-2 text-sm text-brand-700 hover:underline">
        <ArrowLeft className="w-4 h-4" /> Back to Order {order.orderNo}
      </Link>
        <h1 className="text-xl font-bold text-gray-900">Request Return: {item.title}</h1>
      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
        How it works: we review your request, schedule a pickup from your address, and <b>initiate your refund after the item is picked up</b>. You will see every update on the My Returns page and by email.
      </div>
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      <form onSubmit={handleSubmit} className="bg-white border rounded-xl p-5 space-y-4">
        <div>
          <label className="block text-sm font-semibold mb-1">Quantity (max {item.quantity - (item.refundedQty || 0)})</label>
          <input type="number" min={1} max={item.quantity - (item.refundedQty || 0)} value={quantity} onChange={(e) => setQuantity(e.target.value)} className="border rounded-lg p-2 text-sm w-28" />
        </div>

        <div>
          <label className="block text-sm font-semibold mb-1">Reason</label>
          <select value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} className="border rounded-lg p-2.5 text-sm w-full">
            {reasons.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
          </select>
          <textarea value={reasonText} onChange={(e) => setReasonText(e.target.value)} placeholder="Describe the issue..." className="mt-2 w-full border rounded-lg p-2.5 text-sm" rows={3} />
        </div>

        <div>
          <label className="block text-sm font-semibold mb-1">Photo URLs {selectedReason?.requiresPhoto ? '(Required, comma-separated)' : '(Optional)'}</label>
          <input type="text" value={imagesText} onChange={(e) => setImagesText(e.target.value)} placeholder="https://..." className="border rounded-lg p-2 text-sm w-full" />
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-semibold">Refund Destination</label>
          {order.paymentMethod === 'ONLINE' && SOURCE_REFUND_ENABLED && (
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="dest" value="SOURCE" checked={refundDestination === 'SOURCE'} onChange={() => setRefundDestination('SOURCE')} />
              <span>Original payment method (card / UPI / bank you paid with, 5–7 working days)</span>
            </label>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="dest" value="WALLET" checked={refundDestination === 'WALLET'} onChange={() => setRefundDestination('WALLET')} />
            <span>MAFTH Wallet (Instant){order.paymentMethod === 'COD' ? ' — withdraw to your bank/UPI later from the Wallet page' : ''}</span>
          </label>
          {BANK_REFUND_ENABLED && order.paymentMethod === 'COD' && (
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="dest" value="BANK" checked={refundDestination === 'BANK'} onChange={() => setRefundDestination('BANK')} />
              <span>Bank Account / UPI</span>
            </label>
          )}
          {BANK_REFUND_ENABLED && refundDestination === 'BANK' && bankAccounts.length > 0 && (
            <select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} className="border rounded-lg p-2 text-sm w-full">
              {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.holderName} · {b.maskedAccount || b.maskedUpi}</option>)}
            </select>
          )}
        </div>

        <button type="submit" disabled={submitting} className="w-full py-2.5 rounded-lg bg-brand-600 text-white font-semibold text-sm hover:bg-brand-700 disabled:opacity-50">
          {submitting ? 'Submitting...' : 'Submit Return Request'}
        </button>
      </form>
    </div>
  );
}
