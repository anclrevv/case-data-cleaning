import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'./auth-rpc-e2e',timeout:30000,workers:1,
  use:{baseURL:'http://127.0.0.1:4182',browserName:'chromium',headless:true,
    ...(process.env.CHROME_PATH?{launchOptions:{executablePath:process.env.CHROME_PATH}}:{})},
  webServer:{command:'node scripts/test-local-auth-rpc.mjs --serve',port:4182,reuseExistingServer:false,timeout:30000},
});
