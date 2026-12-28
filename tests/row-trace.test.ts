import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRows, requiredColumns, type Row } from '../src/engine.ts';
import { traceRow } from '../src/row-trace.ts';

const base = Object.fromEntries(
  requiredColumns.map((column) => [column, '']),
) as Row;

test('trace single synthetic row and returns only the requested output field changes', () => {
  const row = {
    ...base,
    個案姓名: ' 合成甲 ',
    手機: '912-345-678',
    聯絡人: '合成乙-0912345678',
  };
  const expected = cleanRows(requiredColumns, [row]).rows[0]!;
  const trace = traceRow({
    sourceRow: 4,
    sourceIndex: 2,
    field: 'Clean_手機',
    headers: requiredColumns,
    row,
    legacyRuleText: {},
    expected: expected.Clean_手機 ?? null,
  });
  assert.equal(trace.sourceRow, 4);
  assert.equal(trace.field, 'Clean_手機');
  assert.match(trace.reason, /結果相符/);
  assert.deepEqual(trace.steps, [
    { order: 2, field: 'Clean_手機', before: null, after: '912-345-678' },
    {
      order: 19,
      field: 'Clean_手機',
      before: '912-345-678',
      after: '912345678',
    },
    {
      order: 20,
      field: 'Clean_手機',
      before: '912345678',
      after: '0912345678',
    },
  ]);
  assert.ok(trace.steps.every((step) => step.field === 'Clean_手機'));
});

test('trace remaps the original row legacy text and fails closed on output mismatch', () => {
  const row = { ...base, 個案姓名: ' 合成甲 ', 聯絡人: '合成乙-0912345678' };
  const legacyRuleText = { 2: { 個案姓名: ' 合成甲 ' } };
  const expected = cleanRows(requiredColumns, [row], { 0: legacyRuleText[2]! })
    .rows[0]!;
  const verified = traceRow({
    sourceRow: 4,
    sourceIndex: 2,
    field: 'Clean_個案姓名',
    headers: requiredColumns,
    row,
    legacyRuleText,
    expected: expected.Clean_個案姓名 ?? null,
  });
  assert.equal(verified.steps.at(-1)?.after, expected.Clean_個案姓名);
  const mismatch = traceRow({
    sourceRow: 4,
    sourceIndex: 2,
    field: 'Clean_個案姓名',
    headers: requiredColumns,
    row,
    legacyRuleText,
    expected: '故意不符',
  });
  assert.deepEqual(mismatch.steps, []);
  assert.match(mismatch.reason, /人工核對/);
});

test('contact trace includes extraction and isolates the selected chain', () => {
  const row = {
    ...base,
    個案姓名: '其他欄位測試',
    聯絡人: '合成乙-0912345678',
  };
  const field = 'Clean_聯絡人電話';
  const expected = cleanRows(requiredColumns, [row]).rows[0]![field] ?? null;
  const trace = traceRow({
    sourceRow: 2,
    sourceIndex: 0,
    headers: requiredColumns,
    row,
    legacyRuleText: {},
    expected,
    field,
  });
  assert.ok(trace.steps.some((s) => s.field === 'Extracted_聯絡人電話'));
  assert.equal(trace.steps.at(-1)?.after, expected);
  assert.doesNotMatch(JSON.stringify(trace), /其他欄位測試/);
});

import { entries, status, sourceOf } from '../src/rule-catalog.ts';
import { operators, baseline } from '../src/templates.ts';
import { outputColumns } from '../src/engine.ts';
test('27 lessons cover each Replace once and map every output to its source', () => {
  assert.equal(entries.length, 27);
  assert.deepEqual(
    entries.flatMap((e) => e.orders),
    operators.filter((o) => o.class === 'replace').map((o) => o.order),
  );
  assert.deepEqual([...new Set(outputColumns.map(sourceOf))], requiredColumns);
  const cfg = baseline();
  assert.equal(status(cfg, [2]), '固定流程');
  assert.equal(status(cfg, [7]), '已啟用');
  cfg.excluded['7'] = ['Clean_居住地址'];
  assert.equal(status(cfg, [7]), '部分套用');
  assert.equal(status(cfg, [7], '居住地址'), '已停用');
});
