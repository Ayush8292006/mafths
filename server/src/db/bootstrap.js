// Safe to run on EVERY deploy/start (idempotent). Used by `npm run start:render`.
//  - ALLOW_DEMO_SEED=true  -> if the store has NO products yet, wipe leftover test rows and load the demo data
//                             (demo logins, vendors, products) for a client demo. Once products exist it never touches data again.
//  - otherwise             -> production-safe base data only (no demo users).
import { count } from 'drizzle-orm';
import { db, pool, products } from './index.js';
import { seedBase } from './seed-base.js';

const noProducts = Number((await db.select({ n: count() }).from(products))[0].n) === 0;
if (process.env.ALLOW_DEMO_SEED === 'true' && noProducts) {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name NOT LIKE '\\_\\_drizzle%'");
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const r of rows) await conn.query(`DELETE FROM \`${r.t || r.T || r.TABLE_NAME}\``);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally { conn.release(); }
  const { seed } = await import('./seed.js');
  console.log('demo seed:', await seed());
} else {
  console.log('base seed:', await seedBase());
}
await pool.end();