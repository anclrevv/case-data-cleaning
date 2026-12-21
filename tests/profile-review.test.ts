import test from 'node:test';
import assert from 'node:assert/strict';
import { changes, fieldIssues } from '../src/profile-review.ts';
import { baseline, validateProfile } from '../src/templates.ts';
import { history, RefreshRequired } from '../src/auth-client/settings.ts';

const sample = { ...baseline(), name: '合成範本' };
test('實際差異忽略已還原的空選項與集合順序，保留移除內容與欄序', () => {
  const before = {
    ...sample,
    aliases: { 區別: ['行政區'] },
    optional: ['里別', '性別'],
  };
  assert.deepEqual(
    changes(before, {
      ...before,
      aliases: { ...before.aliases, 手機: [] },
      excluded: { 3: [] },
      optional: ['性別', '里別'],
    }),
    [],
  );
  const next = { ...before, aliases: {}, order: [...before.order] };
  [next.order[0], next.order[1]] = [next.order[1], next.order[0]];
  const delta = changes(before, next);
  assert.equal(delta.length, 3);
  assert.deepEqual(delta[0], { label: '區別別名', from: '行政區', to: '無' });
});
test('別名問題標出兩個衝突欄，且與後端驗證一致', () => {
  for (const aliases of [
    { 手機: ['聯繫'], 連絡電話: ['聯繫'] },
    { 手機: ['行動', '行動'] },
    { 手機: ['Clean_地址'] },
    { 手機: [''] },
    { 手機: ['手機'] },
    { 手機: [' 行動'] },
  ]) {
    const cfg = { ...sample, aliases } as typeof sample;
    assert.equal(
      Object.keys(fieldIssues(cfg)).length,
      Object.keys(aliases).length,
    );
    assert.throws(() => validateProfile(cfg));
  }
});
test('後端未確認寫入、版本衝突、讀回失敗及讀回其他版本都不能顯示操作成功', async (t) => {
  const edit = {
    key: 'demo',
    action: 'draft' as const,
    base: 0,
    config: sample,
    source: null,
  };
  const send = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ok: true }),
  );
  await assert.rejects(history(edit), RefreshRequired);
  send.mock.mockImplementation(async () => Response.json({}, { status: 409 }));
  await assert.rejects(history(edit), RefreshRequired);
  send.mock.mockImplementationOnce(async () =>
    Response.json({ ok: true, id: 9 }),
  );
  await assert.rejects(history(edit), /v9 已寫入，但清單更新失敗/);
  send.mock.mockImplementationOnce(async () =>
    Response.json({ ok: true, id: 9 }),
  );
  send.mock.mockImplementation(async () =>
    Response.json([{ key: 'demo', id: 10 }]),
  );
  await assert.rejects(history(edit), /最新版本又有變更/);
});

import { compareWorkbook } from '../src/compare.ts';
import { requiredColumns } from '../src/engine.ts';
test('只移欄時比對分開計算欄序和資料格', () => {
  const order = sample.order.slice();
  [order[0], order[1]] = [order[1], order[0]];
  const result = compareWorkbook(
    {
      sheetName: '合成',
      headers: requiredColumns,
      rows: [{ 個案姓名: '虛構' }],
      warnings: [],
      legacyRuleText: {},
      formatMetadata: { date1904: false, numberFormats: [] },
    },
    sample,
    { ...sample, order },
  );
  assert.equal(result.changedCells, 0);
  assert.equal(result.orderChanges, 2);
});
