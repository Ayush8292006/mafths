import React, { useState, useEffect } from 'react';
import { Clock, CheckCircle2 } from 'lucide-react';
import { api, normalizeStatus } from '../../lib/api';
import { PageHeader, Panel, Table, Td, StatusBadge, StatCard, FilterTabs, NoAccess, inr, inrCompact, shortDate, useActor, useCan } from '../../components/dashboard/ui';

export default function PayoutsPage() {
  const [payouts, setPayouts] = useState([]);
  const [settings, setSettings] = useState({ payoutCycle: 'Weekly' });
  const loadPayouts = () => api.get('/admin/payouts').then((r) => setPayouts(r || [])).catch(() => {});
  useEffect(() => {
    loadPayouts();
    api.get('/public-settings').then((s) => s && setSettings((prev) => ({ ...prev, ...s }))).catch(() => {});
  }, []);
  const advancePayout = async (id) => {
    await api.post(`/admin/payouts/${id}/mark-paid`, {});
    loadPayouts();
  };
  const actor = useActor();
  const can = useCan();
  const [tab, setTab] = useState('All');

  if (!can('payouts')) return <NoAccess module="Payouts" />;
  const canApprove = can('payouts', 'approve');

  const amt = (p) => (p.amountPaise || 0) / 100;
  const sum = (st) => payouts.filter((p) => normalizeStatus(p.status) === st).reduce((a, p) => a + amt(p), 0);
  const list = payouts.filter((p) => tab === 'All' || normalizeStatus(p.status) === tab);

  return (
    <>
      <PageHeader title="Vendor Payouts" subtitle={`Settlement cycle: ${settings.payoutCycle || 'Weekly'}. Net payout = gross sales − MAFTH commission.`} />
      <div className="grid sm:grid-cols-2 gap-4 mb-6">
        <StatCard label="Pending" value={inrCompact(sum('Pending'))} icon={Clock} tone="gold" />
        <StatCard label="Paid this cycle" value={inrCompact(sum('Paid'))} icon={CheckCircle2} />
      </div>
      <Panel title="Settlements" action={<FilterTabs options={['All', 'Pending', 'Paid']} value={tab} onChange={setTab} />}>
        <Table columns={['Payout', 'Vendor', 'Period', 'Net payout', 'Reference', 'Status', '']}>
          {list.map((p) => {
            const st = normalizeStatus(p.status);
            return (
              <tr key={p.id} className="hover:bg-mist-50">
                <Td className="font-semibold">#{p.id}</Td>
                <Td>{p.vendorName || p.vendor || '—'}</Td>
                <Td className="text-xs text-grey-500">
                  {p.periodStart && p.periodEnd ? `${shortDate(p.periodStart)} – ${shortDate(p.periodEnd)}` : '—'}
                </Td>
                <Td className="font-bold text-brand-700">{inr(amt(p))}</Td>
                <Td className="text-xs text-grey-500">{p.reference || '—'}</Td>
                <Td><StatusBadge status={st} /></Td>
                <Td className="text-right">
                  {canApprove && st !== 'Paid' && (
                    <button onClick={() => advancePayout(p.id, actor)} className="btn-primary !px-3 !py-1 text-xs">
                      Mark paid
                    </button>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Panel>
    </>
  );
}
