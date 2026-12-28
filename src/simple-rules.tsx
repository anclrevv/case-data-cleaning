import { useEffect, useMemo, useState } from 'react';
import { requiredColumns } from './engine.ts';
import { operators, targets, type Profile } from './templates.ts';
import {titles,groups,sampleByField,entries,type Entry} from './rule-catalog.ts';
import { compareSimulation } from './simulator.ts';
import './simple-rules.css';

type Props = {
  cfg: Profile;
  previous: Profile;
  update: (x: Partial<Profile>) => void;
  focusField?: string;
};
const label = (name: string) =>
  name.replace(/^Clean_/, '清洗後的').replace(/^Extracted_/, '擷取的');
const shown = (value: unknown) =>
  value == null || value === '' ? '空白' : String(value);

export function SimpleRules({ cfg, previous, update, focusField }: Props) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('全部');
  const [field, setField] = useState(
    focusField && requiredColumns.includes(focusField) ? focusField : '手機',
  );
  const [value, setValue] = useState(
    sampleByField[focusField ?? '手機'] ?? sampleByField.手機!,
  );
  const list = useMemo(
    () =>
      entries.filter(
        (entry) =>
          (group === '全部' || entry.category === group) &&
          `${entry.title} ${entry.orders.join(' ')} ${entry.fields.join(' ')} ${entry.note ?? ''} ${entry.sample ?? ''}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      ),
    [group, query],
  );
  const excluded = cfg.excluded;
  useEffect(() => {
    if (!focusField || !requiredColumns.includes(focusField)) return;
    setField(focusField);
    setValue(sampleByField[focusField] ?? '合成測試值');
    setGroup('全部');
    setQuery(focusField);
  }, [focusField]);
  function setFields(orders: number[], name: string, enabled: boolean) {
    const next = { ...excluded };
    for (const order of orders) {
      const key = String(order),
        off = (next[key] ?? []).filter((item) => item !== name);
      if (!enabled) off.push(name);
      if (off.length) next[key] = off;
      else delete next[key];
    }
    update({ excluded: next });
  }
  function toggleEntry(entry: Entry, enabled: boolean) {
    const next = { ...excluded };
    for (const order of entry.orders)
      if (enabled) delete next[String(order)];
      else
        next[String(order)] = [
          ...targets(operators.find((op) => op.order === order)!),
        ];
    update({ excluded: next });
  }
  function toggleGroup(enabled: boolean) {
    const next = { ...excluded };
    for (const entry of list) {
      for (const order of entry.orders)
        if (enabled) delete next[String(order)];
        else
          next[String(order)] = [
            ...targets(operators.find((op) => op.order === order)!),
          ];
    }
    update({ excluded: next });
  }
  const visibleEntries = list;
  const total = visibleEntries.reduce(
    (sum, entry) =>
      sum +
      entry.orders.reduce(
        (n, order) =>
          n + targets(operators.find((op) => op.order === order)!).length,
        0,
      ),
    0,
  );
  const offTotal = visibleEntries.reduce(
    (sum, entry) =>
      sum +
      entry.orders.reduce(
        (n, order) =>
          n +
          targets(operators.find((op) => op.order === order)!).filter((name) =>
            excluded[String(order)]?.includes(name),
          ).length,
        0,
      ),
    0,
  );
  const checked = total > 0 && offTotal === 0,
    mixed = offTotal > 0 && offTotal < total;
  let simulation: ReturnType<typeof compareSimulation> | null = null;
  try {
    simulation = compareSimulation(field, value, previous, cfg);
  } catch {
    simulation = null;
  }

  return (
    <div className="simple-rules">
      <section className="sr-intro">
        <div>
          <h2>簡易規則</h2>
          <p>
            搜尋常用規則，逐欄調整套用範圍。預覽只用單筆虛構資料，離開頁面即清除。
          </p>
        </div>
        <span className="sr-count">{entries.length} 組規則</span>
      </section>
      <section className="sr-simulator" aria-labelledby="sr-sim-title">
        <div className="sr-section-title">
          <div>
            <span className="sr-kicker">本機試跑</span>
            <h3 id="sr-sim-title">試跑一筆虛構資料</h3>
          </div>
          <span className="sr-local">● 僅在本機記憶體</span>
        </div>
        <div className="sr-inputs">
          <label>
            選擇欄位
            <select
              aria-label="選擇欄位"
              value={field}
              onChange={(e) => {
                const next = e.target.value;
                setField(next);
                setValue(sampleByField[next] ?? '合成測試值');
              }}
            >
              {requiredColumns.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="sr-value">
            輸入虛構資料
            <input
              type="text"
              value={value}
              maxLength={80}
              onChange={(e) => setValue(e.target.value)}
              placeholder="只輸入虛構內容"
            />
          </label>
          <button
            type="button"
            onClick={() => setValue(sampleByField[field] ?? '合成測試值')}
          >
            載入範例
          </button>
        </div>
        {!simulation && <p role="alert">試跑失敗，請重新輸入一筆虛構值。</p>}
        {simulation && (
          <>
            <div className="sr-diff">
              <div>
                <span>{previous.name ? '現行發布版' : '原始流程'}</span>
                <strong>
                  {shown(
                    simulation.current
                      .filter((x) => x.field.startsWith('Clean_'))
                      .map((x) => shown(x.value))
                      .join(' ／ '),
                  )}
                </strong>
              </div>
              <b aria-hidden="true">→</b>
              <div>
                <span>修改後</span>
                <strong>
                  {shown(
                    simulation.modified
                      .filter((x) => x.field.startsWith('Clean_'))
                      .map((x) => shown(x.value))
                      .join(' ／ '),
                  )}
                </strong>
              </div>
            </div>
            <details className="sr-trace">
              <summary>
                查看輸出欄位與逐步變化 · {simulation.trace.length} 步
              </summary>
              <div className="sr-output">
                {simulation.current.map((item, i) => (
                  <div key={item.field}>
                    <span>{label(item.field)}</span>
                    <span>{shown(item.value)}</span>
                    <span>{shown(simulation!.modified[i]?.value)}</span>
                  </div>
                ))}
              </div>
              {simulation.trace.length ? (
                simulation.trace.map((step) => (
                  <article className="sr-step" key={step.order}>
                    <b>
                      第 {step.order} 步 ·{' '}
                      {titles[step.order] ?? '全形數字轉半形'}
                    </b>
                    {step.changes.map((change) => (
                      <p key={change.field}>
                        {label(change.field)}　{shown(change.before)} →{' '}
                        {shown(change.after)}
                      </p>
                    ))}
                  </article>
                ))
              ) : (
                <p className="sr-unchanged">這個輸入沒有產生值變化。</p>
              )}
            </details>
          </>
        )}
      </section>
      <section className="sr-rules">
        <div className="sr-section-title">
          <div>
            <span className="sr-kicker">規則清單</span>
            <h3>挑選要套用的規則</h3>
          </div>
          <span className="sr-status">
            {offTotal ? `已停用 ${offTotal} 個欄位規則` : '全部套用中'}
          </span>
        </div>
        <div className="sr-tools">
          <input
            type="search"
            aria-label="搜尋簡易規則"
            placeholder="搜尋規則或欄位，例如：手機、全形數字"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            aria-label="規則分類"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            {groups.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setGroup('全部');
            }}
          >
            清除搜尋
          </button>
        </div>
        <label className="sr-master">
          <input
            type="checkbox"
            disabled={!list.length}
            checked={checked}
            ref={(el) => {
              if (el) el.indeterminate = mixed;
            }}
            onChange={(e) => toggleGroup(e.target.checked)}
          />
          {'符合條件的 ' + list.length + ' 組規則'}：
          {mixed ? '部分套用' : checked ? '全部套用' : '全部停用'}
          <small>只切換下方符合搜尋的規則</small>
        </label>
        <p>
          取消勾選只會略過該步，後續檢查仍可能清空資料。單步範例顯示原規則的效果，請用上方試跑查看最後結果。
        </p>
        <div className="sr-list">
          {list.map((entry) => {
            const totalFields = entry.orders.reduce(
              (n, order) =>
                n + targets(operators.find((op) => op.order === order)!).length,
              0,
            );
            const off = entry.orders.reduce(
              (n, order) =>
                n +
                targets(operators.find((op) => op.order === order)!).filter(
                  (name) => excluded[String(order)]?.includes(name),
                ).length,
              0,
            );
            return (
              <article className="sr-rule" key={entry.orders.join('-')}>
                <div className="sr-rule-head">
                  <span className="sr-order">
                    {entry.orders.length > 1
                      ? '10 條'
                      : `第 ${entry.orders[0]} 步`}
                  </span>
                  <div>
                    <h4>{entry.title}</h4>
                    <small>
                      {entry.category} ·{' '}
                      {off ? `停用 ${off}/${totalFields} 欄` : '完整套用'}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="sr-rule-toggle"
                    aria-pressed={off === 0}
                    onClick={() => toggleEntry(entry, off > 0)}
                  >
                    {off === 0 ? '停用此規則' : '套用此規則'}
                  </button>
                </div>
                {entry.note && <p className="sr-note">{entry.note}</p>}
                {entry.fields.length > 0 && (
                  <div className="sr-fields">
                    {entry.fields.map((name) => {
                      const count = entry.orders.filter(
                          (order) => !excluded[String(order)]?.includes(name),
                        ).length,
                        isOn = count === entry.orders.length,
                        partial = count > 0 && !isOn;
                      return (
                        <label
                          key={name}
                          className={
                            isOn ? 'is-on' : partial ? 'is-partial' : ''
                          }
                        >
                          <input
                            type="checkbox"
                            checked={isOn}
                            ref={(el) => {
                              if (el) el.indeterminate = partial;
                            }}
                            aria-label={`${label(name)} · ${partial ? '部分套用' : isOn ? '已套用' : '已停用'}`}
                            onChange={(e) =>
                              setFields(entry.orders, name, e.target.checked)
                            }
                          />
                          {label(name)}
                          {partial ? ' · 部分' : ''}
                        </label>
                      );
                    })}
                  </div>
                )}
                <details>
                  <summary>關閉後會怎樣？</summary>
                  <p>
                    所選欄位會保留進入這一步前的值，跳過「{entry.title}」。
                    {entry.orders.includes(20)
                      ? '例如九碼手機不再補零，下一步可能會清空號碼。'
                      : entry.orders.includes(7)
                        ? '例如地址中的１２會保持全形。'
                        : '其他步驟仍照原本順序處理。'}
                    原始欄位不受影響。
                  </p>
                  <button
                    disabled={!off}
                    onClick={() => toggleEntry(entry, true)}
                  >
                    恢復這組預設
                  </button>
                </details>
                {entry.sample && (
                  <button
                    className="sr-example"
                    type="button"
                    onClick={() => {
                      const fieldName =
                        entry.fields
                          .find((name) => name.startsWith('Clean_'))
                          ?.replace(/^Clean_/, '') ??
                        (entry.category === '聯絡人' ? '聯絡人' : field);
                      setField(
                        requiredColumns.includes(fieldName)
                          ? fieldName
                          : '聯絡人',
                      );
                      setValue(entry.sample!);
                      document
                        .getElementById('sr-sim-title')
                        ?.scrollIntoView({ block: 'center' });
                    }}
                  >
                    單步範例（點選試跑全流程）　{entry.sample} →{' '}
                    {entry.expected || '空白'}
                  </button>
                )}
              </article>
            );
          })}
        </div>
        {!list.length && (
          <p className="sr-empty">找不到符合的規則，試試其他關鍵字。</p>
        )}
      </section>
    </div>
  );
}
