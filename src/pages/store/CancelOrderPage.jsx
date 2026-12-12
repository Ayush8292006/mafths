import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft, AlertTriangle, CheckCircle2, Coins, Landmark, CreditCard, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/utils';

const BANK_REFUND_ENABLED = import.meta.env.VITE_ENABLE_BANK_REFUND === 'true';
const SOURCE_REFUND_ENABLED = import.meta.env.VITE_ENABLE_SOURCE_REFUND !== 'false'; // ON by default (online orders); mirror of server ALLOW_SOURCE_REFUND

export default function CancelOrderPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const subOrderId = searchParams.get('subOrderId');
  const navigate = useNavigate();

  const [order, setOrder] = useState(null);
  const [reasons, setReasons] = useState([]);
  const [preview, setPreview] = useState(null);
  const [bankAccounts, setBankAccounts] = useState([]);

  const [reasonCode, setReasonCode] = useState('');
  const [reasonText, setReasonText] = useState('');
  const [refundDestination, setRefundDestination] = useState('WALLET');
  const [bankAccountId, setBankAccountId] = useState('');
  const [showAddBank, setShowAddBank] = useState(false);
  const [bankForm, setBankForm] = useState({ type: 'UPI', holderName: '', upiId: '', accountNumber: '', ifsc: '' });
  const [savingBank, setSavingBank] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(null);

  useEffect(() => {
    Promise.all([
      api.get(`/orders/${id}`),
      api.get('/cancel-reasons'),
      api.get(`/orders/${id}/refund-preview${subOrderId ? `?subOrderId=${subOrderId}` : ''}`),
      api.get('/profile/bank-accounts').catch(() => []),
    ]).then(([ord, rsn, prev, banks]) => {
      setOrder(ord);
      setReasons(rsn || []);
      if (rsn?.length) setReasonCode(rsn[0].code);
      setPreview(prev);
      setBankAccounts(banks || []);
      if (banks?.length) setBankAccountId(String(banks[0].id));
      setRefundDestination(ord?.paymentMethod === 'ONLINE' && SOURCE_REFUND_ENABLED ? 'SOURCE' : 'WALLET');
    }).catch((e) => setError(e.message || 'Failed to load order details'));
  }, [id, subOrderId]);

  const handleAddBank = async () => {
    setError('');
    if (!bankForm.holderName.trim()) {
      return setError('Please enter account holder name.');
    }
    if (bankForm.type === 'UPI' && !bankForm.upiId.includes('@')) {
      return setError('Please enter a valid UPI ID (e.g. name@upi).');
    }
    if (bankForm.type === 'BANK' && (!bankForm.accountNumber.trim() || !bankForm.ifsc.trim())) {
      return setError('Please enter account number and IFSC code.');
    }
    setSavingBank(true);
    try {
      const created = await api.post('/profile/bank-accounts', bankForm);
      const updated = await api.get('/profile/bank-accounts').catch(() => []);
      setBankAccounts(updated || []);
      if (created?.id) setBankAccountId(String(created.id));
      else if (updated?.length) setBankAccountId(String(updated[updated.length - 1].id));
      setShowAddBank(false);
      setBankForm({ type: 'UPI', holderName: '', upiId: '', accountNumber: '', ifsc: '' });
    } catch (err) {
      setError(err.message || 'Failed to save bank/UPI account');
    } finally {
      setSavingBank(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!reasonCode) {
      return setError('Please select a cancellation reason.');
    }
    if (reasonCode === 'OTHER' && reasonText.trim().length < 3) {
      return setError('Please provide details for your cancellation reason.');
    }
    if (refundDestination === 'BANK' && !bankAccountId) {
      return setError('Please select or add a Bank / UPI account for your refund.');
    }
    setSubmitting(true);
    try {
      const res = await api.post(`/orders/${id}/cancel`, {
        ...(subOrderId ? { subOrderIds: [Number(subOrderId)] } : {}),
        reasonCode,
        reasonText: reasonText.trim(),
        refundDestination,
        ...(refundDestination === 'BANK' && bankAccountId ? { bankAccountId: Number(bankAccountId) } : {}),
      });
      setConfirmed(res || { ok: true });
    } catch (err) {
      setError(err.message || 'Cancellation failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (!order) {
    return (
      <div className="max-w-2xl mx-auto p-6 text-sm text-gray-500">
        {error ? <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">{error}</div> : 'Loading order details...'}
      </div>
    );
  }

  if (confirmed) {
    const destLabel =
      refundDestination === 'SOURCE'
        ? 'Original Payment Method (5–7 working days)'
        : refundDestination === 'BANK'
        ? 'Selected Bank / UPI Account'
        : 'MAFTH Wallet (Instant)';
    return (
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="bg-white border border-mist-300 rounded-2xl p-6 sm:p-8 text-center space-y-4 shadow-card">
          <div className="w-14 h-14 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="font-display text-2xl font-bold text-gray-900">Order Cancelled</h1>
          <p className="text-sm text-gray-600">
            Order <span className="font-semibold text-gray-900">{order.orderNo}</span> has been cancelled.
          </p>
          <div className="bg-mist-50 rounded-xl p-4 text-left text-sm space-y-2 border border-mist-200">
            <div className="flex justify-between">
              <span className="text-gray-600">Refundable Amount</span>
              <span className="font-bold text-gray-900">
                {order.paymentMethod === 'COD' ? '₹0 (COD not paid)' : formatPrice(Math.round((preview?.refundablePaise || 0) / 100))}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Refund Destination</span>
              <span className="font-semibold text-brand-700">{destLabel}</span>
            </div>
            {preview?.coinsToRestore > 0 && (
              <div className="flex justify-between text-green-700">
                <span>MAFTH Coins Restored</span>
                <span className="font-semibold">{preview.coinsToRestore} coins</span>
              </div>
            )}
          </div>
          <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
            <button onClick={() => navigate(`/orders/${id}`)} className="btn-primary justify-center">
              View Order Details
            </button>
            <Link to="/orders" className="btn-ghost justify-center">
              All My Orders
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
      <Link to={`/orders/${id}`} className="inline-flex items-center gap-2 text-sm text-brand-700 hover:underline">
        <ArrowLeft className="w-4 h-4" /> Back to Order {order.orderNo}
      </Link>

      <div>
        <h1 className="font-display text-2xl font-bold text-gray-900">
          Cancel Order {subOrderId ? '(Selected Item)' : ''}
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Tell us why you&apos;re cancelling and choose where you&apos;d like your refund.
        </p>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-5 bg-white border border-mist-300 rounded-xl p-5 shadow-card">
        <div>
          <label className="block text-sm font-bold text-gray-900 mb-2">1. Why are you cancelling?</label>
          <div className="space-y-2">
            {reasons.map((r) => (
              <label key={r.code} className={`flex items-center gap-2.5 text-sm cursor-pointer p-2.5 rounded-lg border transition ${reasonCode === r.code ? 'border-brand-600 bg-brand-50/40' : 'border-mist-200 hover:bg-mist-50'}`}>
                <input type="radio" name="reasonCode" value={r.code} checked={reasonCode === r.code} onChange={() => setReasonCode(r.code)} />
                <span className="font-medium text-gray-800">{r.label}</span>
              </label>
            ))}
          </div>
          <textarea
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            maxLength={300}
            placeholder={reasonCode === 'OTHER' ? 'Please describe your reason (required)...' : 'Additional details (optional)...'}
            className="mt-3 w-full border border-mist-300 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            rows={2}
          />
        </div>

        {preview && (
          <div className="bg-mist-50 rounded-xl p-4 space-y-1.5 text-xs border border-mist-200">
            <p className="font-bold text-gray-900 text-sm mb-1">Refund Summary</p>
            <div className="flex justify-between"><span>Items Paid</span><span>{formatPrice(Math.round((preview.itemsPaise || 0) / 100))}</span></div>
            <div className="flex justify-between"><span>Shipping</span><span>{formatPrice(Math.round((preview.shippingPaise || 0) / 100))}</span></div>
            <div className="flex justify-between"><span>GST Share</span><span>{formatPrice(Math.round((preview.gstPaise || 0) / 100))}</span></div>
            <div className="flex justify-between text-red-600"><span>Platform Fee (non-refundable)</span><span>-{formatPrice(Math.round((preview.nonRefundablePlatformFeePaise || 0) / 100))}</span></div>
            <div className="flex justify-between font-bold text-sm border-t border-mist-200 pt-2">
              <span>Refundable Amount</span>
              <span>{order.paymentMethod === 'COD' ? '₹0 (COD not paid)' : formatPrice(Math.round((preview.refundablePaise || 0) / 100))}</span>
            </div>
            {preview.coinsToRestore > 0 && <p className="text-green-700 pt-1 font-medium">Coins used ({preview.coinsToRestore}) will be returned as MAFTH Coins.</p>}
          </div>
        )}

        <div className="space-y-2.5">
          <label className="block text-sm font-bold text-gray-900">2. Where should we send your refund?</label>

          {order.paymentMethod === 'ONLINE' && SOURCE_REFUND_ENABLED && (
            <label className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer ${refundDestination === 'SOURCE' ? 'border-brand-600 bg-brand-50/40' : 'border-mist-200'}`}>
              <input type="radio" name="dest" value="SOURCE" checked={refundDestination === 'SOURCE'} onChange={() => setRefundDestination('SOURCE')} className="mt-0.5" />
              <div className="text-sm">
                <div className="font-semibold text-gray-900 flex items-center gap-1.5"><CreditCard className="w-4 h-4 text-brand-700" /> Original Payment Method</div>
                <div className="text-xs text-gray-500">Goes straight back to the card / UPI / bank account you paid with (5–7 working days)</div>
              </div>
            </label>
          )}

          <label className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer ${refundDestination === 'WALLET' ? 'border-brand-600 bg-brand-50/40' : 'border-mist-200'}`}>
            <input type="radio" name="dest" value="WALLET" checked={refundDestination === 'WALLET'} onChange={() => setRefundDestination('WALLET')} className="mt-0.5" />
            <div className="text-sm">
              <div className="font-semibold text-gray-900 flex items-center gap-1.5"><Coins className="w-4 h-4 text-marigold-600" /> MAFTH Wallet</div>
              <div className="text-xs text-gray-500">
                Instant credit to your MAFTH wallet.{order.paymentMethod === 'COD' ? ' You can withdraw it to your bank or UPI from the Wallet page.' : ' Use it on future orders.'}
              </div>
            </div>
          </label>

          {BANK_REFUND_ENABLED && (
            <>
              <label className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer ${refundDestination === 'BANK' ? 'border-brand-600 bg-brand-50/40' : 'border-mist-200'}`}>
                <input type="radio" name="dest" value="BANK" checked={refundDestination === 'BANK'} onChange={() => setRefundDestination('BANK')} className="mt-0.5" />
                <div className="text-sm">
                  <div className="font-semibold text-gray-900 flex items-center gap-1.5"><Landmark className="w-4 h-4 text-brand-700" /> Bank Account / UPI</div>
                  <div className="text-xs text-gray-500">Direct transfer to your saved bank account or UPI ID</div>
                </div>
              </label>

              {refundDestination === 'BANK' && (
                <div className="pl-4 pt-1 space-y-3">
                  {bankAccounts.length > 0 && (
                    <select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} className="border border-mist-300 rounded-lg p-2.5 text-sm w-full">
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>{b.holderName} · {b.type === 'BANK' ? `${b.maskedAccount} (${b.ifsc})` : b.maskedUpi}</option>
                      ))}
                    </select>
                  )}

                  {!showAddBank ? (
                    <button type="button" onClick={() => setShowAddBank(true)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline">
                      <Plus className="w-3.5 h-3.5" /> Add a new Bank Account / UPI
                    </button>
                  ) : (
                    <div className="p-3.5 rounded-lg border border-mist-300 bg-mist-50 space-y-2.5">
                      <div className="flex gap-2 text-xs">
                        <button type="button" onClick={() => setBankForm((f) => ({ ...f, type: 'UPI' }))} className={`px-3 py-1 rounded font-semibold ${bankForm.type === 'UPI' ? 'bg-brand-700 text-white' : 'bg-white border'}`}>UPI</button>
                        <button type="button" onClick={() => setBankForm((f) => ({ ...f, type: 'BANK' }))} className={`px-3 py-1 rounded font-semibold ${bankForm.type === 'BANK' ? 'bg-brand-700 text-white' : 'bg-white border'}`}>Bank Account</button>
                      </div>
                      <input className="input text-sm" placeholder="Account holder name" value={bankForm.holderName} onChange={(e) => setBankForm((f) => ({ ...f, holderName: e.target.value }))} />
                      {bankForm.type === 'UPI' ? (
                        <input className="input text-sm" placeholder="UPI ID (e.g. name@okicici)" value={bankForm.upiId} onChange={(e) => setBankForm((f) => ({ ...f, upiId: e.target.value }))} />
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <input className="input text-sm" placeholder="Account number" value={bankForm.accountNumber} onChange={(e) => setBankForm((f) => ({ ...f, accountNumber: e.target.value }))} />
                          <input className="input text-sm" placeholder="IFSC code" value={bankForm.ifsc} onChange={(e) => setBankForm((f) => ({ ...f, ifsc: e.target.value.toUpperCase() }))} />
                        </div>
                      )}
                      <div className="flex gap-2">
                        <button type="button" onClick={handleAddBank} disabled={savingBank} className="btn-primary !py-1.5 !px-3 text-xs">
                          {savingBank ? 'Saving...' : 'Save Account'}
                        </button>
                        <button type="button" onClick={() => setShowAddBank(false)} className="btn-ghost !py-1.5 !px-3 text-xs">Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 p-3 rounded-lg">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>Frequent cancellations may result in temporary account restrictions.</span>
        </div>

        <button type="submit" disabled={submitting} className="w-full py-3 rounded-lg bg-red-600 text-white font-semibold text-sm hover:bg-red-700 disabled:opacity-50">
          {submitting ? 'Cancelling...' : 'Confirm Cancellation'}
        </button>
      </form>
    </div>
  );
}
