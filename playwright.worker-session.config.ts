import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./worker-session-e2e', timeout:30000, workers:1,
  use:{baseURL:'http://127.0.0.1:4181',browserName:'chromium',headless:true,
    ...(process.env.CHROME_PATH ? {launchOptions:{executablePath:process.env.CHROME_PATH}} : {})},
  webServer:{command:'node scripts/test-worker-session-server.mjs',port:4181,reuseExistingServer:false,timeout:60000,env:{WRANGLER_SEND_METRICS:'false'}},
});
