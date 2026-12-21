import { ComparePanel } from './compare-panel';
import { useState, useEffect, useRef, useMemo } from 'react';
import { requiredColumns } from './engine';
import { profiles, history, RefreshRequired } from './auth-client/settings';
import {
  baseline,
  validateProfile,
  suggestions,
  exercise,
  type Active,
  type Mapping,
  type Profile,
  type Revision,
} from './templates';

function message(e: unknown) {
  return e instanceof Error ? e.message : '設定操作失敗';
}
export function MappingForm({
  headers,
  disabled,
  apply,
  pending,
}: {
  pending: (b: boolean) => void;
  headers: string[];
  disabled: boolean;
  apply: (input: {
    profile: Active | null;
    mapping: Mapping;
    blank: string[];
  }) => void;
}) {
  const [list, setList] = useState<Active[]>();
  const [reading, setReading] = useState(false);
  const [confirmed, confirmHeader] = useState(false);
  const [profile, choose] = useState<Active | null>(null);
  const [mapping, map] = useState<Mapping>({});
  const [blank, leave] = useState<string[]>([]);
  const [error, warn] = useState('');
  const edited =
    !!profile || Object.keys(mapping).length > 0 || blank.length > 0;
  useEffect(() => {
    pending(edited || reading);
    return () => pending(false);
  }, [pending, edited, reading]);
  const missing = requiredColumns.filter((c) => !headers.includes(c));
  const extras = headers.filter((c) => !requiredColumns.includes(c));
  if (headers.some((h) => /^(Clean|Extracted)_/.test(h))) return null;
  if (!confirmed && missing.length === requiredColumns.length)
    return (
      <div className="mapping">
        <p>
          第一列沒有任何標準欄名。請先確認這是標題列，以免把第一筆資料當作欄名。
        </p>
        <button disabled={disabled} onClick={() => confirmHeader(true)}>
          確認第一列是標題，手動對應
        </button>
      </div>
    );
  const cfg = profile?.config ?? baseline();
  const ready =
    missing.every((c) => mapping[c] || blank.includes(c)) &&
    new Set(Object.values(mapping)).size === Object.keys(mapping).length;
  return (
    <details className="mapping">
      <summary>欄位對應與已發布範本{edited ? ' · 尚未套用' : ''}</summary>
      <p>
        可手動對應來源欄名，輸出會改用標準欄名。未指定的額外欄位照原順序保留。確認後如需重選，請重新選檔。
      </p>
      <button
        disabled={disabled || reading}
        onClick={async () => {
          if (edited && !confirm('讀取清單會重設尚未套用的對應，確定繼續？'))
            return;
          setReading(true);
          try {
            setList(await profiles());
            choose(null);
            map({});
            leave([]);
            warn('');
          } catch (e) {
            warn(message(e));
          } finally {
            setReading(false);
          }
        }}
      >
        {reading ? '正在讀取…' : '讀取已發布範本'}
      </button>
      <fieldset disabled={reading || disabled}>
        {error && <p role="alert">{error}</p>}
        {list &&
          (!list.length ? (
            <p>尚無已啟用的範本，可手動對應。</p>
          ) : (
            <label>
              使用範本
              <select
                value={profile?.id ?? 0}
                onChange={(e) => {
                  const next =
                    list.find((r) => r.id === Number(e.target.value)) ?? null;
                  choose(next);
                  map(suggestions(headers, next?.config ?? baseline()));
                  leave([]);
                }}
              >
                <option value="0">原始 RapidMiner</option>
                {list.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.config.name} · v{r.id}
                  </option>
                ))}
              </select>
            </label>
          ))}
        {profile && (
          <p>
            修改 {Object.values(cfg.excluded).filter((x) => x.length).length}{' '}
            條規則範圍 ·{' '}
            {cfg.order.join() === baseline().order.join()
              ? '標準欄序'
              : '自訂欄序'}
          </p>
        )}
        {missing.map((c) => (
          <div className="filters" key={c}>
            <label>
              {c}
              <select
                aria-label={'對應 ' + c}
                value={mapping[c] ?? ''}
                disabled={blank.includes(c)}
                onChange={(e) => {
                  const next = { ...mapping };
                  if (e.target.value) next[c] = e.target.value;
                  else delete next[c];
                  map(next);
                }}
              >
                <option value="">請選擇來源欄</option>
                {extras.map((x) => (
                  <option
                    key={x}
                    disabled={
                      Object.values(mapping).includes(x) && mapping[c] !== x
                    }
                  >
                    {x}
                  </option>
                ))}
              </select>
            </label>
            {cfg.optional.includes(c) && (
              <label>
                <input
                  type="checkbox"
                  checked={blank.includes(c)}
                  onChange={(e) => {
                    const next = { ...mapping };
                    delete next[c];
                    map(next);
                    leave(
                      e.target.checked
                        ? [...blank, c]
                        : blank.filter((k) => k !== c),
                    );
                  }}
                />
                {c}本次留空
              </label>
            )}
            {headers.filter((x) => cfg.aliases[c]?.includes(x)).length > 1 && (
              <small>符合多個別名，請人工確認。</small>
            )}
          </div>
        ))}
        <button
          disabled={!ready || disabled || (!profile && !missing.length)}
          onClick={() => apply({ profile, mapping, blank })}
        >
          確認套用
        </button>
        {edited && (
          <button
            onClick={() => {
              choose(null);
              map({});
              leave([]);
            }}
          >
            取消對應
          </button>
        )}
      </fieldset>
    </details>
  );
}

import { changes, controls, fieldIssues } from './profile-review';
import { notes } from './operator-guide';

const labels = { draft: '草稿', publish: '發布', restore: '還原為草稿' };
const sections = [
  '欄位與別名',
  '算子對照',
  '輸出欄序',
  '測試與發布',
  '異動紀錄',
];
const newKey = () => 'p' + crypto.randomUUID().replaceAll('-', '');
const date = (n: number) =>
  new Date(n * 1000).toLocaleString('zh-TW', {
    timeZone: 'Asia/Taipei',
    hour12: false,
  });
function Review({ rows }: { rows: ReturnType<typeof changes> }) {
  return rows.length ? (
    <div className="review-list">
      {rows.map(({ label, from, to }) => (
        <div key={label}>
          <strong>{label}</strong>
          <span>{from}</span>
          <span aria-hidden="true">→</span>
          <b>{to}</b>
        </div>
      ))}
    </div>
  ) : (
    <p>設定相同，沒有差異。</p>
  );
}

function OrderEditor({
  order,
  update,
}: {
  order: string[];
  update: (order: string[]) => void;
}) {
  const [announcement, say] = useState('');
  function move(index: number, dest: number) {
    if (dest < 0 || dest >= order.length || dest === index) return;
    const next = order.slice();
    next.splice(dest, 0, ...next.splice(index, 1));
    update(next);
    say(order[index] + ' 已移至第 ' + (dest + 1) + ' 欄');
  }
  const standard = baseline().order;
  return (
    <>
      <div className="work-head">
        <div>
          <h3>輸出欄序</h3>
          <small>
            選擇位置直接移動，或用箭頭微調。額外欄位會依來源順序附在最後。
          </small>
        </div>
        <button
          disabled={order.join() === standard.join()}
          onClick={() => {
            if (confirm('恢復 25 個標準欄位的預設順序？')) update(standard);
          }}
        >
          恢復預設欄序
        </button>
      </div>
      <div role="status">{announcement}</div>
      {order.map((field, i) => (
        <div
          key={field}
          className={'order-item' + (standard[i] !== field ? ' moved' : '')}
        >
          <select
            aria-label={field + '位置'}
            value={i + 1}
            onChange={(e) => move(i, Number(e.target.value) - 1)}
          >
            {order.map((_, n) => (
              <option key={n} value={n + 1}>
                {n + 1}
              </option>
            ))}
          </select>
          <span>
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
    </>
  );
}

function OperatorEditor({
  cfg,
  update,
}: {
  cfg: Profile;
  update: (change: Partial<Profile>) => void;
}) {
  const [query, search] = useState('');
  const [filter, filterBy] = useState('全部');
  const visible = controls.filter(({ op, fields }) => {
    const off = cfg.excluded[op.order]?.length ?? 0;
    return (
      (filter === '全部' ||
        (filter === '可調整' && fields.length) ||
        (filter === '已調整' && off) ||
        (filter === '已停用' && fields.length && off === fields.length)) &&
      [op.name, op.class, ...fields]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    );
  });
  return (
    <>
      <h3>調整規則套用範圍</h3>
      <small>
        勾選代表套用。全部取消會停用該條規則，後續算子仍會執行。語法與執行順序固定。
      </small>
      <div className="filters">
        <input
          type="search"
          placeholder="搜尋算子或欄位"
          aria-label="查找算子"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="篩選算子"
          value={filter}
          onChange={(e) => filterBy(e.target.value)}
        >
          {['全部', '可調整', '已調整', '已停用'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <small role="status">
          {visible.length} / {controls.length} 項
        </small>
      </div>
      {!visible.length && (
        <button
          onClick={() => {
            search('');
            filterBy('全部');
          }}
        >
          找不到算子，重設搜尋
        </button>
      )}
      {visible.map(({ op, fields }) => {
        const off = cfg.excluded[op.order] ?? [];
        const toggle = (values: string[]) =>
          update({ excluded: { ...cfg.excluded, [op.order]: values } });
        const [description, verify] = notes[op.order]!;
        return (
          <details key={op.order} className="op-edit">
            <summary>
              {op.name}
              <span className={off.length ? 'flag amber' : 'flag'}>
                {fields.length
                  ? fields.length === off.length
                    ? '已停用'
                    : fields.length - off.length + ' / ' + fields.length + ' 欄'
                  : '固定'}
              </span>
            </summary>
            <p>{description}</p>
            <small>
              {op.class} · 上游　
              {op.inputs.map((x) => x.from_op).join('、') || '起點'}　下游　
              {op.outputs.map((x) => x.to_op ?? x.to_port).join('、') || '結束'}
            </small>
            {fields.length > 0 && (
              <>
                <code>
                  {op.parameters.replace_what} →{' '}
                  {op.parameters.replace_by === ' '
                    ? '一個空格'
                    : op.parameters.replace_by || '空字串'}
                </code>
                <div className="op-fields">
                  {fields.map((k) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        checked={!off.includes(k)}
                        onChange={(e) =>
                          toggle(
                            e.target.checked
                              ? off.filter((x) => x !== k)
                              : [...off, k],
                          )
                        }
                      />
                      {k}
                    </label>
                  ))}
                </div>
                {off.length > 0 && (
                  <button onClick={() => toggle([])}>恢復此算子全部欄位</button>
                )}
              </>
            )}
            <p className="check-note">驗證方式　{verify}</p>
          </details>
        );
      })}
    </>
  );
}

export function Maintenance({
  modified,
  saving,
}: {
  modified: (v: boolean) => void;
  saving: (v: boolean) => void;
}) {
  const [list, setList] = useState<Revision[]>([]);
  const [key, setKey] = useState(newKey);
  const [cfg, set] = useState<Profile>(baseline);
  const [tab, go] = useState(0);
  const [status, note] = useState('');
  const [error, warn] = useState('');
  const [busy, wait] = useState(true);
  const [writing, write] = useState(false);
  const [blocked, block] = useState(false);
  const [tested, test] = useState<ReturnType<typeof exercise>>();
  const [comparing, compare] = useState(false);
  const [initial, init] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const current = list.find((r) => r.key === key);
  const published = list.find((r) => r.key === key && r.action === 'publish');
  const previous = useMemo(() => published?.config ?? baseline(), [published]);
  const edits = useMemo(
    () => changes(current?.config ?? baseline(), cfg),
    [current, cfg],
  );
  const diff = useMemo(() => changes(previous, cfg), [previous, cfg]);
  const dirty = edits.length > 0;
  const issues = useMemo(() => fieldIssues(cfg), [cfg]);
  const issueCount = Object.keys(issues).length;
  const keys = Array.from(new Set(list.map((r) => r.key)));
  const offCount = Object.values(cfg.excluded).filter((a) => a.length).length;
  const disabledCount = controls.filter(
    ({ op, fields }) =>
      fields.length && cfg.excluded[op.order]?.length === fields.length,
  ).length;
  const validName =
    /^[\p{L}\p{N}_()（）.、 -]{1,40}$/u.test(cfg.name) &&
    cfg.name.trim() === cfg.name;
  const state = dirty
    ? '尚未儲存'
    : !current
      ? '新範本'
      : current.action === 'publish'
        ? '已發布'
        : tested
          ? '已試跑'
          : '草稿';
  const canPublish =
    !blocked &&
    !dirty &&
    tested &&
    current &&
    current.action !== 'publish' &&
    !comparing;
  const focusTop = () =>
    requestAnimationFrame(() => {
      top.current?.focus({ preventScroll: true });
      top.current?.scrollIntoView({ block: 'start' });
    });
  function update(change: Partial<Profile>) {
    set({ ...cfg, ...change });
    test(undefined);
    note('');
    if (!blocked) warn('');
  }
  function select(id: string, rows = list) {
    setKey(id);
    set(rows.find((r) => r.key === id)?.config ?? baseline());
    test(undefined);
    warn('');
    note('');
    go(0);
  }
  function discard() {
    return !dirty || confirm('放棄未儲存的變更？');
  }
  function copy() {
    const name =
      Array.from(cfg.name || '未命名')
        .slice(0, 37)
        .join('') + ' 副本';
    setKey(newKey());
    update({ name });
    go(0);
    focusTop();
  }
  async function load(first = false) {
    if (!first && !discard()) return;
    wait(true);
    warn('');
    note('');
    try {
      const rows = await history();
      setList(rows);
      select(
        !first && rows.some((x) => x.key === key)
          ? key
          : (rows[0]?.key ?? newKey()),
        rows,
      );
      init(true);
      block(false);
      if (!first) note('已讀取最新版本，請核對異動紀錄。');
    } catch (e) {
      warn(message(e));
      block(true);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void load(true);
  }, []);
  useEffect(() => {
    modified(dirty);
    return () => modified(false);
  }, [dirty, modified]);
  useEffect(() => {
    saving(writing);
    return () => saving(false);
  }, [writing, saving]);
  useEffect(() => {
    if (!dirty && !writing) return;
    function protect(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [dirty, writing]);
  async function save(action: Revision['action'], source?: number) {
    if (busy || blocked || (action === 'publish' && !canPublish)) return;
    warn('');
    note('');
    try {
      if (action !== 'restore') validateProfile(cfg);
      if (
        action === 'publish' &&
        !confirm(
          '確定發布「' +
            cfg.name +
            '」v' +
            source +
            '？\n' +
            (cfg.enabled
              ? '新載入的使用者可選用此範本。'
              : '發布後將停用此範本，使用者無法再選用。') +
            '已套用的資料不受影響。',
        )
      )
        return;
      if (
        action === 'restore' &&
        !confirm('將 v' + source + ' 另存為草稿？發布前仍使用現行設定。')
      )
        return;
      wait(true);
      write(true);
      const base = current?.id ?? 0;
      const rows = await history(
        action === 'draft'
          ? { key, base, action, config: cfg, source: null }
          : { key, base, action, source: source!, config: null },
      );
      setList(rows);
      select(key, rows);
      go(action === 'publish' ? 4 : 3);
      note(
        labels[action] + '完成，版本 v' + rows.find((r) => r.key === key)?.id,
      );
      focusTop();
    } catch (e) {
      warn(message(e));
      if (e instanceof RefreshRequired) block(true);
      focusTop();
    } finally {
      wait(false);
      write(false);
    }
  }
  return (
    <section className="settings">
      <div className="panel work-summary" ref={top} tabIndex={-1}>
        <div className="work-head">
          <div>
            <h2>清洗範本</h2>
            <small>已建立 {keys.length} / 12 組</small>
          </div>
          <button disabled={busy} onClick={() => void load()}>
            重新讀取
          </button>
        </div>
        {busy && (
          <p role="status">
            {writing ? '正在寫入版本，請稍候…' : '正在讀取範本…'}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {status && (
          <p className="ok" role="status">
            {status}
          </p>
        )}
        {blocked && (
          <p className="warning">
            已暫停寫入，請先重新讀取。尚未儲存的內容可在下方檢視。
          </p>
        )}
        {initial && (
          <fieldset disabled={busy}>
            <div className="picker">
              <select
                aria-label="切換維護範本"
                value={key}
                disabled={blocked}
                onChange={(e) => {
                  if (discard()) select(e.target.value);
                }}
              >
                {!current && <option value={key}>新範本 · 尚未儲存</option>}
                {keys.map((k) => {
                  const r = list.find((x) => x.key === k)!;
                  return (
                    <option key={k} value={k}>
                      {r.config.name} · v{r.id} {labels[r.action]}
                    </option>
                  );
                })}
              </select>
              <button
                disabled={blocked || keys.length >= 12}
                onClick={() => {
                  if (discard()) select(newKey());
                }}
              >
                新增範本
              </button>
              <button
                disabled={blocked || keys.length >= 12 || !current}
                onClick={copy}
              >
                複製為新範本
              </button>
            </div>
            <div className="work-meta">
              <div>
                <small>現行發布版</small>
                <strong>
                  {published
                    ? 'v' +
                      published.id +
                      ' · ' +
                      (previous.enabled ? '啟用' : '停用')
                    : '尚未發布'}
                </strong>
              </div>
              <div>
                <small>編輯狀態</small>
                <strong>
                  {current ? 'v' + current.id + ' · ' : ''}
                  {state}
                </strong>
              </div>
              <div>
                <small>{published ? '較現行版' : '較原始流程'}</small>
                <strong>{diff.length} 項差異</strong>
              </div>
            </div>
            <div className="edit-name">
              <label>
                範本名稱
                <input
                  type="text"
                  maxLength={40}
                  placeholder="例如　每月名冊"
                  value={cfg.name}
                  aria-invalid={!!cfg.name && !validName}
                  onChange={(e) => update({ name: e.target.value })}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={cfg.enabled}
                  onChange={(e) => update({ enabled: e.target.checked })}
                />
                發布後啟用
              </label>
            </div>
            <small>
              僅填通用名稱與欄名，勿輸入個案資料。未套用範本時使用原始流程。
            </small>
            {cfg.name && !validName && (
              <p className="error" role="alert">
                名稱限 1 至 40 字，請移除特殊符號或首尾空白。
              </p>
            )}
            {!cfg.enabled && (
              <p className="warning">
                發布後會停用此範本。已套用的資料不會改變。
              </p>
            )}
          </fieldset>
        )}
      </div>
      {initial && (
        <fieldset disabled={busy} className="work-area">
          <div className="panel work-body">
            <div role="group" aria-label="維護功能" className="work-nav">
              {sections.map((x, i) => (
                <button
                  key={x}
                  onClick={() => go(i)}
                  aria-pressed={tab === i}
                  className={tab === i ? 'active' : ''}
                >
                  {x}
                </button>
              ))}
            </div>
            {tab === 0 && (
              <>
                <h3>欄位與別名</h3>
                <small>
                  每欄可填 10 個別名，以逗號分隔。選填欄缺少時仍須確認留空。
                </small>
                {requiredColumns.map((c) => (
                  <div className="field-row" key={c}>
                    <label>
                      {c}
                      <input
                        type="text"
                        aria-label={c + '別名'}
                        aria-invalid={!!issues[c]}
                        aria-describedby={issues[c] ? 'issue-' + c : undefined}
                        placeholder={
                          c === '手機' ? '行動電話,行動號碼' : '輸入別名'
                        }
                        value={cfg.aliases[c]?.join(',') ?? ''}
                        onChange={(e) =>
                          update({
                            aliases: {
                              ...cfg.aliases,
                              [c]: e.target.value
                                ? e.target.value.split(/[,，]/)
                                : [],
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        aria-label={c + '可留空'}
                        disabled={c === '個案姓名'}
                        checked={cfg.optional.includes(c)}
                        onChange={(e) =>
                          update({
                            optional: e.target.checked
                              ? [...cfg.optional, c]
                              : cfg.optional.filter((x) => x !== c),
                          })
                        }
                      />
                      {c === '個案姓名' ? '必填' : '可留空'}
                    </label>
                    {issues[c] && (
                      <small id={'issue-' + c} className="field-error">
                        {issues[c]}
                      </small>
                    )}
                  </div>
                ))}
              </>
            )}
            {tab === 1 && <OperatorEditor cfg={cfg} update={update} />}
            {tab === 2 && (
              <OrderEditor
                order={cfg.order}
                update={(order) => update({ order })}
              />
            )}
            {tab === 3 && (
              <>
                <h3>
                  與{published ? '現行 v' + published.id : '原始流程'}比較
                </h3>
                <small>
                  已調整 {offCount} 條規則，其中 {disabledCount}{' '}
                  條完全停用。欄序與別名請依下列設定差異核對。
                </small>
                <Review rows={diff} />
                <h3>試跑與發布</h3>
                <p>
                  內建案例只檢查清洗及輸出。請另用虛構來源檔驗證別名與選填欄。
                </p>
                <button
                  disabled={!validName || !!issueCount || comparing}
                  onClick={() => {
                    try {
                      test(exercise(cfg, previous));
                      warn('');
                    } catch (e) {
                      warn(message(e));
                    }
                  }}
                >
                  試跑合成資料
                </button>
                {tested && (
                  <>
                    <p className="ok">
                      已驗證 {tested.length}{' '}
                      筆合成案例的欄序、筆數及原始值。請確認以下差異。
                    </p>
                    {tested.map((x) => (
                      <article key={x.name}>
                        {x.name} · {x.changes.length} 格變更
                        {x.changes.map((d) => (
                          <div key={d.field}>
                            {d.field}　{String(d.before ?? '缺值')} →{' '}
                            {String(d.after ?? '缺值')}
                          </div>
                        ))}
                      </article>
                    ))}
                    <ComparePanel
                      before={previous}
                      after={cfg}
                      onBusy={compare}
                    />
                  </>
                )}
                <div className="release">
                  <button
                    className="button"
                    disabled={!canPublish}
                    onClick={() => save('publish', current?.id)}
                  >
                    發布此版本
                  </button>
                  <small>
                    {comparing
                      ? '正在比對，請等待完成或取消。'
                      : dirty
                        ? '請先儲存草稿，再重新試跑。'
                        : current?.action === 'publish'
                          ? '目前為已發布版本。'
                          : !current
                            ? '請先建立草稿。'
                            : !tested
                              ? '試跑合成資料後即可發布。'
                              : cfg.enabled
                                ? '確認差異後發布，供使用者選用。'
                                : '此版本發布後將停用範本。'}
                  </small>
                </div>
              </>
            )}
            {tab === 4 && (
              <>
                <h3>異動紀錄</h3>
                <small>
                  顯示全站最近 50
                  次異動中屬於此範本的紀錄，另保留最新和現行版本。時間為台北時間。
                </small>
                {!current && <p>尚無紀錄。儲存第一份草稿後即可追蹤版本。</p>}
                {list
                  .filter((x) => x.key === key)
                  .map((r) => (
                    <article key={r.id} className="revision">
                      <strong>
                        v{r.id} · {labels[r.action]}{' '}
                        {r.source ? '自 v' + r.source : ''} · {r.config.name}
                      </strong>
                      {published?.id === r.id && (
                        <span className="flag">
                          現行{r.config.enabled ? '啟用' : '停用'}
                        </span>
                      )}
                      <small>
                        {date(r.created)} · {r.actor}
                      </small>
                      {published?.id !== r.id && (
                        <details>
                          <summary>與現行設定比較</summary>
                          <Review rows={changes(previous, r.config)} />
                        </details>
                      )}
                      {r.action === 'publish' && (
                        <button
                          disabled={blocked || dirty}
                          onClick={() => save('restore', r.id)}
                        >
                          還原 v{r.id} 為草稿
                        </button>
                      )}
                    </article>
                  ))}
              </>
            )}
          </div>
          <div className="savebar">
            <div aria-live="polite">
              <strong>
                {issueCount
                  ? issueCount + ' 欄需修正'
                  : dirty
                    ? edits.length + ' 項尚未儲存'
                    : state}
              </strong>
              <small>
                {blocked
                  ? '請重新讀取版本'
                  : !validName
                    ? '請填寫有效範本名稱'
                    : issueCount
                      ? '請檢查欄位與別名'
                      : dirty
                        ? '儲存後進入測試，不會自動發布'
                        : current
                          ? '版本 v' + current.id
                          : '編輯後即可儲存'}
              </small>
            </div>
            {dirty && (
              <button
                className="link"
                onClick={() => {
                  if (discard()) select(key);
                }}
              >
                放棄變更
              </button>
            )}
            {issueCount && tab !== 0 ? (
              <button
                onClick={() => {
                  go(0);
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLInputElement>(
                        '.field-row [aria-invalid=true]',
                      )
                      ?.focus(),
                  );
                }}
              >
                檢查欄位
              </button>
            ) : (
              <button
                className="button"
                disabled={
                  !dirty || blocked || !!issueCount || !validName || comparing
                }
                onClick={() => save('draft')}
              >
                儲存草稿
              </button>
            )}
          </div>
        </fieldset>
      )}
    </section>
  );
}
