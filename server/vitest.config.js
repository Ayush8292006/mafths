import { defineConfig } from 'vitest/config';
import 'dotenv/config';

function deriveTestDbUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL.replace(/\/[^/?]+(\?.*)?$/, '/mafth_test$1');
  }
  return 'mysql://mafth:mafth_dev_pw@localhost:3307/mafth_test';
}

const TEST_DB = deriveTestDbUrl();
export default defineConfig({
  test: {
    environment: 'node', globalSetup: ['./test/globalSetup.js'], fileParallelism: false, testTimeout: 30000, hookTimeout: 120000,
    env: { NODE_ENV: 'test', TEST_RUNNER: '1', DATABASE_URL: TEST_DB, JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef', JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef', FRONTEND_ORIGIN: 'http://localhost:3000', SMTP_HOST: '', ALLOW_SOURCE_REFUND: 'true' },
  },
});
