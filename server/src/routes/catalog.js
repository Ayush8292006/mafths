import { Router } from 'express';
import { and, or, eq, isNull, inArray, ne, sql, desc } from 'drizzle-orm';
import { db, products, vendors, departments, categories, subcategories, searchLogs, keywords } from '../db/index.js';
import { asyncH, HttpError, validate, z } from '../util.js';

export const catalogRouter = Router();

export const serializeProduct = (p, extra = {}) => ({
  id: p.id, slug: p.slug, title: p.title, brand: p.brand, description: p.description,
  pricePaise: p.pricePaise, mrpPaise: p.mrpPaise, discountPct: p.mrpPaise > p.pricePaise ? Math.round(((p.mrpPaise - p.pricePaise) / p.mrpPaise) * 100) : 0,
  stock: Math.max(0, p.stock - p.reservedStock), variants: p.variants, images: p.images, primaryImage: p.images?.[0] || null, specs: p.specs,
  rating: p.rating / 100, reviewsCount: p.reviewsCount, isDeal: p.isDeal, isFeatured: p.isFeatured, isBestSeller: p.isBestSeller, isNew: p.isNew,
  deliveryEstimate: p.deliveryEstimate, status: p.status, departmentId: p.departmentId, subcategoryId: p.subcategoryId, vendorId: p.vendorId,
  seoTitle: p.seoTitle, seoDescription: p.seoDescription, ...extra,
});

// Only APPROVED products of ACTIVE vendors are ever visible on the storefront.
const live = and(eq(products.status, 'APPROVED'), isNull(products.deletedAt), eq(vendors.status, 'ACTIVE'));
const baseSelect = () => db.select({ p: products, vSlug: vendors.slug, vName: vendors.name, dSlug: departments.slug, dName: departments.name, sName: subcategories.name, sSlug: subcategories.slug })
  .from(products).innerJoin(vendors, eq(products.vendorId, vendors.id)).innerJoin(departments, eq(products.departmentId, departments.id)).leftJoin(subcategories, eq(products.subcategoryId, subcategories.id));
const shape = (r) => serializeProduct(r.p, { vendorSlug: r.vSlug, vendorName: r.vName, department: { slug: r.dSlug, name: r.dName }, subcategory: r.sName ? { name: r.sName, slug: r.sSlug } : null });

catalogRouter.get('/categories', asyncH(async (_req, res) => {
  const [d, c, s] = await Promise.all([db.select().from(departments).where(eq(departments.enabled, true)).orderBy(departments.sort), db.select().from(categories).where(eq(categories.enabled, true)).orderBy(categories.sort), db.select().from(subcategories).where(eq(subcategories.enabled, true)).orderBy(subcategories.sort)]);
  res.json(d.map((dep) => ({ id: dep.id, slug: dep.slug, name: dep.name, icon: dep.icon, image: dep.image, description: dep.description,
    categories: c.filter((x) => x.departmentId === dep.id).map((cat) => ({ id: cat.id, slug: cat.slug, name: cat.name, subcategories: s.filter((y) => y.categoryId === cat.id).map((y) => ({ id: y.id, slug: y.slug, name: y.name })) })) })));
}));

const listQuery = z.object({
  q: z.string().trim().max(120).optional(), department: z.string().optional(), category: z.string().optional(), subcategory: z.string().optional(),
  vendor: z.string().optional(), brand: z.string().optional(), size: z.string().optional(), color: z.string().optional(),
  minPrice: z.coerce.number().int().min(0).optional(), maxPrice: z.coerce.number().int().min(0).optional(), // paise
  inStock: z.enum(['true', 'false']).optional(), deals: z.enum(['true', 'false']).optional(), featured: z.enum(['true', 'false']).optional(),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'rating', 'newest']).default('relevance'),
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(24),
});

function score(r, terms, whole) {
  const t = r.p.title.toLowerCase(); const b = (r.p.brand || '').toLowerCase(); const v = r.vName.toLowerCase();
  const sub = (r.sName || '').toLowerCase(); const d = (r.p.description || '').toLowerCase(); let s = 0;
  if (t === whole) s += 100; if (t.startsWith(whole)) s += 40; if (t.includes(whole)) s += 25;
  for (const w of terms) { if (t.includes(w)) s += 10; if (b.includes(w)) s += 6; if (sub.includes(w)) s += 5; if (v.includes(w)) s += 3; if (d.includes(w)) s += 1; }
  return s + r.p.rating / 100;
}


// When a search finds nothing, never show a dead end: look for loosely related items
// (any-word / word-stem match), then pad with top-rated live products.
const stemOf = (w) => (w.length > 4 ? w.replace(/(ing|es|s)$/, '') : w);
async function similarRows(terms, limit = 12) {
  const stems = [...new Set(terms.flatMap((w) => [w, stemOf(w), w.length >= 5 ? w.slice(0, w.length - 2) : null]).filter((x) => x && x.length >= 3))];
  let found = [];
  if (stems.length) {
    const ors = stems.map((w) => { const like = `%${w.replace(/[%_\\]/g, '\\$&')}%`; return sql`(${products.title} LIKE ${like} OR ${products.brand} LIKE ${like} OR ${products.description} LIKE ${like} OR ${vendors.name} LIKE ${like} OR ${subcategories.name} LIKE ${like} OR ${departments.name} LIKE ${like})`; });
    found = await baseSelect().where(and(live, sql`(${sql.join(ors, sql` OR `)})`)).limit(200);
    found.sort((a, b) => score(b, stems, terms.join(' ')) - score(a, stems, terms.join(' ')));
    found = found.slice(0, limit);
  }
  if (found.length < limit) {
    const have = new Set(found.map((r) => r.p.id));
    const top = await baseSelect().where(live).limit(100);
    top.sort((a, b) => b.p.rating - a.p.rating);
    for (const r of top) { if (found.length >= limit) break; if (!have.has(r.p.id)) found.push(r); }
  }
  return found.map(shape);
}

catalogRouter.get('/products', validate(listQuery, 'query'), asyncH(async (req, res) => {
  const q = req.valid; const conds = [live];
  if (q.department) conds.push(eq(departments.slug, q.department));
  if (q.subcategory) conds.push(eq(subcategories.slug, q.subcategory));
  if (q.category) conds.push(sql`${subcategories.categoryId} IN (SELECT id FROM categories WHERE slug = ${q.category})`);
  if (q.vendor) conds.push(or(eq(vendors.slug, q.vendor), eq(vendors.name, q.vendor)));
  if (q.brand) conds.push(eq(products.brand, q.brand));
  if (q.deals === 'true') conds.push(eq(products.isDeal, true));
  if (q.featured === 'true') conds.push(eq(products.isFeatured, true));
  if (q.inStock === 'true') conds.push(sql`${products.stock} - ${products.reservedStock} > 0`);
  const terms = q.q ? q.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6) : [];
  if (terms.length) conds.push(sql.join(terms.map((w) => { const like = `%${w.replace(/[%_\\]/g, '\\$&')}%`; return sql`(${products.title} LIKE ${like} OR ${products.brand} LIKE ${like} OR ${products.description} LIKE ${like} OR ${vendors.name} LIKE ${like} OR ${subcategories.name} LIKE ${like} OR ${departments.name} LIKE ${like})`; }), sql` AND `));
  // Price filter is applied after facets are computed so the price slider can show full range.
  let rows = await baseSelect().where(and(...conds)).limit(2000);
  const facetRows = rows;
  const sizeOf = (r) => r.p.variants?.sizes || []; const colorOf = (r) => (r.p.variants?.colors || []).map((c) => c.name);
  const facets = {
    price: facetRows.length ? { minPaise: Math.min(...facetRows.map((r) => r.p.pricePaise)), maxPaise: Math.max(...facetRows.map((r) => r.p.pricePaise)) } : { minPaise: 0, maxPaise: 0 },
    sizes: count(facetRows.flatMap(sizeOf)), colors: count(facetRows.flatMap(colorOf)), brands: count(facetRows.map((r) => r.p.brand).filter(Boolean)), vendors: count(facetRows.map((r) => r.vName)),
  };
  if (q.minPrice != null) rows = rows.filter((r) => r.p.pricePaise >= q.minPrice);
  if (q.maxPrice != null) rows = rows.filter((r) => r.p.pricePaise <= q.maxPrice);
  if (q.size) rows = rows.filter((r) => sizeOf(r).includes(q.size));
  if (q.color) rows = rows.filter((r) => colorOf(r).includes(q.color));
  const whole = (q.q || '').toLowerCase();
  const sorters = { relevance: terms.length ? (a, b) => score(b, terms, whole) - score(a, terms, whole) : (a, b) => b.p.rating - a.p.rating, price_asc: (a, b) => a.p.pricePaise - b.p.pricePaise, price_desc: (a, b) => b.p.pricePaise - a.p.pricePaise, rating: (a, b) => b.p.rating - a.p.rating, newest: (a, b) => b.p.id - a.p.id };
  rows.sort(sorters[q.sort]);
  if (q.q && q.page === 1) await db.insert(searchLogs).values({ userId: req.user?.id ?? null, term: q.q.toLowerCase().slice(0, 160), resultCount: rows.length });
  const total = rows.length; const start = (q.page - 1) * q.pageSize;
  const similar = total === 0 && terms.length ? await similarRows(terms) : [];
  res.json({ total, page: q.page, pageSize: q.pageSize, items: rows.slice(start, start + q.pageSize).map(shape), facets, similar });
}));
const count = (arr) => Object.entries(arr.reduce((a, x) => ((a[x] = (a[x] || 0) + 1), a), {})).map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);

catalogRouter.get('/products/:slug', asyncH(async (req, res) => {
  const [r] = await baseSelect().where(and(live, eq(products.slug, req.params.slug)));
  if (!r) throw new HttpError(404, 'Product not found');
  res.json(shape(r));
}));

catalogRouter.get('/products/:slug/similar', asyncH(async (req, res) => {
  const [r] = await baseSelect().where(and(live, eq(products.slug, req.params.slug)));
  if (!r) throw new HttpError(404, 'Product not found');
  const same = await baseSelect().where(and(live, ne(products.id, r.p.id), r.p.subcategoryId ? eq(products.subcategoryId, r.p.subcategoryId) : eq(products.departmentId, r.p.departmentId))).limit(60);
  same.sort((a, b) => Math.abs(a.p.pricePaise - r.p.pricePaise) - Math.abs(b.p.pricePaise - r.p.pricePaise));
  res.json(same.slice(0, 8).map(shape));
}));

catalogRouter.get('/vendors', asyncH(async (_req, res) => {
  const rows = await db.select().from(vendors).where(and(eq(vendors.status, 'ACTIVE'), isNull(vendors.deletedAt)));
  res.json(rows.map(publicVendor));
}));
catalogRouter.get('/vendors/:slug', asyncH(async (req, res) => {
  const [v] = await db.select().from(vendors).where(and(eq(vendors.slug, req.params.slug), eq(vendors.status, 'ACTIVE')));
  if (!v) throw new HttpError(404, 'Vendor not found');
  res.json(publicVendor(v));
}));

catalogRouter.get('/suggest', asyncH(async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const hidden = (await db.select().from(keywords).where(eq(keywords.hidden, true))).map((k) => k.term);
  const pinned = (await db.select().from(keywords).where(and(eq(keywords.pinned, true), eq(keywords.hidden, false)))).map((k) => k.term);
  const logs = await db.select({ term: searchLogs.term, n: sql`COUNT(*)`.as('n') }).from(searchLogs).where(sql`${searchLogs.resultCount} > 0`).groupBy(searchLogs.term).orderBy(desc(sql`n`)).limit(10);
  const popularKeywords = [...new Set([...pinned, ...logs.map((l) => l.term)])].filter((t) => !hidden.includes(t)).slice(0, 10);

  if (!q) {
    return res.json({ products: [], categories: [], vendors: [], popularKeywords });
  }
  const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
  const [prodRows, catRows, vendRows] = await Promise.all([
    baseSelect().where(and(live, sql`(${products.title} LIKE ${like} OR ${products.brand} LIKE ${like})`)).limit(6),
    db.select({ id: subcategories.id, name: subcategories.name, slug: subcategories.slug, catSlug: categories.slug, depSlug: departments.slug })
      .from(subcategories)
      .innerJoin(categories, eq(subcategories.categoryId, categories.id))
      .innerJoin(departments, eq(categories.departmentId, departments.id))
      .where(and(eq(subcategories.enabled, true), sql`${subcategories.name} LIKE ${like}`))
      .limit(5),
    db.select().from(vendors).where(and(eq(vendors.status, 'ACTIVE'), isNull(vendors.deletedAt), sql`${vendors.name} LIKE ${like}`)).limit(4),
  ]);
  const similar = prodRows.length === 0 ? await similarRows(q.split(/\s+/).filter(Boolean).slice(0, 6), 6) : [];
  res.json({
    similar,
    products: prodRows.map(shape),
    categories: catRows,
    vendors: vendRows.map(publicVendor),
    popularKeywords,
  });
}));
export const publicVendor = (v) => ({ id: v.id, slug: v.slug, name: v.name, tagline: v.tagline, originStory: v.originStory, description: v.description, location: v.location, logo: v.logo, banner: v.banner, badges: v.badges, verified: v.verified, rating: v.rating / 100, reviewsCount: v.reviewsCount, metrics: v.metrics });

// Popular keywords: pinned (admin) first, then real search_logs ranked by frequency (hidden ones excluded).
catalogRouter.get('/keywords/popular', asyncH(async (_req, res) => {
  const hidden = (await db.select().from(keywords).where(eq(keywords.hidden, true))).map((k) => k.term);
  const pinned = (await db.select().from(keywords).where(and(eq(keywords.pinned, true), eq(keywords.hidden, false)))).map((k) => k.term);
  const logs = await db.select({ term: searchLogs.term, n: sql`COUNT(*)`.as('n') }).from(searchLogs).where(sql`${searchLogs.resultCount} > 0`).groupBy(searchLogs.term).orderBy(desc(sql`n`)).limit(15);
  const out = [...new Set([...pinned, ...logs.map((l) => l.term)])].filter((t) => !hidden.includes(t)).slice(0, 10);
  res.json(out);
}));
