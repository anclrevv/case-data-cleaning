import { cleanRows, requiredColumns, type Row } from './engine.ts';
import type { Profile } from './templates.ts';

export type SimulationChange = {
  field: string;
  before: string | number | boolean | null;
  after: string | number | boolean | null;
};
export type SimulationStep = {
  order: number;
  name: string;
  changes: SimulationChange[];
};
export type SimulationResult = {
  after: SimulationChange[];
  steps: SimulationStep[];
  columns: string[];
};

const displayFields = (field: string) =>
  field === '聯絡人'
    ? [
        '聯絡人',
        'Extracted_聯絡人姓名',
        'Clean_聯絡人姓名',
        'Extracted_聯絡人電話',
        'Clean_聯絡人電話',
      ]
    : [field, `Clean_${field}`];
function resultFor(
  profile: Profile,
  field: string,
  value: string,
  onRuleStep?: (order: number, name: string, rows: Row[]) => void,
) {
  const input = Object.fromEntries(
    requiredColumns.map((name) => [
      name,
      name === field
        ? value
        : name === '個案姓名' || name === '區別'
          ? '合成'
          : '',
    ]),
  ) as Row;
  const out = cleanRows(requiredColumns, [input], {}, { profile, onRuleStep });
  return { row: out.rows[0]!, columns: out.columns };
}
function difference(a: Row, b: Row, fields: string[]): SimulationChange[] {
  return fields
    .filter((field) => a[field] !== b[field])
    .map((field) => ({
      field,
      before: a[field] ?? null,
      after: b[field] ?? null,
    }));
}
function check(field: string, value: string) {
  if (!requiredColumns.includes(field) || value.length > 80)
    throw new Error('請選擇標準欄位並輸入 80 字以內的虛構值。');
}

/** Uses the production cleaning engine on one wholly synthetic row. */
export function compareSimulation(
  field: string,
  value: string,
  previous: Profile,
  cfg: Profile,
) {
  check(field, value);
  const oldResult = resultFor(previous, field, value);
  const tracked = displayFields(field),
    steps: SimulationStep[] = [];
  const initial: Row = Object.fromEntries(
    tracked.map((name) => [
      name,
      name === field || /^(?:Clean|Extracted)_/.test(name) ? value : null,
    ]),
  );
  let prior = initial;
  const newResult = resultFor(cfg, field, value, (order, name, rows) => {
    const next = rows[0]!;
    const changes = difference(prior, next, tracked);
    if (changes.length) steps.push({ order, name, changes });
    prior = next;
  });
  const fields = tracked;
  return {
    current: fields.map((name) => ({
      field: name,
      value: oldResult.row[name] ?? null,
    })),
    modified: fields.map((name) => ({
      field: name,
      value: newResult.row[name] ?? null,
    })),
    changes: difference(oldResult.row, newResult.row, fields),
    trace: steps,
  };
}

export function simulate(
  field: string,
  value: string,
  previous: Profile,
  cfg: Profile,
): SimulationResult {
  const result = compareSimulation(field, value, previous, cfg);
  return {
    after: result.changes,
    steps: result.trace,
    columns: result.modified.map((item) => item.field),
  };
}
