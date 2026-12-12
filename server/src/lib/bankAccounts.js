import crypto from 'node:crypto';
import { HttpError } from '../util.js';

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_REGEX = /^\d{9,18}$/;
const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;

function getKey() {
  const raw = process.env.BANK_DATA_KEY || (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development'
    ? 'mafth-dev-bank-data-key-32-bytes!'
    : '');
  if (!raw) {
    throw new HttpError(500, 'BANK_DATA_KEY is not configured', 'BANK_KEY_MISSING');
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptSecret(plaintext) {
  if (!plaintext) return null;
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload) {
  if (!payload) return null;
  const parts = String(payload).split(':');
  if (parts.length !== 3) throw new HttpError(500, 'Corrupt encrypted bank data', 'DECRYPT_ERROR');
  const [ivHex, tagHex, dataHex] = parts;
  const key = getKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskAccountNumber(last4) {
  if (!last4) return 'XXXXXX';
  return `XXXXXX${String(last4).slice(-4)}`;
}

export function maskUpi(upi) {
  if (!upi) return '***@***';
  const [name, bank] = String(upi).split('@');
  if (!bank) return '***';
  const visible = name.length <= 2 ? name[0] || '*' : `${name.slice(0, 2)}***`;
  return `${visible}@${bank}`;
}

export function validateBankPayload({ type, holderName, bankName, accountNumber, confirmAccountNumber, ifsc, upiId }) {
  if (!holderName || holderName.trim().length < 2) {
    throw new HttpError(400, 'Account holder name is required', 'INVALID_HOLDER_NAME');
  }
  if (type === 'BANK') {
    const cleanAcc = String(accountNumber || '').replace(/\s+/g, '');
    const cleanConfirm = String(confirmAccountNumber || '').replace(/\s+/g, '');
    if (!ACCOUNT_REGEX.test(cleanAcc)) {
      throw new HttpError(400, 'Account number must be 9 to 18 digits', 'INVALID_ACCOUNT_NUMBER');
    }
    if (confirmAccountNumber !== undefined && cleanAcc !== cleanConfirm) {
      throw new HttpError(400, 'Account numbers do not match', 'ACCOUNT_MISMATCH');
    }
    const cleanIfsc = String(ifsc || '').trim().toUpperCase();
    if (!IFSC_REGEX.test(cleanIfsc)) {
      throw new HttpError(400, 'Invalid IFSC code format', 'INVALID_IFSC');
    }
    return {
      type: 'BANK',
      holderName: holderName.trim(),
      bankName: bankName ? bankName.trim() : null,
      accountNumber: cleanAcc,
      accountLast4: cleanAcc.slice(-4),
      ifsc: cleanIfsc,
      upiId: null,
    };
  }
  if (type === 'UPI') {
    const cleanUpi = String(upiId || '').trim();
    if (!UPI_REGEX.test(cleanUpi)) {
      throw new HttpError(400, 'Invalid UPI ID format (e.g. name@bank)', 'INVALID_UPI');
    }
    return {
      type: 'UPI',
      holderName: holderName.trim(),
      bankName: null,
      accountNumber: null,
      accountLast4: cleanUpi.slice(-4),
      ifsc: null,
      upiId: cleanUpi,
    };
  }
  throw new HttpError(400, 'Account type must be BANK or UPI', 'INVALID_ACCOUNT_TYPE');
}

export function serializeBankAccount(row, { reveal = false } = {}) {
  if (!row) return null;
  const base = {
    id: row.id,
    type: row.type,
    holderName: row.holderName,
    bankName: row.bankName,
    ifsc: row.ifsc,
    accountLast4: row.accountLast4,
    maskedAccount: row.type === 'BANK' ? maskAccountNumber(row.accountLast4) : null,
    maskedUpi: row.type === 'UPI' && row.upiIdEnc ? maskUpi(decryptSecret(row.upiIdEnc)) : null,
    isDefault: row.isDefault,
    verifiedAt: row.verifiedAt,
    createdAt: row.createdAt,
  };
  if (reveal) {
    base.accountNumber = row.accountNumberEnc ? decryptSecret(row.accountNumberEnc) : null;
    base.upiId = row.upiIdEnc ? decryptSecret(row.upiIdEnc) : null;
  }
  return base;
}
