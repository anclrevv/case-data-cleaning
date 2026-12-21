import { defineConfig } from '@playwright/test';

// Local simulator only; production auth bindings are deliberately absent.
export default defineConfig({
  testDir: './worker-e2e', timeout: 30000, workers: 1,
  use: { baseURL: 'http://127.0.0.1:4180' },
  webServer: {
    command: 'node node_modules/wrangler/bin/wrangler.js dev --local --ip 127.0.0.1 --port 4180 --inspector-port 0',
    port: 4180,
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: 'false' },
    timeout: 30000,
  },
});
