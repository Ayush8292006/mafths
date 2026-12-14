import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useParams, useSearchParams, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  SlidersHorizontal,
  Check,
  RotateCcw,
  X,
  ChevronRight,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import ProductCard from '../../components/storefront/ProductCard';
import Seo from '../../components/ui/Seo';
import { api, normalizeProduct } from '../../lib/api';
import { formatPrice, cn } from '../../lib/utils';

const parseList = (val) => (val ? val.split(',').filter(Boolean) : []);

const COLOR_HEX = { black: '#111111', white: '#ffffff', red: '#c62828', blue: '#1e56a0', navy: '#1b2a49', green: '#2e7d32', olive: '#6b7d3a', yellow: '#f2c230', orange: '#ef7d22', pink: '#e8809f', purple: '#6a3d9a', brown: '#7a5230', tan: '#c8a27a', beige: '#d8c3a5', grey: '#9aa0a6', gray: '#9aa0a6', charcoal: '#3a3d40', cream: '#f4ecd8', ecru: '#e8dcc2', maroon: '#7a1f2b', gold: '#c9a227', silver: '#bfc3c7' };
function colorHex(name = '') {
  const n = String(name).toLowerCase();
  const k = Object.keys(COLOR_HEX).find((c) => n.includes(c));
  return k ? COLOR_HEX[k] : '#cbd5e1';
}

export default function ListingPage() {
  const { slug, dept, cat, sub } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [departments, setDepartments] = useState([]);
  const [keywords, setKeywords] = useState([]);

  useEffect(() => {
    api.get('/catalog/categories').then((d) => setDepartments(d || [])).catch(() => {});
    api.get('/catalog/keywords/popular').then((k) => setKeywords((k || []).map((t) => (typeof t === 'string' ? { term: t, count: 1 } : t)))).catch(() => {});
  }, []);

  const isDealsPage = location.pathname === '/deals';
  const isSearchPage = location.pathname === '/search';

  const activeDeptSlug = dept || slug || searchParams.get('cat') || '';
  const activeGroupSlug = cat || '';
  const activeSubSlug = sub || searchParams.get('sub') || '';

  // Read filters from URL query string (shareable & back-button safe)
  const searchQuery = searchParams.get('q') || '';
  const filterParam = searchParams.get('filter') || '';
  const sortBy = searchParams.get('sort') || (searchQuery ? 'relevance' : 'featured');
  const minPrice = Number(searchParams.get('minPrice') || 0);
  const maxPrice = Number(searchParams.get('maxPrice') || 35000);
  const selectedSizes = useMemo(() => parseList(searchParams.get('sizes')), [searchParams]);
  const selectedColors = useMemo(() => parseList(searchParams.get('colors')), [searchParams]);
  const selectedBrands = useMemo(() => parseList(searchParams.get('brands')), [searchParams]);
  const selectedVendors = useMemo(() => parseList(searchParams.get('vendors')), [searchParams]);
  const minRating = Number(searchParams.get('rating') || 0);
  const minDiscount = Number(searchParams.get('discount') || 0);
  const inStockOnly = searchParams.get('inStock') === '1';
  const freeDelivery = searchParams.get('freeDel') === '1';
  const fastDelivery = searchParams.get('fastDel') === '1';
  const newArrivalsOnly = searchParams.get('new') === '1';

  const [products, setProducts] = useState([]);
  const [similar, setSimilar] = useState([]);
  const [moreFromSellers, setMoreFromSellers] = useState([]);
  const [didYouMean, setDidYouMean] = useState(null);
  const [facets, setFacets] = useState({ sizes: [], colors: [], brands: [], vendors: [], subcategories: [], priceBounds: [0, 35000] });
  const [loading, setLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const lastRecordedQuery = useRef('');

  // Resolve 3-level hierarchy nodes for breadcrumbs & headings
  const deptNode = departments.find((d) => d.slug === activeDeptSlug);
  const groupNode = deptNode?.groups?.find((g) => g.slug === activeGroupSlug);
  const subNode =
    groupNode?.subcategories?.find((s) => s.slug === activeSubSlug || s.name.toLowerCase() === activeSubSlug.toLowerCase()) ||
    deptNode?.groups
      ?.flatMap((g) => g.subcategories || [])
      .find((s) => s.slug === activeSubSlug || s.name.toLowerCase() === activeSubSlug.toLowerCase());

  const pageTitle = subNode
    ? subNode.name
    : groupNode
    ? groupNode.name
    : deptNode
    ? deptNode.name
    : searchQuery
    ? `Search results for "${searchQuery}"`
    : isDealsPage
    ? 'Flash Deals & Special Offers'
    : filterParam === 'top-picks'
    ? 'Top Curated Picks'
    : 'All Marketplace Products';

  // Helper to update URL search params
  const patchParams = (patch) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined || v === false || v === 0 || (Array.isArray(v) && v.length === 0)) {
        next.delete(k);
      } else if (Array.isArray(v)) {
        next.set(k, v.join(','));
      } else {
        next.set(k, String(v));
      }
    });
    setSearchParams(next, { replace: true });
  };

  const toggleMulti = (key, currentList, val) => {
    const next = currentList.includes(val) ? currentList.filter((x) => x !== val) : [...currentList, val];
    patchParams({ [key]: next });
  };

  const resetFilters = () => {
    const next = new URLSearchParams();
    if (searchQuery) next.set('q', searchQuery);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    let active = true;
    async function fetchCatalogue() {
      setLoading(true);
      try {
        const queryOpts = {
          category: activeDeptSlug && activeDeptSlug !== 'all' ? activeDeptSlug : undefined,
          categoryGroup: activeGroupSlug || undefined,
          subcategory: activeSubSlug || undefined,
          vendorId: selectedVendors.length ? selectedVendors : undefined,
          brands: selectedBrands,
          sizes: selectedSizes,
          colors: selectedColors,
          sortBy,
          priceRange: [minPrice, maxPrice],
          minRating: minRating || undefined,
          minDiscount: minDiscount || undefined,
          inStockOnly,
          freeDelivery,
          fastDelivery,
          newArrivalsOnly,
          dealsOnly: isDealsPage,
          limit: 48,
        };

        const params = new URLSearchParams();
        if (searchQuery) params.set('q', searchQuery);
        if (activeDeptSlug && activeDeptSlug !== 'all') params.set('department', activeDeptSlug);
        if (activeGroupSlug) params.set('category', activeGroupSlug);
        if (activeSubSlug) params.set('subcategory', activeSubSlug);
        if (selectedBrands[0]) params.set('brand', selectedBrands[0]);
        if (selectedSizes[0]) params.set('size', selectedSizes[0]);
        if (selectedColors[0]) params.set('color', selectedColors[0]);
        if (selectedVendors[0]) params.set('vendor', selectedVendors[0]);
        if (minPrice > 0) params.set('minPrice', String(minPrice * 100));
        if (maxPrice < 35000) params.set('maxPrice', String(maxPrice * 100));
        if (inStockOnly) params.set('inStock', 'true');
        if (isDealsPage) params.set('deals', 'true');
        const sortMap = { relevance: 'relevance', 'price-asc': 'price_asc', 'price-desc': 'price_desc', rating: 'rating', newest: 'newest' };
        params.set('sort', sortMap[sortBy] || 'relevance');
        params.set('pageSize', '48');

        const res = await api.get(`/catalog/products?${params.toString()}`);

        if (!active) return;
        setProducts((res.items || []).map(normalizeProduct));
        setTotalCount(res.total || 0);
        const f = res.facets || {};
        setFacets({
          sizes: (f.sizes || []).map((x) => (typeof x === 'string' ? { value: x, count: 0 } : x)),
          colors: (f.colors || []).map((x) => (typeof x === 'string' ? { name: x, count: 0 } : { name: x.name ?? x.value, hex: x.hex || colorHex(x.name ?? x.value), count: x.count })),
          brands: (f.brands || []).map((x) => (typeof x === 'string' ? { value: x, count: 0 } : x)),
          vendors: (f.vendors || []).map((x) => (typeof x === 'string' ? { id: x, name: x, count: 0 } : { id: x.id ?? x.value, name: x.name ?? x.value, count: x.count })),
          subcategories: [],
          priceBounds: f.price ? [Math.floor(f.price.minPaise / 100), Math.ceil(f.price.maxPaise / 100) || 35000] : [0, 35000],
        });
        setSimilar((res.similar || []).map(normalizeProduct));
        setMoreFromSellers([]);
        setDidYouMean(null);
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchCatalogue();
    return () => {
      active = false;
    };
  }, [
    activeDeptSlug,
    activeGroupSlug,
    activeSubSlug,
    searchQuery,
    sortBy,
    minPrice,
    maxPrice,
    selectedSizes,
    selectedColors,
    selectedBrands,
    selectedVendors,
    minRating,
    minDiscount,
    inStockOnly,
    freeDelivery,
    fastDelivery,
    newArrivalsOnly,
    isDealsPage,
  ]);

  // Build active filter chips for quick removal
  const activeChips = [];
  if (minPrice > 0 || maxPrice < 35000) {
    activeChips.push({ label: `${formatPrice(minPrice)} – ${formatPrice(maxPrice)}`, onRemove: () => patchParams({ minPrice: '', maxPrice: '' }) });
  }
  selectedSizes.forEach((s) => activeChips.push({ label: `Size: ${s}`, onRemove: () => toggleMulti('sizes', selectedSizes, s) }));
  selectedColors.forEach((c) => activeChips.push({ label: `Color: ${c}`, onRemove: () => toggleMulti('colors', selectedColors, c) }));
  selectedBrands.forEach((b) => activeChips.push({ label: `Brand: ${b}`, onRemove: () => toggleMulti('brands', selectedBrands, b) }));
  selectedVendors.forEach((vid) => {
    const vName = facets.vendors.find((v) => v.id === vid)?.name || vid;
    activeChips.push({ label: `Seller: ${vName}`, onRemove: () => toggleMulti('vendors', selectedVendors, vid) });
  });
  if (minDiscount) activeChips.push({ label: `${minDiscount}%+ off`, onRemove: () => patchParams({ discount: '' }) });
  if (inStockOnly) activeChips.push({ label: 'In stock', onRemove: () => patchParams({ inStock: '' }) });
  if (freeDelivery) activeChips.push({ label: 'Free delivery', onRemove: () => patchParams({ freeDel: '' }) });
  if (fastDelivery) activeChips.push({ label: 'Fast 2-day delivery', onRemove: () => patchParams({ fastDel: '' }) });
  if (newArrivalsOnly) activeChips.push({ label: 'New arrivals', onRemove: () => patchParams({ new: '' }) });

  const popularKeywords = keywords.filter((k) => !k.hidden && !k.zeroResults).slice(0, 8);

  const FilterPanelBody = (
    <div className="space-y-5 text-xs">
      {/* Sub-categories facet if inside a department */}
      {deptNode && (deptNode.groups || []).length > 0 && (
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-black mb-2">Categories</div>
          <div className="space-y-2">
            {(deptNode.groups || [])
              .filter((g) => g.enabled !== false)
              .map((g) => (
                <div key={g.id}>
                  <Link
                    to={`/category/${deptNode.slug}/${g.slug}`}
                    className={cn(
                      'block font-semibold py-0.5 hover:text-brand-700',
                      activeGroupSlug === g.slug && !activeSubSlug ? 'text-brand-700' : 'text-black'
                    )}
                  >
                    {g.name}
                  </Link>
                  <div className="pl-2.5 mt-0.5 space-y-0.5 border-l border-mist-300">
                    {(g.subcategories || [])
                      .filter((s) => s.enabled !== false)
                      .map((s) => {
                        const subCount = facets.subcategories.find((x) => x.value.toLowerCase() === s.name.toLowerCase())?.count;
                        const isCur = subNode?.slug === s.slug;
                        return (
                          <Link
                            key={s.id}
                            to={`/category/${deptNode.slug}/${g.slug}/${s.slug}`}
                            className={cn(
                              'flex items-center justify-between py-0.5 hover:text-brand-700',
                              isCur ? 'text-brand-700 font-bold' : 'text-grey-600'
                            )}
                          >
                            <span>{s.name}</span>
                            {subCount !== undefined && <span className="text-[10px] text-grey-400">{subCount}</span>}
                          </Link>
                        );
                      })}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Price Range: Dual Inputs + Slider */}
      <div className="pt-3 border-t border-mist-200 first:border-0 first:pt-0">
        <div className="text-[11px] font-bold uppercase tracking-wider text-black mb-2">Price Range (₹)</div>
        <div className="grid grid-cols-2 gap-2 mb-2">
          <input
            type="number"
            min={0}
            max={maxPrice}
            value={minPrice}
            onChange={(e) => patchParams({ minPrice: Math.max(0, Number(e.target.value)) })}
            placeholder="Min"
            aria-label="Minimum price"
            className="input !py-1.5 !px-2 text-xs"
          />
          <input
            type="number"
            min={minPrice}
            max={50000}
            value={maxPrice}
            onChange={(e) => patchParams({ maxPrice: Math.max(minPrice, Number(e.target.value)) })}
            placeholder="Max"
            aria-label="Maximum price"
            className="input !py-1.5 !px-2 text-xs"
          />
        </div>
        <input
          type="range"
          min={500}
          max={35000}
          step={500}
          value={maxPrice}
          onChange={(e) => patchParams({ maxPrice: Number(e.target.value) })}
          className="w-full accent-brand-700 cursor-pointer"
        />
        <div className="flex justify-between text-[10px] text-grey-500">
          <span>{formatPrice(minPrice)}</span>
          <span>{formatPrice(maxPrice)}</span>
        </div>
      </div>

      {/* Size facet (dynamic) */}
      {facets.sizes.length > 0 && (
        <div className="pt-3 border-t border-mist-200">
          <div className="text-[11px] font-bold uppercase tracking-wider text-black mb-2">Size</div>
          <div className="flex flex-wrap gap-1.5">
            {facets.sizes.map((s) => {
              const active = selectedSizes.includes(s.value);
              return (
                <button
                  type="button"
                  key={s.value}
                  onClick={() => toggleMulti('sizes', selectedSizes, s.value)}
                  className={cn(
                    'px-2.5 py-1 rounded border text-[11px] font-semibold transition-colors',
                    active ? 'bg-brand-700 text-white border-brand-700' : 'bg-white text-grey-700 border-mist-300 hover:border-brand-600'
                  )}
                >
                  {s.value} <span className="opacity-65">({s.count})</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Color swatches facet (dynamic) */}
      {facets.colors.length > 0 && (
        <div className="pt-3 border-t border-mist-200">
          <div className="text-[11px] font-bold uppercase tracking-wider text-black mb-2">Color</div>
          <div className="space-y-1">
            {facets.colors.map((c) => {
              const active = selectedColors.includes(c.name);
              return (
                <button
                  type="button"
                  key={c.name}
                  onClick={() => toggleMulti('colors', selectedColors, c.name)}
                  className={cn(
                    'w-full flex items-center justify-between px-2 py-1 rounded transition-colors',
                    active ? 'bg-brand-50 text-brand-800 font-semibold' : 'hover:bg-mist-100 text-grey-700'
                  )}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className="w-3.5 h-3.5 rounded-full border border-black/15 flex-shrink-0" style={{ backgroundColor: c.hex }} />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span className="text-[10px] text-grey-500">{c.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Brand facet */}
      {facets.brands.length > 0 && (
        <div className="pt-3 border-t border-mist-200">
          <div className="text-[11px] font-bold uppercase tracking-wider text-black mb-2">Brand</div>
          <div className="space-y-1 max-h-36 overflow-y-auto no-scrollbar">
            {facets.brands.map((b) => {
              const active = selectedBrands.includes(b.value);
              return (
                <button
                  type="button"
                  key={b.value}
                  onClick={() => toggleMulti('brands', selectedBrands, b.value)}
                  className={cn(
                    'w-full flex items-center justify-between px-2 py-1 rounded',
                    active ? 'bg-brand-700 text-white font-semibold' : 'hover:bg-mist-100 text-grey-700'
                  )}
                >
                  <span className="truncate">{b.value}</span>
                  <span className="text-[10px] opacity-70">{b.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Seller / Vendor facet */}
      {facets.vendors.length > 0 && (
        <div className="pt-3 border-t border-mist-200">
          <div className="text-[11px] font-bold uppercase tracking-wider text-black mb-2">Seller / Shop</div>
          <div className="space-y-1 max-h-36 overflow-y-auto no-scrollbar">
            {facets.vendors.map((v) => {
              const active = selectedVendors.includes(v.id);
              return (
                <button
                  type="button"
                  key={v.id}
                  onClick={() => toggleMulti('vendors', selectedVendors, v.id)}
                  className={cn(
                    'w-full flex items-center justify-between px-2 py-1 rounded',
                    active ? 'bg-brand-700 text-white font-semibold' : 'hover:bg-mist-100 text-grey-700'
                  )}
                >
                  <span className="truncate">{v.name}</span>
                  <span className="text-[10px] opacity-70">{v.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Discount % bands */}
      <div className="pt-3 border-t border-mist-200">
        <div className="text-[11px] font-bold uppercase tracking-wider text-black mb-2">Discount</div>
        <div className="flex flex-wrap gap-1.5">
          {[10, 20, 30, 40].map((d) => (
            <button
              type="button"
              key={d}
              onClick={() => patchParams({ discount: minDiscount === d ? '' : d })}
              className={cn(
                'px-2.5 py-1 rounded border text-[11px] font-semibold',
                minDiscount === d ? 'bg-marigold-400 text-black border-marigold-500' : 'bg-white text-grey-700 border-mist-300 hover:border-brand-600'
              )}
            >
              {d}%+ off
            </button>
          ))}
        </div>
      </div>

      {/* Quick Toggles */}
      <div className="pt-3 border-t border-mist-200 space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-black">Availability & Delivery</div>
        {[
          ['inStock', inStockOnly, 'In stock only'],
          ['freeDel', freeDelivery, 'Free delivery'],
          ['fastDel', fastDelivery, 'Fast 2-day delivery'],
          ['new', newArrivalsOnly, 'New arrivals'],
        ].map(([key, checked, label]) => (
          <label key={key} className="flex items-center gap-2 cursor-pointer text-grey-700">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => patchParams({ [key]: e.target.checked ? '1' : '' })}
              className="accent-brand-700 rounded"
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </div>
  );

  return (
    <div className="bg-white min-h-screen py-6 sm:py-8">
      <Seo
        title={pageTitle}
        description={`Browse ${totalCount} verified items in ${pageTitle} on MAFTH.`}
        noIndex={isSearchPage}
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: pageTitle,
          numberOfItems: products.length,
          itemListElement: products.slice(0, 12).map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `https://mafth.in/product/${p.slug || p.id}`,
            name: p.title,
          })),
        }}
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* 3-level Breadcrumbs & Header */}
        <div className="mb-5 pb-4 border-b border-mist-300">
          <nav aria-label="Breadcrumb" className="text-[11px] text-grey-500 mb-2 flex items-center gap-1 flex-wrap">
            <Link to="/" className="hover:text-brand-700">Home</Link>
            {deptNode && (
              <>
                <ChevronRight className="w-3 h-3 text-grey-400" />
                <Link to={`/category/${deptNode.slug}`} className="hover:text-brand-700">
                  {deptNode.name}
                </Link>
              </>
            )}
            {groupNode && (
              <>
                <ChevronRight className="w-3 h-3 text-grey-400" />
                <Link to={`/category/${deptNode.slug}/${groupNode.slug}`} className="hover:text-brand-700">
                  {groupNode.name}
                </Link>
              </>
            )}
            {subNode && (
              <>
                <ChevronRight className="w-3 h-3 text-grey-400" />
                <span className="text-black font-semibold">{subNode.name}</span>
              </>
            )}
            {!deptNode && (
              <>
                <ChevronRight className="w-3 h-3 text-grey-400" />
                <span className="text-black font-semibold">{isSearchPage ? 'Search' : 'Catalogue'}</span>
              </>
            )}
          </nav>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-xl sm:text-3xl font-bold text-black">{pageTitle}</h1>
              <p className="text-xs text-grey-600 mt-1">
                {products.length > 0 ? `Showing ${products.length} of ${totalCount} verified items` : 'Showing items related to your search'}
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => setMobileSheetOpen(true)}
                className="md:hidden inline-flex items-center gap-1.5 px-3 py-2 border border-mist-300 rounded-md text-xs font-semibold bg-white"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-brand-700" />
                <span>Filters</span>
                {activeChips.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-brand-700 text-white text-[10px]">
                    {activeChips.length}
                  </span>
                )}
              </button>

              <div className="flex items-center gap-2 border border-mist-300 rounded-md px-3 py-1.5 bg-mist-50">
                <span className="text-[11px] text-grey-500 uppercase font-semibold">Sort:</span>
                <select
                  value={sortBy}
                  onChange={(e) => patchParams({ sort: e.target.value })}
                  aria-label="Sort products"
                  className="bg-transparent text-xs font-semibold text-black focus:outline-none cursor-pointer"
                >
                  {searchQuery && <option value="relevance">Relevance</option>}
                  <option value="featured">Featured</option>
                  <option value="price-asc">Price: Low → High</option>
                  <option value="price-desc">Price: High → Low</option>
                  <option value="rating">Customer Rating</option>
                  <option value="newest">Newest</option>
                  <option value="discount">Biggest Discount</option>
                </select>
              </div>
            </div>
          </div>

          {/* Active Filter Chips */}
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-3">
              {activeChips.map((chip, idx) => (
                <button
                  type="button"
                  key={idx}
                  onClick={chip.onRemove}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-brand-50 border border-brand-200 text-brand-800 text-[11px] font-semibold hover:bg-brand-100"
                >
                  <span>{chip.label}</span>
                  <X className="w-3 h-3" />
                </button>
              ))}
              <button
                type="button"
                onClick={resetFilters}
                className="text-[11px] font-semibold text-grey-500 hover:text-brand-700 underline ml-1"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* Main 2-Column Layout */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Desktop Sticky Sidebar */}
          <aside className="hidden md:block col-span-1">
            <div className="sticky top-24 p-4 rounded-lg border border-mist-300 bg-mist-50/70 max-h-[calc(100vh-7rem)] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-mist-200">
                <span className="text-xs uppercase font-bold tracking-wider text-black flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-brand-700" /> Filters
                </span>
                {activeChips.length > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[11px] text-grey-500 hover:text-brand-700 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                )}
              </div>
              {FilterPanelBody}
            </div>
          </aside>

          {/* Product Grid + Similar & Seller Rails */}
          <div className="col-span-1 md:col-span-3 space-y-10">
            {loading ? (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-5">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="border border-mist-300 rounded-lg p-3 space-y-3">
                    <div className="aspect-[3/4] rounded shimmer" />
                    <div className="h-4 bg-mist-200 rounded w-2/3" />
                    <div className="h-4 bg-mist-200 rounded w-1/3" />
                  </div>
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="space-y-8">
                {similar.length > 0 ? (
                  <section>
                    <div className="flex items-center gap-2 mb-1">
                      <Sparkles className="w-4 h-4 text-marigold-500" />
                      <h2 className="font-display text-xl font-bold text-black">
                        {searchQuery ? `Similar items you may like` : 'Items you may like'}
                      </h2>
                    </div>
                    {searchQuery && (
                      <p className="text-xs text-grey-600 mb-4">
                        Handpicked items related to &ldquo;{searchQuery}&rdquo;. Try a different keyword or browse a popular search below.
                      </p>
                    )}
                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-5">
                      {similar.map((p) => (
                        <ProductCard key={p.id} product={p} />
                      ))}
                    </div>
                  </section>
                ) : (
                  <div className="py-10 text-center bg-mist-50 rounded-xl border border-mist-300 p-6 space-y-3">
                    <div className="w-12 h-12 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center mx-auto">
                      <Search className="w-6 h-6" />
                    </div>
                    <p className="text-xs text-grey-600 max-w-md mx-auto">
                      Try another keyword, clear active filters, or explore popular searches below.
                    </p>
                    {activeChips.length > 0 && (
                      <button type="button" onClick={resetFilters} className="btn-primary text-xs">
                        Clear Filters
                      </button>
                    )}
                  </div>
                )}
                {didYouMean && (
                  <p className="text-sm text-grey-700">
                    Did you mean{' '}
                    <button type="button" onClick={() => navigate(`/search?q=${encodeURIComponent(didYouMean)}`)} className="font-bold text-brand-700 underline underline-offset-2">
                      {didYouMean}
                    </button>
                    ?
                  </p>
                )}
                {popularKeywords.length > 0 && (
                  <div className="pt-4 border-t border-mist-200">
                    <div className="text-[11px] uppercase font-bold text-grey-500 mb-2 flex items-center gap-1">
                      <TrendingUp className="w-3.5 h-3.5 text-brand-700" /> Popular Searches
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {popularKeywords.map((k) => (
                        <Link
                          key={k.term}
                          to={`/search?q=${encodeURIComponent(k.term)}`}
                          className="px-3 py-1 rounded-full bg-white border border-mist-300 text-xs font-semibold text-grey-700 hover:border-brand-600 hover:text-brand-700"
                        >
                          {k.term}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-5">
                  {products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>

                {/* Similar products you may like (Search results) */}
                {similar.length > 0 && (
                  <section className="pt-8 border-t border-mist-300">
                    <div className="flex items-center gap-2 mb-4">
                      <Sparkles className="w-4 h-4 text-marigold-500" />
                      <h2 className="font-display text-xl font-bold text-black">Similar products you may like</h2>
                    </div>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                      {similar.slice(0, 4).map((p) => (
                        <ProductCard key={p.id} product={p} />
                      ))}
                    </div>
                  </section>
                )}

                {/* More from these sellers */}
                {moreFromSellers.length > 0 && (
                  <section className="pt-8 border-t border-mist-300">
                    <h2 className="font-display text-xl font-bold text-black mb-4">More from these sellers</h2>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                      {moreFromSellers.map((p) => (
                        <ProductCard key={p.id} product={p} />
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Bottom-Sheet Filter Modal */}
      {mobileSheetOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileSheetOpen(false)} />
          <div className="relative bg-white rounded-t-2xl max-h-[85vh] flex flex-col shadow-2xl">
            <div className="px-4 py-3 border-b border-mist-200 flex items-center justify-between">
              <span className="font-display text-base font-bold text-black">Filter Products</span>
              <button type="button" onClick={() => setMobileSheetOpen(false)} className="p-1.5 rounded hover:bg-mist-100" aria-label="Close filters">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{FilterPanelBody}</div>
            <div className="p-3 border-t border-mist-200 flex gap-2 bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => {
                  resetFilters();
                  setMobileSheetOpen(false);
                }}
                className="btn-ghost flex-1 text-xs"
              >
                Clear all
              </button>
              <button type="button" onClick={() => setMobileSheetOpen(false)} className="btn-primary flex-1 text-xs">
                Apply ({totalCount})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
