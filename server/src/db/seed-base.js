// Production-safe base data (NO demo users, vendors, products or orders). Idempotent: only fills EMPTY tables.
// Run after migrations on a fresh production database:  npm --prefix server run db:seed:base
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { count } from 'drizzle-orm';
import { db, pool, rolePermissions, cancelReasons, returnReasons, departments, categories, subcategories } from './index.js';
import { slugify } from '../util.js';

const SRC = path.resolve(fileURLToPath(new URL('../../../src/data/', import.meta.url))) + path.sep;
const empty = async (table) => Number((await db.select({ n: count() }).from(table))[0].n) === 0;

export async function seedBase() {
  const done = [];
  const row = (view, create, edit, del, approve) => ({ canView: !!view, canCreate: !!create, canEdit: !!edit, canDelete: !!del, canApprove: !!approve });
  if (await empty(rolePermissions)) {
    const adminPerms = {
      orders: row(1, 1, 1, 0, 1), products: row(1, 1, 1, 0, 1), customers: row(1, 0, 1, 0, 0), support: row(1, 1, 1, 0, 1),
      vendors: row(1, 1, 1, 0, 1), applications: row(1, 1, 1, 0, 1), payouts: row(1, 0, 1, 0, 1), reports: row(1, 0, 0, 0, 0),
      keywords: row(1, 1, 1, 1, 0), refunds: row(1, 0, 1, 0, 1), returns: row(1, 0, 1, 0, 1),
      influencers: row(0, 0, 0, 0, 0), withdrawals: row(0, 0, 0, 0, 0),
    };
    for (const [module, p] of Object.entries(adminPerms)) await db.insert(rolePermissions).values({ role: 'ADMIN', module, ...p });
    done.push('role permissions');
  }
  if (await empty(cancelReasons)) {
    const rows = [
      ['ORDERED_BY_MISTAKE', 'Ordered by mistake', false], ['BETTER_PRICE_ELSEWHERE', 'Found a better price elsewhere', false],
      ['DELIVERY_TOO_LONG', 'Delivery time is too long', false], ['CHANGE_ADDRESS_OR_SIZE', 'Need to change shipping address or size', false],
      ['CHANGE_OF_MIND', 'Changed my mind', false], ['PAYMENT_ISSUE', 'Payment or checkout issue', false], ['OTHER', 'Other reason', true],
    ];
    for (const [i, [code, label, requiresNote]] of rows.entries()) await db.insert(cancelReasons).values({ code, label, requiresNote, sort: i + 1 });
    done.push('cancel reasons');
  }
  if (await empty(returnReasons)) {
    const rows = [
      ['DEFECTIVE', 'Product is defective / not working', true, false], ['WRONG_ITEM', 'Wrong item delivered', true, false],
      ['DAMAGED_IN_TRANSIT', 'Item damaged in transit', true, false], ['NOT_AS_DESCRIBED', 'Product not as described', true, false],
      ['SIZE_FIT_ISSUE', 'Size or fit issue', false, false], ['QUALITY_NOT_EXPECTED', 'Quality not as expected', false, false],
      ['CHANGED_MIND', 'Changed my mind', false, false], ['OTHER', 'Other reason', false, true],
    ];
    for (const [i, [code, label, requiresPhoto, requiresNote]] of rows.entries()) await db.insert(returnReasons).values({ code, label, requiresPhoto, requiresNote, sort: i + 1 });
    done.push('return reasons');
  }
  if (await empty(departments)) {
    const { categories: cData } = await import(pathToFileURL(SRC + 'categories.js'));
    let i = 0;
    for (const c of cData) {
      const [d] = await db.insert(departments).values({ slug: c.slug, name: c.name, icon: c.icon, image: c.image, description: c.description, sort: i++ });
      let gi = 0;
      const groups = c.groups?.length ? c.groups
        : c.subcategories?.length ? [{ slug: c.slug, name: c.name, subcategories: c.subcategories.map((s) => (typeof s === 'string' ? { slug: slugify(s), name: s } : s)) }] : [];
      for (const g of groups) {
        const [gr] = await db.insert(categories).values({ departmentId: d.insertId, slug: g.slug, name: g.name, sort: gi++ });
        let si = 0;
        for (const s of g.subcategories || []) await db.insert(subcategories).values({ categoryId: gr.insertId, slug: s.slug, name: s.name, sort: si++ });
      }
    }
    done.push('departments / categories');
  }
  return done;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const done = await seedBase();
  console.log(done.length ? `base data added: ${done.join(', ')}` : 'base data already present');
  await pool.end();
}
