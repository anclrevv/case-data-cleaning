import * as XLSX from 'xlsx';
import { chromium } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import { countSyntheticOutputRows } from './verify-export.ts';

const MAX_ROWS = 100_000; // XLSX row/cell safety caps bound this workload first.
const sizes = process.argv.slice(2).filter(x => /^\d+$/.test(x)).map(Number);
const includeLarge = process.argv.includes('--include-large');
const compressedInput = process.argv.includes('--compressed');
const requested = sizes.length ? sizes : includeLarge ? [100, 1_000, 10_000, 50_000, 100_000] : [100, 1_000, 10_000];
if (requested.some(n => !Number.isSafeInteger(n) || n < 1 || n > MAX_ROWS)) throw new Error(`列數需介於 1 至 ${MAX_ROWS}。`);
if (!includeLarge && requested.some(n => n > 10_000)) throw new Error('超過 10,000 筆需明確加上 --include-large。');

const headers = ['個案姓名','性別','區別','里別','身分證字號','出生日期','連絡電話','手機','居住地址','戶籍地址','聯絡人'];
function synthetic(i: number) {
  return { 個案姓名: i % 10 === 0 ? ` 虛構測試${i} ` : `虛構測試${i}`, 性別: i % 2 ? '女' : '男', 區別: '測試區', 里別: '測試里', 身分證字號: `TEST-${i}`, 出生日期: 1100101 + i % 10000, 連絡電話: '04-12345678', 手機: '0912345678', 居住地址: `測試路${i}號`, 戶籍地址: `測試街${i}號`, 聯絡人: `虛構聯絡人${i}` };
}
function sleep(ms: number) { return delay(ms); }
const tmp = await mkdtemp(join(tmpdir(), 'case-clean-browser-benchmark-'));
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverDiagnostics = '';
server.stdout?.on('data', chunk => { serverDiagnostics += String(chunk); });
server.stderr?.on('data', chunk => { serverDiagnostics += String(chunk); });
let browser;
const results: object[] = [];
const failures: object[] = [];
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error(`本機 Vite server 提前結束：${serverDiagnostics.slice(-1500)}`);
    try { if (/ready in|Local:/i.test(serverDiagnostics)) { const response = await fetch('http://127.0.0.1:4173'); if (response.ok) { ready = true; break; } } } catch {}
    await sleep(250);
  }
  if (!ready) throw new Error(`本機 Vite server 未能啟動。${serverDiagnostics.slice(-1500)}`);
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  for (const rows of requested) {
    const file = join(tmp, `${rows}.xlsx`);
    const xlsxBytes = await (async () => {
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(Array.from({ length: rows }, (_, i) => synthetic(i)), { header: headers }), 'Synthetic');
      const data = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: compressedInput }) as Buffer;
      if (data.byteLength <= 25 * 1024 * 1024) await writeFile(file, data);
      return data.byteLength;
    })();
    if (global.gc) global.gc();
    if (xlsxBytes > 25 * 1024 * 1024) {
      failures.push({ rows, status: 'rejected_by_input_file_limit', xlsxBytes, limitBytes: 25 * 1024 * 1024 });
      continue;
    }
    const context = await browser.newContext();
    await context.addInitScript(() => {
      const NativeWorker = window.Worker;
      const timings: Record<string, number> = {};
      const responses: Record<string, string> = {};
      (window as any).__benchmarkTimings = timings;
      (window as any).__benchmarkResponses = responses;
      (window as any).Worker = new Proxy(NativeWorker, { construct(Target, args) {
        const worker = new Target(...args as ConstructorParameters<typeof Worker>);
        const starts = new Map<string, { type: string; time: number }>();
        const post = worker.postMessage.bind(worker);
        worker.postMessage = ((message: any, transfer?: Transferable[]) => {
          if (message?.requestId && message?.type) starts.set(message.requestId, { type: message.type, time: performance.now() });
          return transfer ? post(message, transfer) : post(message);
        }) as typeof worker.postMessage;
        worker.addEventListener('message', (event: MessageEvent) => {
          const item = starts.get(event.data?.requestId);
          if (item && !['PROGRESS', 'READY'].includes(event.data?.type)) {
            timings[item.type] = performance.now() - item.time;
            responses[item.type] = event.data.type;
            starts.delete(event.data.requestId);
          }
        });
        return worker;
      } });
    });
    const page = await context.newPage();
    // Synthetic session for this local static-preview benchmark only. No credentials or case data are transmitted.
    await page.route('**/api/auth/session', route => {
      const issuedAt = Math.floor(Date.now() / 1000);
      return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({authenticated: true, issuedAt, serverNowMs:Date.now(), expiresAt: issuedAt + 1800})});
    });
    try {
      const totalStarted = performance.now();
      await page.goto('http://127.0.0.1:4173');
      await page.locator('input[type=file]').setInputFiles(file);
      await page.getByText('欄位驗證通過', { exact: false }).waitFor({ timeout: 120_000 });
      const dimensions = page.getByText(`· ${rows} 列 · ${headers.length} 欄`, {exact:false});
      if (!(await dimensions.isVisible())) throw new Error('匯入摘要的列數或欄數不符。');
      await page.getByRole('button', { name: '開始清洗' }).click();
      await page.getByText('下載完整 XLSX').waitFor({ timeout: 180_000 });
      const downloadPending = page.waitForEvent('download', { timeout: 180_000 });
      await page.getByRole('button', { name: '下載完整 XLSX' }).click();
      const download = await downloadPending;
      const downloadError = await download.failure();
      if (downloadError) throw new Error(`XLSX 下載失敗：${downloadError}`);
      await page.waitForFunction(() => ['GET_QUALITY_REPORT','EXPORT_XLSX'].every(k => Number.isFinite((window as any).__benchmarkTimings?.[k])), null, { timeout: 180_000 });
      const totalMs = +(performance.now() - totalStarted).toFixed(2);
      const downloadPath = await download.path();
      if (!downloadPath) throw new Error('無法驗證輸出檔案。');
      const exportedBytes = await readFile(downloadPath);
      const exportedBook = XLSX.read(exportedBytes, {type:'buffer', sheetRows:1});
      if (exportedBook.SheetNames.length !== 1 || exportedBook.SheetNames[0] !== 'RapidMiner Data') throw new Error('輸出工作表名稱或數量不符。');
      const exportedSheet = exportedBook.Sheets[exportedBook.SheetNames[0]];
      const fullRef = exportedSheet['!fullref'] ?? exportedSheet['!ref'];
      if (!fullRef) throw new Error('無法驗證輸出範圍。');
      const exportedRange = XLSX.utils.decode_range(fullRef);
      if (exportedRange.e.r !== rows || exportedRange.e.c !== 24) throw new Error(`輸出範圍不符預期：${fullRef}`);
      const actualOutputRows = await countSyntheticOutputRows(exportedBytes, true);
      if (actualOutputRows !== rows) throw new Error(`匯出實際資料列數不符：${actualOutputRows}（預期 ${rows}）`);
      const finalTimings = await page.evaluate(() => ({ ...(window as any).__benchmarkTimings, responses: {...(window as any).__benchmarkResponses}, userAgent: navigator.userAgent, memory: (performance as any).memory ? { usedJSHeapSize: (performance as any).memory.usedJSHeapSize, totalJSHeapSize: (performance as any).memory.totalJSHeapSize, jsHeapSizeLimit: (performance as any).memory.jsHeapSizeLimit } : null }));
      const required = ['LOAD_FILE', 'VALIDATE_SCHEMA', 'START_CLEANING', 'GET_QUALITY_REPORT', 'EXPORT_XLSX'];
      const missing = required.filter(k => !Number.isFinite(finalTimings[k]));
      if (missing.length) throw new Error(`未取得完整 Worker 階段計時: ${missing.join(', ')}`);
      const expected: Record<string,string> = { LOAD_FILE:'FILE_LOADED', VALIDATE_SCHEMA:'VALIDATION_RESULT', START_CLEANING:'CLEANING_COMPLETED', GET_QUALITY_REPORT:'QUALITY_REPORT', EXPORT_XLSX:'EXPORT_COMPLETED' };
      const failedStages = required.filter(k => finalTimings.responses[k] !== expected[k]);
      if (failedStages.length) throw new Error(`Worker 階段未成功: ${failedStages.join(', ')}`);
      results.push({ rows, columns: headers.length, xlsxBytes, status: 'measured', timingsMs: Object.fromEntries(required.map(k => [k, +finalTimings[k].toFixed(2)])), totalMs, outputBytes: exportedBytes.byteLength, userAgent: finalTimings.userAgent, browserMemory: finalTimings.memory, inputRowsVerified: rows, outputRowsVerified: actualOutputRows, syntheticOnly: true });
    } catch (error) {
      failures.push({ rows, xlsxBytes, status: 'failed_or_not_measurable', reason: error instanceof Error ? error.message : String(error) });
    } finally { await context.close(); }
  }
} catch (error) {
  failures.push({ status: 'environment_unavailable', reason: error instanceof Error ? error.message : String(error) });
} finally {
  await browser?.close().catch(() => {});
  server.kill('SIGTERM');
  await rm(tmp, { recursive: true, force: true });
}
console.log(JSON.stringify({ environment: { browser: browser ? 'Chromium' : 'unavailable', browserVersion: browser?.version() ?? null, userAgent: 'recorded in each measured result', timingBoundary: 'Worker postMessage dispatch to terminal response; LOAD_FILE includes ZIP preflight and workbook parse', memoryVisibility: 'performance.memory when Chromium exposes it; otherwise null, no worker peak-memory claim' }, syntheticOnly: true, compressedInput, results, failures }, null, 2));

if (failures.length || results.length !== requested.length) process.exitCode = 1;
