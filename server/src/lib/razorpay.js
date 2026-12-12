import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { config } from '../config.js';
import { logger } from './logger.js';
import { HttpError } from '../util.js';

let client = null;
let testOverrides = {};

export function setRazorpayTestOverrides(overrides = {}) {
  testOverrides = { ...testOverrides, ...overrides };
}

export function resetRazorpayTestOverrides() {
  testOverrides = {};
}

function getClient() {
  if (config.env === 'test') return null;
  if (!client && config.razorpay.keyId && config.razorpay.keySecret) {
    client = new Razorpay({
      key_id: config.razorpay.keyId,
      key_secret: config.razorpay.keySecret,
    });
  }
  return client;
}

function mapSdkError(err, action) {
  const statusCode = err?.statusCode || err?.status || 502;
  const description = err?.error?.description || err?.description || err?.message || 'Payment gateway error';
  const code = err?.error?.code || err?.code || 'RAZORPAY_ERROR';
  logger.error({ action, statusCode, code, description }, 'Razorpay SDK error');
  // Razorpay's 401/403 means OUR API keys are wrong. Never pass it on: the browser would read it as
  // "customer session expired" and send the customer to the login page again and again.
  if (statusCode === 401 || statusCode === 403) {
    throw new HttpError(502, 'Online payment is not set up correctly right now. Please choose Cash on Delivery.', 'RAZORPAY_AUTH_FAILED');
  }
  const httpStatus = statusCode >= 400 && statusCode < 500 ? statusCode : 502;
  throw new HttpError(httpStatus, description, 'RAZORPAY_ERROR');
}

export function verifyPaymentSignature(razorpayOrderId, razorpayPaymentId, signature) {
  const secret = config.razorpay.keySecret || (config.env === 'test' ? 'test_secret' : '');
  if (!secret || !signature) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyWebhookSignature(rawBody, signature) {
  const secret = config.razorpay.webhookSecret || (config.env === 'test' ? 'test_webhook_secret' : '');
  if (!secret || !signature) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function createRazorpayOrder({ amountPaise, receipt }) {
  if (config.env === 'test' && testOverrides.createOrder) {
    return testOverrides.createOrder({ amountPaise, receipt });
  }
  const rz = getClient();
  if (!rz) {
    if (config.env === 'test') {
      return { id: `order_test_${Date.now()}_${Math.floor(Math.random() * 1000)}`, amount: amountPaise, currency: 'INR', receipt: String(receipt), status: 'created' };
    }
    throw new HttpError(500, 'Razorpay keys are not configured', 'RAZORPAY_NOT_CONFIGURED');
  }
  try {
    return await rz.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: String(receipt),
    });
  } catch (err) {
    mapSdkError(err, 'orders.create');
  }
}

export async function fetchRazorpayPayment(paymentId) {
  if (config.env === 'test' && testOverrides.fetchPayment) {
    return testOverrides.fetchPayment(paymentId);
  }
  const rz = getClient();
  if (!rz) {
    if (config.env === 'test') {
      return { id: paymentId, status: 'captured', amount: null, method: 'card' };
    }
    throw new HttpError(500, 'Razorpay keys are not configured', 'RAZORPAY_NOT_CONFIGURED');
  }
  try {
    return await rz.payments.fetch(paymentId);
  } catch (err) {
    mapSdkError(err, 'payments.fetch');
  }
}

export async function createRazorpayRefund({ paymentId, amountPaise, notes = {} }) {
  if (config.env === 'test' && testOverrides.createRefund) {
    return testOverrides.createRefund({ paymentId, amountPaise, notes });
  }
  const rz = getClient();
  if (!rz) {
    if (config.env === 'test') {
      return { id: `rfnd_test_${Date.now()}_${Math.floor(Math.random() * 1000)}`, amount: amountPaise, status: 'processed' };
    }
    throw new HttpError(500, 'Razorpay keys are not configured', 'RAZORPAY_NOT_CONFIGURED');
  }
  try {
    return await rz.payments.refund(paymentId, {
      amount: amountPaise,
      speed: 'normal',
      notes,
    });
  } catch (err) {
    mapSdkError(err, 'payments.refund');
  }
}

export async function fetchRazorpayOrderPayments(razorpayOrderId) {
  if (config.env === 'test' && testOverrides.fetchOrderPayments) {
    return testOverrides.fetchOrderPayments(razorpayOrderId);
  }
  const rz = getClient();
  if (!rz) {
    if (config.env === 'test') {
      return { items: [] };
    }
    throw new HttpError(500, 'Razorpay keys are not configured', 'RAZORPAY_NOT_CONFIGURED');
  }
  try {
    return await rz.orders.fetchPayments(razorpayOrderId);
  } catch (err) {
    mapSdkError(err, 'orders.fetchPayments');
  }
}
