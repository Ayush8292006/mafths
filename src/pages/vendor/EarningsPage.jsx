import React, { useEffect, useState } from 'react';
import { Wallet, Percent, CheckCircle2, Landmark } from 'lucide-react';
import { api, normalizeStatus } from '../../lib/api';
import { PageHeader, Panel, Table, Td, StatusBadge, StatCard, inr, inrCompact, shortDate, useMyShop } from '../../components/dashboard/ui';

export default function EarningsPage() {
  const { vendor } = useMyShop();
  const [earnings, setEarnings] = useState({ grossPaise: 0, commissionPaise: 0, payoutPaise: 0, clawbackPaise: 0, payouts: [] });
  const [settings, setSettings] = useState({ payoutCycle: 'Weekly' });
  useEffect(() => {
    api.get('/vendor/earnings').then((res) => res && setEarnings(res)).catch(() => {});
    api.get('/public-settings').then((s) => s && setSettings((prev) => ({ ...prev, ...s }))).catch(() => {});
  }, []);
  const payouts = earnings.payouts || [];
  const paid = payouts.filter((p) => normalizeStatus(p.status) === 'Paid').reduce((a, p) => a + (p.amountPaise || 0) / 100, 0);
  const due = payouts.length
    ? payouts.filter((p) => normalizeStatus(p.status) !== 'Paid').reduce((a, p) => a + (p.amountPaise || 0) / 100, 0)
    : (earnings.payoutPaise || 0) / 100;

  return (
    <>
      <PageHeader title="Earnings & Payouts" subtitle={`MAFTH pays you ${(settings.payoutCycle || 'Weekly').toLowerCase()} — your sales minus the platform commission.`} />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Upcoming payout" value={inrCompact(due)} icon={Wallet} tone="gold" />
        <StatCard label="Paid so far" value={inrCompact(paid)} icon={CheckCircle2} />
        <StatCard label="Your commission" value={vendor?.commission != null ? `${vendor.commission}%` : '—'} hint="set by MAFTH" icon={Percent} tone="ink" />
        <StatCard label="Gross sales" value={inrCompact((earnings.grossPaise || 0) / 100)} icon={Landmark} tone="blue" />
      </div>
      <Panel title="Settlement statements">
        <Table columns={['Payout', 'Period', 'Net payout', 'Reference', 'Status']}>
          {payouts.map((p) => (
            <tr key={p.id}>
              <Td className="font-semibold">#{p.id}</Td>
              <Td className="text-xs text-grey-500">
                {p.periodStart && p.periodEnd ? `${shortDate(p.periodStart)} – ${shortDate(p.periodEnd)}` : '—'}
              </Td>
              <Td className="font-bold text-brand-700">{inr((p.amountPaise || 0) / 100)}</Td>
              <Td className="text-xs text-grey-500">{p.reference || '—'}</Td>
              <Td><StatusBadge status={normalizeStatus(p.status)} /></Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}
