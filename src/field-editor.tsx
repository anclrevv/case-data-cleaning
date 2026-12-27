import { useEffect, useRef, useState } from 'react';
import { requiredColumns } from './engine.ts';
import {
  mapWorkbook,
  suggestions,
  type Mapping,
  type Profile,
} from './templates.ts';
import type { ParsedWorkbook } from './xlsx-io.ts';
import './field-editor.css';

const descriptions: Record<string, [string, string, string]> = {
  個案姓名: ['個案辨識姓名', '虛構甲', '保留原值'],
  性別: ['性別資訊', '女', '標準欄位'],
  區別: ['行政區或服務區', '中正區', '標準欄位'],
  里別: ['里、村名稱', '和平里', '標準欄位'],
  身分證字號: ['識別證號', 'X000000000', '依 RapidMiner 規則清洗'],
  出生日期: [
    '出生日期或 Excel 日期',
    '民國 80 年 1 月 2 日',
    '日期格式依原始規則處理',
  ],
  連絡電話: ['市話或主要聯絡號碼', '04-2345-6789', '依 RapidMiner 規則清洗'],
  手機: ['行動電話號碼', '0912-345-678', '依 RapidMiner 規則清洗'],
  居住地址: ['目前居住地址', '虛構路 10 號', '依 RapidMiner 規則清洗'],
  戶籍地址: ['戶籍登記地址', '合成街 20 號', '依 RapidMiner 規則清洗'],
  聯絡人: ['緊急或其他聯絡人', '合成聯絡人', '依 RapidMiner 規則清洗'],
};
type WorkerResult = {
  id: number;
  headers?: string[];
  rowCount?: number;
  sheetName?: string;
  error?: string;
};
export type FieldEditorProps = {
  cfg: Profile;
  update: (x: Partial<Profile>) => void;
  issues: Record<string, string>;
  showRules: (field: string) => void;
};

export function FieldEditor({
  cfg,
  update,
  issues,
  showRules,
}: FieldEditorProps) {
  const [file, setFile] = useState<WorkerResult>();
  const [confirmed, confirmHeader] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, warn] = useState('');
  const [chosen, choose] = useState<Mapping>({});
  const [draft, typeAlias] = useState<Record<string, string>>({});
  const active = useRef<Worker | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      active.current?.terminate();
      active.current = null;
    },
    [],
  );
  function clear() {
    active.current?.terminate();
    active.current = null;
    setReading(false);
    confirmHeader(false);
    setFile(undefined);
    warn('');
    choose({});
  }
  async function read(input: File) {
    clear();
    if (!/\.xlsx$/i.test(input.name) || input.size > 25 * 1024 * 1024)
      return warn('請選擇 25 MiB 以內的 XLSX。');
    setReading(true);
    let worker: Worker | undefined;
    function stop(result?: WorkerResult) {
      if (worker && active.current !== worker) return;
      clear();
      if (result?.headers?.length) setFile(result);
      else
        warn(
          '無法讀取第一張工作表。請確認檔案可開啟，標題不重複且沒有空白欄名。',
        );
    }
    try {
      worker = new Worker(
        new URL('./field-import.worker.ts', import.meta.url),
        { type: 'module' },
      );
      active.current = worker;
      worker.onmessage = (e: MessageEvent<WorkerResult>) => stop(e.data);
      worker.onerror = () => stop();
      const buffer = await input.arrayBuffer();
      if (active.current === worker)
        worker.postMessage({ buffer, id: 1 }, [buffer]);
    } catch {
      stop();
    }
  }
  const headers = confirmed ? (file?.headers ?? []) : [];
  const missing = requiredColumns.filter((name) => !headers.includes(name));
  const auto = suggestions(headers, cfg);
  const mapping: Mapping = {};
  const blank: string[] = [];
  for (const name of missing) {
    const value = chosen[name] ?? auto[name];
    if (value === '') {
      if (cfg.optional.includes(name)) blank.push(name);
    } else if (value) mapping[name] = value;
  }
  const extras = headers.filter((name) => !requiredColumns.includes(name));
  const unused = extras.filter(
    (name) => !Object.values(mapping).includes(name),
  );
  let outcome = '';
  if (confirmed) {
    const book: ParsedWorkbook = {
      headers,
      rows: [],
      sheetName: '合成',
      warnings: [],
      legacyRuleText: {},
      formatMetadata: { date1904: false, numberFormats: [] },
    };
    try {
      mapWorkbook(book, cfg, mapping, blank);
    } catch (e) {
      outcome = e instanceof Error ? e.message : '請檢查對應';
    }
  }
  function aliases(c: string, names: string[]) {
    update({ aliases: { ...cfg.aliases, [c]: names } });
    typeAlias({ ...draft, [c]: '' });
  }
  return (
    <section className="field-editor" aria-label="欄位對照設定">
      <div className="field-editor-head">
        <div>
          <h3>Excel 欄位對照</h3>
          <p>
            別名是同一欄的其他標題。例如「行動電話」可以對應「手機」。每欄最多
            10 個別名。
          </p>
        </div>
        <input
          hidden
          type="file"
          ref={picker}
          accept=".xlsx"
          aria-label="選擇欄位測試檔"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void read(f);
          }}
        />
        <button disabled={reading} onClick={() => picker.current?.click()}>
          選擇虛構 XLSX
        </button>
        {(reading || file) && (
          <button onClick={clear}>{reading ? '取消讀取' : '清除測試檔'}</button>
        )}
      </div>
      <p className="field-hint">
        可以直接編輯下方設定，也可以選檔測試。下拉選單只供本機試配，離開分頁即清除。只有加入草稿的通用別名會在儲存時送出，請勿輸入個案資料。
      </p>
      {reading && <p role="status">正在本機讀取標題…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {file && !confirmed && (
        <div className="field-confirm">
          第一張工作表有 {file.headers?.length} 欄、{file.rowCount}{' '}
          筆資料。請先確認第一列是標題。
          <button onClick={() => confirmHeader(true)}>
            確認第一列是標題，顯示對照
          </button>
        </div>
      )}
      {confirmed && (
        <>
          <div className="field-counts">
            <span>標準欄名 {requiredColumns.length - missing.length}</span>
            <span>已對應 {Object.keys(mapping).length}</span>
            <span>本次留空 {blank.length}</span>
            <span>
              待確認{' '}
              {missing.length - blank.length - Object.keys(mapping).length}
            </span>
            <span>額外欄位 {unused.length}</span>
          </div>
          <p role="status" className={outcome ? 'warning' : 'ok'}>
            {outcome ||
              '本次對應驗證通過。請核對用途，再決定是否記住新的通用別名。'}
          </p>
          {unused.length > 0 && (
            <p>未對應的欄位將保留在最後，包括 {unused.join('、')}。</p>
          )}
          <button onClick={() => choose({})}>重新用草稿別名試配</button>
        </>
      )}
      <div className="field-map-table">
        <div className="field-map-row field-map-title">
          <span>標準欄位與用途</span>
          <span>
            {confirmed ? 'Excel 來源與別名' : '其他可辨識的標題（別名）'}
          </span>
          <span>缺欄時的處理</span>
        </div>
        {requiredColumns.map((c) => {
          const [purpose, example] = descriptions[c];
          const names = cfg.aliases[c] ?? [];
          const value = draft[c]?.trim() ?? '';
          const source = mapping[c];
          const optional = cfg.optional.includes(c);
          function add() {
            if (value && !issues[c] && names.length < 10)
              aliases(c, [...names, value]);
          }
          return (
            <article className="field-map-row" key={c} id={'field-' + c}>
              <div>
                <strong>{c}</strong>
                <small>
                  {purpose} · 例「{example}」
                </small>
                <details>
                  <summary>輸出欄位</summary>
                  <small>
                    {c === '聯絡人'
                      ? '聯絡人、Extracted_聯絡人姓名、Clean_聯絡人姓名、Extracted_聯絡人電話、Clean_聯絡人電話'
                      : c + '、Clean_' + c}
                  </small>
                </details>
              </div>
              <div>
                {confirmed &&
                  (headers.includes(c) ? (
                    <b>✓ 優先使用「{c}」</b>
                  ) : (
                    <>
                      <select
                        aria-label={'對應 ' + c}
                        value={
                          source
                            ? 's' + source
                            : blank.includes(c)
                              ? 'blank'
                              : ''
                        }
                        onChange={(e) => {
                          const next = { ...chosen };
                          const v = e.target.value;
                          if (v) next[c] = v === 'blank' ? '' : v.slice(1);
                          else delete next[c];
                          choose(next);
                        }}
                      >
                        <option value="">自動辨識或選擇來源</option>
                        {optional && (
                          <option value="blank">確認本次留空</option>
                        )}
                        {extras.map((x) => (
                          <option
                            key={x}
                            value={'s' + x}
                            disabled={source !== x && !unused.includes(x)}
                          >
                            {x}
                          </option>
                        ))}
                      </select>
                      {source && !names.includes(source) ? (
                        <button
                          disabled={!!issues[c] || names.length >= 10}
                          onClick={() => {
                            if (
                              confirm(
                                '將「' +
                                  source +
                                  '」加入「' +
                                  c +
                                  '」的別名？請確認這是通用標題，不含個資。',
                              )
                            )
                              aliases(c, [...names, source]);
                          }}
                        >
                          記住為「{c}」別名
                        </button>
                      ) : (
                        <small>
                          {source
                            ? '已符合別名'
                            : blank.includes(c)
                              ? '本次模擬留空'
                              : '請人工選擇來源'}
                        </small>
                      )}
                    </>
                  ))}
                <div className="field-alias-tags">
                  {names.map((name, i) => (
                    <button
                      key={i}
                      aria-label={'移除別名 ' + name}
                      onClick={() =>
                        aliases(
                          c,
                          names.filter((_, j) => i !== j),
                        )
                      }
                    >
                      {name} ×
                    </button>
                  ))}
                </div>
                <div className="field-add-alias">
                  <input
                    type="text"
                    aria-label={c + '別名'}
                    aria-invalid={!!issues[c]}
                    maxLength={40}
                    placeholder={
                      c === '手機' ? '例如 行動電話' : '輸入其他欄名'
                    }
                    value={draft[c] ?? ''}
                    onChange={(e) =>
                      typeAlias({ ...draft, [c]: e.target.value })
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing)
                        add();
                    }}
                  />
                  <button
                    disabled={!value || !!issues[c] || names.length >= 10}
                    onClick={add}
                  >
                    加入草稿
                  </button>
                </div>
                {names.length >= 10 && (
                  <small>已達 10 個別名上限。請先移除舊別名。</small>
                )}
                {value && <small>尚未加入，請按「加入草稿」或 Enter。</small>}
                {issues[c] && (
                  <small className="field-error">{issues[c]}</small>
                )}
              </div>
              <div className="field-map-state">
                <label>
                  <input
                    type="checkbox"
                    aria-label={c + '可留空'}
                    disabled={c === '個案姓名'}
                    checked={optional}
                    onChange={(e) =>
                      update({
                        optional: e.target.checked
                          ? [...cfg.optional, c]
                          : cfg.optional.filter((x) => x !== c),
                      })
                    }
                  />
                  {c === '個案姓名' ? '必須提供' : '允許確認留空'}
                </label>
                <button
                  className="field-rule-link"
                  onClick={() => showRules(c)}
                >
                  看相關規則 →
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
