import pino from 'pino';
export const logger = pino({
  redact: [
    'req.headers.authorization',
    'req.headers.cookie',
    'res.headers["set-cookie"]',
    'req.body.accountNumber',
    'req.body.confirmAccountNumber',
    'req.body.upiId',
    '*.accountNumber',
    '*.upiId',
  ],
  level: process.env.NODE_ENV === 'test' ? 'silent' : process.env.LOG_LEVEL || 'info',
});
