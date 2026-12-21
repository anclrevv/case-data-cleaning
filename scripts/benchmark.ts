import * as XLSX from 'xlsx';
import { cleanRows, requiredColumns, validateSchema, type Row } from '../src/engine.ts';
import { compareRows, quality } from '../src/worker-metrics.ts';
import { performance } from 'node:perf_hooks';

const defaultSizes = [100, 1_000, 10_000];
const maxRows = 100_000;
const args = process.argv.slice(2);
const includeLarge = args.includes('--include-large');
const requested = args.filter(a => /^\d+$/.test(a)).map(Number);
const sizes = requested.length ? requested : (includeLarge ? [...defaultSizes, 50_000, 100_000] : defaultSizes);
if (sizes.some(n => !Number.isSafeInteger(n) || n < 1 || n > maxRows)) {
  throw new Error(`列數需介於 1 至 ${maxRows}。`);
}
if (!includeLarge && sizes.some(n => n > 10_000)) {
  throw new Error('超過 10,000 筆需明確加上 --include-large；建議使用專用測試機。');
}

function makeRow(i: number): Row {
  return {
    個案姓名: i % 10 === 0 ? ` 虛構測試${i} ` : `虛構測試${i}`, 性別: i % 2 ? '女' : '男', 區別: '測試區', 里別: '測試里',
    身分證字號: `TEST-${i}`, 出生日期: 1100101 + i % 10000,
    連絡電話: '04-12345678', 手機: '0912345678', 居住地址: `測試路${i}號`,
    戶籍地址: `測試街${i}號`, 聯絡人: `虛構聯絡人${i}`,
  };
}
function measure<T>(fn: () => T): { value: T; ms: number } {
  const start = performance.now();
  const value = fn();
  return { value, ms: +(performance.now() - start).toFixed(2) };
}
const baseline = process.memoryUsage();
const results = [];
for (const rows of sizes) {
  if (global.gc) global.gc();
  const totalStart = performance.now();
  const before = process.memoryUsage();
  const data = Array.from({ length: rows }, (_, i) => makeRow(i));
  const schema = measure(() => validateSchema(requiredColumns));
  const inputQuality = measure(() => quality(data, requiredColumns));
  const cleaned = measure(() => cleanRows(requiredColumns, data));
  const comparisons = measure(() => compareRows(data, cleaned.value.rows, requiredColumns, cleaned.value.columns, cleaned.value.contactExtractionClearedIndexes));
  const outputQuality = measure(() => quality(cleaned.value.rows, cleaned.value.columns));
  const count = (values: Record<string, number>) => Object.values(values).reduce((sum, value) => sum + value, 0);
  const xlsxPrep = measure(() => {
    const sheet = XLSX.utils.json_to_sheet(data, { header: requiredColumns });
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Synthetic');
    return book;
  });
  const write = measure(() => XLSX.write(xlsxPrep.value, { type: 'buffer', bookType: 'xlsx' }) as Buffer);
  const parse = measure(() => {
    const parsedBook = XLSX.read(write.value, { type: 'buffer' });
    return XLSX.utils.sheet_to_json(parsedBook.Sheets.Synthetic!, { defval: null }) as Row[];
  });
  const endToEndMs = +(performance.now() - totalStart).toFixed(2);
  results.push({
    rows, columns: requiredColumns.length,
    schemaMs: schema.ms, schemaErrors: schema.value.length,
    inputQualityMs: inputQuality.ms, outputQualityMs: outputQuality.ms,
    inputLeadingWhitespaceCells: count(inputQuality.value.leadingWhitespaceByColumn),
    inputTrailingWhitespaceCells: count(inputQuality.value.trailingWhitespaceByColumn),
    outputLeadingWhitespaceCells: count(outputQuality.value.leadingWhitespaceByColumn),
    outputTrailingWhitespaceCells: count(outputQuality.value.trailingWhitespaceByColumn),
    inputMissingCells: count(inputQuality.value.missingByColumn), outputMissingCells: count(outputQuality.value.missingByColumn),
    inputEmptyRows: inputQuality.value.emptyRows, outputEmptyRows: outputQuality.value.emptyRows,
    compareRowsMs: comparisons.ms,
    cleanMs: cleaned.ms, rules: cleaned.value.stats.length,
    xlsxPrepareMs: xlsxPrep.ms,
    xlsxWriteMs: write.ms, xlsxBytes: write.value.byteLength,
    xlsxParseMs: parse.ms, parsedRows: parse.value.length,
    totalMs: endToEndMs,
    heapUsedDeltaBytes: process.memoryUsage().heapUsed - before.heapUsed,
    rssDeltaBytes: process.memoryUsage().rss - before.rss,
  });
  if (parse.value.length !== rows) throw new Error(`Parsed ${parse.value.length} rows; expected ${rows}`);
  if (cleaned.value.rows.length !== rows) throw new Error('Clean row count mismatch');
  // Release references before the next scale; Node reclaims them as needed.
  void data; void cleaned; void xlsxPrep; void write; void parse; void inputQuality; void outputQuality; void comparisons;
}
console.log(JSON.stringify({
  environment: { node: process.version, platform: process.platform, arch: process.arch,
    cpus: (await import('node:os')).cpus().length,
    totalMemoryBytes: (await import('node:os')).totalmem(),
    heapLimitBytes: (await import('node:v8')).getHeapStatistics().heap_size_limit,
    gcExposed: Boolean(global.gc), baselineRssBytes: baseline.rss },
  syntheticOnly: true, results,
}, null, 2));
