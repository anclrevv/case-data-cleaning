import { cleanRows, type Cell, type Row } from './engine.ts';
import type { LegacyRuleText } from './xlsx-escape';

export type RowTraceStep = {
  order: number;
  field: string;
  before: Cell;
  after: Cell;
};
export type RowTrace = {
  sourceRow: number;
  field: string;
  steps: RowTraceStep[];
  reason: string;
};

/** Re-run exactly one source row and expose only changes to the requested output field. */
export function traceRow(input: {
  sourceRow: number;
  field: string;
  headers: string[];
  row: Row;
  legacyRuleText: LegacyRuleText;
  sourceIndex: number;
  expected: Cell;
  profile?: import('./templates.ts').Active | null;
  blanks?: string[];
  leaveGenderBlank?: boolean;
}): RowTrace {
  const {
    sourceRow,
    field,
    headers,
    row,
    legacyRuleText,
    sourceIndex,
    expected,
    profile,
    blanks = [],
  } = input;
  const upstream =
    field === 'Clean_聯絡人姓名' || field === 'Clean_聯絡人電話'
      ? field.replace('Clean_', 'Extracted_')
      : field;
  const snapshots: Array<{ order: number; field: string; value: Cell }> = [];
  const result = cleanRows(
    headers,
    [row],
    legacyRuleText[sourceIndex] ? { 0: legacyRuleText[sourceIndex] } : {},
    {
      profile: profile?.config,
      leaveGenderBlank: input.leaveGenderBlank,
      blanks,
      onRuleStep: (order, _name, rows) => {
        const key = order < 30 ? upstream : field;
        snapshots.push({ order, field: key, value: rows[0]?.[key] ?? null });
      },
    },
  );
  const actual = result.rows[0]?.[field] ?? null;
  const steps: RowTraceStep[] = [];
  let before: Cell = row[field] ?? null;
  for (const snapshot of snapshots) {
    const after = snapshot.value;
    if (before !== after)
      steps.push({
        order: snapshot.order,
        field: snapshot.field,
        before,
        after,
      });
    before = after;
  }
  const matches = actual === expected && before === expected;
  return {
    sourceRow,
    field,
    steps: matches ? steps : [],
    reason: matches
      ? steps.length
        ? `本機重跑與結果相符。下方列出建立副本與改變內容的步驟。`
        : '這一欄未觀察到值變化，請核對原始資料。'
      : '單列重跑結果與目前清洗結果不一致，請人工核對。',
  };
}
