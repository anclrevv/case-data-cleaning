import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { baseline } from '../src/templates';
import { requiredColumns } from '../src/engine';
import * as XLSX from 'xlsx';

async function admin(page: Page) {
  await page.route('**/api/auth/session', (r) => {
    const issuedAt = Math.floor(Date.now() / 1000);
    return r.fulfill({
      json: {
        authenticated: true,
        admin: true,
        username: 'demo',
        issuedAt,
        expiresAt: issuedAt + 1800,
        serverNowMs: Date.now(),
      },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '系統維護' }).click();
}
test('手機維護能定位衝突欄位、單步移欄、檢視調整過的算子與版本差異', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 670 });
  await page.route('**/api/maintenance', (r) => r.fulfill({ json: [] }));
  await admin(page);
  await page.getByLabel('範本名稱').fill('每月名冊');
  await page.getByLabel('手機別名').fill('電話');
  await page.getByLabel('連絡電話別名').fill('電話');
  await expect(page.locator('.field-error')).toHaveCount(2);
  await expect(page.getByRole('button', { name: '儲存草稿' })).toBeDisabled();
  await page.getByLabel('連絡電話別名').fill('市話');
  await page.getByRole('button', { name: '輸出欄序' }).click();
  await page.getByLabel('個案姓名位置', { exact: true }).selectOption({label:'25'});
  await expect(page.locator('.order-item').last()).toContainText('個案姓名');
  await page.getByRole('button', { name: '算子對照' }).click();
  await page
    .locator('summary')
    .filter({ hasText: '20 - 手機號碼缺0補0' })
    .click();
  await page.locator('details[open]').getByLabel('Clean_手機').uncheck();
  await page.getByLabel('篩選算子').selectOption('已停用');
  await expect(page.locator('.op-edit')).toHaveCount(1);
  await page.getByRole('button', { name: '測試與發布' }).click();
  await expect(page.locator('.review-list')).toContainText('市話');
  await expect(page.getByRole('button', { name: '發布此版本' })).toBeDisabled();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await expect(page.locator('footer .repo')).toHaveAttribute(
    'href',
    'https://github.com/anclrevv/case-data-cleaning',
  );
});
test('衝突時保留草稿並阻止重送，確認再重讀最新版本', async ({ page }) => {
  let writes = 0;
  await page.route('**/api/maintenance', (r) => {
    if (r.request().method() === 'POST') {
      writes++;
      return r.fulfill({ status: 409, json: {} });
    }
    return r.fulfill({
      json: [
        {
          key: 'demo',
          id: writes ? 2 : 1,
          action: 'draft',
          config: { ...baseline(), name: writes ? '新版' : '舊版' },
          created: 1,
        },
      ],
    });
  });
  await admin(page);
  await page.getByLabel('範本名稱').fill('本機修改');
  await page.getByRole('button', { name: '儲存草稿' }).click();
  await expect(page.getByRole('alert')).toContainText('版本已變動');
  await expect(page.getByLabel('範本名稱')).toHaveValue('本機修改');
  await expect(page.getByRole('button', { name: '儲存草稿' })).toBeDisabled();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '重新讀取' }).click();
  await expect(page.getByLabel('範本名稱')).toHaveValue('新版');
  expect(writes).toBe(1);
});
test('無標準欄時先確認標題列，再套用全別名範本', async ({ page }) => {
  const alt = requiredColumns.map((_, i) => '來源' + i);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([alt, ['虛構甲']]),
    '虛構',
  );
  await page.route('**/api/profiles', (r) =>
    r.fulfill({
      json: [
        {
          id: 1,
          key: 'x',
          config: {
            ...baseline(),
            name: '別名',
            aliases: Object.fromEntries(
              requiredColumns.map((n, i) => [n, [alt[i]]]),
            ),
          },
        },
      ],
    }),
  );
  await page.goto('/');
  await page
    .locator('#file')
    .setInputFiles({
      name: 'synthetic.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }),
    });
  await page
    .getByRole('button', { name: '確認第一列是標題，手動對應' })
    .click();
  await page.locator('.mapping summary').click();
  await page.getByRole('button', { name: '讀取已發布範本' }).click();
  await page.getByLabel('使用範本').selectOption('1');
  await page.getByRole('button', { name: '確認套用' }).click();
  await expect(page.getByRole('cell', { name: '虛構甲' })).toBeVisible();
});
test('工作階段切換帳號後清除舊檔案與預覽', async ({ page }) => {
  let username = 'sample-one';
  await page.route('**/api/auth/session', (r) => {
    const issuedAt = Math.floor(Date.now() / 1000);
    return r.fulfill({
      json: {
        authenticated: true,
        username,
        issuedAt,
        expiresAt: issuedAt + 1800,
        serverNowMs: Date.now(),
      },
    });
  });
  await page.goto('/');
  await page.locator('#file').setInputFiles('fixtures/synthetic-input.xlsx');
  await expect(page.getByRole('table')).toBeVisible();
  username = 'sample-two';
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(page.getByRole('alert')).toContainText('登入帳號已變更');
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '選擇檔案' })).toBeVisible();
});
