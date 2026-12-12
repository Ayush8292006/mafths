import React, { useState, useEffect } from 'react';
import { ChevronDown, ChevronRight, Plus, Pencil, Check, X } from 'lucide-react';
import { api } from '../../lib/api';
import { PageHeader, Toggle, useActor } from '../../components/dashboard/ui';

export default function DepartmentsPage() {
  const [departments, setDepartments] = useState([]);
  const loadDeps = () => api.get('/admin/departments').then((r) => setDepartments(r || [])).catch(() => {});
  useEffect(() => { loadDeps(); }, []);
  const toggleDepartment = async (id, enabled) => { await api.patch(`/admin/departments/${id}`, { enabled: !enabled }); loadDeps(); };
  const setDepartmentCommission = async (id, pct) => { await api.patch(`/admin/departments/${id}`, { commissionBps: Math.round(Number(pct) * 100) }); loadDeps(); };
  const addCategoryGroup = () => {};
  const renameCategoryGroup = () => {};
  const toggleCategoryGroup = () => {};
  const addSubcategory = () => {};
  const renameSubcategory = () => {};
  const toggleSubcategory = () => {};
  const actor = useActor();
  const live = departments.filter((d) => d.enabled).length;

  const [expandedDept, setExpandedDept] = useState(departments[0]?.id || null);
  const [newGroupName, setNewGroupName] = useState({});
  const [newSubName, setNewSubName] = useState({});
  const [editing, setEditing] = useState(null); // { type: 'group'|'sub', deptId, catId, subId?, value }

  const commitRename = () => {
    if (!editing || !editing.value.trim()) return setEditing(null);
    if (editing.type === 'group') {
      renameCategoryGroup(editing.deptId, editing.catId, editing.value, actor);
    } else {
      renameSubcategory(editing.deptId, editing.catId, editing.subId, editing.value, actor);
    }
    setEditing(null);
  };

  return (
    <>
      <PageHeader
        title="Departments & Category Tree"
        subtitle={`${live} of ${departments.length} departments live. Manage Department → Category → Sub-category hierarchy and commissions.`}
      />

      <div className="space-y-4">
        {departments.map((d) => {
          const isOpen = expandedDept === d.id;
          const totalSubs = (d.groups || []).reduce((sum, g) => sum + (g.subcategories?.length || 0), 0);
          return (
            <div
              key={d.id}
              className={`bg-white border rounded-lg overflow-hidden transition-all ${
                d.enabled ? 'border-mist-300' : 'border-dashed border-mist-400 opacity-75'
              }`}
            >
              {/* Department Header Row */}
              <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => setExpandedDept(isOpen ? null : d.id)}
                  className="flex items-center gap-3 text-left flex-1 min-w-[220px]"
                >
                  {isOpen ? <ChevronDown className="w-4 h-4 text-brand-700" /> : <ChevronRight className="w-4 h-4 text-grey-400" />}
                  <img src={d.image} alt={d.name} className="w-11 h-11 rounded-md object-cover bg-mist-100 border border-mist-200" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-bold text-black">{d.name}</span>
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${d.enabled ? 'bg-marigold-100 text-marigold-700' : 'bg-grey-100 text-grey-600'}`}>
                        {d.enabled ? 'Live' : 'Hidden'}
                      </span>
                    </div>
                    <div className="text-xs text-grey-500">
                      {(d.groups || []).length} categories · {totalSubs} sub-categories · {d.products} products
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <span className="text-grey-500 text-xs font-semibold">Commission</span>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={d.commission}
                      onChange={(e) => setDepartmentCommission(d.id, Number(e.target.value), actor)}
                      className="input !w-20 !py-1.5 text-center font-semibold"
                    />
                    <span className="text-grey-500">%</span>
                  </label>
                  <div className="flex items-center gap-2 text-xs text-grey-500">
                    Visible <Toggle checked={d.enabled} onChange={() => toggleDepartment(d.id, actor)} label={`Toggle ${d.name}`} />
                  </div>
                </div>
              </div>

              {/* 3-level Tree Editor */}
              {isOpen && (
                <div className="border-t border-mist-200 bg-mist-50/70 p-4 space-y-4">
                  <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {(d.groups || []).map((g) => (
                      <div key={g.id} className="bg-white border border-mist-300 rounded-lg p-3.5 space-y-3">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-mist-200">
                          {editing?.type === 'group' && editing.catId === g.id ? (
                            <div className="flex items-center gap-1 flex-1">
                              <input
                                className="input !py-1 !px-2 text-xs font-bold"
                                value={editing.value}
                                onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                onKeyDown={(e) => e.key === 'Enter' && commitRename()}
                                autoFocus
                              />
                              <button type="button" onClick={commitRename} className="p-1 text-brand-700" aria-label="Save"><Check className="w-3.5 h-3.5" /></button>
                              <button type="button" onClick={() => setEditing(null)} className="p-1 text-grey-400" aria-label="Cancel"><X className="w-3.5 h-3.5" /></button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className={`text-sm font-bold truncate ${g.enabled === false ? 'line-through text-grey-400' : 'text-black'}`}>
                                {g.name}
                              </span>
                              <button
                                type="button"
                                onClick={() => setEditing({ type: 'group', deptId: d.id, catId: g.id, value: g.name })}
                                className="p-1 text-grey-400 hover:text-brand-700"
                                title="Rename category"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                          <Toggle
                            checked={g.enabled !== false}
                            onChange={() => toggleCategoryGroup(d.id, g.id, actor)}
                            label={`Toggle ${g.name}`}
                          />
                        </div>

                        {/* Sub-categories list */}
                        <ul className="space-y-1.5">
                          {(g.subcategories || []).map((sb) => (
                            <li key={sb.id} className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded bg-mist-50">
                              {editing?.type === 'sub' && editing.subId === sb.id ? (
                                <div className="flex items-center gap-1 flex-1">
                                  <input
                                    className="input !py-0.5 !px-1.5 text-xs"
                                    value={editing.value}
                                    onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                    onKeyDown={(e) => e.key === 'Enter' && commitRename()}
                                    autoFocus
                                  />
                                  <button type="button" onClick={commitRename} className="p-0.5 text-brand-700"><Check className="w-3 h-3" /></button>
                                  <button type="button" onClick={() => setEditing(null)} className="p-0.5 text-grey-400"><X className="w-3 h-3" /></button>
                                </div>
                              ) : (
                                <span className={`truncate ${sb.enabled === false ? 'line-through text-grey-400' : 'text-grey-700 font-medium'}`}>
                                  {sb.name}
                                </span>
                              )}
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setEditing({ type: 'sub', deptId: d.id, catId: g.id, subId: sb.id, value: sb.name })}
                                  className="text-grey-400 hover:text-brand-700"
                                  title="Rename sub-category"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <Toggle
                                  checked={sb.enabled !== false}
                                  onChange={() => toggleSubcategory(d.id, g.id, sb.id, actor)}
                                  label={`Toggle ${sb.name}`}
                                />
                              </div>
                            </li>
                          ))}
                        </ul>

                        {/* Add sub-category */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const val = newSubName[g.id];
                            if (!val?.trim()) return;
                            addSubcategory(d.id, g.id, val, actor);
                            setNewSubName({ ...newSubName, [g.id]: '' });
                          }}
                          className="flex gap-1.5 pt-1"
                        >
                          <input
                            className="input !py-1 !px-2 text-xs"
                            placeholder="New sub-category…"
                            value={newSubName[g.id] || ''}
                            onChange={(e) => setNewSubName({ ...newSubName, [g.id]: e.target.value })}
                          />
                          <button type="submit" className="btn-ghost !px-2 !py-1 text-xs" title="Add sub-category">
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      </div>
                    ))}
                  </div>

                  {/* Add new category group under department */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const val = newGroupName[d.id];
                      if (!val?.trim()) return;
                      addCategoryGroup(d.id, val, actor);
                      setNewGroupName({ ...newGroupName, [d.id]: '' });
                    }}
                    className="flex items-center gap-2 max-w-sm pt-2"
                  >
                    <input
                      className="input !py-1.5 text-xs"
                      placeholder={`Add category group under ${d.name}…`}
                      value={newGroupName[d.id] || ''}
                      onChange={(e) => setNewGroupName({ ...newGroupName, [d.id]: e.target.value })}
                    />
                    <button type="submit" className="btn-primary !py-1.5 !px-3 text-xs whitespace-nowrap">
                      <Plus className="w-3.5 h-3.5" /> Add Category
                    </button>
                  </form>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
