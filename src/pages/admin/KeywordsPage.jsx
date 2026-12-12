import React, { useState, useEffect } from 'react';
import { Search, Pin, Eye, EyeOff, Plus, Trash2, AlertTriangle, TrendingUp } from 'lucide-react';
import { api } from '../../lib/api';
import { PageHeader, Panel, StatCard, Table, Td, FilterTabs, useActor } from '../../components/dashboard/ui';

export default function KeywordsPage() {
  const [keywords, setKeywords] = useState([]);
  const loadKw = () => api.get('/admin/keywords').then((r) => setKeywords(r?.keywords || [])).catch(() => {});
  useEffect(() => { loadKw(); }, []);
  const pinKeyword = async (id, pinned) => { await api.patch(`/admin/keywords/${id}`, { pinned: !pinned }); loadKw(); };
  const hideKeyword = async (id, hidden) => { await api.patch(`/admin/keywords/${id}`, { hidden: !hidden }); loadKw(); };
  const addCuratedKeyword = () => {};
  const removeKeyword = () => {};
  const actor = useActor();
  const [tab, setTab] = useState('All');
  const [newTerm, setNewTerm] = useState('');

  const zeroResultList = keywords.filter((k) => k.zeroResults);
  const pinnedCount = keywords.filter((k) => k.pinned && !k.hidden).length;
  const totalSearches = keywords.reduce((s, k) => s + (k.count || 0), 0);

  const filtered = keywords
    .filter((k) => {
      if (tab === 'Zero Results') return k.zeroResults;
      if (tab === 'Pinned') return k.pinned;
      if (tab === 'Hidden') return k.hidden;
      return true;
    })
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.count - a.count);

  const handleAdd = (e) => {
    e.preventDefault();
    if (!newTerm.trim()) return;
    addCuratedKeyword(newTerm, actor);
    setNewTerm('');
  };

  return (
    <>
      <PageHeader
        title="Search & Popular Keywords"
        subtitle="Track buyer searches, spot zero-result gaps to add products, and curate popular search chips."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total Searches" value={totalSearches.toLocaleString('en-IN')} icon={Search} tone="brand" />
        <StatCard label="Tracked Keywords" value={keywords.length} icon={TrendingUp} tone="ink" />
        <StatCard label="Pinned Popular" value={pinnedCount} icon={Pin} tone="gold" hint="Shown first on storefront" />
        <StatCard label="Zero-Result Gaps" value={zeroResultList.length} icon={AlertTriangle} tone="gold" hint="Opportunity to onboard sellers" />
      </div>

      <Panel
        title="Add curated popular keyword"
        subtitle="Curated terms are pinned immediately and appear in the header search dropdown & Home page."
        className="mb-6"
      >
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2 max-w-lg">
          <input
            className="input flex-1"
            placeholder="e.g. chanderi dupatta, brass lamp, kolhapuri…"
            value={newTerm}
            onChange={(e) => setNewTerm(e.target.value)}
          />
          <button type="submit" className="btn-primary whitespace-nowrap">
            <Plus className="w-4 h-4" /> Add & Pin
          </button>
        </form>
      </Panel>

      <Panel
        title="Tracked search terms"
        action={
          <FilterTabs
            options={['All', 'Pinned', 'Zero Results', 'Hidden']}
            value={tab}
            onChange={setTab}
            counts={{
              All: keywords.length,
              Pinned: keywords.filter((k) => k.pinned).length,
              'Zero Results': zeroResultList.length,
              Hidden: keywords.filter((k) => k.hidden).length,
            }}
          />
        }
      >
        <Table columns={['Keyword', 'Searches', 'Status', 'Actions']}>
          {filtered.map((k) => (
            <tr key={k.id} className="hover:bg-mist-50">
              <Td>
                <div className="flex items-center gap-2">
                  <span className={`font-semibold ${k.hidden ? 'line-through text-grey-400' : 'text-black'}`}>
                    {k.term}
                  </span>
                  {k.curated && (
                    <span className="px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[10px] font-bold">
                      Curated
                    </span>
                  )}
                </div>
              </Td>
              <Td className="font-semibold">{k.count}</Td>
              <Td>
                <div className="flex items-center gap-1.5">
                  {k.zeroResults && (
                    <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[11px] font-semibold">
                      0 results
                    </span>
                  )}
                  {k.pinned && (
                    <span className="px-2 py-0.5 rounded-full bg-marigold-100 text-marigold-700 text-[11px] font-semibold">
                      Pinned
                    </span>
                  )}
                  {k.hidden && (
                    <span className="px-2 py-0.5 rounded-full bg-grey-100 text-grey-600 text-[11px] font-semibold">
                      Hidden
                    </span>
                  )}
                  {!k.zeroResults && !k.pinned && !k.hidden && (
                    <span className="text-xs text-grey-500">Organic</span>
                  )}
                </div>
              </Td>
              <Td>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => pinKeyword(k.id, actor)}
                    className={`btn-ghost !px-2.5 !py-1 text-xs ${k.pinned ? '!border-marigold-500 !bg-marigold-50 text-marigold-700' : ''}`}
                    title={k.pinned ? 'Unpin keyword' : 'Pin as popular'}
                  >
                    <Pin className="w-3.5 h-3.5" /> {k.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => hideKeyword(k.id, actor)}
                    className="btn-ghost !px-2.5 !py-1 text-xs"
                    title={k.hidden ? 'Show on storefront' : 'Hide from storefront'}
                  >
                    {k.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {k.hidden ? 'Show' : 'Hide'}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeKeyword(k.id, actor)}
                    className="p-1.5 rounded text-grey-400 hover:text-red-600"
                    title="Delete keyword"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}
