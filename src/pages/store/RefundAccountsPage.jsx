import React, { useEffect, useState } from 'react';
import { Landmark, Trash2, CheckCircle } from 'lucide-react';
import { api } from '../../lib/api';

export default function RefundAccountsPage() {
  const [accounts, setAccounts] = useState([]);
  const [type, setType] = useState('BANK');
  const [holderName, setHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [upiId, setUpiId] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    api.get('/profile/bank-accounts').then((d) => setAccounts(d || [])).catch(() => {});
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.post('/profile/bank-accounts', {
        type,
        holderName,
        ...(type === 'BANK' ? { bankName, accountNumber, confirmAccountNumber, ifsc } : { upiId }),
      });
      setHolderName(''); setBankName(''); setAccountNumber(''); setConfirmAccountNumber(''); setIfsc(''); setUpiId('');
      load();
    } catch (err) {
      setError(err.message || 'Failed to save account');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    await api.delete(`/profile/bank-accounts/${id}`);
    load();
  };

  const handleDefault = async (id) => {
    await api.patch(`/profile/bank-accounts/${id}/default`);
    load();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2"><Landmark className="w-5 h-5 text-brand-600" /> Saved Refund Accounts (Bank / UPI)</h1>

      <div className="space-y-3">
        {accounts.map((a) => (
          <div key={a.id} className="bg-white border rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-gray-900">{a.holderName} {a.isDefault && <span className="text-xs text-green-700 ml-2">(Default)</span>}</p>
              <p className="text-xs text-gray-500">{a.type === 'BANK' ? `${a.bankName || 'Bank'} · ${a.maskedAccount} · IFSC: ${a.ifsc}` : `UPI: ${a.maskedUpi}`}</p>
            </div>
            <div className="flex items-center gap-3">
              {!a.isDefault && (
                <button onClick={() => handleDefault(a.id)} className="text-xs text-brand-700 hover:underline flex items-center gap-1">
                  <CheckCircle className="w-3.5 h-3.5" /> Set Default
                </button>
              )}
              <button onClick={() => handleDelete(a.id)} className="text-xs text-red-600 hover:underline flex items-center gap-1">
                <Trash2 className="w-3.5 h-3.5" /> Remove
              </button>
            </div>
          </div>
        ))}
      </div>

      {accounts.length < 3 && (
        <form onSubmit={handleAdd} className="bg-white border rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-gray-900">Add New Account (Max 3)</h2>
          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" checked={type === 'BANK'} onChange={() => setType('BANK')} /> Bank Account</label>
            <label className="flex items-center gap-2"><input type="radio" checked={type === 'UPI'} onChange={() => setType('UPI')} /> UPI ID</label>
          </div>
          <input value={holderName} onChange={(e) => setHolderName(e.target.value)} placeholder="Account Holder Name" className="w-full border rounded-lg p-2.5 text-sm" required />
          {type === 'BANK' ? (
            <>
              <input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank Name (optional)" className="w-full border rounded-lg p-2.5 text-sm" />
              <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="Account Number (9-18 digits)" className="w-full border rounded-lg p-2.5 text-sm" required />
              <input value={confirmAccountNumber} onChange={(e) => setConfirmAccountNumber(e.target.value)} placeholder="Re-enter Account Number" className="w-full border rounded-lg p-2.5 text-sm" required />
              <input value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} placeholder="IFSC Code (e.g. HDFC0001234)" className="w-full border rounded-lg p-2.5 text-sm" required />
            </>
          ) : (
            <input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="UPI ID (e.g. name@okaxis)" className="w-full border rounded-lg p-2.5 text-sm" required />
          )}
          <button type="submit" disabled={submitting} className="px-5 py-2.5 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-50">
            {submitting ? 'Saving...' : 'Save Account'}
          </button>
        </form>
      )}
    </div>
  );
}
