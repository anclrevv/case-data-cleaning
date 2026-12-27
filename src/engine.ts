/** Reviewed v2.rmp transcription. Functional samples do not establish strict RapidMiner parity. */
import registry from './rmp-rules.json' with { type: 'json' };
import { assertReviewedRegistry } from './registry-integrity.ts';
import { decodeExcelEscapes, type LegacyRuleText } from './xlsx-escape.ts';

export type Cell = string | number | boolean | null;
export type Row = Record<string, Cell>;
export const requiredColumns = ['個案姓名','性別','區別','里別','身分證字號','出生日期','連絡電話','手機','居住地址','戶籍地址','聯絡人'];
export const outputColumns = registry.operators.find(o => o.class === 'order_attributes')!.parameters.attribute_ordering!.split('|');

export function assessSchema(headers: string[]) {
  const errors: string[] = [];
  if (headers.some(h => !h || !h.trim())) errors.push('欄位名稱不可空白。');
  if (new Set(headers).size !== headers.length) errors.push('欄位名稱重複。');
  const missing = requiredColumns.filter(h => !headers.includes(h));
  if (missing.length) errors.push(`缺少必要欄位：${missing.join('、')}`);
  const conflicts = headers.filter(h => h.startsWith('Clean_') || h.startsWith('Extracted_'));
  if (conflicts.length) errors.push(`來源包含可能覆寫的清洗欄位：${conflicts.join('、')}`);
  const canLeaveGenderBlank = errors.length === 1 && missing.length === 1 && missing[0] === '性別';
  return { errors, canLeaveGenderBlank };
}

export function validateSchema(headers: string[]): string[] {
  return assessSchema(headers).errors;
}

// Java's default predefined whitespace differs from ECMAScript's Unicode \s.
function javaPattern(source: string): string {
  let out = '', inClass = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\' && source[i + 1] === 's') {
      out += inClass ? ' \\t\\n\\x0B\\f\\r' : '[ \\t\\n\\x0B\\f\\r]'; i++; continue;
    }
    if (c === '\\') { out += c + (source[++i] ?? ''); continue; }
    if (c === '[') inClass = true;
    if (c === ']') inClass = false;
    // Java's default dot excludes NEL as well as the ECMAScript line endings.
    if (c === '.' && !inClass) { out += '[^\\n\\r\\u0085\\u2028\\u2029]'; continue; }
    // Java `$` also matches immediately before a final line terminator when
    // MULTILINE is off; ECMAScript `$` only matches the absolute end here.
    if (c === '$' && !inClass) {
      // Java treats CRLF as one final line terminator, so `$` may match before
      // CR but never in the middle between CR and LF.
      out += '(?!(?<=\\r)\\n)(?=(?:\\r\\n|[\\n\\r\\u0085\\u2028\\u2029])?$)'; continue;
    }
    out += c;
  }
  return out;
}
// The registry uses Java's default (non-UNICODE_CHARACTER_CLASS) \s only.
// Fail closed for Java-only constructs or malformed translations instead of
// silently producing a different result in ECMAScript.
function compileRulePattern(source: string, name: string): RegExp {
  if (/(?:\\[AZGzR]|\\k<|\(\?>|\(\?\(|\(\?<([=!]))/.test(source)) {
    throw new Error(`不支援的 Java Regex：${name}`);
  }
  try { return new RegExp(javaPattern(source), 'gu'); }
  catch { throw new Error(`無法編譯規則 Regex：${name}`); }
}
export type RuleStat = { name: string; hits: number; changes: number };
type ReplaceOperator = { class: string; name: string; parameters: Record<string, string | undefined> };
function capturingGroupCount(source: string): number {
  let count = 0, inClass = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\') { i++; continue; }
    if (c === '[' && !inClass) { inClass = true; continue; }
    if (c === ']' && inClass) { inClass = false; continue; }
    if (c === '(' && !inClass && source[i + 1] !== '?') count++;
  }
  return count;
}
export function applyReplaceRule(op: ReplaceOperator, rows: Row[], columns: string[]): RuleStat {
  if (op.class !== 'replace') throw new Error(`非 Replace 算子：${op.name}`);
  const p = op.parameters;
  const allowed = new Set(['attribute_filter_type','attribute','attributes','regular_expression','use_except_expression','value_type','use_value_type_exception','except_value_type','block_type','use_block_type_exception','except_block_type','invert_selection','include_special_attributes','replace_what','replace_by']);
  if (Object.keys(p).some(key => !allowed.has(key)) || p.value_type !== 'nominal' || p.use_value_type_exception !== 'false' || p.use_block_type_exception !== 'false' || p.invert_selection !== 'false' || p.include_special_attributes !== 'false' || p.use_except_expression !== 'false' || p.block_type !== 'single_value') {
    throw new Error(`不支援的 Replace 參數：${op.name}`);
  }
  let selected: string[];
  if (p.attribute_filter_type === 'single' && typeof p.attribute === 'string') selected = [p.attribute];
  else if (p.attribute_filter_type === 'subset' && typeof p.attributes === 'string') selected = p.attributes.split('|').filter(Boolean);
  else if (p.attribute_filter_type === 'regular_expression' && typeof p.regular_expression === 'string') {
    let selector: RegExp;
    try { selector = new RegExp(p.regular_expression); } catch { throw new Error(`無法編譯欄位選擇：${op.name}`); }
    selected = columns.filter(c => { selector.lastIndex = 0; return selector.test(c); });
  } else throw new Error(`不支援的欄位選擇：${op.name}`);
  if (typeof p.replace_what !== 'string') throw new Error(`缺少規則 Regex：${op.name}`);
  const re = compileRulePattern(p.replace_what, op.name);
  const replacement = p.replace_by ?? '';
  if (typeof replacement !== 'string' || /\$(?!\d)/.test(replacement) || /\\/.test(replacement)) throw new Error(`不支援的 Regex 替換：${op.name}`);
  // Java Matcher replacement uses $0 for the entire match; ECMAScript spells
  // that token $&. The registry currently uses numbered groups, but support
  // this Java construct explicitly for synthetic/updated rules.
  if (/\$0\d/.test(replacement)) throw new Error(`不支援的 Regex 替換：${op.name}`);
  const jsReplacement = replacement.replace(/\$0(?!\d)/g, () => '$&');
  const groups = capturingGroupCount(p.replace_what);
  for (const m of replacement.matchAll(/\$(\d+)/g)) if (Number(m[1]) > groups) throw new Error(`替換群組超出範圍：${op.name}`);
  const stat = { name: op.name, hits: 0, changes: 0 };
  for (const row of rows) for (const col of selected) {
    const value = row[col]; if (typeof value !== 'string') continue;
    re.lastIndex = 0; if (!re.test(value)) continue;
    stat.hits++; re.lastIndex = 0;
    const next = value.replace(re, jsReplacement);
    if (next !== value) { stat.changes++; row[col] = next; }
  }
  return stat;
}
function numericText(value: number): string {
  const text = String(value);
  const match = /^(-?)(\d+)(?:\.(\d+))?e([+-]?\d+)$/.exec(text);
  if (!match) return text;
  const [, sign, whole, fraction = '', exponentText] = match;
  const digits = whole + fraction;
  const position = whole.length + Number(exponentText);
  if (position <= 0) return sign + '0.' + '0'.repeat(-position) + digits;
  if (position >= digits.length) return sign + digits + '0'.repeat(position - digits.length);
  return sign + digits.slice(0, position) + '.' + digits.slice(position);
}

export function cleanRows(headers: string[], input: Row[], legacyRuleText: LegacyRuleText = {}, options: { leaveGenderBlank?: boolean; profile?:Pick<import('./templates.ts').Profile,'order'|'excluded'>; blanks?:string[]; onRuleStep?:(order:number,name:string,rows:Row[])=>void } = {}) {
  assertReviewedRegistry(registry);
  const blanks=options.blanks??[];
  if(blanks.some(k=>!requiredColumns.includes(k)||k==='個案姓名'||headers.includes(k)||input.some(row=>Object.hasOwn(row,k)))) throw new Error('留空欄位設定無效');
  const { errors, canLeaveGenderBlank } = assessSchema([...headers,...blanks]);
  const leaveGenderBlank = options.leaveGenderBlank === true;
  if (leaveGenderBlank && (!canLeaveGenderBlank || input.some(row => Object.hasOwn(row, '性別')))) {
    throw new Error('只有來源單獨缺少「性別」欄時，才能選擇將性別留空。');
  }
  if (errors.length && !leaveGenderBlank) throw new Error(errors.join(' '));
  // Only remove completely empty source rows at the end; whitespace, zero,
  // false and values in extra columns remain data.
  let retained = input.length;
  while (retained > 0 && headers.every(header => input[retained-1]?.[header] == null || input[retained-1]?.[header] === '')) retained--;
  const removedTrailingRows = input.length - retained;
  // Supply the absent source only on the working copy. The RMP rules then
  // see exactly the same input as a workbook with an empty gender column.
  const rows: Row[] = input.slice(0, retained).map(row => leaveGenderBlank ? { ...row, 性別: null } : { ...row });
  for(const k of blanks)for(const row of rows)row[k]=null;
  const escapedFields = rows.map(() => new Set<string>());
  const stats: RuleStat[] = [];
  const contactExtractionClearedIndexes: number[] = [];
  for (const op of registry.operators) {
    if (op.class === 'generate_attributes') {
      for (const fn of op.lists.function_descriptions ?? []) {
        const match = /^\[([^\]]+)\]$/.exec(fn.value);
        if (!match) throw new Error(`不支援的運算式：${op.name}`);
        for (let rowIndex=0; rowIndex<rows.length; rowIndex++) {
          const row=rows[rowIndex]!; const source=match[1]!;
          const raw = legacyRuleText[rowIndex]?.[source];
          const value = raw ?? row[source] ?? null;
          if (raw !== undefined || escapedFields[rowIndex]!.has(source)) escapedFields[rowIndex]!.add(fn.key);
          // RMP imports the source fields as nominal except birth date. Preserve
          // original cells, but apply text rules to the generated nominal copies.
          const requiresTextRules = fn.key !== 'Clean_出生日期';
          if (requiresTextRules && typeof value === 'number') row[fn.key] = numericText(value);
          else if (requiresTextRules && typeof value === 'boolean') row[fn.key] = String(value);
          else row[fn.key] = value;
        }
      }
      options.onRuleStep?.(op.order,op.name,rows.map(row=>({...row})));
    } else if (op.class === 'replace') {
      // RapidMiner's omitted replace_by parameter is assumed empty pending platform verification.
      const columns = rows[0] ? Object.keys(rows[0]) : [...headers, ...outputColumns];
      const beforeExtractionCleanup = op.name === '27 - 無效抽取聯絡人電話轉空白'
        ? rows.map(row => row.Extracted_聯絡人電話)
        : undefined;
      const exclude=options.profile?.excluded[String(op.order)];
      if(exclude?.length){
        const p=op.parameters;
        const targets=columns.filter(c=>!exclude.includes(c)&&(p.attribute_filter_type==='single'?p.attribute===c:
          p.attribute_filter_type==='subset'?p.attributes?.split('|').includes(c):new RegExp(p.regular_expression!).test(c)));
        stats.push(applyReplaceRule({...op,parameters:{...p,attribute_filter_type:'subset',attributes:targets.join('|')}},rows,columns));
      }else stats.push(applyReplaceRule(op, rows, columns));
      options.onRuleStep?.(op.order,op.name,rows.map(row=>({...row})));
      if (beforeExtractionCleanup) {
        for (let index = 0; index < rows.length; index++) {
          const before = beforeExtractionCleanup[index];
          const after = rows[index]?.Extracted_聯絡人電話;
          if (before != null && before !== '' && (after == null || after === '')) contactExtractionClearedIndexes.push(index);
        }
      }
    } else if (!['read_excel','order_attributes','multiply','write_excel','write_file'].includes(op.class)) {
      throw new Error(`不支援的算子：${op.class}`);
    }
  }
  for (let i=0; i<rows.length; i++) for (const column of escapedFields[i]!) {
    const value=rows[i]![column]; if (typeof value==='string') rows[i]![column]=decodeExcelEscapes(value);
  }
  const columns = [...(options.profile?.order??outputColumns), ...headers.filter(h => !outputColumns.includes(h))];
  return { rows, columns, stats, contactExtractionClearedIndexes, removedTrailingRows, blankSourceColumns: leaveGenderBlank ? ['性別'] : blanks };
}
