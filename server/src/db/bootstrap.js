// Safe to run on EVERY deploy/start (idempotent). Used by `npm run start:render`.
//  - ALLOW_DEMO_SEED=true  -> first start on an EMPTY database loads demo data (demo logins, vendors, products) for a client demo.
//  - otherwise             -> production-safe base data only (no demo users).
import { count } from 'drizzle-orm';
import { db, pool, users } from './index.js';
import { seedBase } from './seed-base.js';

const hasUsers = Number((await db.select({ n: count() }).from(users))[0].n) > 0;
if (process.env.ALLOW_DEMO_SEED === 'true' && !hasUsers) {
  const { seed } = await import('./seed.js');
  console.log('demo seed:', await seed());
} else {
  console.log('base seed:', await seedBase());
}
await pool.end();
