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
  await page.getByRole('button', { name: '調整 Excel 欄位' }).click();
  await page.getByLabel('手機別名').fill('電話');
  await page
    .locator('#field-手機')
    .getByRole('button', { name: '加入草稿' })
    .click();
  await page.getByLabel('連絡電話別名').fill('電話');
  await page
    .locator('#field-連絡電話')
    .getByRole('button', { name: '加入草稿' })
    .click();
  await expect(page.locator('.field-error')).toHaveCount(2);
  await expect(page.getByRole('button', { name: '儲存草稿' })).toBeDisabled();
  await page
    .locator('#field-連絡電話')
    .getByRole('button', { name: /電話.*×|移除別名.*電話/ })
    .click();
  await page.getByLabel('連絡電話別名').fill('市話');
  await page
    .locator('#field-連絡電話')
    .getByRole('button', { name: '加入草稿' })
    .click();
  await page.getByRole('button', { name: '輸出欄序' }).click();
  await page
    .getByLabel('個案姓名位置', { exact: true })
    .selectOption({ label: '25' });
  await expect(page.locator('.order-item').last()).toContainText('個案姓名');
  await page.getByRole('button', { name: '清洗方式' }).click();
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
  await page.locator('#file').setInputFiles({
    name: 'synthetic.xlsx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }),
  });
  await page
    .getByRole('button', { name: '確認第一列是標題，手動對應' })
    .click();
  await expect(page.locator('.mapping summary')).toBeVisible();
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

test('教學直接定位、成組移動、Excel 預覽和還原預設順序', async ({ page }) => {
  await page.route('**/api/maintenance', (r) => r.fulfill({ json: [] }));
  await admin(page);
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click();
  await click('維護教學');
  await page.getByText('「手機」改名為「行動電話」', { exact: true }).click();
  await page.getByRole('button', { name: '帶我前往手機' }).first().click();
  await expect(page.getByLabel('手機別名', { exact: true })).toBeFocused();
  await click('輸出欄序');
  await page.getByLabel(/成組移動/).check();
  await page.getByLabel('手機位置', { exact: true }).selectOption('1');
  const headers = page.locator('.order-preview th');
  await expect(headers.first()).toContainText('手機');
  await expect(headers.nth(1)).toContainText('Clean_手機');
  await expect(page.locator('.order-preview td').nth(1)).toHaveText(
    '0912345678',
  );
  await page.getByLabel('聯絡人位置', { exact: true }).selectOption('1');
  await expect(headers.nth(4)).toContainText('Clean_聯絡人電話');
  await click('一鍵恢復預設');
  await expect(headers.first()).toContainText('個案姓名');
  await page.getByLabel(/成組移動/).uncheck();
  await page.locator('.order-grid').evaluate((el) => {
    el.scrollTop = 0;
    el.scrollIntoView({ block: 'center' });
  });
  await page
    .locator('.order-item')
    .first()
    .dragTo(page.locator('.order-item').nth(2));
  await expect(headers.nth(2)).toContainText('個案姓名');
  await page.locator('.order-name').nth(2).press('ArrowUp');
  await expect(headers.nth(1)).toContainText('個案姓名');
});

test('本機欄位試配先確認標題，通用別名明確加入後才會列入草稿', async ({
  page,
}) => {
  const calls: string[] = [];
  await page.route('**/api/maintenance', (r) => r.fulfill({ json: [] }));
  await admin(page);
  page.on('request', (r) => calls.push(r.url() + (r.postData() ?? '')));
  await page.getByRole('button', { name: '調整 Excel 欄位' }).click();
  const headers = requiredColumns
    .filter((k) => k !== '性別')
    .map((k) => (k === '手機' ? '行動電話' : k))
    .concat('僅本機案件編號');
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([headers, ['合成內容不外傳']]),
    '測試',
  );
  await page.getByLabel('選擇欄位測試檔').setInputFiles({
    name: '本機非公開.xlsx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }),
  });
  const confirm = page.getByRole('button', {
    name: '確認第一列是標題，顯示對照',
  });
  await expect(confirm).toBeVisible();
  await expect(page.locator('body')).not.toContainText('僅本機案件編號');
  await confirm.click();
  await page.getByLabel('對應 手機').selectOption({ label: '行動電話' });
  await page.getByLabel('對應 性別').selectOption({ label: '確認本次留空' });
  await expect(page.locator('.field-editor .ok')).toContainText(
    '本次對應驗證通過',
  );
  await expect(page.locator('.field-alias-tags button')).toHaveCount(0);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '記住為「手機」別名' }).click();
  await page.getByRole('button', { name: '重新用草稿別名試配' }).click();
  await expect(
    page.getByLabel('對應 手機').locator('option:checked'),
  ).toHaveText('行動電話');
  await page.getByRole('button', { name: '清除測試檔' }).click();
  await expect(page.locator('body')).not.toContainText('僅本機案件編號');
  await expect(page.locator('.field-alias-tags button')).toHaveCount(1);
  expect(calls.join(' ')).not.toMatch(
    /本機非公開|僅本機案件編號|合成內容不外傳|行動電話/,
  );
});
test('簡易模式逐步試算與單欄地址群組停用', async ({ page }) => {
  await page.route('**/api/maintenance', (r) => r.fulfill({ json: [] }));
  await admin(page);
  await page.getByRole('button', { name: '調整清洗方式' }).click();
  await page.getByLabel('輸入虛構資料').fill('09123');
  await expect(page.locator('.sr-diff strong').last()).toHaveText('空白');
  await page.locator('.sr-trace summary').click();
  await expect(page.locator('.sr-step').last()).toContainText(
    '清空格式不符的手機',
  );
  await page.getByLabel('選擇欄位', { exact: true }).selectOption('居住地址');
  await page.getByLabel('規則分類').selectOption('地址');
  await expect(page.locator('.sr-rule')).toHaveCount(1);
  await page
    .locator('.sr-rule')
    .getByLabel(/居住地址/)
    .uncheck();
  await expect(page.locator('.sr-diff strong').last()).toHaveText(
    '虛構街１２號',
  );
  await expect(page.locator('.sr-rule').getByLabel(/戶籍地址/)).toBeChecked();
  await page.locator('.sr-rule summary').click();
  await page.getByRole('button', { name: '恢復這組預設' }).click();
  await expect(page.locator('.sr-diff strong').last()).toHaveText('虛構街12號');
});

test('即使範本設定建檔日期為別名，仍須核對，切換版本會撤銷確認', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 675 });
  const headers = requiredColumns.map((c) =>
    c === '出生日期' ? '建檔日期' : c,
  );
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      headers,
      headers.map((c) =>
        c === '個案姓名' ? '演練甲' : c === '建檔日期' ? '2026-05-01' : '',
      ),
    ]),
    '合成',
  );
  await page.route('**/api/profiles', (r) =>
    r.fulfill({
      json: [
        {
          id: 1,
          key: 'x',
          config: {
            ...baseline(),
            name: '錯誤別名測試',
            aliases: { 出生日期: ['建檔日期'] },
          },
        },
      ],
    }),
  );
  await page.goto('/');
  await page
    .locator('#file')
    .setInputFiles({
      name: 'test.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }),
    });
  await page.getByRole('button', { name: '讀取已發布範本' }).click();
  const picker = page.getByLabel('使用範本');
  await picker.selectOption('1');
  const verify = page.getByLabel('我已核對來源欄位與目標欄位的意思相同');
  const apply = page.getByRole('button', { name: '確認套用' });
  await expect(page.locator('.mapping-ux-warning')).toBeVisible();
  await expect(apply).toBeDisabled();
  await verify.check();
  await expect(apply).toBeEnabled();
  await picker.selectOption('0');
  await picker.selectOption('1');
  await expect(verify).not.toBeChecked();
  await expect(apply).toBeDisabled();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
