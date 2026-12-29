import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { readFileSync } from 'node:fs';
import { requiredColumns } from '../src/engine';

// Use a fresh local D1 instance so this scenario does not share the login quota or published profiles of other tests.
test('首次缺欄及維護演練', { tag: '@onboarding' }, async ({ page }) => {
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
  let admin = false;
  await page.route('**/api/auth/session', async (r) => {
    const response = await r.fetch();
    await r.fulfill({ response, json: { ...(await response.json()), admin } });
  });
  await click('登入');
  const calls: string[] = [];
  const inputs: Buffer[] = [];
  page.on('request', (r) => calls.push(r.url() + ' ' + (r.postData() || '')));
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  const snap = async (name: string) => {
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(page.viewportSize()!.width);
    if (process.env.LOCAL_UX_SHOTS === '1')
      await page.screenshot({ path: '.wrangler/v16/' + name + '.png' });
  };
  const files = [
    '01-缺少出生日期',
    '02-改名生日',
    '03-日期全空白',
    '04-正常對照',
  ];
  for (const i of files.keys()) {
    const cols = requiredColumns.filter((c) => i !== 0 || c !== '出生日期');
    const book = XLSX.utils.book_new();
    const rows = [0, 1, 2].map((n) =>
      cols.map(
        (c) =>
          (
            ({
              個案姓名: ['測例小甲', '測例小乙', '測例小丙'][n],
              性別: n === 1 ? '男' : '女',
              區別: '示範區',
              里別: '虛構里',
              身分證字號: 'DEMO00' + n,
              出生日期: i === 2 ? '' : '195' + n + '-01-03',
              連絡電話: '04-2000000' + n,
              手機: ['912345678', '09123', '0912-345-678'][n],
              居住地址: '示範街１２號',
              戶籍地址: '示範街３４號',
              聯絡人: '虛構丁-0912345678',
            }) as Record<string, string>
          )[c],
      ),
    );
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        cols.map((c) => (c === '出生日期' && i === 1 ? '生日' : c)),
        ...rows,
      ]),
      '虛構演練',
    );
    inputs.push(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  }
  const load = async (i: number) =>
    page.locator('#file').setInputFiles({
      name: files[i] + '.xlsx',
      buffer: inputs[i],
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  const map = async () =>
    expect(page.locator('.mapping-ux')).toHaveJSProperty('open', true);
  const pass = async () =>
    expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
  const finish = async (blank: boolean) => {
    await click('開始清洗');
    const download = page.waitForEvent('download');
    await click('下載完整 XLSX');
    const sheet = XLSX.read(readFileSync(await (await download).path()), {
      type: 'buffer',
    }).Sheets['RapidMiner Data'];
    const rows = XLSX.utils.sheet_to_json<any[]>(sheet, {
      header: 1,
      defval: '',
    });
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveLength(25);
    for (let i = 1; i <= 3; i++) {
      expect(rows[i][10]).toBe(blank ? '' : '195' + (i - 1) + '-01-03');
      expect(rows[i][11]).toBe(rows[i][10]);
    }
    expect(rows[0].slice(10, 12)).toEqual(['出生日期', 'Clean_出生日期']);
  };
  await expect(btn('選擇檔案')).toBeVisible();
  await expect(btn('系統維護')).toHaveCount(0);
  await load(0);
  await expect(page.getByText(/缺少必要欄位：出生日期/)).toBeVisible();
  await expect(page.getByLabel('對應 出生日期')).toHaveCount(0);
  await expect(page.locator('.mapping-ux-empty')).toContainText(
    '沒有其他欄位可以對應',
  );
  await snap('A-缺欄');
  await map();
  await expect(btn('確認套用')).toBeDisabled();
  await click('讀取已發布範本');
  await expect(page.getByText(/尚無已啟用的範本/)).toBeVisible();
  await snap('B-無範本');
  await expect(btn('開始清洗')).toBeDisabled();
  await load(1);
  await map();
  await page.getByLabel('對應 出生日期').selectOption('生日');
  const verify = page.getByLabel('我已核對來源欄位與目標欄位的意思相同');
  await expect(btn('確認套用')).toBeDisabled();
  await expect(page.locator('.mapping-ux-evidence')).toContainText(
    '1950-01-03',
  );
  await verify.check();
  await click('確認套用');
  await pass();
  await finish(false);
  await page.goto('/');
  await load(2);
  await pass();
  await expect(page.getByLabel('整欄空白提醒')).toContainText(
    /出生日期.*3.3 筆空白/,
  );
  await finish(true);
  await page.goto('/');
  await load(3);
  await pass();
  await expect(page.getByLabel('整欄空白提醒')).toHaveCount(0);
  await finish(false);
  await page.goto('/');
  const wrong = XLSX.utils.book_new();
  const cols = requiredColumns
    .filter((c) => c !== '出生日期')
    .concat('建檔日期', '生日');
  XLSX.utils.book_append_sheet(
    wrong,
    XLSX.utils.aoa_to_sheet([
      cols,
      cols.map((c) =>
        c === '個案姓名'
          ? '測例小甲'
          : c === '建檔日期'
            ? '2026-01-01'
            : c === '生日'
              ? '1952-04-06'
              : '',
      ),
    ]),
    '示範',
  );
  await page.locator('#file').setInputFiles({
    name: '誤選示範.xlsx',
    buffer: XLSX.write(wrong, { type: 'buffer', bookType: 'xlsx' }),
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  await map();
  await page.getByLabel('對應 出生日期').selectOption('建檔日期');
  await expect(page.locator('.mapping-ux-warning')).toContainText(
    '可能不是出生日期',
  );
  await expect(btn('確認套用')).toBeDisabled();
  await expect(btn('開始清洗')).toBeDisabled();
  await page.locator('.mapping-ux-evidence').scrollIntoViewIfNeeded();
  await snap('H-誤選建檔日期');
  await verify.check();
  await page.getByLabel('對應 出生日期').selectOption('生日');
  await expect(verify).not.toBeChecked();
  await expect(btn('確認套用')).toBeDisabled();
  await expect(page.locator('.mapping-ux-evidence')).toContainText(
    '1952-04-06',
  );
  await verify.check();
  await click('確認套用');
  await pass();
  await click('開始清洗');
  const dl = page.waitForEvent('download');
  await click('下載完整 XLSX');
  const out = XLSX.read(readFileSync(await (await dl).path()), {
    type: 'buffer',
  }).Sheets['RapidMiner Data'];
  expect(out.K2.v).toBe('1952-04-06');
  expect(out.L2.v).toBe('1952-04-06');
  expect(out.Z1.v).toBe('建檔日期');
  expect(out.Z2.v).toBe('2026-01-01');
  admin = true;
  await page.goto('/');
  await click('系統維護');
  await page.setViewportSize({ width: 1280, height: 880 });
  await page.getByLabel('範本名稱').fill('日期可留空');
  await snap('C-維護首頁');
  await click('調整 Excel 欄位');
  await page.getByLabel('出生日期可留空').check();
  await page.getByLabel('出生日期別名').fill('生日');
  await page
    .locator('#field-出生日期')
    .getByRole('button', { name: '加入草稿' })
    .click();
  await snap('D-欄位設定');
  await click('儲存草稿');
  await expect(page.getByText(/^草稿完成，版本/)).toBeVisible();
  await expect(btn('發布此版本')).toBeDisabled();
  await click('試跑合成資料');
  await expect(page.getByText(/已驗證 3 筆/)).toBeVisible();
  const trial = page.getByLabel('試跑摘要');
  await expect(trial).toContainText('「生日」→「出生日期」');
  await expect(trial).toContainText('已驗證缺欄留空 性別、出生日期');
  await expect(trial).toContainText('完整資料的清洗值沒有改變');
  await snap('E-試跑');
  page.once('dialog', (d) => d.accept());
  await click('發布此版本');
  await expect(page.getByText(/發布完成/)).toBeVisible();
  await click('回到資料清洗');
  await expect(page.getByText('使用剛發布的範本')).toBeVisible();
  admin = false;
  await page.goto('/');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const i of [0, 1]) {
    await load(i);
    await map();
    await click('讀取已發布範本');
    await page.getByLabel('使用範本').selectOption({ index: 1 });
    if (i === 0) {
      await expect(btn('確認套用')).toBeDisabled();
      await page.getByLabel('出生日期本次留空').check();
      await expect(page.locator('.mapping-ux-summary')).toContainText(
        '3 筆出生日期將留空',
      );
      await expect(page.getByText('欄位驗證未通過')).toHaveCount(0);
      await snap('F-套用範本');
    } else await expect(page.getByLabel('對應 出生日期')).toHaveValue('生日');
    await click('確認套用');
    await pass();
    if (i === 0) {
      await expect(page.getByLabel('整欄空白提醒')).toHaveCount(0);
      await snap('G-確認後');
    }
    await finish(i === 0);
    await page.goto('/');
  }
  expect(calls.join(' ')).not.toMatch(
    /測例小甲|DEMO000|示範街|1950-01-03|1952-04-06|2026-01-01/,
  );
});
