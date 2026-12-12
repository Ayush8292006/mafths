import nodemailer from 'nodemailer';
import { db, emailOutbox } from '../db/index.js';
import { config } from '../config.js';
import { logger } from './logger.js';

let transport = null;
const smtpOn = () => !!config.smtp.host;
function getTransport() {
  if (!transport) transport = nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465, auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined });
  return transport;
}
const wrap = (title, body) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #e5e7eb"><div style="background:#065f46;color:#fff;padding:16px 20px;font-weight:700;letter-spacing:1px">MAFTH</div><div style="padding:20px;color:#111"><h2 style="margin:0 0 12px;font-size:18px">${title}</h2>${body}</div><div style="padding:12px 20px;background:#fef3c7;color:#92400e;font-size:12px">Need help? Write to ${config.supportEmail}</div></div>`;

/** Every email is first recorded in email_outbox (so it can be audited/verified), then sent if SMTP is configured. */
export async function sendMail({ to, subject, title, html, template, replyTo }) {
  const body = wrap(title || subject, html);
  const [r] = await db.insert(emailOutbox).values({ toEmail: to, subject, body, template: template || null, status: smtpOn() ? 'QUEUED' : 'PREVIEW' });
  if (!smtpOn()) { logger.info({ to, subject }, 'email preview (SMTP not configured)'); return r.insertId; }
  try {
    await getTransport().sendMail({ from: config.smtp.from, to, subject, html: body, replyTo });
    await db.update(emailOutbox).set({ status: 'SENT', sentAt: new Date() }).where((await import('drizzle-orm')).eq(emailOutbox.id, r.insertId));
  } catch (e) {
    await db.update(emailOutbox).set({ status: 'FAILED', error: String(e.message).slice(0, 480) }).where((await import('drizzle-orm')).eq(emailOutbox.id, r.insertId));
  }
  return r.insertId;
}
