import registry from './rmp-rules.json' with { type: 'json' };
import {
  requiredColumns,
  outputColumns,
  cleanRows,
  assessSchema,
  type Row,
} from './engine.ts';
import type { ParsedWorkbook } from './xlsx-io.ts';

export type Profile = {
  name: string;
  enabled: boolean;
  aliases: Record<string, string[]>;
  optional: string[];
  excluded: Record<string, string[]>;
  order: string[];
};
export type Revision = {
  id: number;
  key: string;
  action: 'draft' | 'publish' | 'restore';
  config: Profile;
  actor: string;
  created: number;
  source: number | null;
};
export type Active = { id: number; key: string; config: Profile };
export type Mapping = Record<string, string>;
export const baseline = (): Profile => ({
  name: '',
  enabled: true,
  aliases: {},
  optional: ['性別'],
  excluded: {},
  order: [...outputColumns],
});
export const operators = registry.operators;
export function targets(op: (typeof operators)[number]) {
  if (op.class !== 'replace') return [];
  const p = op.parameters;
  const generated = operators
    .filter((o) => o.order < op.order)
    .flatMap((o) => o.lists.function_descriptions?.map((f) => f.key) ?? []);
  return generated.filter((c) =>
    p.attribute_filter_type === 'single'
      ? p.attribute === c
      : p.attribute_filter_type === 'subset'
        ? p.attributes?.split('|').includes(c)
        : new RegExp(p.regular_expression!).test(c),
  );
}
function check(ok: unknown, issue: string): asserts ok {
  if (!ok) throw new Error(issue);
}
export function object(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}
function subset(list: unknown, allowed: string[]) {
  return (
    Array.isArray(list) &&
    new Set(list).size === list.length &&
    list.every((x) => allowed.includes(x))
  );
}
export function validateProfile(p: Profile) {
  check(
    object(p) &&
      Object.keys(p).sort().join() ===
        'aliases,enabled,excluded,name,optional,order',
    '範本結構不符',
  );
  const text = /^[\p{L}\p{N}_()（）.、 -]{1,40}$/u;
  check(
    typeof p.name === 'string' &&
      text.test(p.name) &&
      p.name.trim() === p.name &&
      typeof p.enabled === 'boolean',
    '請填寫 1 至 40 字範本名稱，不含特殊符號',
  );
  check(
    subset(p.order, outputColumns) && p.order.length === outputColumns.length,
    '輸出必須保留全部標準欄位，且不可重複',
  );
  check(
    subset(
      p.optional,
      requiredColumns.filter((c) => c !== '個案姓名'),
    ),
    '選填欄位無效，個案姓名為必填',
  );
  check(object(p.aliases) && object(p.excluded), '請檢查欄位和算子設定');
  const used = new Set([
    ...requiredColumns,
    '__proto__',
    'prototype',
    'constructor',
  ]);
  for (const [name, aliases] of Object.entries(p.aliases)) {
    check(
      requiredColumns.includes(name) &&
        Array.isArray(aliases) &&
        aliases.length <= 10,
      '每欄最多十個別名',
    );
    for (const alias of aliases) {
      check(
        typeof alias === 'string' &&
          text.test(alias) &&
          alias === alias.trim() &&
          !/^(Clean|Extracted)_/.test(alias),
        '別名不合法或使用保留字',
      );
      check(!used.has(alias), '別名重複或與標準欄名衝突');
      used.add(alias);
    }
  }
  for (const [id, fields] of Object.entries(p.excluded)) {
    const op = operators.find(
      (x) => String(x.order) === id && x.class === 'replace',
    );
    check(op && subset(fields, targets(op)), '無法辨識的算子或套用欄位');
  }
  return p;
}
export function suggestions(headers: string[], p: Profile): Mapping {
  const result: Mapping = {};
  for (const target of requiredColumns) {
    if (headers.includes(target)) continue;
    const matches = headers.filter((h) => p.aliases[target]?.includes(h));
    if (matches.length === 1) result[target] = matches[0]!;
  }
  return result;
}
export function mapWorkbook(
  raw: ParsedWorkbook,
  p: Profile,
  mapping: Mapping,
  blank: string[],
) {
  check(object(mapping) && subset(blank, p.optional), '不允許的欄位設定');
  check(
    !raw.headers.some((h) => /^(Clean|Extracted)_/.test(h)),
    '來源已有清洗欄，無法重新對應',
  );
  const rename = new Map<string, string>();
  for (const [target, source] of Object.entries(mapping)) {
    check(
      requiredColumns.includes(target) &&
        !raw.headers.includes(target) &&
        !blank.includes(target),
      '標準欄位已存在或重複指定',
    );
    check(
      raw.headers.includes(source) &&
        !requiredColumns.includes(source) &&
        !rename.has(source),
      '來源欄不存在或已重複使用',
    );
    rename.set(source, target);
  }
  const headers = raw.headers.map((h) => rename.get(h) ?? h);
  const missing = requiredColumns.filter((h) => !headers.includes(h));
  check(
    subset(blank, missing) && missing.length === blank.length,
    '請對應所有缺少的欄位，或確認選填欄位留空',
  );
  check(
    headers.length > 0 && !assessSchema([...headers, ...blank]).errors.length,
    '欄位驗證失敗',
  );
  function convert<T>(row: Record<string, T>) {
    const copy = { ...row };
    for (const [from, to] of rename)
      if (Object.hasOwn(row, from)) {
        copy[to] = row[from]!;
        delete copy[from];
      }
    return copy;
  }
  const rows = rename.size ? raw.rows.map(convert) : raw.rows;
  const legacyRuleText = Object.fromEntries(
    Object.entries(raw.legacyRuleText).map(([i, row]) => [i, convert(row)]),
  );
  const numberFormats = raw.formatMetadata.numberFormats.map((f) => ({
    ...f,
    column: rename.get(f.column) ?? f.column,
  }));
  return {
    headers,
    rows,
    legacyRuleText,
    formatMetadata: { ...raw.formatMetadata, numberFormats },
    blank,
  };
}
export function exercise(p: Profile, old: Profile = baseline()) {
  verifyImportSettings(p);
  const cases: Row[] = [
    {
      個案姓名: ' 合成甲 ',
      手機: '912-345-678',
      居住地址: '虛構街１２號',
      連絡電話: '423456789轉12',
      聯絡人: '甲-0912345678',
    },
    {
      個案姓名: '合成乙',
      手機: '000',
      連絡電話: '23456789',
      戶籍地址: '虛構里９０號',
      聯絡人: '乙',
    },
    {
      個案姓名: '合成丙',
      手機: 912345678,
      性別: '未知',
      區別: '甲\t區',
      出生日期: 40000,
    },
  ];
  const rows = cases.map((row) =>
    Object.fromEntries(requiredColumns.map((k) => [k, row[k] ?? null])),
  );
  const before = cleanRows(requiredColumns, rows, {}, { profile: old });
  const after = cleanRows(requiredColumns, rows, {}, { profile: p });
  check(
    after.rows.length === rows.length &&
      after.columns.join() === p.order.join(),
    '輸出結構驗證失敗',
  );
  return rows.map((row, i) => {
    check(
      requiredColumns.every((k) => after.rows[i]![k] === row[k]),
      '原始值遭變更',
    );
    return {
      name: String(row.個案姓名),
      changes: p.order
        .filter((k) => before.rows[i]![k] !== after.rows[i]![k])
        .map((k) => ({
          field: k,
          before: before.rows[i]![k],
          after: after.rows[i]![k],
        })),
    };
  });
}

// Exercise every configured spelling through the same mapping path as a real import.
// One alternative per column per round keeps the work bounded to ten small files.
export function verifyImportSettings(profile: Profile) {
  validateProfile(profile);
  const rounds = Math.max(
    0,
    ...Object.values(profile.aliases).map((names) => names.length),
  );
  const checkFile = (names: string[], blank: string[]) => {
    const headers = names.filter((name) => !blank.includes(name));
    const row = Object.fromEntries(
      headers.map((name) => [name, '合成' + names.indexOf(name)]),
    );
    const synthetic = {
      headers,
      rows: [row],
      legacyRuleText: {},
      warnings: [],
      sheetName: '測試',
      formatMetadata: { date1904: false, numberFormats: [] },
    };
    const mapped = mapWorkbook(
      synthetic,
      profile,
      suggestions(headers, profile),
      blank,
    );
    const result = cleanRows(
      mapped.headers,
      mapped.rows,
      mapped.legacyRuleText,
      { profile, blanks: mapped.blank },
    );
    check(
      result.rows.length === 1 &&
        requiredColumns.every(
          (c, i) =>
            result.rows[0]![c] === (blank.includes(c) ? null : '合成' + i),
        ),
      '來源對應或缺欄檢查失敗',
    );
  };
  for (let i = 0; i < rounds; i++)
    checkFile(
      requiredColumns.map((c) => profile.aliases[c]?.[i] ?? c),
      [],
    );
  if (profile.optional.length) checkFile(requiredColumns, profile.optional);
  return {
    aliases: Object.values(profile.aliases).flat().length,
    optional: profile.optional.length,
  };
}
