import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRows, quality, selectPreviewRows } from '../src/worker-metrics.ts';
import type { Row } from '../src/engine.ts';

test('相同來源/清洗值回報零變更且保留所有列', () => {
  const input: Row[] = [{ 手機: '0912345678', 聯絡人: '甲' }, { 手機: null, 聯絡人: null }];
  const output: Row[] = [{ ...input[0], Clean_手機: '0912345678', Clean_聯絡人姓名: '甲' }, { ...input[1], Clean_手機: null, Clean_聯絡人姓名: null }];
  const metrics = compareRows(input, output, ['手機', '聯絡人'], ['手機', 'Clean_手機', 'Clean_聯絡人姓名']);
  assert.equal(metrics.changedRows, 0);
  assert.equal(metrics.changedCells, 0);
  assert.deepEqual(metrics.changedRowIndexes, []);
  assert.equal(metrics.invalidPhoneCleared, 0);
  assert.equal(input.length, output.length);
});

test('變更列/格/欄與無效電話清空按來源逐列計算', () => {
  const input: Row[] = [
    { 手機: '912345678', 聯絡人: '甲' },
    { 手機: '未知', 聯絡人: '乙' },
    { 手機: null, 聯絡人: null },
  ];
  const output: Row[] = [
    { ...input[0], Clean_手機: '0912345678', Clean_聯絡人姓名: '甲' },
    { ...input[1], Clean_手機: null, Clean_聯絡人姓名: '乙' },
    { ...input[2], Clean_手機: null, Clean_聯絡人姓名: null },
  ];
  const metrics = compareRows(input, output, ['手機', '聯絡人'], ['手機', 'Clean_手機', 'Clean_聯絡人姓名']);
  assert.equal(metrics.changedRows, 2);
  assert.equal(metrics.changedCells, 2);
  assert.deepEqual(metrics.changedColumns, ['Clean_手機']);
  assert.deepEqual(metrics.changedRowIndexes, [0, 1]);
  assert.equal(metrics.invalidPhoneCleared, 1);
  assert.equal(input.length, output.length);
  // changedOnly shares row indices between original and cleaned views; selected previews contain only requested columns.
  const indexes = metrics.changedRowIndexes;
  assert.deepEqual(selectPreviewRows(indexes.map(i => input[i]!), ['手機'], 0, 20), [{ 手機: '912345678' }, { 手機: '未知' }]);
  assert.deepEqual(selectPreviewRows(indexes.map(i => output[i]!), ['Clean_手機'], 0, 20), [{ Clean_手機: '0912345678' }, { Clean_手機: null }]);
  assert.deepEqual(Object.keys(selectPreviewRows(output, ['Clean_手機'], 0, 1)[0]!), ['Clean_手機']);
});

test('品質統計按來源欄位計算缺漏、空列與首尾空白', () => {
  const rows: Row[] = [
    { 姓名: ' 甲', 電話: '0912 ' },
    { 姓名: '', 電話: null },
    { 姓名: null, 電話: '' },
    { 姓名: '乙', 電話: '02-1234' },
  ];
  assert.deepEqual(quality(rows, ['姓名', '電話']), {
    rowCount: 4,
    columnCount: 2,
    missingByColumn: { 姓名: 2, 電話: 2 },
    emptyRows: 2,
    leadingWhitespaceByColumn: { 姓名: 1, 電話: 0 },
    trailingWhitespaceByColumn: { 姓名: 0, 電話: 1 },
  });
});

test('預覽分頁保留 null 欄位並將頁碼範圍限制在輸入資料內', () => {
  const rows: Row[] = [{ A: 1 }, { A: null }, { A: 3 }];
  assert.deepEqual(selectPreviewRows(rows, ['A', 'B'], 1, 1), [{ A: null, B: null }]);
  assert.deepEqual(selectPreviewRows(rows, ['A'], 99, 2), []);
});

test('聯絡人電話的清空僅比較非空擷取值，不把原始聯絡人姓名當電話', () => {
 const input: Row[]=[{聯絡人:'虛構甲-123456'}, {聯絡人:'虛構乙'}, {聯絡人:'虛構丙-0912345678'}];
 const output: Row[]=[
  {...input[0],Extracted_聯絡人電話:'123456',Clean_聯絡人電話:''},
  {...input[1],Extracted_聯絡人電話:'',Clean_聯絡人電話:''},
  {...input[2],Extracted_聯絡人電話:'0912345678',Clean_聯絡人電話:'0912345678'},
 ];
 const result=compareRows(input,output,['聯絡人'],['聯絡人','Extracted_聯絡人電話','Clean_聯絡人電話']);
 assert.equal(result.invalidPhoneCleared,1);
});

test('額外的聯絡人姓名與電話欄不改變衍生欄位的來源對照', () => {
  const input: Row[] = [{ 聯絡人: '虛構甲-0912345678', 聯絡人姓名: '虛構甲', 聯絡人電話: '0912345678' }];
  const output: Row[] = [{ ...input[0], Clean_聯絡人姓名: '虛構甲', Clean_聯絡人電話: '0912345678' }];
  const result = compareRows(input, output, ['聯絡人', '聯絡人姓名', '聯絡人電話'], ['Clean_聯絡人姓名', 'Clean_聯絡人電話']);
  assert.equal(result.changedRows, 1);
  assert.equal(result.changedCells, 2);
  assert.deepEqual(result.changedColumns, ['Clean_聯絡人姓名', 'Clean_聯絡人電話']);
});

test('聯絡人擷取階段清空計入電話統計且不重複計數', () => {
 const input: Row[] = [{聯絡人:'虛構甲',手機:'123'}, {聯絡人:'虛構乙-0912345678',手機:'0912345678'}];
 const output: Row[] = [
  {...input[0], Extracted_聯絡人電話:'', Clean_聯絡人電話:'', Clean_手機:''},
  {...input[1], Extracted_聯絡人電話:'0912345678', Clean_聯絡人電話:'0912345678', Clean_手機:'0912345678'},
 ];
 const result = compareRows(input,output,['聯絡人','手機'],['Extracted_聯絡人電話','Clean_聯絡人電話','Clean_手機'],[0]);
 assert.equal(result.invalidPhoneCleared,2);
});
