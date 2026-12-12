import React, { useState, useEffect } from 'react';
import { Search, Download, Coins } from 'lucide-react';
import { api, normalizeStatus } from '../../lib/api';
import { PageHeader, Panel, Table, Td, StatusBadge, FilterTabs, NoAccess, inr, shortDate, useActor, useCan } from '../../components/dashboard/ui';

const FLOW = ['Placed', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Return Requested'];
const TABS = ['All', ...FLOW];

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const loadOrders = () => api.get('/admin/orders').then((r) => setOrders((r || []).map((o) => ({ ...o, amount: Math.round((o.totalPaidPaise || 0) / 100) })))).catch(() => {});
  useEffect(() => { loadOrders(); }, []);
  const updateOrderStatus = () => {};
  const matureOrderCoins = async () => {
    await api.post('/admin/coins/mature', {});
    loadOrders();
  };
  const matureAllDeliveredCoins = matureOrderCoins;
  const actor = useActor();
  const can = useCan();
  const [tab, setTab] = useState('All');
  const [q, setQ] = useState('');
  const [matureMsg, setMatureMsg] = useState('');

  if (!can('orders')) return <NoAccess module="Orders" />;
  const canEdit = can('orders', 'edit');

  const counts = Object.fromEntries(TABS.map((t) => [t, t === 'All' ? orders.length : orders.filter((o) => o.status === t).length]));
  const unmaturedDelivered = orders.filter((o) => normalizeStatus(o.status) === 'Delivered' && !o.coinsMatured && o.coinsEarned > 0).length;

  const list = orders
    .filter((o) => tab === 'All' || o.status === tab)
    .filter((o) => !q || `${o.id} ${o.customer} ${o.vendor} ${o.product} ${o.cancelReason || ''}`.toLowerCase().includes(q.toLowerCase()));

  const exportCsv = () => {
    const rows = [['Order', 'Date', 'Customer', 'City', 'Vendor', 'Department', 'Amount', 'Payment', 'Status', 'Cancellation Reason']].concat(
      list.map((o) => [o.id, shortDate(o.date), o.customer, o.city, o.vendor, o.department, o.amount, o.payment, o.status, o.cancelReason || ''])
    );
    const blob = new Blob([rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mafth-orders.csv';
    a.click();
  };

  const handleMatureAll = () => {
    const n = matureAllDeliveredCoins(actor);
    setMatureMsg(n > 0 ? `Matured MAFTH Coins for ${n} delivered order(s).` : 'No pending coins to mature.');
    setTimeout(() => setMatureMsg(''), 4000);
  };

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Track every order across all vendors, review cancellation reasons, and mature MAFTH Coins."
        actions={
          <>
            {canEdit && (
              <button onClick={handleMatureAll} disabled={unmaturedDelivered === 0} className="btn-accent text-xs disabled:opacity-40">
                <Coins className="w-4 h-4" /> Mature coins ({unmaturedDelivered})
              </button>
            )}
            <button onClick={exportCsv} className="btn-ghost">
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </>
        }
      />

      {matureMsg && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-brand-50 border border-brand-200 text-xs font-semibold text-brand-800">
          {matureMsg}
        </div>
      )}

      <Panel
        title={
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input !py-2 pl-9 font-sans font-normal" placeholder="Search order, customer, vendor…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        }
      >
        <div className="mb-4">
          <FilterTabs options={TABS} value={tab} onChange={setTab} counts={counts} />
        </div>
        <Table columns={['Order', 'Customer', 'Product / Vendor', 'Amount', 'Status', 'Cancel Reason / Coins', canEdit ? 'Update' : '']}>
          {list.map((o) => (
            <tr key={o.id} className="hover:bg-mist-50">
              <Td>
                <div className="font-semibold text-black">{o.id}</div>
                <div className="text-xs text-grey-500">{shortDate(o.date)} · {o.payment}</div>
              </Td>
              <Td>
                <div>{o.customer}</div>
                <div className="text-xs text-grey-500">{o.city}</div>
              </Td>
              <Td className="max-w-[240px]">
                <div className="truncate">{o.product}</div>
                <div className="text-xs text-brand-700 font-medium truncate">{o.vendor}</div>
              </Td>
              <Td className="font-semibold">{inr(o.amount)}</Td>
              <Td><StatusBadge status={o.status} /></Td>
              <Td className="max-w-[200px] whitespace-normal text-xs">
                {o.status === 'Cancelled' ? (
                  <span className="text-red-700">
                    {o.cancelReason || 'Cancelled'}
                    {o.cancelledBy ? ` (${o.cancelledBy})` : ''}
                  </span>
                ) : o.status === 'Delivered' && o.coinsEarned > 0 ? (
                  o.coinsMatured ? (
                    <span className="text-brand-700 font-semibold">+{o.coinsEarned} coins credited</span>
                  ) : canEdit ? (
                    <button
                      type="button"
                      onClick={() => matureOrderCoins(o.id, actor)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-marigold-100 text-marigold-700 font-bold hover:bg-marigold-200 text-[11px]"
                    >
                      <Coins className="w-3 h-3" /> Mature +{o.coinsEarned}
                    </button>
                  ) : (
                    <span className="text-grey-500">+{o.coinsEarned} pending</span>
                  )
                ) : (
                  <span className="text-grey-400">—</span>
                )}
              </Td>
              <Td>
                {canEdit && (
                  <select
                    value={o.status}
                    onChange={(e) => updateOrderStatus(o.id, e.target.value, actor)}
                    className="input !py-1.5 !w-36 text-xs"
                  >
                    {FLOW.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}
