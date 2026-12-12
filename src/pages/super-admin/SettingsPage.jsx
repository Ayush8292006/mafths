import React, { useState, useEffect } from 'react';
import { Save, RotateCcw, Coins, ShieldAlert, Globe, Settings } from 'lucide-react';
import { api } from '../../lib/api';
import { PageHeader, Panel, Toggle, FilterTabs, useActor } from '../../components/dashboard/ui';

export default function SettingsPage() {
  const [settings, setSettings] = useState({});
  useEffect(() => {
    api.get('/admin/settings').then((s) => { if (s) { setSettings(s); setDraft(s); } }).catch(() => {});
  }, []);
  const updateSettings = async (patch) => {
    const updated = await api.patch('/admin/settings', patch);
    setSettings(updated);
    setDraft(updated);
  };
  const resetDemo = async () => {
    await api.post('/admin/reset-demo', {});
    const s = await api.get('/admin/settings');
    if (s) { setSettings(s); setDraft(s); }
  };
  const actor = useActor();
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);
  const [tab, setTab] = useState('General');

  const set = (k, v) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setSaved(false);
  };

  const save = () => {
    const changed = Object.fromEntries(Object.entries(draft).filter(([k, v]) => settings[k] !== v));
    if (Object.keys(changed).length) updateSettings(changed, actor);
    setSaved(true);
  };

  const switches = [
    ['codEnabled', 'Cash on Delivery', 'Allow COD at checkout for all departments'],
    ['vendorSelfSignup', 'Vendor self sign-up', 'Show the “Sell on MAFTH” application form publicly'],
    ['maintenanceMode', 'Maintenance mode', 'Temporarily hide the storefront from customers'],
  ];

  return (
    <>
      <PageHeader
        title="Platform Settings"
        subtitle="Configure marketplace rules, MAFTH Coins, auto-block thresholds, and default SEO tags."
        actions={
          <>
            <button
              onClick={() => window.confirm('Reset all demo data?') && resetDemo()}
              className="btn-ghost"
            >
              <RotateCcw className="w-4 h-4" /> Reset demo data
            </button>
            <button onClick={save} className="btn-primary">
              <Save className="w-4 h-4" /> {saved ? 'Saved' : 'Save changes'}
            </button>
          </>
        }
      />

      <div className="mb-5">
        <FilterTabs options={['General', 'MAFTH Coins', 'Auto-Block', 'SEO']} value={tab} onChange={setTab} />
      </div>

      {tab === 'General' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <Panel title="General" subtitle="Core identity and email-only customer support address.">
            <div className="space-y-4">
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Marketplace name</span>
                <input className="input mt-1" value={draft.platformName ?? ''} onChange={(e) => set('platformName', e.target.value)} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Customer support email (email-only support)</span>
                <input className="input mt-1" type="email" value={draft.supportEmail ?? ''} onChange={(e) => set('supportEmail', e.target.value)} />
              </label>
            </div>
          </Panel>

          <Panel title="Vendor commercials">
            <div className="space-y-4">
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Default commission (%)</span>
                <input
                  type="number"
                  className="input mt-1"
                  value={draft.defaultCommission}
                  onChange={(e) => set('defaultCommission', Number(e.target.value))}
                />
                <span className="text-[11px] text-grey-500">Used when a department has no specific rate.</span>
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Vendor payout cycle</span>
                <select className="input mt-1" value={draft.payoutCycle} onChange={(e) => set('payoutCycle', e.target.value)}>
                  {['Weekly', 'Fortnightly', 'Monthly'].map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            </div>
          </Panel>

          <Panel title="Features" className="lg:col-span-2">
            <ul className="divide-y divide-mist-200 -my-3">
              {switches.map(([k, label, hint]) => (
                <li key={k} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-black">{label}</div>
                    <div className="text-xs text-grey-500">{hint}</div>
                  </div>
                  <Toggle checked={!!draft[k]} onChange={() => set(k, !draft[k])} label={label} />
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}

      {tab === 'MAFTH Coins' && (
        <Panel
          title={
            <span className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-marigold-600" /> MAFTH Coin Loyalty Wallet
            </span>
          }
          subtitle="1 MAFTH Coin = ₹1 when redeeming at checkout."
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between p-3.5 rounded-lg bg-mist-50 border border-mist-200">
              <div>
                <div className="text-sm font-bold text-black">Enable MAFTH Coins</div>
                <div className="text-xs text-grey-500">Turn loyalty earning and checkout redemption on/off globally.</div>
              </div>
              <Toggle checked={!!draft.coinsEnabled} onChange={() => set('coinsEnabled', !draft.coinsEnabled)} label="Enable MAFTH Coins" />
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Earn rate (% of order value)</span>
                <input type="number" min={0} max={25} className="input mt-1" value={draft.coinEarnRate} onChange={(e) => set('coinEarnRate', Number(e.target.value))} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Max redemption cap (% of cart)</span>
                <input type="number" min={0} max={100} className="input mt-1" value={draft.coinRedemptionCap} onChange={(e) => set('coinRedemptionCap', Number(e.target.value))} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Coin expiry (days)</span>
                <input type="number" min={30} max={730} className="input mt-1" value={draft.coinExpiryDays} onChange={(e) => set('coinExpiryDays', Number(e.target.value))} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Signup bonus (coins)</span>
                <input type="number" min={0} className="input mt-1" value={draft.coinSignupBonus} onChange={(e) => set('coinSignupBonus', Number(e.target.value))} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Review bonus (coins)</span>
                <input type="number" min={0} className="input mt-1" value={draft.coinReviewBonus} onChange={(e) => set('coinReviewBonus', Number(e.target.value))} />
              </label>
            </div>
          </div>
        </Panel>
      )}

      {tab === 'Auto-Block' && (
        <Panel
          title={
            <span className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600" /> Auto-Block on Repeated Cancellations
            </span>
          }
          subtitle="Automatically restrict accounts with N consecutive cancellations and zero delivered orders in the rolling window."
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between p-3.5 rounded-lg bg-mist-50 border border-mist-200">
              <div>
                <div className="text-sm font-bold text-black">Enable auto-block guard</div>
                <div className="text-xs text-grey-500">Shows warning at N−1 cancellations and blocks checkout at N.</div>
              </div>
              <Toggle checked={!!draft.autoBlockEnabled} onChange={() => set('autoBlockEnabled', !draft.autoBlockEnabled)} label="Enable auto-block" />
            </div>

            <div className="grid sm:grid-cols-2 gap-4 max-w-lg">
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Consecutive cancellations threshold (N)</span>
                <input type="number" min={2} max={10} className="input mt-1" value={draft.autoBlockThreshold} onChange={(e) => set('autoBlockThreshold', Number(e.target.value))} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-grey-700">Rolling time window (days)</span>
                <input type="number" min={7} max={180} className="input mt-1" value={draft.autoBlockWindowDays} onChange={(e) => set('autoBlockWindowDays', Number(e.target.value))} />
              </label>
            </div>
          </div>
        </Panel>
      )}

      {tab === 'SEO' && (
        <Panel
          title={
            <span className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-brand-700" /> Default SEO & Social Sharing Metadata
            </span>
          }
          subtitle="Used as fallback title, meta description, and Open Graph preview across storefront pages."
        >
          <div className="space-y-4 max-w-2xl">
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Default page title</span>
              <input className="input mt-1" value={draft.seoTitle || ''} onChange={(e) => set('seoTitle', e.target.value)} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Default meta description</span>
              <textarea className="input mt-1 min-h-[80px]" value={draft.seoDescription || ''} onChange={(e) => set('seoDescription', e.target.value)} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Default Open Graph image URL</span>
              <input className="input mt-1" value={draft.seoOgImage || ''} onChange={(e) => set('seoOgImage', e.target.value)} />
            </label>
          </div>
        </Panel>
      )}
    </>
  );
}
