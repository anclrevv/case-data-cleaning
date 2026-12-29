import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { readFileSync } from 'node:fs';
import { requiredColumns } from '../src/engine';

test('管理員試跑發布、原始欄位對應、凍結版本、還原及資料不外傳', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.turnstile={render:(_el,o)=>{queueMicrotask(()=>o.callback('synthetic-challenge'));return 'widget'},reset:()=>{}}",
    }),
  );
  await page.goto('/auth/login');
  await page.getByLabel('帳號').fill('synthetic-user');
  await page.getByLabel('密碼').fill('synthetic-password');
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click();
  await click('登入');
  const calls: string[] = [];
  page.on('request', (req) =>
    calls.push(req.url() + ' ' + (req.postData() ?? '')),
  );
  await click('系統維護');
  await page.getByLabel('範本名稱').fill('機關甲');
  await click('調整 Excel 欄位');
  await page.getByLabel('手機別名').fill('行動電話');
  await page
    .locator('#field-手機')
    .getByRole('button', { name: '加入草稿' })
    .click();
  await page.getByLabel('里別可留空').check();
  await click('輸出欄序');
  await page.getByRole('button', { name: '個案姓名下移', exact: true }).click();
  await click('清洗方式');
  await click('算子對照');
  await page
    .locator('summary')
    .filter({ hasText: /20 - 手機號碼缺0補0/ })
    .click();
  await page.locator('details[open]').getByLabel('Clean_手機').uncheck();
  await click('儲存草稿');
  await expect(page.getByText(/^草稿完成，版本/)).toBeVisible();
  await expect(page.getByRole('button', { name: '發布此版本' })).toBeDisabled();
  await click('試跑合成資料');
  await expect(page.getByText(/已驗證 3 筆/)).toBeVisible();
  const trial = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    trial,
    XLSX.utils.aoa_to_sheet([
      requiredColumns,
      requiredColumns.map((k) =>
        k === '個案姓名' ? '限本機試跑' : k === '手機' ? '912345678' : '',
      ),
    ]),
    '虛構',
  );
  await page
    .getByLabel('比對檔案')
    .setInputFiles({
      name: '本地比對.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(trial, { type: 'buffer', bookType: 'xlsx' }),
    });
  await expect(page.getByText(/差異 1 列、1 格/)).toBeVisible();
  await click('清除比對結果');
  await expect(page.getByText(/差異 1 列/)).toHaveCount(0);
  page.once('dialog', (d) => d.accept());
  await click('發布此版本');
  await expect(page.getByText(/發布完成/)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: /← 資料清洗/ }).click();
  const book = XLSX.utils.book_new();
  const headers = [
    ...requiredColumns
      .filter((k) => k !== '里別')
      .map((k) => (k === '手機' ? '行動電話' : k)),
    '僅存在檔內的額外欄',
  ];
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      headers,
      headers.map((k) =>
        k === '個案姓名' ? '合成孤立值' : k === '行動電話' ? '912345678' : '',
      ),
    ]),
    '虛構',
  );
  await page
    .locator('#file')
    .setInputFiles({
      name: '本地名冊.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }),
    });
  await expect(page.locator('.mapping summary')).toBeVisible();
  await click('讀取已發布範本');
  await page.getByLabel('使用範本').selectOption({ index: 1 });
  await expect(page.getByLabel('對應 手機')).toHaveValue('行動電話');
  await page.getByLabel('里別本次留空').check();
  await click('確認套用');
  await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
  await click('系統維護');
  await click('異動紀錄');
  await page.getByRole('button', { name: /還原 v\d+ 為草稿/ }).waitFor();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /還原 v\d+ 為草稿/ }).click();
  await expect(page.getByText(/還原為草稿完成/)).toBeVisible();
  await page.getByLabel('發布後啟用').uncheck();
  await click('儲存草稿');
  await expect(page.getByText(/^草稿完成，版本/)).toBeVisible();
  await click('試跑合成資料');
  page.once('dialog', (d) => d.accept());
  await click('發布此版本');
  await expect(page.getByText(/發布完成/)).toBeVisible();
  await page.getByRole('button', { name: /← 資料清洗/ }).click();
  await click('開始清洗');
  const dl = page.waitForEvent('download');
  await click('下載完整 XLSX');
  const x = XLSX.read(readFileSync(await (await dl).path()), { type: 'buffer' })
    .Sheets['RapidMiner Data'];
  expect(x.A1.v).toBe('Clean_個案姓名');
  expect(x.B2.v).toBe('合成孤立值');
  expect(x.O2.v).toBe('912345678');
  expect(x.P2?.v ?? '').toBe('');
  expect(x.Z1.v).toBe('僅存在檔內的額外欄');
  expect(calls.join(' ')).not.toMatch(
    /合成孤立值|限本機試跑|本地比對|本地名冊|僅存在檔內的額外欄|912345678/,
  );
});
