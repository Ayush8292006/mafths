import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, Coins, ArrowUpRight, ArrowDownLeft, Landmark } from 'lucide-react';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/utils';

export default function WalletPage() {
  const [data, setData] = useState({ balancePaise: 0, transactions: [] });
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [wd, setWd] = useState({ withdrawablePaise: 0, minPaise: 10000, requests: [] });
  const [banks, setBanks] = useState([]);
  const [bankId, setBankId] = useState('');
  const [amount, setAmount] = useState('');
  const [wdError, setWdError] = useState('');
  const [wdOk, setWdOk] = useState('');
  const [busy, setBusy] = useState(false);
  const idemKey = useRef(null);

  const loadWithdrawals = () => Promise.all([
    api.get('/wallet/withdrawals').catch(() => null),
    api.get('/profile/bank-accounts').catch(() => []),
  ]).then(([w, b]) => {
    if (w) setWd(w);
    setBanks(b || []);
    setBankId((cur) => cur || (b?.length ? String((b.find((x) => x.isDefault) || b[0]).id) : ''));
  });

  const reload = () => Promise.all([
    api.get('/wallet').then((w) => w && setData(w)).catch(() => {}),
    loadWithdrawals(),
  ]);

  useEffect(() => {
    Promise.all([
      api.get('/wallet'),
      api.get('/profile').catch(() => null),
      loadWithdrawals(),
    ]).then(([w, p]) => {
      if (w) setData(w);
      if (p) setProfile(p);
    }).finally(() => setLoading(false));
  }, []);

  const submitWithdrawal = async (e) => {
    e.preventDefault();
    setWdError(''); setWdOk('');
    const rupees = Number(amount);
    if (!bankId) { setWdError('Please add and select a bank account or UPI ID first.'); return; }
    if (!Number.isFinite(rupees) || rupees <= 0) { setWdError('Enter a valid amount.'); return; }
    const amountPaise = Math.round(rupees * 100);
    if (!idemKey.current) idemKey.current = `wd-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setBusy(true);
    try {
      await api.post('/wallet/withdrawals', { bankAccountId: Number(bankId), amountPaise, idempotencyKey: idemKey.current });
      idemKey.current = null;
      setAmount('');
      setWdOk('Withdrawal requested. We will verify and transfer it to your account shortly.');
      await reload();
    } catch (err) {
      setWdError(err.message || 'Could not create the withdrawal request');
    } finally {
      setBusy(false);
    }
  };

  const cancelWithdrawal = async (id) => {
    setWdError(''); setWdOk('');
    try {
      await api.post(`/wallet/withdrawals/${id}/cancel`, {});
      await reload();
    } catch (err) {
      setWdError(err.message || 'Could not cancel this request');
    }
  };

  const openRequest = wd.requests.some((r) => r.status === 'PENDING' || r.status === 'PROCESSING');
  const rupeesOf = (paise) => formatPrice(Math.round((paise || 0) / 100));

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2"><Wallet className="w-5 h-5 text-brand-600" /> MAFTH Wallet</h1>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2 bg-gradient-to-br from-brand-700 to-brand-900 text-white rounded-xl p-6 space-y-2">
          <p className="text-xs uppercase tracking-wider text-brand-100">Available Wallet Balance</p>
          <p className="text-3xl font-bold">{formatPrice(Math.round((data.balancePaise || 0) / 100))}</p>
          <p className="text-xs text-brand-100">Wallet balance can be used at checkout on any MAFTH order.</p>
        </div>

        <div className="bg-white border rounded-xl p-6 space-y-2">
          <p className="text-xs uppercase tracking-wider text-gray-500 flex items-center gap-1"><Coins className="w-4 h-4 text-marigold-500" /> MAFTH Coins</p>
          <p className="text-2xl font-bold text-gray-900">{profile?.coinBalance || 0} coins</p>
          <p className="text-xs text-gray-500">1 coin = ₹1 reward discount at checkout.</p>
        </div>
      </div>

      <div className="bg-white border rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2"><Landmark className="w-4 h-4 text-brand-600" /> Withdraw to Bank / UPI</h2>
        <p className="text-xs text-gray-500">
          Refunds from Cash on Delivery orders can be withdrawn to your bank account or UPI ID.
          You can withdraw up to <span className="font-semibold text-gray-900">{rupeesOf(wd.withdrawablePaise)}</span> (minimum {rupeesOf(wd.minPaise)}).
          We verify the request and transfer the money; the amount is held from your wallet until then.
        </p>
        {wdError && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{wdError}</div>}
        {wdOk && <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-xs text-green-700">{wdOk}</div>}
        {wd.withdrawablePaise < wd.minPaise ? (
          <p className="text-xs text-gray-500">Nothing to withdraw right now.</p>
        ) : openRequest ? (
          <p className="text-xs text-gray-600">You already have a withdrawal in progress. You can request another once it is completed.</p>
        ) : banks.length === 0 ? (
          <p className="text-xs text-gray-600">
            Add your bank account or UPI ID first: <Link to="/profile/refund-accounts" className="text-brand-700 font-semibold hover:underline">Add account</Link>
          </p>
        ) : (
          <form onSubmit={submitWithdrawal} className="grid sm:grid-cols-3 gap-3 items-end">
            <label className="block text-xs font-semibold text-gray-700">
              Send to
              <select value={bankId} onChange={(e) => setBankId(e.target.value)} className="mt-1 w-full border rounded-lg p-2.5 text-sm font-normal">
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>{b.holderName} · {b.type === 'BANK' ? `${b.maskedAccount} (${b.ifsc})` : b.maskedUpi}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-gray-700">
              Amount (₹)
              <input
                type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)}
                placeholder={`Max ${(wd.withdrawablePaise / 100).toFixed(2)}`}
                className="mt-1 w-full border rounded-lg p-2.5 text-sm font-normal" required
              />
            </label>
            <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-50">
              {busy ? 'Requesting...' : 'Request Withdrawal'}
            </button>
          </form>
        )}

        {wd.requests.length > 0 && (
          <div className="divide-y border rounded-lg">
            {wd.requests.map((r) => (
              <div key={r.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-gray-900">{rupeesOf(r.amountPaise)} → {r.bankSummary}</p>
                  <p className="text-gray-500">
                    {new Date(r.createdAt).toLocaleString('en-IN')}
                    {r.utr ? ` · UTR: ${r.utr}` : ''}
                    {r.note && (r.status === 'REJECTED' || r.status === 'FAILED') ? ` · ${r.note}` : ''}
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <span className={`inline-block px-2 py-0.5 rounded-full font-semibold ${
                    r.status === 'PAID' ? 'bg-green-50 text-green-700'
                      : r.status === 'PENDING' || r.status === 'PROCESSING' ? 'bg-amber-50 text-amber-700'
                      : 'bg-red-50 text-red-700'}`}
                  >
                    {r.status === 'PROCESSING' ? 'Processing' : r.status.charAt(0) + r.status.slice(1).toLowerCase()}
                  </span>
                  {r.status === 'PENDING' && (
                    <button onClick={() => cancelWithdrawal(r.id)} className="block ml-auto text-red-600 hover:underline">Cancel request</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white border rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-gray-900">Transaction Ledger</h2>
        {loading ? (
          <p className="text-xs text-gray-500">Loading transactions...</p>
        ) : data.transactions.length === 0 ? (
          <p className="text-xs text-gray-500">No wallet transactions yet.</p>
        ) : (
          <div className="divide-y">
            {data.transactions.map((tx) => (
              <div key={tx.id} className="py-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3">
                  {tx.amountPaise >= 0 ? <ArrowDownLeft className="w-4 h-4 text-green-600" /> : <ArrowUpRight className="w-4 h-4 text-red-600" />}
                  <div>
                    <p className="font-semibold text-gray-900">{tx.reason || tx.type}</p>
                    <p className="text-gray-500">{new Date(tx.createdAt).toLocaleString('en-IN')}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className={`font-bold ${tx.amountPaise >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                    {tx.amountPaise >= 0 ? '+' : ''}{formatPrice(Math.round(tx.amountPaise / 100))}
                  </p>
                  {tx.orderId && <Link to={`/orders/${tx.orderId}`} className="text-brand-700 hover:underline">View Order</Link>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
