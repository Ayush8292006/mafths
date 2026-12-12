import React, { useEffect, useState } from 'react';
import { Copy, Check, Plus, Pause, Play, Link2, X, MousePointerClick, ShoppingBag } from 'lucide-react';
import { api, normalizeStatus } from '../../lib/api';
import { PageHeader, Panel, Table, Td, StatusBadge, NoAccess, inr, shortDate, useCan } from '../../components/dashboard/ui';

export default function InfluencersPage() {
  const can = useCan();
  const [rows, setRows] = useState([]);
  const [totals, setTotals] = useState({ visits: 0, orders: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', code: '', notes: '' });
  const [creating, setCreating] = useState(false);
  const [formErr, setFormErr] = useState('');

  // Copy feedback + product link builder
  const [copiedId, setCopiedId] = useState(null);
  const [linkTarget, setLinkTarget] = useState(null); // influencer row
  const [productSlug, setProductSlug] = useState('');

  // Detail drawer
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/admin/influencers');
      setRows(res?.influencers || []);
      setTotals(res?.totals || { visits: 0, orders: 0 });
    } catch (err) {
      setError(err?.message || 'Failed to load influencers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (can('influencers', 'view')) load();
    else setLoading(false);
  }, []);

  if (!can('influencers', 'view')) return <NoAccess module="Influencers" />;
  const canEdit = can('influencers', 'edit');

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormErr('');
    if (!form.name.trim()) return setFormErr('Influencer name is required.');
    setCreating(true);
    try {
      await api.post('/admin/influencers', {
        name: form.name.trim(),
        ...(form.code.trim() ? { code: form.code.trim().toUpperCase() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      });
      setForm({ name: '', code: '', notes: '' });
      setShowCreate(false);
      await load();
    } catch (err) {
      setFormErr(err?.message || 'Failed to create influencer');
    } finally {
      setCreating(false);
    }
  };

  const toggleStatus = async (e, row) => {
    e.stopPropagation();
    const next = row.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    try {
      await api.patch(`/admin/influencers/${row.id}`, { status: next });
      await load();
      if (detail?.influencer?.id === row.id) {
        setDetail((d) => ({ ...d, influencer: { ...d.influencer, status: next } }));
      }
    } catch (err) {
      setError(err?.message || 'Failed to update status');
    }
  };

  const siteOrigin = (import.meta.env.VITE_PUBLIC_SITE_URL || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');

  const copyLink = async (e, code, path = '/') => {
    e.stopPropagation();
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const sep = cleanPath.includes('?') ? '&' : '?';
    const url = `${siteOrigin}${cleanPath}${sep}ref=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(code);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError(`Copy this link: ${url}`);
    }
  };

  const openDetail = async (row) => {
    setDetailLoading(true);
    setDetail({ influencer: row, recentOrders: [], visitsByDay: [] });
    try {
      const res = await api.get(`/admin/influencers/${row.id}`);
      setDetail(res);
    } catch (err) {
      setError(err?.message || 'Failed to load influencer details');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Influencer Link Tracking"
        subtitle="Create referral links, track visits, attributed orders, and net revenue."
        actions={
          canEdit && (
            <button onClick={() => setShowCreate((s) => !s)} className="btn-primary">
              <Plus className="w-4 h-4" /> Create Influencer
            </button>
          )
        }
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {showCreate && canEdit && (
        <Panel title="Create Influencer" className="mb-6">
          <form onSubmit={handleCreate} className="grid sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Name *</span>
              <input
                className="input mt-1"
                required
                placeholder="e.g. Riya Sharma"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Code (optional, auto-generated if blank)</span>
              <input
                className="input mt-1 uppercase font-mono"
                maxLength={20}
                placeholder="e.g. RIYA10"
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') }))}
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Notes (optional)</span>
              <input
                className="input mt-1"
                placeholder="Instagram / YouTube handle or campaign"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </label>
            {formErr && <p className="sm:col-span-3 text-xs text-red-600">{formErr}</p>}
            <div className="sm:col-span-3 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="btn-ghost text-xs">
                Cancel
              </button>
              <button type="submit" disabled={creating} className="btn-primary text-xs">
                {creating ? 'Creating…' : 'Create Influencer'}
              </button>
            </div>
          </form>
        </Panel>
      )}

      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="rounded-xl border border-mist-300 bg-white p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-grey-500">Total Referral Visits</div>
            <div className="font-display text-2xl font-bold text-black mt-0.5">{totals.visits}</div>
          </div>
          <MousePointerClick className="w-6 h-6 text-brand-700" />
        </div>
        <div className="rounded-xl border border-mist-300 bg-white p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-grey-500">Total Attributed Orders</div>
            <div className="font-display text-2xl font-bold text-black mt-0.5">{totals.orders}</div>
          </div>
          <ShoppingBag className="w-6 h-6 text-marigold-600" />
        </div>
      </div>

      <Panel title="Influencers" bodyClass="p-0">
        {loading ? (
          <div className="p-8 text-center text-sm text-grey-500">Loading influencers…</div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-grey-500">
            No influencers yet. Click <strong>Create Influencer</strong> to generate your first tracking link.
          </div>
        ) : (
          <Table columns={['Name', 'Code', 'Status', 'Visits', 'Orders', 'Conv %', 'Revenue', 'Actions']}>
            {rows.map((r) => (
              <tr key={r.id} onClick={() => openDetail(r)} className="hover:bg-mist-50 cursor-pointer">
                <Td>
                  <div className="font-semibold text-black">{r.name}</div>
                  {r.notes && <div className="text-[11px] text-grey-500 truncate max-w-[180px]">{r.notes}</div>}
                </Td>
                <Td className="font-mono font-bold text-brand-700">{r.code}</Td>
                <Td><StatusBadge status={normalizeStatus(r.status)} /></Td>
                <Td>
                  <span className="font-semibold">{r.visits}</span>
                  <span className="text-[11px] text-grey-400 ml-1">({r.uniqueVisitors} uniq)</span>
                </Td>
                <Td className="font-semibold">{r.orders}</Td>
                <Td>{r.conversionPct}%</Td>
                <Td className="font-bold text-brand-700">{inr((r.revenuePaise || 0) / 100)}</Td>
                <Td>
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={(e) => copyLink(e, r.code)}
                      className="btn-ghost !py-1 !px-2.5 text-xs whitespace-nowrap"
                      title="Copy storefront link"
                    >
                      {copiedId === r.code ? <Check className="w-3.5 h-3.5 text-brand-700" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === r.code ? 'Copied' : 'Copy Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setLinkTarget(r); setProductSlug(''); }}
                      className="btn-ghost !py-1 !px-2 text-xs whitespace-nowrap"
                      title="Build product referral link"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={(e) => toggleStatus(e, r)}
                        className="btn-ghost !py-1 !px-2.5 text-xs whitespace-nowrap"
                      >
                        {r.status === 'ACTIVE' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        {r.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                      </button>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      {/* Product Link Builder Modal */}
      {linkTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setLinkTarget(null)} />
          <div className="relative bg-white rounded-xl border border-mist-300 shadow-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Product Link for {linkTarget.name}</h3>
              <button onClick={() => setLinkTarget(null)} className="p-1 text-grey-500 hover:text-black"><X className="w-4 h-4" /></button>
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-grey-700">Product path or slug (e.g. /product/handloom-saree)</span>
              <input
                className="input mt-1 text-xs"
                placeholder="/product/your-product-slug"
                value={productSlug}
                onChange={(e) => setProductSlug(e.target.value)}
              />
            </label>
            <div className="p-2.5 rounded bg-mist-50 border border-mist-200 text-[11px] font-mono break-all text-grey-700">
              {siteOrigin}
              {(productSlug.trim().startsWith('/') ? productSlug.trim() : productSlug.trim() ? `/product/${productSlug.trim()}` : '/')}
              ?ref={linkTarget.code}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLinkTarget(null)} className="btn-ghost text-xs">Close</button>
              <button
                type="button"
                onClick={(e) => {
                  const p = productSlug.trim()
                    ? productSlug.trim().startsWith('/')
                      ? productSlug.trim()
                      : `/product/${productSlug.trim()}`
                    : '/';
                  copyLink(e, linkTarget.code, p);
                }}
                className="btn-primary text-xs"
              >
                <Copy className="w-3.5 h-3.5" /> Copy Product Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDetail(null)} />
          <aside className="relative w-full max-w-lg bg-white h-full overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-brand-900 text-white px-5 py-4 flex items-start justify-between">
              <div>
                <div className="font-mono text-xs text-marigold-300">{detail.influencer.code}</div>
                <div className="font-display text-xl font-bold">{detail.influencer.name}</div>
                <div className="mt-1"><StatusBadge status={normalizeStatus(detail.influencer.status)} /></div>
              </div>
              <button onClick={() => setDetail(null)} className="p-1.5 rounded hover:bg-white/10" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-6 text-sm">
              {detailLoading ? (
                <div className="text-grey-500 text-xs">Loading details…</div>
              ) : (
                <>
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-grey-500 mb-2">Recent Orders (last 20)</h3>
                    {detail.recentOrders?.length ? (
                      <div className="border border-mist-200 rounded-lg overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-mist-50 text-grey-600">
                            <tr>
                              <th className="text-left px-3 py-2">Order</th>
                              <th className="text-left px-3 py-2">Date</th>
                              <th className="text-right px-3 py-2">Amount</th>
                              <th className="text-right px-3 py-2">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-mist-200">
                            {detail.recentOrders.map((o) => (
                              <tr key={o.id}>
                                <td className="px-3 py-2 font-semibold">{o.orderNo}</td>
                                <td className="px-3 py-2 text-grey-500">{shortDate(o.createdAt)}</td>
                                <td className="px-3 py-2 text-right font-semibold">{inr((o.totalPaidPaise || 0) / 100)}</td>
                                <td className="px-3 py-2 text-right"><StatusBadge status={normalizeStatus(o.status)} /></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-grey-500">No attributed orders yet.</p>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-grey-500 mb-2">Visits — Last 30 Days</h3>
                    {detail.visitsByDay?.length ? (
                      <div className="border border-mist-200 rounded-lg overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-mist-50 text-grey-600">
                            <tr>
                              <th className="text-left px-3 py-2">Date</th>
                              <th className="text-right px-3 py-2">Visits</th>
                              <th className="text-right px-3 py-2">Unique Visitors</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-mist-200">
                            {detail.visitsByDay.map((d) => (
                              <tr key={d.day}>
                                <td className="px-3 py-2">{d.day}</td>
                                <td className="px-3 py-2 text-right font-semibold">{d.visits}</td>
                                <td className="px-3 py-2 text-right text-grey-500">{d.uniqueVisitors}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-grey-500">No visits recorded in the last 30 days.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
