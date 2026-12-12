import fs from 'fs';
import path from 'path';
import { products } from '../src/data/products.js';
import { categories } from '../src/data/categories.js';
import { vendors } from '../src/data/vendors.js';

const SITE_URL = 'https://mafth.in';
const today = new Date().toISOString().split('T')[0];

const urls = [
  { loc: '/', priority: '1.0', changefreq: 'daily' },
  { loc: '/categories', priority: '0.9', changefreq: 'weekly' },
  { loc: '/shops', priority: '0.9', changefreq: 'weekly' },
  { loc: '/deals', priority: '0.8', changefreq: 'daily' },
  { loc: '/partner-with-us', priority: '0.7', changefreq: 'monthly' },
  { loc: '/help', priority: '0.6', changefreq: 'monthly' },
];

for (const dept of categories) {
  urls.push({ loc: `/category/${dept.slug}`, priority: '0.8', changefreq: 'weekly' });
  for (const grp of dept.groups || []) {
    urls.push({ loc: `/category/${dept.slug}/${grp.slug}`, priority: '0.7', changefreq: 'weekly' });
    for (const sub of grp.subcategories || []) {
      urls.push({ loc: `/category/${dept.slug}/${grp.slug}/${sub.slug}`, priority: '0.7', changefreq: 'weekly' });
    }
  }
}

for (const v of vendors) {
  urls.push({ loc: `/vendor/${v.slug}`, priority: '0.8', changefreq: 'weekly' });
}

for (const p of products) {
  urls.push({ loc: `/product/${p.slug || p.id}`, priority: '0.7', changefreq: 'weekly' });
}

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${SITE_URL}${u.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;

const outPath = path.join(process.cwd(), 'public', 'sitemap.xml');
fs.writeFileSync(outPath, xml, 'utf-8');
console.log(`Generated sitemap.xml with ${urls.length} URLs at ${outPath}`);
