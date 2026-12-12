import { Router } from 'express';
import { asyncH, HttpError, validate, z, attachIdParamGuard } from '../util.js';
import { requirePermission } from '../middleware.js';
import { audit } from '../lib/audit.js';
import {
  approveAndTransfer, failWithdrawal, listAdminWithdrawals, payoutProvider,
  publicWithdrawal, rejectWithdrawal, revealWithdrawalDestination, syncWithdrawal,
} from '../lib/withdrawals.js';

export const adminWithdrawalsRouter = Router();
attachIdParamGuard(adminWithdrawalsRouter, 'id');

const STATUSES = ['PENDING', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED', 'CANCELLED'];

adminWithdrawalsRouter.get('/', requirePermission('withdrawals', 'view'), asyncH(async (req, res) => {
  const status = STATUSES.includes(req.query.status) ? req.query.status : undefined;
  res.json({ provider: payoutProvider(), items: await listAdminWithdrawals({ status }) });
}));

// Full destination (decrypted) so the admin can verify / pay it. Every reveal is audited.
adminWithdrawalsRouter.get('/:id/reveal', requirePermission('withdrawals', 'approve'), asyncH(async (req, res) => {
  const out = await revealWithdrawalDestination(Number(req.params.id));
  await audit(req, 'withdrawal.reveal', 'withdrawal', out.id);
  res.json(out);
}));

// ONE CLICK: Approve & Transfer
adminWithdrawalsRouter.post('/:id/transfer', requirePermission('withdrawals', 'approve'), validate(z.object({
  utr: z.string().min(6).max(60).optional(),
})), asyncH(async (req, res) => {
  const wd = await approveAndTransfer(Number(req.params.id), { actorUserId: req.user.id, utr: req.body.utr });
  await audit(req, 'withdrawal.transfer', 'withdrawal', wd.id, { status: wd.status, provider: wd.provider, amountPaise: wd.amountPaise });
  res.json(publicWithdrawal(wd));
}));

adminWithdrawalsRouter.post('/:id/reject', requirePermission('withdrawals', 'approve'), validate(z.object({
  reason: z.string().min(3).max(250),
})), asyncH(async (req, res) => {
  const wd = await rejectWithdrawal(Number(req.params.id), { reason: req.body.reason, actorUserId: req.user.id });
  await audit(req, 'withdrawal.reject', 'withdrawal', wd.id, { reason: req.body.reason });
  res.json(publicWithdrawal(wd));
}));

adminWithdrawalsRouter.post('/:id/mark-failed', requirePermission('withdrawals', 'approve'), validate(z.object({
  reason: z.string().min(3).max(250),
})), asyncH(async (req, res) => {
  const wd = await failWithdrawal(Number(req.params.id), { reason: req.body.reason, actorUserId: req.user.id });
  await audit(req, 'withdrawal.mark_failed', 'withdrawal', wd.id, { reason: req.body.reason });
  res.json(publicWithdrawal(wd));
}));

adminWithdrawalsRouter.post('/:id/sync', requirePermission('withdrawals', 'approve'), asyncH(async (req, res) => {
  if (payoutProvider() !== 'razorpayx') throw new HttpError(400, 'Sync is only for the razorpayx provider', 'NOT_APPLICABLE');
  const wd = await syncWithdrawal(Number(req.params.id), { actorUserId: req.user.id });
  await audit(req, 'withdrawal.sync', 'withdrawal', wd.id, { status: wd.status });
  res.json(publicWithdrawal(wd));
}));
