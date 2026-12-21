import * as XLSX from 'xlsx';
import type { Cell, Row } from './engine';
import { requiredColumns } from './engine.ts';
import { extractLegacyRuleText, verifyFormulaCaches } from './xlsx-legacy-text.ts';
import type { LegacyRuleText } from './xlsx-escape.ts';

export const XLSX_LIMITS = {
  compressedBytes: 25 * 1024 * 1024,
  uncompressedBytes: 100 * 1024 * 1024,
  entryBytes: 50 * 1024 * 1024,
  entries: 5000,
  compressionRatio: 150,
  rows: 250_000,
  columns: 500,
  cells: 2_000_000,
} as const;

export type NumberFormatMetadata = { row: number; column: string; format: string };
export type WorkbookFormatMetadata = { date1904: boolean; numberFormats: NumberFormatMetadata[] };
export type ParsedWorkbook = { headers: string[]; rows: Row[]; sheetName: string; warnings: string[]; formatMetadata: WorkbookFormatMetadata; legacyRuleText: LegacyRuleText };

const MAX_PRESERVED_FORMATS = 250_000;
const MAX_NUMBER_FORMAT_LENGTH = 256;
const MAX_NUMBER_FORMAT_CHARS = 16 * 1024 * 1024;

export function validatedSheetRange(ref: string): XLSX.Range {
  if (!/^[A-Z]+[1-9]\d*(?::[A-Z]+[1-9]\d*)?$/i.test(ref)) throw new Error('工作表範圍格式錯誤。');
  let range: XLSX.Range;
  try { range = XLSX.utils.decode_range(ref); } catch { throw new Error('工作表範圍格式錯誤。'); }
  if (range.s.r !== 0 || range.s.c !== 0) throw new Error('工作表範圍必須從 A1 開始，第一列才能作為標題。');
  if (range.e.r < range.s.r || range.e.c < range.s.c || range.e.r >= 1_048_576 || range.e.c >= 16_384) throw new Error('工作表範圍格式錯誤。');
  return range;
}

function crcUpdate(crc: number, chunk: Uint8Array): number {
  let c = crc;
  for (const byte of chunk) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  }
  return c >>> 0;
}

async function verifyInflated(buffer: ArrayBuffer, start: number, end: number, method: number, expectedSize: number, expectedCrc: number) {
  let stream: ReadableStream<Uint8Array>;
  const compressedBytes = new Uint8Array(buffer, start, end - start);
  if (method === 0) stream = new Blob([compressedBytes]).stream();
  else if (method === 8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('瀏覽器不支援 ZIP deflate 解壓驗證，已拒絕此檔案。');
    try { stream = new Blob([compressedBytes]).stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat)); }
    catch { throw new Error('瀏覽器不支援 ZIP deflate-raw 解壓驗證，已拒絕此檔案。'); }
  } else throw new Error(`不支援 ZIP 壓縮方法 ${method}，已拒絕此檔案。`);
  const reader = stream.getReader();
  let actual = 0, crc = 0xffffffff;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      actual += value.byteLength;
      if (actual > XLSX_LIMITS.entryBytes || actual > expectedSize || actual > XLSX_LIMITS.uncompressedBytes) {
        await reader.cancel();
        throw new Error('ZIP 項目實際解壓大小超出宣告值或安全上限，已拒絕此檔案。');
      }
      crc = crcUpdate(crc, value);
    }
  } finally { reader.releaseLock(); }
  if (actual !== expectedSize) throw new Error('ZIP 項目實際解壓大小與宣告值不符。');
  if (((crc ^ 0xffffffff) >>> 0) !== expectedCrc) throw new Error('ZIP 項目 CRC 驗證失敗。');
}

async function checkZipLimits(buffer: ArrayBuffer): Promise<void> {
  if (buffer.byteLength > XLSX_LIMITS.compressedBytes) throw new Error('XLSX 檔案超過 25 MiB 限制。');
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const min = Math.max(0, bytes.length - 65_557);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('檔案不是有效的 XLSX/ZIP 格式。');
  const count = view.getUint16(eocd + 10, true);
  const diskCount = view.getUint16(eocd + 8, true);
  const disk = view.getUint16(eocd + 4, true);
  const directoryDisk = view.getUint16(eocd + 6, true);
  const commentLength = view.getUint16(eocd + 20, true);
  if (diskCount !== count || disk !== 0 || directoryDisk !== 0 || eocd + 22 + commentLength !== bytes.length) throw new Error('不支援多磁碟或格式不完整的 ZIP。');
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) throw new Error('不支援 ZIP64 XLSX。');
  if (count > XLSX_LIMITS.entries || centralOffset + centralSize > eocd) throw new Error('XLSX 壓縮檔目錄超出安全限制。');
  let offset = centralOffset, total = 0;
  const dataRanges: Array<[number, number]> = [];
  const entries: Array<{ start: number; end: number; method: number; size: number; crc: number }> = [];
  const names = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) throw new Error('XLSX 壓縮檔目錄格式錯誤。');
    const compressed = view.getUint32(offset + 20, true);
    const uncompressed = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    const localOffset = view.getUint32(offset + 42, true);
    const nameBytes = bytes.subarray(offset + 46, offset + 46 + nameLength);
    // SheetJS and ZIP libraries differ on legacy CP437 decoding, NUL handling,
    // separators, and Unicode normalization. Restrict names to unambiguous UTF-8.
    let name: string;
    try {
      if (!(flags & 0x0800) && nameBytes.some(byte => byte >= 0x80)) throw new Error();
      name = new TextDecoder('utf-8', { fatal: true }).decode(nameBytes);
    } catch { throw new Error('XLSX ZIP 項目名稱編碼無效或不明確。'); }
    if (!name || /[\u0000-\u001f\u007f\\]/.test(name) || name.startsWith('/') || /^[a-z]:/i.test(name)) throw new Error('XLSX ZIP 項目名稱含有不安全字元或路徑。');
    const isDirectory = name.endsWith('/');
    const parts = (isDirectory ? name.slice(0, -1) : name).split('/');
    if (parts.some(part => !part || part === '.' || part === '..')) throw new Error('XLSX ZIP 項目名稱含有不安全路徑片段。');
    if (isDirectory && uncompressed !== 0) throw new Error('XLSX ZIP 目錄項目不得包含資料。');
    const canonicalName = name.normalize('NFC').toLocaleLowerCase('en-US');
    if (names.has(canonicalName)) throw new Error('XLSX 含有重複 ZIP 項目名稱。');
    names.add(canonicalName);
    if (/^(?:xl\/vbaProject\.bin|xl\/externalLinks\/|xl\/embeddings\/)/i.test(canonicalName)) throw new Error('不支援含有巨集、外部連結或內嵌物件的 XLSX。');
    if (flags & 1) throw new Error('不支援加密的 XLSX 項目。');
    if ([compressed, uncompressed].includes(0xffffffff)) throw new Error('不支援 ZIP64 XLSX。');
    if (uncompressed > XLSX_LIMITS.entryBytes) throw new Error('XLSX 單一項目解壓後超過 50 MiB。');
    if (compressed === 0 ? uncompressed > 0 : uncompressed / compressed > XLSX_LIMITS.compressionRatio) throw new Error('XLSX 壓縮率過高，可能是 ZIP bomb。');
    total += uncompressed;
    if (total > XLSX_LIMITS.uncompressedBytes) throw new Error('XLSX 解壓後總大小超過 100 MiB。');
    const next = offset + 46 + nameLength + extraLength + commentLength;
    if (next > centralOffset + centralSize || localOffset + 30 > centralOffset || view.getUint32(localOffset, true) !== 0x04034b50) throw new Error('XLSX local header 範圍無效。');
    const localFlags = view.getUint16(localOffset + 6, true), localMethod = view.getUint16(localOffset + 8, true);
    const localNameLength = view.getUint16(localOffset + 26, true), localExtraLength = view.getUint16(localOffset + 28, true);
    if (localFlags !== flags || localMethod !== method || localNameLength !== nameLength || localOffset + 30 + localNameLength + localExtraLength > centralOffset) throw new Error('XLSX local header 與中央目錄不一致。');
    for (let n = 0; n < nameLength; n++) if (bytes[offset + 46 + n] !== bytes[localOffset + 30 + n]) throw new Error('XLSX local header 項目名稱不一致。');
    const dataStart = localOffset + 30 + localNameLength + localExtraLength, dataEnd = dataStart + compressed;
    if (dataEnd > centralOffset) throw new Error('XLSX 壓縮資料超出有效範圍。');
    dataRanges.push([localOffset, dataEnd]);
    entries.push({ start: dataStart, end: dataEnd, method, size: uncompressed, crc });
    offset = next;
  }
  if (offset !== centralOffset + centralSize) throw new Error('XLSX 壓縮檔目錄長度不一致。');
  // A ZIP container alone is not an XLSX. SheetJS can auto-detect other
  // spreadsheet formats, so require the core OOXML package parts here.
  for (const required of ['[content_types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels']) {
    if (!names.has(required)) throw new Error('檔案缺少必要的 XLSX OOXML 結構，已拒絕匯入。');
  }
  dataRanges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < dataRanges.length; i++) if (dataRanges[i]![0] < dataRanges[i - 1]![1]) throw new Error('XLSX 項目資料範圍重疊。');
  for (const entry of entries) await verifyInflated(buffer, entry.start, entry.end, entry.method, entry.size, entry.crc);
}

function toCell(value: unknown): Cell {
  if (value == null) return null;
  if (typeof value === 'string') { if (value.length > 32_767) throw new Error('儲存格文字超過 32,767 字元。'); return value; }
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new Error('工作表含有不支援的儲存格型別。');
}

export async function parseWorkbook(buffer: ArrayBuffer): Promise<ParsedWorkbook> {
  await checkZipLimits(buffer);
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false, cellNF: true, raw: true, bookVBA: false, bookFiles: true, cellHTML: false });
  if (!workbook.SheetNames.length) throw new Error('XLSX 沒有工作表。');
  const sheetName = workbook.SheetNames[0]!;
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error('無法讀取第一張工作表。');
  const formulaCount = verifyFormulaCaches(workbook, sheet);
  for (const name of workbook.SheetNames) {
    const parsedSheet = workbook.Sheets[name];
    if (!parsedSheet) continue;
    for (const [address, cell] of Object.entries(parsedSheet)) {
      if (address.startsWith('!') || !cell || typeof cell !== 'object') continue;
      const value = cell as XLSX.CellObject;
      if (name === sheetName && (value.f !== undefined || value.F !== undefined)) {
        if (value.v === undefined || value.v === null || value.t === 'e') throw new Error('第一張工作表的公式儲存格缺少可用的快取結果。請在 Excel 重新計算並儲存副本後再試。');
      }
      if (value.l) throw new Error('XLSX 含有超連結儲存格，已拒絕匯入。');
    }
  }
  if (!sheet['!ref']) throw new Error('第一張工作表沒有資料範圍。');
  if (Array.isArray(sheet['!merges']) && sheet['!merges'].length) throw new Error('第一張工作表含有合併儲存格，無法保留原始欄位位置，已拒絕匯入。');
  const range = validatedSheetRange(sheet['!ref']);
  // !ref is metadata and may under-report actual cells. Do not silently drop
  // cell values or types outside the declared range.
  for (const [address, cell] of Object.entries(sheet)) {
    if (address.startsWith('!') || !cell || typeof cell !== 'object') continue;
    let position: XLSX.CellAddress;
    try { position = XLSX.utils.decode_cell(address); } catch { throw new Error('工作表包含無效儲存格位址。'); }
    if (position.r < range.s.r || position.c < range.s.c || position.r > range.e.r || position.c > range.e.c) throw new Error('工作表含有宣告範圍外的儲存格，已拒絕匯入。');
    if ((cell as XLSX.CellObject).t === 'e') throw new Error('XLSX 含有 Excel 錯誤儲存格，已拒絕匯入。');
  }
  const declaredRows = range.e.r - range.s.r + 1, declaredColumns = range.e.c - range.s.c + 1;
  if (declaredRows > XLSX_LIMITS.rows + 1 || declaredColumns > XLSX_LIMITS.columns || declaredRows * declaredColumns > XLSX_LIMITS.cells) throw new Error('工作表宣告範圍超出資料列、欄或儲存格限制。');
  // sheet_to_json may materialize date-formatted numeric cells as JS Date values
  // even when the underlying XLSX cell is numeric. Read the parsed cell.v values
  // directly so Excel serials remain numeric and round-trip with their formats.
  const matrix: unknown[][] = Array.from({ length: declaredRows }, (_, r) =>
    Array.from({ length: declaredColumns }, (_, c) => {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      return cell?.v ?? null;
    }),
  );
  if (!matrix.length) throw new Error('第一張工作表沒有資料。');
  if (matrix.length > XLSX_LIMITS.rows + 1) throw new Error('資料列數超過 250,000 列限制。');
  const headerCells = matrix[0] ?? [];
  if (headerCells.length > XLSX_LIMITS.columns) throw new Error('欄數超過 500 欄限制。');
  // Only canonicalize required column names; preserve unrelated source headers.
  // Some producers store numeric XML space entities as literal header text.
  const boundarySpace = /^(?:\s|&#(?:x(?:20|a0|3000)|(?:32|160|12288));)+|(?:\s|&#(?:x(?:20|a0|3000)|(?:32|160|12288));)+$/gi;
  const rawHeaders = headerCells.map(value => value == null ? '' : String(value));
  const headers = rawHeaders.map(header => {
    const candidate = header.replace(boundarySpace, '');
    return requiredColumns.includes(candidate) ? candidate : header;
  });
  if (headers.some(h => !h.trim())) throw new Error('欄位名稱不可空白。');
  if (new Set(headers).size !== headers.length) throw new Error('欄位名稱重複（含去除標題空白後的重複），拒絕覆寫資料。');
  if (headers.some(h => ['__proto__', 'prototype', 'constructor'].includes(h))) throw new Error('欄位名稱包含不安全名稱。');
  const width = headers.length;
  if (!width || matrix.some(row => row.length > width)) throw new Error('資料列包含標題以外的欄位。');
  if (matrix.length * width > XLSX_LIMITS.cells) throw new Error('儲存格總數超過 2,000,000 格限制。');
  const rows: Row[] = matrix.slice(1).map(line => {
    const row: Row = {};
    headers.forEach((header, i) => { row[header] = toCell(line[i]); });
    return row;
  });
  const candidates: Array<{address:string;row:number;column:string;value:string}> = [];
  for (let r=0; r<rows.length; r++) for (let c=0; c<headers.length; c++) {
    const column=headers[c]!; const value=rows[r]![column];
    if (typeof value==='string' && /[\r\n\t]|_x[0-9a-f]{4}_/i.test(value)) {
      candidates.push({address:XLSX.utils.encode_cell({r:r+1,c}),row:r,column,value});
    }
  }
  const legacyRuleText = extractLegacyRuleText(workbook, candidates);
  for (const item of candidates) rows[item.row]![item.column] = item.value;
  const numberFormats: NumberFormatMetadata[] = [];
  let numberFormatChars = 0;
  for (const [address, cell] of Object.entries(sheet)) {
    if (address.startsWith('!') || !cell || typeof cell !== 'object') continue;
    const parsedCell = cell as XLSX.CellObject;
    // General is the XLSX writer's default; storing it per cell wastes the format budget.
    if (parsedCell.t !== 'n' || typeof parsedCell.z !== 'string' || !parsedCell.z.length || parsedCell.z === 'General') continue;
    const position = XLSX.utils.decode_cell(address);
    if (position.r === 0 || position.r > rows.length || position.c >= headers.length) continue;
    if (parsedCell.z.length > MAX_NUMBER_FORMAT_LENGTH) throw new Error('儲存格數字格式字串超過保留上限。');
    if (numberFormats.length >= MAX_PRESERVED_FORMATS) throw new Error('數字格式儲存格數量超過保留上限。');
    numberFormatChars += parsedCell.z.length;
    if (numberFormatChars > MAX_NUMBER_FORMAT_CHARS) throw new Error('數字格式 metadata 超過 16 MiB 保留上限。');
    numberFormats.push({ row: position.r - 1, column: headers[position.c]!, format: parsedCell.z });
  }
  const warnings = headers.flatMap(h => {
    if (!rows.some(row => typeof row[h] === 'number')) return [];
    if (/電話|手機|身分證/.test(h)) return [`欄位「${h}」含數值型識別/電話資料，原始前導零可能已遺失。`];
    if (/日期|生日/.test(h)) return [`欄位「${h}」含數值型日期；匯入時以 Excel 儲存值保留。`];
    return [];
  });
  const normalizedCount = headers.filter((header, i) => header !== rawHeaders[i]).length;
  if (normalizedCount) warnings.unshift(`已辨識 ${normalizedCount} 個前後含空白的必要欄位，輸出使用標準欄名；資料內容不受影響。`);
  if (formulaCount) warnings.unshift(`第一張工作表含 ${formulaCount.toLocaleString("zh-TW")} 個公式儲存格。系統只讀取已儲存的結果，不重新計算或匯出公式。快取可能過期，若資料有更新，請先在 Excel 重新計算並儲存。`);
  return { headers, rows, sheetName, warnings, legacyRuleText, formatMetadata: { date1904: Boolean(workbook.Workbook?.WBProps?.date1904), numberFormats } };
}

export function exportWorkbook(columns: string[], rows: Row[], formatMetadata?: WorkbookFormatMetadata): ArrayBuffer {
  // The reference writer emits a blank cell when a rule clears a non-empty source.
  // Preserve explicit empty strings already present in the original workbook.
  const sources = columns.map(column => {
    if (!/^(?:Clean|Extracted)_/.test(column)) return undefined;
    const name = column.slice(column.indexOf('_') + 1);
    return name === '聯絡人姓名' || name === '聯絡人電話' ? '聯絡人' : name;
  });
  const data = [[...columns], ...rows.map(row => columns.map((column, index) => {
    const source = sources[index];
    if (row[column] === '' && source && row[source] != null && row[source] !== '') return null;
    return row[column] ?? null;
  }))];
  // Protect literal Excel escape markers in headers and data. SheetJS
  // interprets t="str" twice, so use shared strings for these workbooks.
  let bookSST = false;
  for (const line of data) for (let i=0; i<line.length; i++) {
    const value = line[i];
    if (typeof value === 'string' && /_x[0-9a-f]{4}_/i.test(value)) {
      bookSST = true;
      line[i] = value.replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_');
    }
  }
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(data);
  if (formatMetadata) {
    workbook.Workbook = { ...(workbook.Workbook ?? {}), WBProps: { ...(workbook.Workbook?.WBProps ?? {}), date1904: formatMetadata.date1904 } };
    const outputColumnIndexes = new Map(columns.map((column, index) => [column, index]));
    for (const entry of formatMetadata.numberFormats) {
      if (!Number.isInteger(entry.row) || entry.row < 0 || entry.row >= rows.length || entry.format.length > MAX_NUMBER_FORMAT_LENGTH) continue;
      const source = outputColumnIndexes.get(entry.column);
      const clean = outputColumnIndexes.get(`Clean_${entry.column}`);
      for (const columnIndex of [source, clean]) {
        if (columnIndex === undefined || typeof rows[entry.row]?.[columns[columnIndex]!] !== 'number') continue;
        const address = XLSX.utils.encode_cell({ r: entry.row + 1, c: columnIndex });
        const cell = sheet[address] ?? (sheet[address] = { t: 'n', v: rows[entry.row]![columns[columnIndex]!] as number });
        cell.z = entry.format;
      }
    }
  }
  XLSX.utils.book_append_sheet(workbook, sheet, 'RapidMiner Data');
  const output = XLSX.write(workbook, { type: 'array', bookType: 'xlsx', compression: true, bookSST });
  return output instanceof ArrayBuffer ? output : output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer;
}
