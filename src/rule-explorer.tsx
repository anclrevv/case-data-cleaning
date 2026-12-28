import { useState } from 'react';
import { cleanRows, requiredColumns, type Row } from './engine.ts';
import { operators, targets, type Profile } from './templates.ts';
import {
  entries,
  examples,
  friendly,
  groups,
  limits,
  sourceOf,
  status,
  title,
  valueText,
} from './rule-catalog.ts';
import { notes } from './operator-guide.ts';
import { compareSimulation } from './simulator.ts';
export type View = 'home' | 'flow' | 'fields' | 'cards' | 'sim' | 'faq' | 'ops';
export type Open = (view: View, field?: string, order?: number) => void;
type Props = { cfg: Profile; open: Open; field: string };
const purpose: Record<string, string> = {
  個案姓名: '用來辨識個案。必須有來源欄，系統不會推測或修正姓名。',
  性別: '不會從姓名或證號推測性別。',
  區別: '整理原有文字，不判斷行政區是否正確。',
  里別: '整理原有文字，不查詢行政區資料。',
  身分證字號: '保留來源內容，不檢查證號真偽或檢查碼。',
  出生日期:
    '保留來源型態和可保留的日期格式。下方文字試算不會模擬 Excel 日期系統。',
  連絡電話:
    '個案本人的連絡號碼。最終格式以 04 市話及 09 手機為主，其他區碼請核對原欄。',
  手機: '本人手機可能因 Excel 數值格式而缺少開頭的 0。只能補回符合條件的號碼。',
  居住地址: '整理空白和全形數字，不判定地址是否真實。',
  戶籍地址: '獨立處理戶籍地址，不會用居住地址補值。',
  聯絡人:
    '原始內容先分別擷取姓名和電話，再建立兩個清洗副本。結果只保留一支電話，請核對原文。',
};
const columns = (field: string, cfg: Profile) =>
  cfg.order.filter((k) => sourceOf(k) === field);
const choices = ['基本資料', '身分資料', '電話', '地址', '聯絡人'];
function FieldSelect({
  field,
  select,
}: {
  field: string;
  select: (x: string) => void;
}) {
  return (
    <label>
      選擇欄位
      <select
        aria-label="教學欄位"
        value={field}
        onChange={(e) => select(e.target.value)}
      >
        {choices.map((c, i) => (
          <optgroup key={c} label={c}>
            {requiredColumns
              .slice([0, 4, 6, 8, 10][i], [4, 6, 8, 10, 11][i])
              .map((f) => (
                <option key={f}>{f}</option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
export function Fields({ cfg, field, open }: Props) {
  const cols = columns(field, cfg);
  const derived = cols.filter((c) => c !== field);
  return (
    <>
      <div className="rg-heading">
        <h2>欄位清洗說明</h2>
        <FieldSelect field={field} select={(x) => open('fields', x)} />
      </div>
      <div className="rg-fields">
        <aside>
          {requiredColumns.map((c) => (
            <button
              key={c}
              aria-pressed={field === c}
              onClick={() => open('fields', c)}
            >
              {c}
            </button>
          ))}
        </aside>
        <div>
          <h3>{field}</h3>
          <p>{purpose[field]}</p>
          <p className="rg-tint">
            {cfg.optional.includes(field)
              ? '缺欄時可確認留空'
              : '須提供來源欄位'}{' '}
            · 可辨識的標題　{[field, ...(cfg.aliases[field] ?? [])].join('、')}
          </p>
          <h3>下載後會看到什麼？</h3>
          {cols.map((c) => (
            <div className="rg-output" key={c}>
              <small>第 {cfg.order.indexOf(c) + 1} 欄</small>
              <b>{c}</b>
              <span>{c === field ? '保留原始內容' : friendly(c)}</span>
            </div>
          ))}
          <p>其他來源欄位保留在 25 個標準欄之後，依原順序排列，不套用清洗。</p>
          <h3>虛構資料範例</h3>
          {examples[field].map((input) => {
            const result = compareSimulation(field, input, cfg, cfg);
            return (
              <details key={input} className="rg-sample">
                <summary>
                  <span className="rg-value">{input}</span> →{' '}
                  {result.modified
                    .filter((x) => x.field.startsWith('Clean_'))
                    .map((x) => valueText(x.value))
                    .join(' ／ ')}
                </summary>
                {derived.map((c) => (
                  <p key={c}>
                    {friendly(c)}　
                    <b>
                      {valueText(
                        result.modified.find((x) => x.field === c)?.value,
                      )}
                    </b>
                  </p>
                ))}
                <p>
                  {result.trace
                    .filter((t) => t.order !== 2 && t.order !== 30)
                    .map((t) => title(t.order))
                    .join(' → ') || '沒有取代步驟改寫內容'}
                </p>
              </details>
            );
          })}
          <div className="rg-actions">
            <button className="button" onClick={() => open('sim', field)}>
              試算{field}
            </button>
            <button onClick={() => open('cards', field)}>相關清洗規則</button>
            <button onClick={() => open('ops', field)}>相關算子</button>
          </div>
        </div>
      </div>
    </>
  );
}
export function Cards({
  cfg,
  field,
  open,
  query,
}: {
  cfg: Profile;
  field: string;
  open: Open;
  query: string;
}) {
  const [group, setGroup] = useState('全部');
  const list = entries.filter(
    (e) =>
      (!field || e.fields.some((k) => sourceOf(k) === field)) &&
      (group === '全部' || e.category === group) &&
      [e.title, e.category, e.note, e.sample, ...e.fields, limits[e.orders[0]]]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <div className="rg-heading">
        <h2>
          {field}清洗規則一覽 · {list.length} 組
        </h2>
        <select
          aria-label="功能分類"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
        >
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        {field && <button onClick={() => open('cards')}>全部欄位</button>}
      </div>
      <p>
        以下是原始規則的單步範例。狀態依檢視版本顯示，最終結果請看完整試算。
      </p>
      {!list.length && <p role="status">沒有符合的功能，請調整搜尋或分類。</p>}
      <div className="rg-grid">
        {list.map((e) => {
          const n = e.orders[0],
            state = status(cfg, e.orders, field);
          const sources = Array.from(new Set(e.fields.map(sourceOf)));
          return (
            <section key={n} className="rg-card">
              <div className="rg-heading">
                <small>{e.category}</small>
                <span className="rg-state" data-state={state}>
                  {state}
                </span>
              </div>
              <h3>{e.title}</h3>
              <p>{e.note}</p>
              <div className="rg-example">
                <span className="rg-value">{e.sample}</span>
                <span>→</span>
                <b className="rg-value">{valueText(e.expected)}</b>
              </div>
              <details>
                <summary>適用欄位與例外</summary>
                <p>{limits[n]}</p>
                {e.fields.map((k) => (
                  <div key={k}>
                    {friendly(k)} ·{' '}
                    {e.orders.every((o) => cfg.excluded[o]?.includes(k))
                      ? '已停用'
                      : e.orders.some((o) => cfg.excluded[o]?.includes(k))
                        ? '部分套用'
                        : '已啟用'}
                  </div>
                ))}
                <p>
                  略過這一步會保留進入這一步前的值，後面的規則仍會執行。
                  {n === 20 ? '例如 912345678 未補零，最後可能變成空白。' : ''}
                </p>
                <div className="rg-actions">
                  {sources.map((f) => (
                    <button key={f} onClick={() => open('fields', f)}>
                      {f}
                    </button>
                  ))}
                </div>
              </details>
              <div className="rg-actions">
                <button onClick={() => open('sim', field || sources[0], n)}>
                  立即試算
                </button>
                <button
                  onClick={() => open('ops', '', e.orders.length > 1 ? -7 : n)}
                >
                  {e.orders.length > 1 ? '查看 10 個算子' : '查看算子'}
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
export function simulateSteps(field: string, input: string, cfg: Profile) {
  const base: Row = Object.fromEntries(
    requiredColumns.map((f) => [f, f === field ? input : '合成']),
  );
  let previous = base;
  const steps: {
    order: number;
    name: string;
    value: unknown;
    before: unknown;
    changed: boolean;
    skipped: boolean;
  }[] = [];
  const result = cleanRows(
    requiredColumns,
    [base],
    {},
    {
      profile: cfg,
      onRuleStep: (order, _name, rows) => {
        const op = operators[order - 1];
        const touched =
          op.class === 'replace'
            ? targets(op)
            : (op.lists.function_descriptions?.map((x) => x.key) ?? []);
        for (const name of touched.filter((k) => sourceOf(k) === field)) {
          const value = rows[0][name],
            before = previous[name];
          steps.push({
            order,
            name,
            value,
            before,
            changed: value !== before,
            skipped: !!cfg.excluded[order]?.includes(name),
          });
        }
        previous = rows[0];
      },
    },
  );
  return { row: result.rows[0], steps };
}
export function Simulator({
  cfg,
  open,
  field,
  order,
}: Props & { order?: number }) {
  const [all, setAll] = useState(false);
  const [input, edit] = useState(
    order ? (notes[order]?.[2] ?? examples[field][0]) : examples[field][0],
  );
  const { row, steps } = simulateSteps(field, input, cfg);
  const labels = columns(field, cfg).filter((k) => k.startsWith('Clean_'));
  return (
    <>
      <div className="rg-heading">
        <h2>清洗模擬器</h2>
        <FieldSelect field={field} select={(x) => open('sim', x)} />
      </div>
      <p>
        僅用虛構文字試算一筆，最多 80
        字。結果依上方版本執行整個流程，離開即清除。
      </p>
      <label className="rg-input">
        輸入虛構資料
        <textarea
          maxLength={80}
          value={input}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      <div className="rg-actions">
        {examples[field].map((v, i) => (
          <button key={v} className="rg-value" onClick={() => edit(v)}>
            {field === '手機'
              ? [
                  '正常手機',
                  '缺少開頭 0',
                  '包含連字號',
                  '位數不足',
                  '全形數字',
                  '無效文字',
                  '號碼過長',
                ][i]
              : v}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {labels.map((name) => {
          const erased = steps
            .filter(
              (s) =>
                s.changed &&
                s.before != null &&
                s.before !== '' &&
                s.value === '' &&
                (s.name === name ||
                  s.name === name.replace('Clean_', 'Extracted_')),
            )
            .at(-1);
          return (
            <div className="rg-tint" key={name}>
              <small>{friendly(name)}</small>
              <h3 className="rg-value">{valueText(row[name])}</h3>
              {input !== '' &&
                row[name] === '' &&
                (erased ? (
                  <>
                    <b>清空原因 · {title(erased.order)}</b>
                    <p>
                      {erased.order === 21
                        ? '檢查時有 ' +
                          String(erased.before).length +
                          ' 個字元，須為 09 開頭的十碼半形數字。'
                        : entries.find((e) => e.orders.includes(erased.order))
                            ?.note}
                    </p>
                    <button onClick={() => open('ops', '', erased.order)}>
                      查看造成清空的算子
                    </button>
                  </>
                ) : (
                  <p>無法確認原因，請人工核對原文。</p>
                ))}
            </div>
          );
        })}
      </div>
      <div className="rg-heading">
        <h3>逐步處理</h3>
        <label>
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => setAll(e.target.checked)}
          />
          顯示未變更與停用步驟
        </label>
      </div>
      {steps
        .filter((s) => all || s.changed)
        .map((s) => (
          <div className="rg-step" key={s.order + s.name}>
            <button className="link" onClick={() => open('ops', '', s.order)}>
              {s.order} · {title(s.order)}
            </button>
            <small>
              {friendly(s.name)} ·{' '}
              {s.skipped
                ? '已停用'
                : s.before === undefined
                  ? '已建立'
                  : s.changed
                    ? '已變更'
                    : '未變更'}
            </small>
            <span className="rg-value">
              {s.before === undefined ? '' : valueText(s.before) + ' → '}
              {valueText(s.value)}
            </span>
          </div>
        ))}
      <button onClick={() => open('cards', field)}>查看相關清洗規則</button>
    </>
  );
}
