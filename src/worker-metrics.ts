import type { Row } from './engine';

export type ChangeMetrics = { changedRows: number; changedCells: number; changedColumns: string[]; changedRowIndexes: number[]; invalidPhoneCleared: number };
export type QualityMetrics = { rowCount: number; columnCount: number; missingByColumn: Record<string, number>; emptyRows: number; leadingWhitespaceByColumn: Record<string, number>; trailingWhitespaceByColumn: Record<string, number> };

/** Summary metrics shared by the Worker report and the synthetic benchmark. */
export function quality(rows: Row[], headers: string[]): QualityMetrics {
  const missingByColumn: Record<string, number> = Object.fromEntries(headers.map(h => [h, 0]));
  const leadingWhitespaceByColumn: Record<string, number> = Object.fromEntries(headers.map(h => [h, 0]));
  const trailingWhitespaceByColumn: Record<string, number> = Object.fromEntries(headers.map(h => [h, 0]));
  let emptyRows = 0;
  for (const row of rows) {
    let empty = true;
    for (const header of headers) {
      const value = row[header];
      if (value == null || value === '') missingByColumn[header] = (missingByColumn[header] ?? 0) + 1;
      else {
        empty = false;
        if (typeof value === 'string' && value.trim() !== value) {
          if (/^\s/.test(value)) leadingWhitespaceByColumn[header] = (leadingWhitespaceByColumn[header] ?? 0) + 1;
          if (/\s$/.test(value)) trailingWhitespaceByColumn[header] = (trailingWhitespaceByColumn[header] ?? 0) + 1;
        }
      }
    }
    if (empty) emptyRows++;
  }
  return { rowCount: rows.length, columnCount: headers.length, missingByColumn, emptyRows, leadingWhitespaceByColumn, trailingWhitespaceByColumn };
}

export function sourceColumn(outputColumn: string, sourceHeaders: string[]): string | undefined {
  const generated = outputColumn.replace(/^(?:Clean|Extracted)_/, '');
  if ((generated === '聯絡人姓名' || generated === '聯絡人電話') && sourceHeaders.includes('聯絡人')) {
    return '聯絡人';
  }
  return sourceHeaders.includes(generated) ? generated : undefined;
}

/** A changed cell is a generated Clean_/Extracted_ value that differs from its mapped source value. */
export function compareRows(input: Row[], output: Row[], sourceHeaders: string[], outputColumns: string[], contactExtractionClearedIndexes: number[] = []): ChangeMetrics {
  const generatedColumns = outputColumns.filter(h => /^(Clean|Extracted)_/.test(h));
  const mapped = generatedColumns.flatMap(column => {
    const source = sourceColumn(column, sourceHeaders);
    return source ? [{ column, source }] : [];
  });
  const changedColumnSet = new Set<string>();
  const changedRowIndexes: number[] = [];
  let changedCells = 0, invalidPhoneCleared = contactExtractionClearedIndexes.length;
  // Removed trailing rows are counted separately, not as changed cells.
  for (let i = 0; i < output.length; i++) {
    let rowChanged = false;
    for (const { column, source } of mapped) {
      const before = input[i]?.[source] ?? null;
      const after = output[i]?.[column] ?? null;
      if (before !== after) {
        changedCells++; changedColumnSet.add(column); rowChanged = true;
      }
      if (/^Clean_(?:連絡電話|手機)$/.test(column) && before != null && before !== '' && (after == null || after === '')) invalidPhoneCleared++;
    }
    // Contact phone is compared with the extracted value, not the whole contact text.
    // Extraction-stage clearances are counted separately from these final-stage clearances.
    const extracted = output[i]?.['Extracted_聯絡人電話'];
    const cleanedContact = output[i]?.['Clean_聯絡人電話'];
    if (outputColumns.includes('Extracted_聯絡人電話') && outputColumns.includes('Clean_聯絡人電話') && extracted != null && extracted !== '' && (cleanedContact == null || cleanedContact === '')) invalidPhoneCleared++;
    if (rowChanged) changedRowIndexes.push(i);
  }
  return { changedRows: changedRowIndexes.length, changedCells, changedColumns: [...changedColumnSet], changedRowIndexes, invalidPhoneCleared };
}

export function selectPreviewRows(rows: Row[], headers: string[], start: number, pageSize: number): Row[] {
  return rows.slice(start, start + pageSize).map(row => Object.fromEntries(headers.map(header => [header, row[header] ?? null])) as Row);
}
