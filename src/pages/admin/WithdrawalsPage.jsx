import React, { useEffect, useMemo, useState } from 'react';
import { Banknote, Clock, CheckCircle2, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { PageHeader, Panel, Table, Td, StatusBadge, StatCard, FilterTabs, NoAccess, inr, shortDate, useCan } from '../../components/dashboard/ui';

const LABEL = { PENDING: 'Pending', PROCESSING: 'Processing', PAID: 'Paid', REJECTED: 'Rejected', FAILED: 'Failed', CANCELLED: 'Cancelled' };
const TABS = ['Pending', 'Processing', 'Paid', 'Rejected', 'Failed', 'Cancelled', 'All'];

export default function WithdrawalsPage() {
  const can = useCan();
  const [items, setItems] = useState([]);
  const [provider, setProvider] = useState('manual');
  const [tab, setTab] = useState('Pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null); // row
  const [dest, setDest] = useState(null); // decrypted destination (audited)
  const [utr, setUtr] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/admin/withdrawals')
    .then((r) => { setItems(r?.items || []); setProvider(r?.provider || 'manual'); })
    .catch((e) => setError(e.message || 'Failed to load withdrawals'))
    .finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const canView = can('withdrawals');
  const canApprove = can('withdrawals', 'approve');

  const counts = useMemo(() => {
    const c = { All: items.length };
    for (const t of TABS) if (t !== 'All') c[t] = items.filter((i) => LABEL[i.status] === t).length;
    return c;
  }, [items]);
  const list = items.filter((i) => tab === 'All' || LABEL[i.status] === tab);
  const sumOf = (st) => items.filter((i) => i.status === st).reduce((a, i) => a + i.amountPaise, 0) / 100;

  if (!canView) return <NoAccess module="Withdrawals" />;

  const close = () => { setSelected(null); setDest(null); setUtr(''); setReason(''); };

  const review = async (row) => {
    setError(''); setNotice(''); setSelected(row); setDest(null); setUtr(''); setReason('');
    if (!canApprove) return;
    try {
      const r = await api.get(`/admin/withdrawals/${row.id}/reveal`);
      setDest(r?.destination || null);
    } catch (e) {
      setError(e.message || 'Could not load bank details');
    }
  };

  const act = async (path, body, okMsg) => {
    setBusy(true); setError(''); setNotice('');
    try {
      await api.post(`/admin/withdrawals/${selected.id}/${path}`, body);
      setNotice(okMsg);
      close();
      await load();
    } catch (e) {
      setError(e.message || 'Action failed');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const open = selected && (selected.status === 'PENDING' || selected.status === 'PROCESSING');

  return (
    <>
      <PageHeader
        title="Customer Withdrawals"
        subtitle="COD refunds that customers asked to move from their MAFTH Wallet to a bank account / UPI. The amount is already held from their wallet."
      />
      <div className="mb-4 rounded-lg border border-mist-300 bg-white px-4 py-3 text-xs text-grey-600 flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 text-brand-700 mt-0.5 shrink-0" />
        <span>
          Payout mode: <b>{provider === 'razorpayx' ? 'Automatic (RazorpayX)' : 'Manual'}</b>.{' '}
          {provider === 'razorpayx'
            ? 'Approve & Transfer sends the money automatically.'
            : 'Pay the customer from your bank / UPI app, paste the UTR and click Approve & Transfer.'}{' '}
          Full account details are shown only to authorised staff and every view is recorded in the Activity Log.
        </span>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {notice && <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{notice}</div>}

      <div className="grid sm:grid-cols-2 gap-4 mb-6">
        <StatCard label="Waiting for transfer" value={inr(sumOf('PENDING') + sumOf('PROCESSING'))} icon={Clock} tone="gold" />
        <StatCard label="Paid out" value={inr(sumOf('PAID'))} icon={CheckCircle2} />
      </div>

      {selected && (
        <Panel title={`Withdrawal #${selected.id} — ${inr(selected.amountPaise / 100)}`} className="mb-6">
          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-grey-500 uppercase tracking-wide">Customer</p>
              <p className="font-semibold">{selected.customerName}</p>
              <p className="text-xs text-grey-500">{selected.customerEmail}</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-grey-500 uppercase tracking-wide">Pay to</p>
              {!canApprove ? (
                <p className="text-grey-600">{selected.bankSummary}</p>
              ) : !dest ? (
                <p className="text-grey-500">Loading bank details…</p>
              ) : dest.type === 'UPI' ? (
                <>
                  <p className="font-semibold">{dest.holderName}</p>
                  <p className="font-mono">{dest.upiId}</p>
                </>
              ) : (
                <>
                  <p className="font-semibold">{dest.holderName}</p>
                  <p className="font-mono">A/C {dest.accountNumber}</p>
                  <p className="font-mono">IFSC {dest.ifsc}{dest.bankName ? ` · ${dest.bankName}` : ''}</p>
                </>
              )}
            </div>
          </div>

          {selected.status === 'PAID' && <p className="mt-4 text-sm text-green-700">Paid{selected.utr ? ` · UTR ${selected.utr}` : ''}.</p>}
          {['REJECTED', 'FAILED', 'CANCELLED'].includes(selected.status) && (
            <p className="mt-4 text-sm text-grey-600">{LABEL[selected.status]}{selected.note ? `: ${selected.note}` : ''}. The amount was returned to the customer's wallet.</p>
          )}

          {open && canApprove && (
            <div className="mt-5 grid sm:grid-cols-2 gap-5">
              <div className="space-y-2">
                {selected.status === 'PENDING' && provider === 'manual' && (
                  <label className="block">
                    <span className="text-xs font-semibold text-grey-700">UTR / transaction reference *</span>
                    <input className="input mt-1" value={utr} onChange={(e) => setUtr(e.target.value)} placeholder="e.g. 412345678901" />
                  </label>
                )}
                {selected.status === 'PENDING' && (
                  <button
                    disabled={busy || (provider === 'manual' && utr.trim().length < 6)}
                    onClick={() => act('transfer', provider === 'manual' ? { utr: utr.trim() } : {}, provider === 'manual' ? 'Marked as paid.' : 'Transfer started.')}
                    className="btn-primary w-full justify-center"
                  >
                    <Banknote className="w-4 h-4" /> {busy ? 'Please wait…' : 'Approve & Transfer'}
                  </button>
                )}
                {selected.status === 'PROCESSING' && provider === 'razorpayx' && (
                  <button disabled={busy} onClick={() => act('sync', {}, 'Status refreshed.')} className="btn-primary w-full justify-center">Refresh payout status</button>
                )}
              </div>
              <div className="space-y-2">
                <label className="block">
                  <span className="text-xs font-semibold text-grey-700">Reason (shown to customer) *</span>
                  <input className="input mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Account name does not match" />
                </label>
                <div className="flex gap-2">
                  {selected.status === 'PENDING' && (
                    <button disabled={busy || reason.trim().length < 3} onClick={() => act('reject', { reason: reason.trim() }, 'Rejected. Amount returned to the customer wallet.')} className="px-3 py-2 rounded-lg border border-red-300 text-red-700 text-sm font-semibold disabled:opacity-50">
                      Reject
                    </button>
                  )}
                  <button disabled={busy || reason.trim().length < 3} onClick={() => act('mark-failed', { reason: reason.trim() }, 'Marked failed. Amount returned to the customer wallet.')} className="px-3 py-2 rounded-lg border border-mist-300 text-grey-700 text-sm font-semibold disabled:opacity-50">
                    Mark failed
                  </button>
                </div>
              </div>
            </div>
          )}
          <button onClick={close} className="mt-4 text-xs text-grey-500 hover:underline">Close</button>
        </Panel>
      )}

      <Panel title="Requests" action={<FilterTabs options={TABS} value={tab} onChange={setTab} counts={counts} />}>
        {loading ? (
          <p className="text-sm text-grey-500 p-4">Loading…</p>
        ) : (
          <Table columns={['#', 'Customer', 'Amount', 'Destination', 'Requested', 'Status', '']} empty="No withdrawal requests here.">
            {list.map((r) => (
              <tr key={r.id} className="hover:bg-mist-50">
                <Td className="font-semibold">#{r.id}</Td>
                <Td>
                  <div className="font-medium">{r.customerName}</div>
                  <div className="text-xs text-grey-500">{r.customerEmail}</div>
                </Td>
                <Td className="font-bold text-brand-700">{inr(r.amountPaise / 100)}</Td>
                <Td className="text-xs text-grey-600">{r.bankSummary}</Td>
                <Td className="text-xs text-grey-500">{shortDate(r.createdAt)}</Td>
                <Td><StatusBadge status={LABEL[r.status] || r.status} /></Td>
                <Td className="text-right">
                  <button onClick={() => review(r)} className="btn-primary !px-3 !py-1 text-xs">
                    {r.status === 'PENDING' || r.status === 'PROCESSING' ? 'Review' : 'View'}
                  </button>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </>
  );
}
