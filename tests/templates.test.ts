import test from 'node:test';
import assert from 'node:assert/strict';
import {
  baseline,
  exercise,
  operators,
  targets,
  mapWorkbook,
  suggestions,
  validateProfile,
} from '../src/templates.ts';
import { cleanRows, requiredColumns } from '../src/engine.ts';
const cfg = {
  ...baseline(),
  name: '合成範本',
  aliases: { 手機: ['行動電話', '行動'] },
  optional: ['性別', '里別'],
};
test('36 條規則對照及欄位排除保留原始資料', () => {
  const replace = operators.filter((x) => x.class === 'replace');
  assert.equal(replace.length, 36);
  for (const op of replace) {
    const fields = targets(op);
    assert.ok(fields.length);
    const changed = { ...cfg, excluded: { [op.order]: fields } };
    assert.equal(exercise(changed).length, 3);
  }
  assert.ok(
    exercise({ ...cfg, excluded: { '20': ['Clean_手機'] } }).some(
      (x) => x.changes.length,
    ),
  );
});
test('拒絕未知算子、欄位、重複和保留欄名', () => {
  for (const bad of [
    { order: [] },
    { optional: ['個案姓名'] },
    { excluded: { '99': [] } },
    { excluded: { '3': ['個案姓名'] } },
    { aliases: { 手機: ['區別'] } },
    { aliases: { 手機: ['Clean_手機'] } },
    { aliases: { 手機: ['行動'], 區別: ['行動'] } },
    { data: [] },
  ]) {
    assert.throws(() =>
      validateProfile({
        ...cfg,
        ...bad,
      } as import('../src/templates.ts').Profile),
    );
  }
});
test('歧義與重複使用需阻擋，工作副本同步欄名、文字來源和數值格式', () => {
  const raw = {
    sheetName: '合成',
    warnings: [],
    headers: [
      ...requiredColumns.filter((k) => !['手機', '里別', '性別'].includes(k)),
      '行動電話',
      '附註',
    ],
    rows: [{ 個案姓名: '虛構', 行動電話: 912345678, 附註: '保留' }],
    legacyRuleText: { 0: { 行動電話: '912345678' } },
    formatMetadata: {
      date1904: true,
      numberFormats: [{ row: 0, column: '行動電話', format: '0000000000' }],
    },
  };
  assert.deepEqual(suggestions([...raw.headers, '行動'], cfg), {});
  assert.throws(() =>
    mapWorkbook(raw, cfg, { 手機: '行動電話', 性別: '行動電話' }, ['里別']),
  );
  assert.throws(() =>
    mapWorkbook(raw, cfg, { 手機: '個案姓名' }, ['性別', '里別']),
  );
  const m = mapWorkbook(raw, cfg, suggestions(raw.headers, cfg), [
    '性別',
    '里別',
  ]);
  assert.equal(m.formatMetadata.numberFormats[0].column, '手機');
  assert.equal(m.legacyRuleText[0].手機, '912345678');
  assert.equal(raw.rows[0].行動電話, 912345678);
  const out = cleanRows(m.headers, m.rows, m.legacyRuleText, {
    profile: cfg,
    blanks: m.blank,
  });
  assert.equal(out.rows[0].Clean_手機, '0912345678');
  assert.equal(out.rows[0].性別, null);
  assert.equal(out.columns.at(-1), '附註');
});

import { verifyImportSettings } from '../src/templates.ts';
import { compareWorkbook } from '../src/compare.ts';
test('發布前逐一走過別名、缺欄及原始值驗證', () => {
  assert.deepEqual(verifyImportSettings(cfg), { aliases: 2, optional: 2 });
  const aliases = Object.fromEntries(
    requiredColumns.map((name, i) => [
      name,
      Array.from({ length: 10 }, (_, j) => '欄' + i + '_' + j),
    ]),
  );
  assert.deepEqual(
    verifyImportSettings({
      ...cfg,
      aliases,
      optional: requiredColumns.slice(1),
    }),
    { aliases: 110, optional: 10 },
  );
  assert.throws(() => exercise({ ...cfg, aliases: { 手機: ['性別'] } }));
});
test('兩版本以草稿映射同份檔案，缺欄需確認且歧義不可默認留空', () => {
  const headers = requiredColumns
    .filter((k) => k !== '里別')
    .map((k) => (k === '手機' ? '行動' : k));
  const file = {
    headers,
    rows: [{ 個案姓名: '虛構甲', 行動: '912345678' }],
    sheetName: '合成',
    warnings: [],
    legacyRuleText: {},
    formatMetadata: { date1904: false, numberFormats: [] },
  };
  assert.throws(() => compareWorkbook(file, baseline(), cfg), /確認/);
  const result = compareWorkbook(file, baseline(), cfg, true);
  assert.deepEqual(result.blankNames, ['里別']);
  assert.equal(result.mappingCount, 1);
  assert.equal(result.changedCells, 0);
  assert.throws(
    () =>
      compareWorkbook(
        { ...file, headers: [...headers, '行動電話'] },
        baseline(),
        { ...cfg, optional: ['里別', '手機'] },
        true,
      ),
    /多個/,
  );
  assert.throws(
    () => compareWorkbook(file, baseline(), baseline(), true),
    /缺少/,
  );
});
