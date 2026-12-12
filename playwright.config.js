import { defineConfig } from '@playwright/test';

// PW_CHROMIUM lets CI/sandboxes point at a preinstalled Chromium; locally `npx playwright install chromium` is enough.
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-artifacts/pw-output',
  timeout: 60_000,
  globalSetup: './e2e/globalSetup.js',
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        { command: 'npm --prefix server run start', url: 'http://localhost:4000/api/health', reuseExistingServer: true, timeout: 60_000 },
        { command: 'npm run dev:web', url: 'http://localhost:3000', reuseExistingServer: true, timeout: 60_000 },
      ],
});
