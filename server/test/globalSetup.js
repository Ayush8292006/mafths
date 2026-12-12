// Rebuilds the dedicated TEST database from scratch (migrate + seed) once per test run.
import { execFileSync } from 'node:child_process';
import 'dotenv/config';

function deriveTestDbUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL.replace(/\/[^/?]+(\?.*)?$/, '/mafth_test$1');
  }
  return 'mysql://mafth:mafth_dev_pw@localhost:3307/mafth_test';
}

export default function setup() {
  const env = { ...process.env, NODE_ENV: 'test', TEST_RUNNER: '1', DATABASE_URL: deriveTestDbUrl(), JWT_ACCESS_SECRET: 'x'.repeat(32), JWT_REFRESH_SECRET: 'y'.repeat(32) };
  execFileSync(process.execPath, ['src/db/reset.js'], { stdio: 'inherit', env });
}
