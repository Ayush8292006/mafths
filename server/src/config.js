import { fileURLToPath } from 'node:url';
const e = process.env;
export const config = {
  env: e.NODE_ENV || 'development',
  isProd: e.NODE_ENV === 'production',
  port: Number(e.PORT || 4000),
  frontendOrigin: e.FRONTEND_ORIGIN || 'http://localhost:3000',
  databaseUrl: e.DATABASE_URL,
  jwtAccess: e.JWT_ACCESS_SECRET,
  jwtRefresh: e.JWT_REFRESH_SECRET,
  cookieSecure: e.COOKIE_SECURE === 'true',
  razorpay: { mode: e.RAZORPAY_MODE || 'test', keyId: e.RAZORPAY_KEY_ID || '', keySecret: e.RAZORPAY_KEY_SECRET || '', webhookSecret: e.RAZORPAY_WEBHOOK_SECRET || '' },
  supportEmail: e.SUPPORT_EMAIL || 'care@mafth.in',
  smtp: { host: e.SMTP_HOST || '', port: Number(e.SMTP_PORT || 587), user: e.SMTP_USER || '', pass: e.SMTP_PASS || '', from: e.SMTP_FROM || 'MAFTH <no-reply@mafth.in>' },
  uploadDir: e.UPLOAD_DIR || fileURLToPath(new URL('../uploads/', import.meta.url)),
};
if (!config.jwtAccess || !config.jwtRefresh) throw new Error('JWT_ACCESS_SECRET / JWT_REFRESH_SECRET must be set in .env');
if (config.isProd && (config.jwtAccess.length < 32 || config.jwtAccess.startsWith('dev-'))) throw new Error('Weak JWT secret in production');

export function validateConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  if (!['development', 'production', 'test'].includes(nodeEnv)) {
    throw new Error(`Invalid NODE_ENV "${nodeEnv}". Must be development, production, or test.`);
  }
  if (nodeEnv === 'test' && env.TEST_RUNNER !== '1') {
    throw new Error('NODE_ENV=test is only allowed inside Vitest/Playwright (TEST_RUNNER=1).');
  }
  if (nodeEnv !== 'test') {
    const keyId = env.RAZORPAY_KEY_ID || '';
    const keySecret = env.RAZORPAY_KEY_SECRET || '';
    const mode = env.RAZORPAY_MODE || 'test';
    if (!keyId || !keySecret) {
      throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set in non-test environments.');
    }
    if (mode === 'live' && !keyId.startsWith('rzp_live_')) {
      throw new Error('RAZORPAY_MODE=live requires RAZORPAY_KEY_ID to start with rzp_live_.');
    }
    if (mode === 'test' && keyId.startsWith('rzp_live_')) {
      throw new Error('RAZORPAY_MODE=test cannot use a live key (rzp_live_*).');
    }
  }
  if (nodeEnv === 'production') {
    const weak = (v) => !v || v.length < 32 || /^(dev-|change-me|test-|x{8,}|y{8,})/i.test(v);
    const problems = [];
    if (weak(env.JWT_ACCESS_SECRET)) problems.push('JWT_ACCESS_SECRET must be a random string of 32+ characters');
    if (weak(env.JWT_REFRESH_SECRET)) problems.push('JWT_REFRESH_SECRET must be a random string of 32+ characters');
    if (env.JWT_ACCESS_SECRET && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) problems.push('JWT access and refresh secrets must differ');
    if (!env.BANK_DATA_KEY || /^(0123456789abcdef){4}$/i.test(env.BANK_DATA_KEY) || env.BANK_DATA_KEY.startsWith('mafth-dev')) problems.push('BANK_DATA_KEY must be set to a private random 64-hex-char key (openssl rand -hex 32)');
    if (env.COOKIE_SECURE !== 'true') problems.push('COOKIE_SECURE must be true (serve the site over HTTPS)');
    if (!/^https:\/\//.test(env.FRONTEND_ORIGIN || '')) problems.push('FRONTEND_ORIGIN must be an https:// URL');
    if (!env.DATABASE_URL) problems.push('DATABASE_URL is required');
    if (!env.RAZORPAY_WEBHOOK_SECRET) problems.push('RAZORPAY_WEBHOOK_SECRET is required');
    if (env.PAYOUT_PROVIDER === 'razorpayx' && !(env.RAZORPAYX_KEY_ID && env.RAZORPAYX_KEY_SECRET && env.RAZORPAYX_ACCOUNT_NUMBER)) problems.push('PAYOUT_PROVIDER=razorpayx needs RAZORPAYX_KEY_ID, RAZORPAYX_KEY_SECRET and RAZORPAYX_ACCOUNT_NUMBER');
    if (problems.length) throw new Error(`Unsafe production configuration:\n - ${problems.join('\n - ')}`);
  }
}

if (process.env.TEST_RUNNER !== '1') {
  validateConfig(process.env);
}
