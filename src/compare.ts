import { cleanRows, outputColumns, requiredColumns } from './engine.ts';
import type { ParsedWorkbook } from './xlsx-io.ts';
import { mapWorkbook, suggestions, type Profile } from './templates.ts';

export type CompareRequest = {
  before: Profile;
  after: Profile;
  buffer: ArrayBuffer;
  allowBlank?: boolean;
};
export type Difference = {
  row: number;
  field: string;
  before: string;
  after: string;
};
export type Comparison = {
  mappingCount: number;
  blankNames: string[];
  orderChanges: number;
  retained: number;
  removed: number;
  changedRows: number;
  changedCells: number;
  phoneDelta: number;
  examples: Difference[];
};
export type CompareResponse = { report: Comparison } | { error: string };

// Keep the draft's mapping identical for both runs, isolating rule changes.
// Only explicit consent can simulate per-file blanks. Never guess between two candidates.
export function compareWorkbook(
  file: ParsedWorkbook,
  before: Profile,
  after: Profile,
  allowBlank = false,
): Comparison {
  if (
    file.rows.length > 10000 ||
    file.rows.length * file.headers.length > 200000
  )
    throw Error('雙版本比對上限為一萬列及二十萬格，請使用較小的測試檔。');
  const mapping = suggestions(file.headers, after);
  const blank = requiredColumns.filter(
    (k) => !file.headers.includes(k) && !mapping[k],
  );
  for (const k of blank) {
    if (after.aliases[k]?.some((name) => file.headers.includes(name)))
      throw Error(
        '「' + k + '」有多個符合的別名，請使用只有一個對應欄的測試檔。',
      );
    if (!after.optional.includes(k))
      throw Error('缺少「' + k + '」，請先回欄位與別名設定對應。');
  }
  if (blank.length && !allowBlank)
    throw Error(
      '缺少「' + blank.join('、') + '」，請確認允許模擬留空後再選檔。',
    );
  const { headers, rows, legacyRuleText } = mapWorkbook(
    file,
    after,
    mapping,
    blank,
  );
  const old = cleanRows(headers, rows, legacyRuleText, {
    profile: before,
    blanks: blank,
  });
  const next = cleanRows(headers, rows, legacyRuleText, {
    profile: after,
    blanks: blank,
  });
  if (old.rows.length !== next.rows.length) throw Error('版本間列數不符');
  const result: Comparison = {
    mappingCount: Object.keys(mapping).length,
    blankNames: blank,
    orderChanges: next.columns.filter((field, i) => old.columns[i] !== field)
      .length,
    retained: next.rows.length,
    removed: next.removedTrailingRows,
    changedRows: 0,
    changedCells: 0,
    phoneDelta: 0,
    examples: [],
  };
  for (let i = 0; i < next.rows.length; i++) {
    let changed = false;
    for (const field of outputColumns) {
      const a = old.rows[i][field],
        b = next.rows[i][field];
      if (a === b) continue;
      result.changedCells++;
      changed = true;
      if (/^Clean_(連絡電話|手機|聯絡人電話)$/.test(field)) {
        result.phoneDelta +=
          Number(b == null || b === '') - Number(a == null || a === '');
      }
      const show = (v: unknown) =>
        v == null ? '缺值' : v === '' ? '空字串' : String(v);
      if (result.examples.length < 20)
        result.examples.push({
          row: i + 2,
          field,
          before: show(a),
          after: show(b),
        });
    }
    if (changed) result.changedRows++;
  }
  return result;
}
