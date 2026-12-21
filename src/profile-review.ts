import { requiredColumns } from './engine.ts';
import { operators, targets, type Profile } from './templates.ts';

export function fieldIssues(cfg: Profile) {
  const issues: Record<string, string> = {};
  const owners = new Map<string, string>();
  for (const field of requiredColumns) {
    const values = cfg.aliases[field] ?? [];
    if (values.length > 10) issues[field] = '每欄最多 10 個別名';
    for (const alias of values) {
      const owner = owners.get(alias);
      if (!alias) issues[field] = '逗號之間不可留空';
      else if (
        !/^[\p{L}\p{N}_()（）.、 -]{1,40}$/u.test(alias) ||
        alias.trim() !== alias
      )
        issues[field] = '限 1 至 40 字，請移除首尾空白或特殊符號';
      else if (
        requiredColumns.includes(alias) ||
        /^(Clean_|Extracted_|__proto__$|prototype$|constructor$)/.test(alias)
      )
        issues[field] = '不可使用標準欄名或保留名稱';
      else if (owner) {
        issues[field] =
          owner === field ? '同欄的別名重複' : '與「' + owner + '」的別名重複';
        if (owner !== field) issues[owner] = '與「' + field + '」的別名重複';
      }
      owners.set(alias, field);
    }
  }
  return issues;
}

export const controls = operators.map((op) => ({ op, fields: targets(op) }));
export function changes(before: Profile, after: Profile) {
  const rows: { label: string; from: string; to: string }[] = [];
  const add = (label: string, from: string, to: string) => {
    if (from !== to) rows.push({ label, from: from || '無', to: to || '無' });
  };
  add('範本名稱', before.name, after.name);
  add(
    '發布狀態',
    before.enabled ? '啟用' : '停用',
    after.enabled ? '啟用' : '停用',
  );
  for (const c of requiredColumns) {
    add(
      c + '別名',
      before.aliases[c]?.join('、') ?? '',
      after.aliases[c]?.join('、') ?? '',
    );
    add(
      c,
      before.optional.includes(c) ? '可留空' : '必填',
      after.optional.includes(c) ? '可留空' : '必填',
    );
  }
  for (const { op, fields } of controls) {
    const affected = (p: Profile) =>
      fields.filter((c) => p.excluded[op.order]?.includes(c)).join('、');
    add(op.name + ' · 排除欄位', affected(before), affected(after));
  }
  before.order.forEach((field, i) =>
    add('第 ' + (i + 1) + ' 欄', field, after.order[i]!),
  );
  return rows;
}
