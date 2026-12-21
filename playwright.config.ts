import { defineConfig } from '@playwright/test';
// E2E runs against the static preview server. Auth is mocked by e2e/fixtures.ts,
// so Wrangler's fail-closed Worker path and all deployable auth code stay untouched.
const port = 4173;
const defaultUrl = `http://127.0.0.1:${port}`;
const serverCommand = `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${port}`;
export default defineConfig({
  testDir: './e2e', timeout: 30000, workers: 1,
  use: { baseURL: process.env.TEST_BASE_URL ?? defaultUrl, browserName: 'chromium', headless: true,
    ...(process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {}) },
  webServer: process.env.TEST_BASE_URL ? undefined : { command: serverCommand, port, reuseExistingServer: !process.env.CI },
});
