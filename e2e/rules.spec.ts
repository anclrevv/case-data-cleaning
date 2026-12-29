import { test, expect } from './fixtures';
import * as XLSX from 'xlsx';
import { baseline } from '../src/templates';
import { requiredColumns } from '../src/engine';

test('行動版教學六個入口、十一欄對照、合併算子和本機試算', async ({ page }) => {
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click();
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  await click('清洗規則');
  await expect(page.locator('.rg-home button')).toHaveCount(6);
  await click('清洗流程總覽');
  await expect(page.locator('.lesson-flow > li')).toHaveCount(10);
  await click('常見問題與排除');
  await expect(page.locator('.lesson-question')).toHaveCount(20);
  await click('清洗規則一覽');
  await expect(page.locator('.rg-card')).toHaveCount(27);
  await click('查看 10 個算子');
  await expect(page.locator('.rules tbody tr')).toHaveCount(10);
  await click('欄位清洗說明');
  for (const col of requiredColumns) {
    await page.getByLabel('教學欄位').selectOption(col);
    await expect(page.locator('.rg-output')).toHaveCount(
      col === '聯絡人' ? 5 : 2,
    );
  }
  await click('清洗模擬器');
  await page.getByLabel('教學欄位').selectOption('手機');
  const sent: string[] = [];
  page.on('request', (r) => sent.push(r.url()));
  await click('位數不足');
  await expect(page.locator('.rg-tint')).toContainText('清空原因');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  expect(sent).toEqual([]);
});
test('查閱其他版本不改變本次範本或單筆清空原因', async ({ page }) => {
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click();
  let id = 7;
  await page.route('**/api/profiles', (r) =>
    r.fulfill({
      json: [
        {
          key: 'demo',
          id,
          config: {
            ...baseline(),
            name: '合成範本',
            excluded: id === 7 ? { '20': ['Clean_手機'] } : {},
          },
        },
      ],
    }),
  );
  await page.goto('/');
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      requiredColumns,
      requiredColumns.map((c) =>
        c === '個案姓名' ? '本機測例' : c === '手機' ? '912345678' : '',
      ),
    ]),
    '合成',
  );
  const sent: string[] = [];
  page.on('request', (r) => {
    if (
      r.method() !== 'GET' ||
      /本機測例|912345678|demo.xlsx/.test(decodeURIComponent(r.url()))
    )
      sent.push(r.method());
  });
  await page.locator('#file').setInputFiles({
    name: 'demo.xlsx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }),
  });
  await page.locator('.mapping summary').click();
  await click('讀取已發布範本');
  await page.getByLabel('使用範本').selectOption('7');
  await click('確認套用');
  await click('開始清洗');
  const explain = page.getByRole('button', { name: /查看原因.*Clean_手機/ });
  await explain.click();
  await expect(page.getByRole('dialog')).toContainText('清空原因');
  await expect(page.getByRole('dialog')).not.toContainText('本機測例');
  await click('查看相關清洗規則');
  await expect(page.getByLabel('檢視版本')).toHaveValue('current');
  await expect(page.locator('.rg-versions')).toContainText('1 項差異');
  id = 8;
  await click('讀取已發布範本');
  await page.getByLabel('檢視版本').selectOption('8');
  await expect(page.locator('.rg-versions')).toContainText('0 項差異');
  await click('← 清洗結果');
  await explain.click();
  await expect(page.getByRole('dialog')).toContainText('清空原因');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(sent).toEqual([]);
});
test('關於系統呈現架構及資料邊界', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '關於系統', exact: true }).click();
  await expect(page.locator('.about-page')).toContainText('系統架構');
  await expect(page.locator('.about-page')).not.toContainText(/Access/i);
  await expect(page.locator('.about-layers')).toContainText('Worker');
});

test('關於系統的步驟標題與說明不重疊，架構圖不溢出', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '關於系統', exact: true }).click();
  const steps = page.locator('.about-steps li');
  await expect(steps).toHaveCount(4);
  for (const width of [320, 390, 700, 701, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const layout = await steps.evaluateAll((items) =>
      items.map((item) => {
        const [title, body] = Array.from(item.children);
        const a = title.getBoundingClientRect(),
          b = body.getBoundingClientRect();
        return (
          title.scrollHeight <= title.clientHeight + 1 &&
          title.scrollWidth <= title.clientWidth + 1 &&
          (a.right <= b.left || a.bottom <= b.top) &&
          b.bottom <= item.getBoundingClientRect().bottom + 1
        );
      }),
    );
    expect(layout, '步驟尺寸 ' + width).toEqual([true, true, true, true]);
    expect(
      await page
        .locator('.about-flow')
        .evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            el.scrollHeight <= el.clientHeight + 1,
        ),
    ).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});
