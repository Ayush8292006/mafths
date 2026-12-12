import { db, auditLogs } from '../db/index.js';
export const audit = (req, action, entity, entityId, detail) =>
  db.insert(auditLogs).values({ actorUserId: req.user?.id ?? null, actorRole: req.user?.role ?? null, action, entity, entityId: String(entityId ?? ''), detail: detail ?? null });
