import { and, eq } from 'drizzle-orm';
import { db, users, rolePermissions, vendors } from './db/index.js';
import { verifyAccess } from './lib/auth.js';
import { HttpError, asyncH } from './util.js';

export const authenticate = asyncH(async (req, _res, next) => {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) {
    try {
      const p = verifyAccess(h.slice(7));
      const [u] = await db.select().from(users).where(eq(users.id, p.sub));
      if (u && !u.deletedAt && u.status !== 'SUSPENDED') req.user = { id: u.id, role: u.role, name: u.name, email: u.email };
    } catch { /* invalid/expired token -> treated as anonymous */ }
  }
  next();
});
export const requireAuth = (req, _res, next) => (req.user ? next() : next(new HttpError(401, 'Authentication required', 'UNAUTHENTICATED')));
export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Authentication required', 'UNAUTHENTICATED'));
  if (!roles.includes(req.user.role)) return next(new HttpError(403, 'Forbidden', 'FORBIDDEN'));
  next();
};
const ACTION = { view: 'canView', create: 'canCreate', edit: 'canEdit', delete: 'canDelete', approve: 'canApprove' };
/** Server-side RBAC permission matrix. SUPER_ADMIN is always allowed; ADMIN follows role_permissions. */
export const requirePermission = (module, action) => asyncH(async (req, _res, next) => {
  if (!req.user) throw new HttpError(401, 'Authentication required', 'UNAUTHENTICATED');
  if (req.user.role === 'SUPER_ADMIN') return next();
  if (req.user.role !== 'ADMIN') throw new HttpError(403, 'Forbidden', 'FORBIDDEN');
  const [p] = await db.select().from(rolePermissions).where(and(eq(rolePermissions.role, 'ADMIN'), eq(rolePermissions.module, module)));
  if (!p || !p[ACTION[action]]) throw new HttpError(403, `No permission: ${module}.${action}`, 'FORBIDDEN');
  next();
});
/** Resolves req.vendor for the logged-in VENDOR (only ever their own shop). */
export const loadVendor = asyncH(async (req, _res, next) => {
  const [v] = await db.select().from(vendors).where(eq(vendors.userId, req.user.id));
  if (!v) throw new HttpError(403, 'No vendor profile', 'FORBIDDEN');
  if (v.status !== 'ACTIVE') throw new HttpError(403, 'Vendor account not active', 'VENDOR_INACTIVE');
  req.vendor = v; next();
});
export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  req.log?.error({ err }, 'unhandled');
  res.status(500).json({ error: 'Internal server error' });
}
