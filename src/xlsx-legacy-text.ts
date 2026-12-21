import * as XLSX from 'xlsx';
import { SaxesParser } from 'saxes';
import { decodeExcelEscapes, type LegacyRuleText } from './xlsx-escape.ts';

// RapidMiner's XLSX reader applies rules before OOXML _xNNNN_ escapes are
// decoded. SheetJS decodes them on import, so retain their spelling only for
// source cells that need it. Original cell values remain untouched.
type FileEntry = { content?: Uint8Array };
type WorkbookFiles = XLSX.WorkBook & { files: Record<string, FileEntry>; Workbook?: { Sheets?: Array<{ id?: string }> } };
type Candidate = { address: string; row: number; column: string; value: string };

function xml(data: Uint8Array, handlers: {open?: (name:string, attrs:Record<string,string>)=>void; close?: (name:string)=>void; text?: (value:string)=>void}) {
  const parser = new SaxesParser({xmlns:false});
  const local = (name:string) => name.split(':').at(-1)!;
  parser.on('doctype', () => { throw new Error('不支援含 DTD 的 XLSX XML。'); });
  parser.on('opentag', tag => handlers.open?.(local(tag.name), tag.attributes as Record<string,string>));
  parser.on('closetag', tag => handlers.close?.(local(tag.name)));
  parser.on('text', value => handlers.text?.(value));
  parser.on('cdata', value => handlers.text?.(value));
  parser.write(new TextDecoder('utf-8', {fatal:true}).decode(data)).close();
}
function file(w: WorkbookFiles, name: string): Uint8Array {
  const content = w.files[name]?.content;
  if (!(content instanceof Uint8Array)) throw new Error('無法安全辨識 XLSX 的工作表文字編碼。');
  return content;
}
function worksheetPath(w: WorkbookFiles): string {
  const id = w.Workbook?.Sheets?.[0]?.id;
  if (!id) throw new Error('無法辨識第一張工作表的來源。');
  let target = '';
  xml(file(w, 'xl/_rels/workbook.xml.rels'), {open(name, attrs) {
    if (name === 'Relationship' && attrs.Id === id && attrs.TargetMode !== 'External') target = attrs.Target ?? '';
  }});
  if (!target || target.includes('\\') || target.includes('%') || /[?#]/.test(target)) throw new Error('無法安全辨識 XLSX 的工作表來源。');
  const parts = (target.startsWith('/') ? target.slice(1) : `xl/${target}`).split('/');
  const normalized:string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') { if (normalized.length <= 1) throw new Error('工作表來源路徑無效。'); normalized.pop(); }
    else normalized.push(part);
  }
  const path = normalized.join('/');
  if (!path.startsWith('xl/')) throw new Error('工作表來源路徑無效。');
  return path;
}

// SheetJS can omit a formula cell entirely when the writer emits an empty
// numeric <v/>. Check the source XML before deciding whether a row is empty.
export function verifyFormulaCaches(workbook: XLSX.WorkBook, sheet: XLSX.WorkSheet) {
  const w = workbook as WorkbookFiles;
  const data = file(w, worksheetPath(w));
  const error = '第一張工作表的公式儲存格缺少可用的快取結果。請在 Excel 重新計算並儲存副本後再試。';
  let count = 0, address = '', type = '', formula = false, inValue = false, hasValue = false, value = '';
  xml(data, {
    open(name, attrs) {
      if (name === 'c') {
        address = attrs.r ?? ''; type = attrs.t ?? 'n';
        formula = inValue = hasValue = false; value = '';
      } else if (name === 'f') formula = true;
      else if (name === 'v') hasValue = inValue = true;
    },
    text(text) { if (inValue) value += text; },
    close(name) {
      if (name === 'v') inValue = false;
      if (name !== 'c' || !formula) return;
      count++;
      if (!/^[A-Z]+[1-9]\d*$/.test(address) || !hasValue || type === 'e') throw new Error(error);
      const cell = sheet[address] as XLSX.CellObject | undefined;
      if (type === 'str' && value === '') {
        // An explicit empty text cache is a valid formula result.
        sheet[address] = {...cell, t:'s', v:''};
      } else if ((type !== 'str' && !value.trim()) || cell?.v == null || cell.t === 'e') {
        throw new Error(error);
      }
    },
  });
  return count;
}

export function extractLegacyRuleText(workbook:XLSX.WorkBook, candidates:Candidate[]): LegacyRuleText {
  if (!candidates.length) return {};
  const w = workbook as WorkbookFiles;
  const wanted = new Map(candidates.map(item => [item.address, item]));
  const raw = new Map<string,string>(), shared = new Map<number,string[]>();
  let address = '', type = '', inValue = false, inText = false, phonetic = 0, value = '';
  xml(file(w, worksheetPath(w)), {
    open(name, attrs) {
      if (name === 'c') { address = attrs.r ?? ''; type = attrs.t ?? ''; value = ''; }
      if (name === 'rPh') phonetic++;
      if (wanted.has(address) && name === 'v') inValue = true;
      if (wanted.has(address) && name === 't' && !phonetic) inText = true;
    },
    text(text) { if (wanted.has(address) && (inValue || inText)) { value += text; if (value.length > 131_068) throw new Error('工作表文字編碼超出安全上限。'); } },
    close(name) {
      if (name === 'v') inValue = false;
      if (name === 't') inText = false;
      if (name === 'rPh') phonetic--;
      if (name !== 'c') return;
      if (wanted.has(address)) {
        if (type === 's' && /^\d+$/.test(value)) {
          const index = Number(value); if (!Number.isSafeInteger(index)) throw new Error('共用字串索引無效。');
          const cells = shared.get(index) ?? []; cells.push(address); shared.set(index, cells);
        } else if (type === 'inlineStr' || type === 'str') raw.set(address, value);
      }
      address = ''; value = ''; type = '';
    },
  });
  if (shared.size) {
    let index = -1, inText = false, phonetic = 0, value = '';
    xml(file(w, 'xl/sharedStrings.xml'), {
      open(name) { if (name === 'si') { index++; value = ''; } if (name === 'rPh') phonetic++; if (name === 't' && !phonetic && shared.has(index)) inText = true; },
      text(text) { if (inText) { value += text; if (value.length > 131_068) throw new Error('共用字串編碼超出安全上限。'); } },
      close(name) { if (name === 't') inText = false; if (name === 'rPh') phonetic--; if (name === 'si' && shared.has(index)) for (const cell of shared.get(index)!) raw.set(cell,value); },
    });
  }
  const result: LegacyRuleText = {};
  for (const candidate of candidates) {
    const source = raw.get(candidate.address);
    // Refuse ambiguous inputs rather than silently clean a different value.
    if (source === undefined || decodeExcelEscapes(source).replace(/\r\n/g, '\n') !== candidate.value.replace(/\r\n/g, '\n')) throw new Error('無法安全確認含特殊字元的儲存格編碼，請另存 XLSX 後再試。');
    candidate.value = decodeExcelEscapes(source);
    if (source !== candidate.value) (result[candidate.row] ??= {})[candidate.column] = source;
  }
  return result;
}
