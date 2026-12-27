import { useMemo, useState } from 'react';
import { cleanRows, requiredColumns } from './engine';
import { baseline, type Profile } from './templates';
import './order-editor.css';

export type OrderEditorProps = {
  order: string[];
  update: (order: string[]) => void;
  cfg: Profile;
};

const extra = ['來源備註', '匯入批次'];
const demo: Record<string, string | null> = {
  個案姓名: '合成甲',
  性別: '女',
  區別: '中正區',
  里別: '文盛里',
  身分證字號: 'X000000000',
  出生日期: '1992/05/14',
  連絡電話: '04-2345-6789',
  手機: '0912-345-678',
  居住地址: '示範路１２號',
  戶籍地址: '同居住地址',
  聯絡人: '合成乙-0912345678',
  來源備註: '虛構預覽資料',
  匯入批次: 'DEMO-001',
};

function moveItem(list: string[], from: number, to: number) {
  if (
    from < 0 ||
    to < 0 ||
    from >= list.length ||
    to >= list.length ||
    from === to
  )
    return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

function pairedMove(list: string[], field: string, to: number) {
  const pair =
    field === '聯絡人' ||
    field.endsWith('聯絡人姓名') ||
    field.endsWith('聯絡人電話')
      ? list.filter((x) => x === '聯絡人' || /聯絡人姓名|聯絡人電話/.test(x))
      : list.filter(
          (x) => x.replace(/^Clean_/, '') === field.replace(/^Clean_/, ''),
        );
  if (pair.length === 1) return moveItem(list, list.indexOf(field), to);
  const current = list.indexOf(field);
  const indices = pair.map((x) => list.indexOf(x)).sort((a, b) => a - b);
  const remaining = list.filter((x) => !pair.includes(x));
  const target = Math.max(
    0,
    Math.min(remaining.length, to - indices.indexOf(current)),
  );
  remaining.splice(target, 0, ...indices.map((i) => list[i]!));
  return remaining;
}

export function OrderEditor({ order, update, cfg }: OrderEditorProps) {
  const [announcement, say] = useState('');
  const [paired, setPaired] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const standard = baseline().order;
  const headers = useMemo(() => [...requiredColumns, ...extra], []);
  const preview = useMemo(
    () => cleanRows(headers, [demo], {}, { profile: cfg }).rows[0],
    [headers, cfg],
  );
  const output = [...order, ...extra];
  const move = (index: number, dest: number) => {
    if (dest < 0 || dest >= order.length || dest === index) return;
    const next = paired
      ? pairedMove(order, order[index]!, dest)
      : moveItem(order, index, dest);
    update(next);
    say(`${order[index]} 已移至第 ${next.indexOf(order[index]!) + 1} 欄`);
  };
  const category = (field: string) =>
    field.startsWith('Extracted_')
      ? 'extracted'
      : field.startsWith('Clean_')
        ? 'clean'
        : field.startsWith('Extra_') || extra.includes(field)
          ? 'extra'
          : 'raw';
  return (
    <section className="order-editor">
      <div className="work-head">
        <div>
          <h3>輸出欄序</h3>
          <small>
            拖曳或用位置選單、方向鍵調整。使用虛構資料即時執行清洗預覽。
          </small>
        </div>
        <button
          disabled={order.join() === standard.join()}
          onClick={() => update([...standard])}
        >
          一鍵恢復預設
        </button>
      </div>
      <div className="order-legend">
        <span className="order-raw">原始</span>
        <span className="order-clean">清洗</span>
        <span className="order-extracted">擷取</span>
        <span className="order-extra">額外</span>
      </div>
      <div className="order-preview-wrap">
        <table className="order-preview">
          <caption>虛構資料預覽（{output.length} 欄）</caption>
          <thead>
            <tr>
              {output.map((f, i) => (
                <th key={f} className={`order-${category(f)}`}>
                  <small>{i < 26 ? String.fromCharCode(65 + i) : 'AA'}</small>
                  <br />
                  {f}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {output.map((f) => (
                <td key={f}>{String(preview?.[f] ?? demo[f] ?? '—')}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <label className="order-pair">
        <input
          type="checkbox"
          checked={paired}
          onChange={(e) => setPaired(e.target.checked)}
        />{' '}
        成組移動原始欄與清洗欄（聯絡人含擷取欄）
      </label>
      <div role="status" aria-live="polite">
        {announcement}
      </div>
      <div className="order-grid" aria-label="欄位排序">
        {order.map((field, i) => (
          <div
            key={field}
            className={`order-item ${standard[i] !== field ? 'moved' : ''}`}
            draggable
            onDragStart={() => setDragging(field)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragging) move(order.indexOf(dragging), i);
              setDragging(null);
            }}
            onDragEnd={() => setDragging(null)}
          >
            <select
              aria-label={`${field}位置`}
              value={i + 1}
              onChange={(e) => move(i, Number(e.target.value) - 1)}
            >
              {order.map((_, n) => (
                <option key={n} value={n + 1}>
                  {n + 1}
                </option>
              ))}
            </select>
            <span
              className={`order-name order-${category(field)}`}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  move(i, i - 1);
                }
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  move(i, i + 1);
                }
              }}
              title="可用上、下方向鍵調整"
            >
              {field}
              {standard[i] !== field && (
                <small>原第 {standard.indexOf(field) + 1} 欄</small>
              )}
            </span>
            {[-1, 1].map((n) => (
              <button
                key={n}
                aria-label={field + (n < 0 ? '上移' : '下移')}
                disabled={!order[i + n]}
                onClick={() => move(i, i + n)}
              >
                {n < 0 ? '↑' : '↓'}
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
