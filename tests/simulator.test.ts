import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline } from '../src/templates.ts';
import { compareSimulation, simulate } from '../src/simulator.ts';

test('single synthetic value is processed by the cleaning engine and exposes each changed step', () => {
  const cfg = baseline();
  const result = compareSimulation('手機', '912-345-678', cfg, cfg);
  assert.equal(
    result.current.find((x) => x.field === 'Clean_手機')?.value,
    '0912345678',
  );
  assert.equal(
    result.modified.find((x) => x.field === 'Clean_手機')?.value,
    '0912345678',
  );
  assert.ok(result.trace.some((step) => step.order === 19));
  assert.ok(result.trace.some((step) => step.order === 20));
  assert.ok(result.changes.length === 0);
});

test('synthetic preview compares profiles, honors exclusions and preserves input config', () => {
  const previous = baseline();
  const cfg = { ...baseline(), excluded: { '20': ['Clean_手機'] } };
  const original = structuredClone(cfg);
  const result = compareSimulation('手機', '912345678', previous, cfg);
  assert.equal(
    result.current.find((x) => x.field === 'Clean_手機')?.value,
    '0912345678',
  );
  assert.equal(
    result.modified.find((x) => x.field === 'Clean_手機')?.value,
    '',
  );
  assert.ok(result.changes.some((x) => x.field === 'Clean_手機'));
  assert.deepEqual(cfg, original);
});

test('simulation validates the field and limits fabricated input length', () => {
  const cfg = baseline();
  assert.throws(() => simulate('Unknown', 'safe', cfg, cfg), /標準欄位/);
  assert.throws(() => simulate('手機', 'x'.repeat(81), cfg, cfg), /80 字/);
});

test('空白輸入仍能顯示試算，聯絡人只呈現相關欄且能追溯產生副本', () => {
  const base = baseline();
  for (const key of ['個案姓名', '手機', '聯絡人'])
    assert.equal(compareSimulation(key, '', base, base).modified[0]?.value, '');
  const r = compareSimulation('聯絡人', '虛構甲-0912345678', base, base);
  assert.equal(r.modified.length, 5);
  assert.ok(r.trace.some((t) => t.order === 30));
  assert.equal(
    r.modified.find((x) => x.field === 'Clean_聯絡人電話')?.value,
    '0912345678',
  );
});
