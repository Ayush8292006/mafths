import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import multer from 'multer';
import { eq, desc } from 'drizzle-orm';
import { db, supportTickets, ticketMessages, ticketAttachments } from '../db/index.js';
import { asyncH, HttpError, validate, z } from '../util.js';
import { requireAuth } from '../middleware.js';
import { sendMail } from '../lib/mail.js';
import { getSettings } from '../lib/settings.js';

const UPLOAD_DIR = path.resolve('uploads/support');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES.has(file.mimetype)) {
      return cb(new HttpError(400, 'Only images (JPG, PNG, WEBP) and PDF are allowed', 'INVALID_FILE_TYPE'));
    }
    cb(null, true);
  },
});

export const supportRouter = Router();

supportRouter.get('/', requireAuth, asyncH(async (req, res) => {
  const rows = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.customerUserId, req.user.id))
    .orderBy(desc(supportTickets.id));

  const hydrated = await Promise.all(
    rows.map(async (t) => {
      const [messages, attachments] = await Promise.all([
        db.select().from(ticketMessages).where(eq(ticketMessages.ticketId, t.id)),
        db.select().from(ticketAttachments).where(eq(ticketAttachments.ticketId, t.id)),
      ]);
      return { ...t, messages, attachments };
    })
  );
  res.json(hydrated);
}));

const ticketSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(190),
  subject: z.string().min(3).max(200),
  issueType: z.enum(['DELIVERY', 'PRODUCT_ISSUE', 'PAYMENT', 'REFUND', 'RETURN', 'OTHER']).default('OTHER'),
  orderId: z.coerce.number().int().positive().optional(),
  message: z.string().min(5).max(4000),
});

supportRouter.post('/', requireAuth, upload.array('attachments', 3), validate(ticketSchema), asyncH(async (req, res) => {
  const s = await getSettings();
  const ticketNo = `TKT-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
  const [ins] = await db.insert(supportTickets).values({
    ticketNo,
    customerUserId: req.user.id,
    orderId: req.body.orderId ?? null,
    email: req.body.email.toLowerCase(),
    issueType: req.body.issueType,
    subject: req.body.subject,
    status: 'OPEN',
  });

  const [msgIns] = await db.insert(ticketMessages).values({
    ticketId: ins.insertId,
    authorUserId: req.user.id,
    authorRole: req.user.role,
    body: req.body.message,
  });

  for (const f of req.files || []) {
    await db.insert(ticketAttachments).values({
      ticketId: ins.insertId,
      messageId: msgIns.insertId,
      originalName: f.originalname,
      storedName: f.filename,
      mime: f.mimetype,
      sizeBytes: f.size,
    });
  }

  // Email SUPPORT_EMAIL + customer confirmation
  await sendMail({
    to: s.supportEmail || 'care@mafth.in',
    subject: `[${ticketNo}] ${req.body.subject}`,
    template: 'support_ticket',
    html: `<p>From: ${req.body.name} (${req.body.email})</p><p>Order ID: ${req.body.orderId || 'N/A'}</p><p>${req.body.message}</p>`,
  });
  await sendMail({
    to: req.body.email.toLowerCase(),
    subject: `We received your support request (${ticketNo})`,
    template: 'support_confirmation',
    html: `<p>Hi ${req.body.name},</p><p>Your ticket <strong>${ticketNo}</strong> has been created. Our team will reply by email.</p>`,
  });

  const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, ins.insertId));
  res.status(201).json(ticket);
}));
