import React, { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle, XCircle, Eye, Wallet } from 'lucide-react';
import { api } from '../../lib/api';
import { formatPrice } from '../../lib/utils';

const TABS = ['ALL', 'PENDING', 'FAILED', 'PROCESSED'];

export default function RefundsPage() {
  const [rows, setRows] = useState([]);
  const [tab, setTab] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [revealedBank, setRevealedBank] = useState(null);

  const load = () => {
    setLoading(true);
    const q = tab === 'ALL' ? '' : `?status=${tab}`;
    api.get(`/admin/refunds${q}`).then((d) => setRows(d || [])).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [tab]);

  const markPaid = async (id) => {
    const utr = window.prompt('Enter UTR / Payout Reference:');
    if (!utr) return;
    await api.post(`/admin/refunds/${id}/mark-paid`, { payoutReference: utr });
    load();
  };

  const retry = async (id) => {
    await api.post(`/admin/refunds/${id}/retry`);
    load();
  };

  const switchToWallet = async (id) => {
    await api.post(`/admin/refunds/${id}/switch-to-wallet`);
    load();
  };

  const revealBank = async (id) => {
    const data = await api.post(`/admin/refunds/${id}/reveal-bank`);
    setRevealedBank({ id, ...data });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-900">Refunds Queue</h1>
        <div className="flex gap-2">
          {TABS.map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === t ? 'bg-brand-600 text-white' : 'bg-white border text-gray-700'}`}>
              {t}
            </button>
          ))}
        </div>
      </div>

      {revealedBank && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs space-y-1">
          <div className="flex justify-between">
            <span className="font-bold">Revealed Bank Details (Refund #{revealedBank.id})</span>
            <button onClick={() => setRevealedBank(null)} className="text-gray-600 underline">Close</button>
          </div>
          <p>Holder: {revealedBank.holderName}</p>
          {revealedBank.type === 'BANK' ? (
            <p>Account: {revealedBank.accountNumber} · IFSC: {revealedBank.ifsc}</p>
          ) : (
            <p>UPI: {revealedBank.upiId}</p>
          )}
        </div>
      )}

      <div className="bg-white border rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-gray-50 border-b text-gray-600">
            <tr>
              <th className="p-3">ID</th>
              <th className="p-3">Order</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Amount</th>
              <th className="p-3">Destination</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={7} className="p-6 text-center text-gray-500">Loading...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="p-6 text-center text-gray-500">No refunds found.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id}>
                <td className="p-3 font-mono">#{r.id}</td>
                <td className="p-3 font-semibold">{r.orderNo}</td>
                <td className="p-3">{r.customerName}</td>
                <td className="p-3 font-bold">{formatPrice(Math.round((r.amountPaise || 0) / 100))}</td>
                <td className="p-3">{r.destination}</td>
                <td className="p-3"><span className="px-2 py-0.5 rounded bg-gray-100 font-semibold">{r.status}</span></td>
                <td className="p-3 flex flex-wrap gap-2">
                  {r.destination === 'BANK' && r.bankAccountId && (
                    <button onClick={() => revealBank(r.id)} className="inline-flex items-center gap-1 text-brand-700 hover:underline"><Eye className="w-3.5 h-3.5" /> Reveal</button>
                  )}
                  {r.status === 'PENDING' && r.destination === 'BANK' && (
                    <button onClick={() => markPaid(r.id)} className="inline-flex items-center gap-1 text-green-700 hover:underline"><CheckCircle className="w-3.5 h-3.5" /> Mark Paid</button>
                  )}
                  {r.status === 'FAILED' && (
                    <>
                      <button onClick={() => retry(r.id)} className="inline-flex items-center gap-1 text-blue-700 hover:underline"><RefreshCw className="w-3.5 h-3.5" /> Retry</button>
                      <button onClick={() => switchToWallet(r.id)} className="inline-flex items-center gap-1 text-purple-700 hover:underline"><Wallet className="w-3.5 h-3.5" /> Switch to Wallet</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
