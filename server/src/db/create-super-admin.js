// Creates (or promotes) the FIRST Super Admin in production without the demo seed.
// Usage: SUPER_ADMIN_EMAIL=owner@yourdomain.com SUPER_ADMIN_NAME="Owner" SUPER_ADMIN_PASSWORD='StrongPass#123' npm --prefix server run create:superadmin
// The account must change its password at first login.
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db, pool, users } from './index.js';

const email = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
const name = (process.env.SUPER_ADMIN_NAME || 'Super Admin').trim();
const password = process.env.SUPER_ADMIN_PASSWORD || '';
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { console.error('SUPER_ADMIN_EMAIL is required'); process.exit(1); }
if (password.length < 10 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
  console.error('SUPER_ADMIN_PASSWORD must be 10+ chars with upper, lower and a digit'); process.exit(1);
}
const [existing] = await db.select().from(users).where(eq(users.email, email));
const passwordHash = await bcrypt.hash(password, 12);
if (existing) {
  await db.update(users).set({ role: 'SUPER_ADMIN', status: 'ACTIVE', passwordHash, mustChangePassword: true }).where(eq(users.id, existing.id));
  console.log(`Promoted ${email} to SUPER_ADMIN (password reset, must change at first login)`);
} else {
  await db.insert(users).values({ role: 'SUPER_ADMIN', name, email, passwordHash, mustChangePassword: true });
  console.log(`Created SUPER_ADMIN ${email} (must change password at first login)`);
}
await pool.end();
