import React, { useState, useEffect } from 'react';
import { Search, Coins, X, ShieldAlert } from 'lucide-react';
import { api } from '../../lib/api';
import { PageHeader, Panel, Table, Td, StatusBadge, Avatar, NoAccess, inr, shortDate, useActor, useCan } from '../../components/dashboard/ui';

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const loadCustomers = () => api.get('/admin/customers').then((r) => setCustomers(r || [])).catch(() => {});
  useEffect(() => { loadCustomers(); }, []);
  const toggleCustomer = async (id, currentStatus) => {
    await api.post(`/admin/customers/${id}/block`, { blocked: currentStatus !== 'BLOCKED' });
    loadCustomers();
  };
  const unblockCustomer = async (id) => {
    await api.post(`/admin/customers/${id}/block`, { blocked: false });
    loadCustomers();
  };
  const adjustCustomerCoins = async (id, amount, reason) => {
    await api.post(`/admin/customers/${id}/coins`, { amount: Number(amount), reason });
    loadCustomers();
  };
  const actor = useActor();
  const can = useCan();
  const [q, setQ] = useState('');
  const [coinCustomerId, setCoinCustomerId] = useState(null);
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState('');

  if (!can('customers')) return <NoAccess module="Customers" />;
  const canEdit = can('customers', 'edit');
  const list = customers.filter((c) => !q || `${c.name} ${c.email} ${c.city}`.toLowerCase().includes(q.toLowerCase()));
  const coinCustomer = customers.find((c) => c.id === coinCustomerId);

  const handleAdjust = (e) => {
    e.preventDefault();
    setAdjError('');
    if (!coinCustomer) return;
    const res = adjustCustomerCoins(coinCustomer.id, Number(adjAmount), adjReason, actor);
    if (!res.ok) {
      setAdjError(res.error);
      return;
    }
    setAdjAmount('');
    setAdjReason('');
  };

  return (
    <>
      <PageHeader title="Customers" subtitle="Manage buyer accounts, cancellation auto-blocks, and MAFTH Coin ledgers." />
      <Panel
        title={
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input !py-2 pl-9 font-sans font-normal" placeholder="Search customers…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        }
      >
        <Table columns={['Customer', 'City', 'Orders', 'Cancellations', 'MAFTH Coins', 'Total spend', 'Status', '']}>
          {list.map((c) => (
            <tr key={c.id} className="hover:bg-mist-50">
              <Td>
                <div className="flex items-center gap-3">
                  <Avatar name={c.name} />
                  <div>
                    <div className="font-semibold">{c.name}</div>
                    <div className="text-xs text-grey-500">{c.email}</div>
                  </div>
                </div>
              </Td>
              <Td>{c.city}</Td>
              <Td>{c.orders}</Td>
              <Td>
                <span className={`font-semibold text-xs ${(c.cancellationCount || 0) >= 2 ? 'text-red-600' : 'text-grey-700'}`}>
                  {c.cancellationCount || 0}
                </span>
              </Td>
              <Td>
                <button
                  type="button"
                  onClick={() => {
                    setCoinCustomerId(c.id);
                    setAdjError('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-marigold-50 border border-marigold-200 text-black text-xs font-bold hover:bg-marigold-100"
                >
                  <Coins className="w-3.5 h-3.5 text-marigold-600" /> {c.coinBalance || 0}
                </button>
              </Td>
              <Td className="font-semibold">{inr(c.spend)}</Td>
              <Td className="whitespace-normal max-w-[200px]">
                <div className="flex flex-col gap-1 items-start">
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={c.status} />
                    {c.autoBlocked && (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-[10px] font-bold">
                        <ShieldAlert className="w-3 h-3" /> Auto-blocked
                      </span>
                    )}
                  </div>
                  {c.blockReason && <span className="text-[11px] text-red-700 leading-snug">{c.blockReason}</span>}
                </div>
              </Td>
              <Td className="text-right">
                {canEdit && (
                  c.status === 'Blocked' ? (
                    <button onClick={() => unblockCustomer(c.id, actor)} className="btn-primary !px-3 !py-1 text-xs">
                      Unblock
                    </button>
                  ) : (
                    <button onClick={() => toggleCustomer(c.id, actor)} className="btn-ghost !px-3 !py-1 text-xs">
                      Block
                    </button>
                  )
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Panel>

      {/* Customer Coin Ledger & Manual Adjustment Drawer */}
      {coinCustomer && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setCoinCustomerId(null)} />
          <aside className="relative w-full max-w-md bg-white h-full overflow-y-auto shadow-2xl flex flex-col">
            <div className="sticky top-0 bg-brand-900 text-white px-5 py-4 flex items-start justify-between">
              <div>
                <div className="text-[11px] text-marigold-300 uppercase font-bold">MAFTH Coin Ledger</div>
                <div className="font-display text-xl font-bold">{coinCustomer.name}</div>
                <div className="text-xs text-white/75 mt-0.5">Balance: {coinCustomer.coinBalance || 0} coins (₹{coinCustomer.coinBalance || 0})</div>
              </div>
              <button onClick={() => setCoinCustomerId(null)} className="p-1.5 rounded hover:bg-white/10" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 flex-1">
              {canEdit && (
                <form onSubmit={handleAdjust} className="p-4 rounded-lg bg-mist-50 border border-mist-300 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-black">Manual Coin Adjustment</div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      required
                      placeholder="+50 or -50"
                      value={adjAmount}
                      onChange={(e) => setAdjAmount(e.target.value)}
                      className="input !py-2 text-xs col-span-1"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Mandatory reason (audit logged)…"
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      className="input !py-2 text-xs col-span-2"
                    />
                  </div>
                  {adjError && <p className="text-xs text-red-600">{adjError}</p>}
                  <button type="submit" className="btn-primary !py-2 text-xs w-full">
                    Apply Coin Adjustment
                  </button>
                </form>
              )}

              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-grey-500 mb-2">
                  Transaction History ({(coinCustomer.coinLedger || []).length})
                </div>
                <div className="divide-y divide-mist-200 border border-mist-200 rounded-lg">
                  {(coinCustomer.coinLedger || []).length === 0 ? (
                    <p className="p-6 text-center text-xs text-grey-500">No coin transactions yet.</p>
                  ) : (
                    (coinCustomer.coinLedger || []).map((entry) => (
                      <div key={entry.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-black">{entry.note}</div>
                          <div className="text-[11px] text-grey-500 capitalize">
                            {entry.type} · {shortDate(entry.date)}
                          </div>
                        </div>
                        <span className={`font-bold ${entry.amount > 0 ? 'text-brand-700' : 'text-red-600'}`}>
                          {entry.amount > 0 ? `+${entry.amount}` : entry.amount}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
