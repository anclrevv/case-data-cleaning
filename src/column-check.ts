import type { Row } from './engine.ts';

const SAMPLE_LIMIT = 3;
const SAMPLE_LENGTH = 80;
const whitespaceOnly = /^[\p{White_Space}\uFEFF]*$/u;

function isEmpty(value: Row[string] | undefined): boolean {
  return (
    value == null || (typeof value === 'string' && whitespaceOnly.test(value))
  );
}

function sampleText(value: Exclude<Row[string], null>): string {
  const text = String(value);
  return text.length > SAMPLE_LENGTH
    ? `${text.slice(0, SAMPLE_LENGTH)}…`
    : text;
}

/** Summarize column completeness without exposing more than three short samples per extra column. */
export function inspectColumns(
  headers: string[],
  rows: Row[],
  standardColumns: readonly string[],
  intentionallyBlank: readonly string[] = [],
): { emptyColumns: string[]; samples: Record<string, string[]> } {
  const blank = new Set(intentionallyBlank);
  const emptyColumns =
    rows.length === 0
      ? []
      : standardColumns.filter(
          (column) =>
            headers.includes(column) &&
            !blank.has(column) &&
            rows.every((row) => isEmpty(row[column])),
        );

  const standard = new Set(standardColumns);
  const missingTargets = standardColumns.filter(
    (column) => !headers.includes(column) && !blank.has(column),
  );
  const sampleEntries: [string, string[]][] = [];
  if (missingTargets.length === 0) return { emptyColumns, samples: {} };
  for (const header of headers) {
    if (standard.has(header) || /^(Clean|Extracted)_/.test(header)) continue;
    const values: string[] = [];
    for (const row of rows) {
      const value = row[header];
      if (isEmpty(value)) continue;
      values.push(sampleText(value!));
      if (values.length === SAMPLE_LIMIT) break;
    }
    if (values.length) sampleEntries.push([header, values]);
  }
  // fromEntries safely creates own properties for names such as __proto__ and toString.
  return { emptyColumns, samples: Object.fromEntries(sampleEntries) };
}
