import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectColumns } from '../src/column-check.ts';

test('detects present standard columns that are entirely blank, including Unicode whitespace', () => {
  const result = inspectColumns(
    ['出生日期', '手機', '區別'],
    [
      { 出生日期: '　', 手機: 0, 區別: false },
      { 出生日期: '\u00a0\u3000', 手機: 0, 區別: false },
    ],
    ['出生日期', '手機', '區別', '性別'],
  );
  assert.deepEqual(result.emptyColumns, ['出生日期']);
  assert.deepEqual(result.samples, {});
});

test('excludes intentionally blank or absent columns and does not report zero-row data', () => {
  assert.deepEqual(
    inspectColumns(
      ['個案姓名'],
      [{ 個案姓名: '合成甲' }],
      ['個案姓名', '性別'],
      ['性別'],
    ).emptyColumns,
    [],
  );
  assert.deepEqual(
    inspectColumns(['個案姓名'], [], ['個案姓名', '性別']).emptyColumns,
    [],
  );
});

test('returns at most three bounded non-empty values for extra source columns', () => {
  const result = inspectColumns(
    ['出生日期', '建檔日期'],
    [
      { 出生日期: '', 建檔日期: '2026-01-01' },
      { 出生日期: null, 建檔日期: '2026-01-02' },
      { 出生日期: '', 建檔日期: '2026-01-03' },
      { 出生日期: '', 建檔日期: '2026-01-04' },
      { 出生日期: '', 建檔日期: 'x'.repeat(120) },
    ],
    ['出生日期', '手機'],
  );
  assert.deepEqual(result.emptyColumns, ['出生日期']);
  assert.deepEqual(result.samples['建檔日期'], [
    '2026-01-01',
    '2026-01-02',
    '2026-01-03',
  ]);
  assert.ok(
    Object.values(result.samples).every((values) =>
      values.every((value) => value.length <= 81),
    ),
  );
});

test('omits samples when no standard field is missing and safely preserves unusual header keys', () => {
  const applied = inspectColumns(
    ['個案姓名', '建檔日期'],
    [{ 個案姓名: '合成甲', 建檔日期: '2026-01-01' }],
    ['個案姓名'],
  );
  assert.deepEqual(applied.samples, {});

  const row = Object.fromEntries([
    ['個案姓名', '合成甲'],
    ['__proto__', '合成值'],
    ['toString', '另一合成值'],
  ]);
  const samples = inspectColumns(
    ['個案姓名', '__proto__', 'toString'],
    [row],
    ['個案姓名', '性別'],
  ).samples;
  assert.equal(Object.hasOwn(samples, '__proto__'), true);
  assert.equal(Object.hasOwn(samples, 'toString'), true);
  assert.deepEqual(samples['__proto__'], ['合成值']);
  assert.deepEqual(samples.toString, ['另一合成值']);
});
