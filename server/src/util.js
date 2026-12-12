import { z } from 'zod';
export class HttpError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }
export const asyncH = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const validate = (schema, where = 'body') => (req, _res, next) => {
  const r = schema.safeParse(req[where]);
  if (!r.success) return next(new HttpError(400, r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), 'VALIDATION'));
  if (where === 'body') req.body = r.data; else req.valid = r.data; next();
};
export const slugify = (s = '') => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
export const rupeesToPaise = (r) => Math.round(Number(r) * 100);
export { z };

export function attachIdParamGuard(router, paramName = 'id') {
  router.param(paramName, (_req, _res, next, val) => {
    if (!/^\d+$/.test(String(val)) || Number(val) <= 0) {
      return next(new HttpError(400, 'Invalid ID parameter', 'INVALID_ID'));
    }
    next();
  });
}
