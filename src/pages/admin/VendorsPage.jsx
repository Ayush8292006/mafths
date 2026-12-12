import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Search, Star, ExternalLink, Tags, X } from 'lucide-react';
import { api } from '../../lib/api';
import { PageHeader, Panel, Table, Td, StatusBadge, Avatar, FilterTabs, NoAccess, inrCompact, useActor, useCan } from '../../components/dashboard/ui';
import CategoryMultiSelect from '../../components/ui/CategoryMultiSelect';

export default function VendorsPage() {
  const [partnerVendors, setPartnerVendors] = useState([]);
  const loadVendors = () => api.get('/admin/vendors').then((r) => setPartnerVendors(r || [])).catch(() => {});
  useEffect(() => { loadVendors(); }, []);
  const setVendorCommission = async (id, pct) => {
    await api.patch(`/admin/vendors/${id}`, { commissionBps: Math.round(Number(pct) * 100) });
    loadVendors();
  };
  const toggleVendor = async (id, currentStatus) => {
    await api.patch(`/admin/vendors/${id}`, { status: currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' });
    loadVendors();
  };
  const setVendorAllowedCategories = async (id, allowedCategories) => {
    await api.patch(`/admin/vendors/${id}`, { allowedCategories });
    loadVendors();
  };
  const actor = useActor();
  const can = useCan();
  const [tab, setTab] = useState('All');
  const [q, setQ] = useState('');
  const [editingVendorId, setEditingVendorId] = useState(null);
  const [draftCategories, setDraftCategories] = useState([]);

  if (!can('vendors')) return <NoAccess module="Vendors" />;
  const canEdit = can('vendors', 'edit');

  const list = partnerVendors
    .filter((v) => tab === 'All' || v.status === tab)
    .filter((v) => !q || `${v.name} ${v.city}`.toLowerCase().includes(q.toLowerCase()));

  const editingVendor = partnerVendors.find((v) => v.id === editingVendorId);

  const openCategoryEditor = (v) => {
    setEditingVendorId(v.id);
    setDraftCategories(v.allowedCategories || []);
  };

  const saveCategories = () => {
    if (!editingVendor || draftCategories.length < 1) return;
    setVendorAllowedCategories(editingVendor.id, draftCategories, actor);
    setEditingVendorId(null);
  };

  return (
    <>
      <PageHeader title="Vendors" subtitle="All sellers on MAFTH — commission, allowed categories, status and performance." />
      <Panel
        title={
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-grey-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input !py-2 pl-9" placeholder="Search vendors…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        }
        action={<FilterTabs options={['All', 'Active', 'Suspended']} value={tab} onChange={setTab} />}
      >
        <Table columns={['Vendor', 'Allowed Categories', 'Rating', 'Products', 'Sales (30d)', 'Commission', 'Status', '']}>
          {list.map((v) => {
            const allowed = v.allowedCategories || [];
            return (
              <tr key={v.id} className="hover:bg-mist-50">
                <Td>
                  <div className="flex items-center gap-3">
                    <Avatar name={v.name} src={v.logo} />
                    <div>
                      <div className="font-semibold">{v.name}</div>
                      <div className="text-xs text-grey-500">{v.city} · since {v.joined}</div>
                    </div>
                  </div>
                </Td>
                <Td className="max-w-[240px] whitespace-normal">
                  <div className="flex flex-wrap gap-1 items-center">
                    {allowed.slice(0, 2).map((c, i) => (
                      <span key={c.key || `${c.subName}-${i}`} className="px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[10px] font-semibold">
                        {c.subName}
                      </span>
                    ))}
                    {allowed.length > 2 && (
                      <span className="text-[10px] font-semibold text-grey-500">+{allowed.length - 2} more</span>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openCategoryEditor(v)}
                        className="ml-1 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
                      >
                        <Tags className="w-3 h-3" /> Edit
                      </button>
                    )}
                  </div>
                </Td>
                <Td>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold">
                    <Star className="w-3.5 h-3.5 fill-marigold-500 text-marigold-500" /> {v.rating || '—'}
                  </span>
                </Td>
                <Td>{v.products}</Td>
                <Td className="font-semibold">{inrCompact(v.gmv)}</Td>
                <Td>
                  {canEdit ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={40}
                        defaultValue={v.commission}
                        onBlur={(e) => Number(e.target.value) !== v.commission && setVendorCommission(v.id, Number(e.target.value), actor)}
                        className="input !w-16 !py-1 text-center text-xs font-semibold"
                      />
                      <span className="text-xs text-grey-500">%</span>
                    </div>
                  ) : (
                    `${v.commission}%`
                  )}
                </Td>
                <Td><StatusBadge status={v.status} /></Td>
                <Td>
                  <div className="flex items-center gap-2 justify-end">
                    {v.gmv > 0 && (
                      <Link to={`/vendor/${v.slug}`} className="p-1.5 rounded text-grey-400 hover:text-brand-700" title="View store">
                        <ExternalLink className="w-4 h-4" />
                      </Link>
                    )}
                    {canEdit && (
                      <button onClick={() => toggleVendor(v.id, actor)} className="btn-ghost !px-3 !py-1 text-xs">
                        {v.status === 'Active' ? 'Suspend' : 'Activate'}
                      </button>
                    )}
                  </div>
                </Td>
              </tr>
            );
          })}
        </Table>
      </Panel>

      {/* Allowed categories modal */}
      {editingVendor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setEditingVendorId(null)} />
          <div className="relative bg-white rounded-xl border border-mist-300 shadow-2xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-black">Allowed Selling Categories</h3>
                <p className="text-xs text-grey-500 mt-0.5">{editingVendor.name} — choose 1 to 10 sub-categories</p>
              </div>
              <button onClick={() => setEditingVendorId(null)} className="p-1 rounded hover:bg-mist-100" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <CategoryMultiSelect value={draftCategories} onChange={setDraftCategories} min={1} max={10} />
            <div className="flex justify-end gap-2 pt-2 border-t border-mist-200">
              <button type="button" onClick={() => setEditingVendorId(null)} className="btn-ghost text-xs">Cancel</button>
              <button type="button" disabled={draftCategories.length < 1} onClick={saveCategories} className="btn-primary text-xs">
                Save categories
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
