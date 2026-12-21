// Local, synthetic-only demonstration. Never use with real case data.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import * as XLSX from 'xlsx';

const server = spawn(process.execPath, ['scripts/test-local-auth-rpc.mjs', '--serve'], {
  stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
});
const ready = new Promise((resolveReady, rejectReady) => {
  let output = '';
  server.stdout.on('data', chunk => {
    process.stdout.write(chunk);
    output += chunk.toString();
    if (output.includes('Synthetic local auth server ready on port 4182.')) resolveReady();
  });
  server.once('error', rejectReady);
  server.once('exit', code => rejectReady(new Error(`本機合成登入服務停止（${code}）。`)));
});
let browser;
const downloads = new Set();
const savedPaths = [];
try {
  let timeout;
  try {
    await Promise.race([
      ready,
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('本機合成登入服務啟動逾時。')), 20_000); }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
  browser = await chromium.launch({
    headless: process.argv.includes('--headless'),
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  const context = await browser.newContext();
  await context.route('https://challenges.cloudflare.com/**', route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: "window.turnstile={render:(_element,options)=>{queueMicrotask(()=>options.callback('synthetic-challenge'));return 'widget'},reset:()=>{}};",
  }));
  const page = await context.newPage();
  const outputDirectory = resolve('demo-output');
  page.on('download', download => {
    const task = (async () => {
      await mkdir(outputDirectory, { recursive: true, mode: 0o700 });
      const name = basename(download.suggestedFilename()).replace(/[^\w.\-\u4e00-\u9fff]/g, '_');
      const destination = resolve(outputDirectory, `${randomUUID()}_${name}`);
      await download.saveAs(destination);
      savedPaths.push(destination);
      console.log(`下載已保存至 ${destination}`);
    })();
    downloads.add(task);
    task.catch(error => console.error('下載保存失敗。', error)).finally(() => downloads.delete(task));
  });
  await page.goto('http://127.0.0.1:4182/auth/login');
  console.log('僅供虛構資料測試。帳號 synthetic-user，密碼 synthetic-password。關閉瀏覽器即可結束。');
  if (process.argv.includes('--headless')) {
    await page.getByLabel('帳號').fill('synthetic-user');
    await page.getByLabel('密碼').fill('synthetic-password');
    await page.getByRole('button', { name: '登入', exact: true }).click();
    await page.getByRole('heading', { name: '資料清洗', level: 1 }).waitFor();
    await page.locator('#file').setInputFiles('fixtures/synthetic-input.xlsx');
    await page.getByText('✓ 欄位驗證通過').waitFor();
    await page.getByRole('button', { name: '開始清洗' }).click();
    await page.getByRole('heading', { name: '清洗結果', level: 1 }).waitFor();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: '下載完整 XLSX' }).click();
    await (await download).path();
    await Promise.all(downloads);
    if (savedPaths.length !== 1) throw new Error('無法確認合成下載檔已保存。');
    const workbook = XLSX.read(await readFile(savedPaths[0]), { type: 'buffer' });
    const sheet = workbook.Sheets['RapidMiner Data'];
    if (!sheet || sheet['!ref'] !== 'A1:Z3' || sheet.B2?.v !== '測試甲' || sheet.P2?.v !== '0912345678') {
      throw new Error('合成下載檔內容不符。');
    }
    console.log('合成登入、清洗及下載驗證通過。');
    await browser.close();
    browser = undefined;
  } else {
    await new Promise(resolve => browser.once('disconnected', resolve));
  }
} finally {
  await Promise.allSettled(downloads ?? []);
  await browser?.close();
  server.kill('SIGTERM');
}
