import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, X } from 'lucide-react';
import { api } from '../../lib/api';
import { cn } from '../../lib/utils';

/**
 * Multi-select chip picker grouped by Department -> Sub-category (min 1, max 5 by default).
 * Reused in "Sell on MAFTH" application form and Admin -> Vendors editor.
 */
export default function CategoryMultiSelect({ value = [], onChange, max = 5, min = 1 }) {
  const [departments, setDepartments] = useState([]);
  const [openDept, setOpenDept] = useState(null);
  const [otherText, setOtherText] = useState('');
  useEffect(() => {
    api.get('/catalog/categories').then((d) => {
      const list = d || [];
      setDepartments(list);
      if (list.length > 0) setOpenDept(list[0].id);
    }).catch(() => {});
  }, []);

  const selectedKeys = new Set(value.map((v) => v.key));

  const toggle = (item) => {
    if (selectedKeys.has(item.key)) {
      onChange(value.filter((v) => v.key !== item.key));
    } else {
      if (value.length >= max) return;
      onChange([...value, item]);
    }
  };

  return (
    <div className="space-y-3">
      {/* Selected chips summary */}
      <div className="flex flex-wrap items-center gap-1.5 min-h-[28px]">
        {value.length === 0 ? (
          <span className="text-xs text-grey-400">
            Select {min} to {max} categories below
          </span>
        ) : (
          value.map((item) => (
            <span
              key={item.key}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-700 text-white text-xs font-semibold"
            >
              <span>
                {item.deptName} → {item.subName}
              </span>
              <button
                type="button"
                onClick={() => toggle(item)}
                className="hover:text-marigold-300 focus:outline-none"
                aria-label={`Remove ${item.subName}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))
        )}
        <span className="ml-auto text-[11px] font-semibold text-grey-500">
          {value.length}/{max} selected
        </span>
      </div>

      {/* Accordion grouped by Department -> Category -> Sub-category */}
      <div className="border border-mist-300 rounded-lg divide-y divide-mist-200 max-h-64 overflow-y-auto bg-white">
        {departments
          .filter((d) => d.enabled !== false)
          .map((dept) => {
            const isOpen = openDept === dept.id;
            const deptSelectedCount = value.filter((v) => v.deptSlug === dept.slug).length;
            const groups = dept.categories || dept.groups || [];
            return (
              <div key={dept.id}>
                <button
                  type="button"
                  onClick={() => setOpenDept(isOpen ? null : dept.id)}
                  className="w-full px-3 py-2.5 flex items-center justify-between text-left text-xs font-bold text-black hover:bg-mist-50 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-brand-700" /> : <ChevronRight className="w-3.5 h-3.5 text-grey-400" />}
                    <span>{dept.name}</span>
                  </span>
                  {deptSelectedCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-marigold-100 text-marigold-700 text-[10px] font-bold">
                      {deptSelectedCount} chosen
                    </span>
                  )}
                </button>
                {isOpen && (
                  <div className="px-3 pb-3 pt-1 bg-mist-50/60 space-y-2.5">
                    {groups.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => toggle({ key: dept.slug, deptSlug: dept.slug, deptName: dept.name, subSlug: dept.slug, subName: dept.name })}
                        className={cn(
                          'px-2.5 py-1 rounded-md text-xs font-medium border transition-colors',
                          selectedKeys.has(dept.slug)
                            ? 'bg-brand-700 text-white border-brand-700'
                            : 'bg-white text-grey-700 border-mist-300 hover:border-brand-600'
                        )}
                      >
                        {dept.name}
                      </button>
                    ) : (
                      groups
                        .filter((g) => g.enabled !== false)
                        .map((grp) => (
                        <div key={grp.id}>
                          <div className="text-[10px] uppercase tracking-wider font-bold text-grey-500 mb-1.5">
                            {grp.name}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {(grp.subcategories || [])
                              .filter((s) => s.enabled !== false)
                              .map((sub) => {
                                const key = `${dept.slug}::${sub.slug}`;
                                const checked = selectedKeys.has(key);
                                const disabled = !checked && value.length >= max;
                                return (
                                  <button
                                    type="button"
                                    key={sub.id}
                                    disabled={disabled}
                                    onClick={() =>
                                      toggle({
                                        key,
                                        deptSlug: dept.slug,
                                        deptName: dept.name,
                                        catSlug: grp.slug,
                                        catName: grp.name,
                                        subSlug: sub.slug,
                                        subName: sub.name,
                                      })
                                    }
                                    className={cn(
                                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors',
                                      checked
                                        ? 'bg-brand-50 text-brand-800 border-brand-600 font-semibold'
                                        : 'bg-white text-grey-700 border-mist-300 hover:border-brand-600',
                                      disabled && 'opacity-40 cursor-not-allowed'
                                    )}
                                  >
                                    {checked && <Check className="w-3 h-3 text-brand-700" />}
                                    <span>{sub.name}</span>
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
      </div>

      {/* Custom / Other category option */}
      <div className="flex gap-2 items-center">
        <input
          type="text"
          value={otherText}
          onChange={(e) => setOtherText(e.target.value)}
          placeholder="Other category not listed? Type here and click Add"
          className="input text-xs flex-1"
        />
        <button
          type="button"
          disabled={!otherText.trim() || value.length >= max}
          onClick={() => {
            const name = otherText.trim();
            if (!name) return;
            const key = `other::${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
            if (!selectedKeys.has(key)) {
              onChange([...value, { key, deptSlug: 'other', deptName: 'Other', subSlug: key, subName: name, isOther: true }]);
            }
            setOtherText('');
          }}
          className="btn-ghost !py-2 !px-3 text-xs font-semibold whitespace-nowrap disabled:opacity-40"
        >
          + Add Other
        </button>
      </div>
    </div>
  );
}
