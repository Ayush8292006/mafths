import { describe, it, expect } from 'vitest';
import { api } from './helpers.js';

describe('catalog', () => {
  it('serves a 3-level category tree for the seeded departments', async () => {
    const r = await api().get('/api/catalog/categories');
    expect(r.body).toHaveLength(10);
    const d = r.body[0]; expect(d.categories.length).toBeGreaterThan(0); expect(d.categories[0].subcategories.length).toBeGreaterThan(0);
  });
  it('lists seeded products with money in integer paise', async () => {
    const r = await api().get('/api/catalog/products?pageSize=100');
    expect(r.body.total).toBeGreaterThanOrEqual(194); // other suites may add approved products
    for (const p of r.body.items) { expect(Number.isInteger(p.pricePaise)).toBe(true); expect(p.pricePaise).toBeGreaterThan(0); }
  });
  it('ranks search results: title matches above description-only matches', async () => {
    const r = await api().get('/api/catalog/products?q=watch&pageSize=10');
    expect(r.body.total).toBeGreaterThan(0);
    const firstNonTitle = r.body.items.findIndex((p) => !p.title.toLowerCase().includes('watch'));
    const lastTitle = r.body.items.map((p) => p.title.toLowerCase().includes('watch')).lastIndexOf(true);
    if (firstNonTitle !== -1) expect(lastTitle).toBeLessThan(firstNonTitle);
  });
  it('filters by price range, size, department and returns facets', async () => {
    const all = await api().get('/api/catalog/products?department=mens-fashion&pageSize=100');
    expect(all.body.total).toBeGreaterThan(0);
    const { minPaise, maxPaise } = all.body.facets.price; const mid = Math.floor((minPaise + maxPaise) / 2);
    const cheap = await api().get(`/api/catalog/products?department=mens-fashion&maxPrice=${mid}&pageSize=100`);
    expect(cheap.body.items.every((p) => p.pricePaise <= mid)).toBe(true);
    expect(cheap.body.total).toBeLessThanOrEqual(all.body.total);
    const sized = await api().get('/api/catalog/products?department=mens-fashion&size=XL&pageSize=100');
    expect(sized.body.total).toBeGreaterThan(0); expect(sized.body.items.every((p) => p.variants.sizes.includes('XL'))).toBe(true);
    expect(all.body.facets.sizes.length).toBeGreaterThan(0); expect(all.body.facets.vendors.length).toBeGreaterThan(0);
  });
  it('sorts by price and paginates', async () => {
    const a = await api().get('/api/catalog/products?sort=price_asc&pageSize=5'); const p = a.body.items.map((x) => x.pricePaise);
    expect([...p].sort((x, y) => x - y)).toEqual(p); expect(a.body.items).toHaveLength(5);
    const b = await api().get('/api/catalog/products?sort=price_asc&pageSize=5&page=2'); expect(b.body.items[0].id).not.toBe(a.body.items[0].id);
  });
  it('returns similar products (same subcategory, excludes self)', async () => {
    const list = await api().get('/api/catalog/products?pageSize=1'); const p = list.body.items[0];
    const s = await api().get(`/api/catalog/products/${p.slug}/similar`);
    expect(s.status).toBe(200); expect(s.body.length).toBeGreaterThan(0);
    expect(s.body.every((x) => x.id !== p.id && x.subcategory?.slug === p.subcategory?.slug)).toBe(true);
  });
  it('rejects invalid query params and unknown slugs', async () => {
    expect((await api().get('/api/catalog/products?pageSize=9999')).status).toBe(400);
    expect((await api().get('/api/catalog/products/does-not-exist')).status).toBe(404);
  });
  it('records real search_logs and surfaces popular keywords', async () => {
    for (let i = 0; i < 3; i++) await api().get('/api/catalog/products?q=stoneware');
    const k = await api().get('/api/catalog/keywords/popular'); expect(k.body).toContain('stoneware');
    await api().get('/api/catalog/products?q=zzzqqq'); expect((await api().get('/api/catalog/keywords/popular')).body).not.toContain('zzzqqq'); // zero-result terms excluded
  });
});
