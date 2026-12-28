import { useState, useRef } from 'react';
import registry from './rmp-rules.json' with { type: 'json' };
import { operators, targets } from './templates.ts';
import { notes } from './operator-guide.ts';

const groups = [
  '全部',
  '基礎處理',
  '地址',
  '本人電話',
  '聯絡人',
  '電話與姓名格式',
  '輸出',
];
const entries = operators.map((op) => {
  const { order: n, parameters: p } = op;
  const category =
    groups[
      n <= 6 ? 1 : n <= 16 ? 2 : n <= 21 ? 3 : n <= 30 ? 4 : n <= 39 ? 5 : 6
    ];
  const fields = targets(op);
  const rule = registry.rules.find((r) => r.executionOrder === n);
  const scope = fields.length
    ? fields.join('、')
    : (op.lists.function_descriptions?.map((f) => f.key).join('、') ??
      (
        {
          read_excel: '第一張工作表 · 11 個標準來源欄',
          order_attributes: '25 個標準輸出欄及額外欄',
          multiply: n === 41 ? '已排序的資料表' : 'XLSX 檔案物件',
          write_excel: '全部輸出欄位',
          write_file: '完整清洗檔',
        } as Record<string, string>
      )[op.class]);
  const search = [
    title(n),
    notes[n]?.[0],
    op.name,
    op.class,
    category,
    scope,
    rule?.id,
    p.replace_what,
    p.replace_by,
    p.regular_expression,
    ...(op.lists.function_descriptions ?? []).map((f) => f.value),
  ]
    .join(' ')
    .toLowerCase();
  return { op, fields, scope, rule, category, search };
});
function shown(value: string) {
  return value === ''
    ? '空字串（清空）'
    : JSON.stringify(value)
        .replaceAll(' ', '␠')
        .replaceAll('　', '〈全形空格〉')
        .replaceAll('\u00a0', '〈NBSP〉');
}
function Detail({ entry }: { entry: (typeof entries)[number] }) {
  const { op, rule, fields } = entry;
  const p = op.parameters;
  const [meaning, check, input, output] = notes[op.order]!;
  return (
    <details className="operator">
      <summary>{rule ? '正規表示式' : '算子語法'}與驗證</summary>
      <p>
        <strong>
          {rule?.id} {op.class}
        </strong>{' '}
        · 相容版本 {op.compatibility}
      </p>
      <p>{meaning}</p>
      {rule && (
        <>
          <b>
            選欄方式 · {p.attribute_filter_type}（{fields.length} 欄）
          </b>
          <code>{rule.targetColumns.value}</code>
          <b>比對內容 · replace_what</b>
          <code>{p.replace_what}</code>
          <b>替代值 · replace_by</b>
          <code>
            {p.replace_by === undefined
              ? '未指定 → 網站以空字串取代'
              : shown(p.replace_by)}
          </code>
          <details>
            <summary>逐段看懂這條語法</summary>
            {syntax
              .filter(
                ([symbol], i) =>
                  i >= 2 &&
                  i <= 9 &&
                  symbol
                    .split(/[　、]/)
                    .some(
                      (token) =>
                        token &&
                        [p.replace_what, p.replace_by, rule.regexFlags]
                          .join(' ')
                          .includes(
                            token
                              .replace('…', '')
                              .replace(')', '')
                              .replace('abc]', ''),
                          ),
                    ),
              )
              .map(([symbol, text]) => (
                <p key={symbol}>
                  <code>{symbol}</code>
                  {text}
                </p>
              ))}
            <p>
              核對上一個步驟產生的值，再用下方範例檢查本步。後續算子會繼續改寫副本。
            </p>
          </details>
          <p>網站旗標 {rule.regexFlags} · 單步範例</p>
          <code>
            {shown(input!)} → {shown(output!)}
          </code>
        </>
      )}
      {op.lists.function_descriptions?.map((f) => (
        <code key={f.key}>
          {f.key} = {f.value}
        </code>
      ))}
      {op.lists.data_set_meta_data_information && (
        <p>
          來源欄位宣告中，integer 表示整數，polynominal
          表示類別文字。網站保留原值型態，公式只讀已儲存的快取值，不執行公式。
        </p>
      )}
      {op.lists.data_set_meta_data_information?.map((f) => (
        <code key={f.key}>
          {f.key} · {f.value}
        </code>
      ))}
      {op.class === 'order_attributes' && <p>預設輸出順序</p>}
      {p.attribute_ordering?.split('|').map((col, i) => (
        <div key={col}>
          {i + 1}　{col}
        </div>
      ))}
      <div className="check-note">
        <strong>修改後驗證</strong>
        <div>{check}</div>
      </div>
      <details>
        <summary>原始參數與連線</summary>
        {Object.entries(p).length === 0 && (
          <p>沒有額外參數，行為由輸出連線決定。</p>
        )}
        {Object.entries(p).map(([key, val]) => (
          <code key={key}>
            {key} = {val === ' ' ? '␠' : val === '' ? '""' : val}
          </code>
        ))}
        <b>上游</b>
        {op.inputs.length === 0
          ? ' · 流程起點'
          : op.inputs.map((x) => (
              <p key={x.to_port}>
                {x.from_op}（{x.from_port}）→ {x.to_port}
              </p>
            ))}
        <b>下游</b>
        {op.outputs.length === 0
          ? ' · 流程終點'
          : op.outputs.map((x) => (
              <p key={x.from_port}>
                {x.from_port} → {x.to_op ?? '流程結果'}（{x.to_port}）
              </p>
            ))}
      </details>
    </details>
  );
}
const syntax = [
  [
    'single、subset、regular_expression',
    '依序表示單欄、以 | 分隔的欄位清單、用欄名模式選欄。先選欄，才在欄值上執行 replace_what。',
  ],
  [
    '^(Clean_|Extracted_).*',
    '03 至 05 選兩種前綴，06 只選 Clean_。此時尚未建立 Clean_聯絡人姓名及電話。',
  ],
  [
    '^　$　|',
    '開頭、結尾、或。^ 和 $ 可限制整格；Java 的 $ 也能在最後一個行尾符號前匹配。',
  ],
  [
    '.　\\.　[abc]　[^abc]',
    '點匹配一個非行尾字元，跳脫後表示句點。方括號選一個字元，內部開頭的 ^ 表示排除。',
  ],
  [
    '\\d　\\s　\\r　\\n　\\t',
    '半形數字、Java 預設空白、回車、換行、Tab。此處空白含一般空格、Tab、換行、垂直 Tab、換頁及回車。04 另外處理全形空格與 NBSP。',
  ],
  [
    '\\p{L}　\\p{N}',
    'Unicode 字母與數字類別，包括漢字與全形數字。它們和電話規則使用的半形數字範圍不同。',
  ],
  [
    '*　+　?　{8}　.*?　+?',
    '零次以上、一次以上、零或一次、恰好八次。量詞後加 ? 會優先取最短的可行片段。',
  ],
  [
    '(…)　(?:…)　(?!…)',
    '依左括號次序編號的擷取組、不編號的分組、負向前瞻。負向前瞻要求接下來的內容不符合括號內模式，本身不消耗字元。',
  ],
  [
    '$1　$2　0$1　04-$1$2',
    '替代值可接回擷取組。0$1 是前置零加第一組。04-$1$2 接回主號與選填分機，未匹配的選填組以空字串處理。',
  ],
  [
    'gu　␠　""',
    '網站使用全域取代與 Unicode 模式，針對 Java 空白、點號和行尾另做轉譯。範例中的 ␠ 表示一個半形空格。未指定替代值時網站刪除命中片段。缺失值不執行文字取代。',
  ],
  [
    '[來源欄名]　keep_all',
    '建立副本時方括號引用欄位，並保留原欄。不可把欄位引用當成正規表示式的字元集合。',
  ],
];
function MaintenanceGuide() {
  return (
    <details className="guide-block">
      <summary>維護與驗證指南</summary>
      <h3>先判斷要改哪一層</h3>
      <p>
        <b>單次檔案</b>
        　欄位換順序不必改規則。名稱不同時，選檔後在「欄位對應與已發布範本」手動對應，檢查「連絡電話」與「聯絡人」的用字。原始流程只缺性別時可確認留空，範本依選填欄設定處理，不推測值。
      </p>
      <p>
        <b>固定來源</b>
        　由管理員進入「系統維護」，新增或選擇範本。只填通用欄名與設定名稱，避免輸入個案內容。一般使用者可選用已啟用的發布版。
      </p>
      <p>
        <b>核心規則</b>　新增欄位、改
        Regex、替代值、運算式或算子順序需工程改版。範本僅能縮小取代範圍，不能改寫原始語法。
      </p>
      <h3>管理員操作順序</h3>
      <p>
        <b>1　欄位與別名</b>
        　核對標準欄名、別名和允許留空欄。逐個輸入別名，按「加入草稿」，每欄至多
        10
        個。缺少選填欄時仍須逐次確認留空，個案姓名不可設為選填。避免同一別名指向兩欄，來源不可帶
        Clean_ 或 Extracted_ 前綴。
      </p>
      <p>
        <b>2　算子對照</b>
        　先查看上下游，再取消不應套用的欄位。全部取消會停用該條取代。後段規則仍然執行，例如略過手機補零後，九碼手機可能被下一步清空。
      </p>
      <p>
        <b>3　輸出欄序</b>
        　可拖曳、成組移動或指定欄位位置，額外欄固定在末尾。核對「發布後啟用」，按「儲存草稿」。
      </p>
      <p>
        <b>4　測試與發布</b>
        　執行「試跑合成資料」，與現行版或原始流程逐格核對。再用「選擇比對檔」測試含標準欄名或已設定別名的虛構
        XLSX。限一萬列、二十萬格，只列前 20
        項差異。兩版先以相同的草稿別名對應，再比較清洗結果。勾選模擬留空才能略過缺少的選填欄。
      </p>
      <p>
        <b>5　發布與複驗</b>
        　沒有非預期差異才按「發布此版本」。重新選檔、讀取並套用已發布範本，跑完清洗和下載。再不套用範本測一次，確認原始流程不變。
      </p>
      <p>
        <b>6　異常與還原</b>
        　未發布時先修正草稿並重測。已發布時到「異動紀錄」把前一個已知正常版本還原為草稿，再試跑、發布與複驗。沒有舊版可用時可取消「發布後啟用」，仍須儲存、試跑並發布。
      </p>
      <h3>驗收清單</h3>
      <p>以下勾選只供本次自查，離開本頁即清除，不影響發布權限。</p>
      {[
        '輸入：交換欄序、額外欄、缺欄、重複標題與別名衝突均符合預期。公式已重新計算並儲存。',
        '資料列：只去除尾端完全空白列，中間空列、重複列、0、false 和額外欄有值的列都保留。核對原始筆數減尾端空白列等於輸出筆數。',
        '規則：逐項測試命中、不命中與邊界值。比對原欄、擷取欄與清洗欄，特別留意過長號碼、其他區碼、分機及全形字元。',
        '品質：同一算子在同一格匹配多次只算一次命中，結果不同才算變更。多條規則可能處理同一格，不可把命中數相加當作變更列數。',
        '輸出：重新開啟 XLSX，核對單一工作表、25 個標準欄加額外欄、列序、前導零、日期型態和空值。篩選預覽不應減少下載筆數。',
        '紀錄：記下範本、版本、改動目的、虛構測例、差異與可還原版本。若有任何無法解釋的差異，先停止發布。',
      ].map((x) => (
        <label key={x}>
          <input type="checkbox" />
          {x}
        </label>
      ))}
      <details>
        <summary>工程改版與 RapidMiner 比對</summary>
        <p>
          保留舊 RMP、雜湊與可回復版本。審查新版 XML 的
          connect、型態、預設參數、選欄、分支與運算式。未知語法應停止轉換。不要手改產生的
          JSON 或直接略過指紋檢查。
        </p>
        <p>
          審核後更新 scripts/extract-rmp.py 的來源雜湊、規則版本與結構檢查。以
          npm run extract:rmp 重新產生規則，逐項審查差異，再同步
          registry-integrity.ts、算子說明、邊界測例與文件。舊範本按執行序號排除欄位，順序變更時必須先重對或遷移範本。
        </p>
        <p>
          執行 lint、typecheck、test、test:integration、build、test:e2e 與部署
          dry-run。用同一份虛構 XLSX
          跑原流程與網站，逐格比較值、型態、欄列順序與工作表，再記錄規則版本和例外。範本試跑不能取代
          RapidMiner 比對。
        </p>
        <p>
          已知差異包含工作表名與部分數值出生日期型態。網站依契約使用 RapidMiner
          Data 並保留來源型態。既有樣本未證明所有輸入完全一致。
        </p>
      </details>
    </details>
  );
}

import {
  baseline,
  validateProfile,
  type Active,
  type Profile,
} from './templates';
import { profiles } from './auth-client/settings';
import { changes } from './profile-review';
import {
  entries as cards,
  title,
  status,
  sourceOf,
  examples,
  valueText,
} from './rule-catalog';
import { requiredColumns } from './engine';
import { Flow, FAQ } from './rule-lessons';
import {
  Fields,
  Cards,
  Simulator,
  simulateSteps,
  type View,
  type Open,
} from './rule-explorer';
import './rule-center.css';
const sections = [
  [
    'flow',
    '清洗流程總覽',
    '從第一張工作表到下載，了解十個處理階段。',
    'M4 5h16M4 12h10m-4-4 4 4-4 4M4 19h16',
  ],
  [
    'fields',
    '欄位清洗說明',
    '選擇一個來源欄，查看它會產生哪些結果。',
    'M3 4h18v16H3zM3 9h18M10 9v11M3 15h18',
  ],
  [
    'cards',
    '清洗規則一覽',
    '用中文查看 27 組功能、例外與套用範圍。',
    'M4 6h3l2 2 4-5M4 14l3 3 5-6M14 8h6m-6 8h6',
  ],
  [
    'sim',
    '清洗模擬器',
    '試算一筆虛構資料，找出值在哪一步改變。',
    'M9 3h6M10 3v7l-6 10h16l-6-10V3M8 14h8',
  ],
  [
    'faq',
    '常見問題與排除',
    '查詢缺少欄位、電話清空和筆數變化的原因。',
    'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3l-1 2m0 3v.1',
  ],
  [
    'ops',
    '算子與技術對照',
    '按執行順序查閱原始名稱、語法及驗證方法。',
    'M8 6l-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
  ],
] as const;
const original = baseline();
function Versions({ cfg }: { cfg: Profile }) {
  const diff = changes(original, cfg).filter(
    (r) => !['範本名稱', '發布狀態'].includes(r.label),
  );
  return (
    <details className="rg-versions">
      <summary>與原始流程比較 · {diff.length} 項差異</summary>
      <p>
        新增 {Object.values(cfg.aliases).flat().length} 個別名 ·{' '}
        {
          requiredColumns.filter(
            (k) => cfg.optional.includes(k) !== original.optional.includes(k),
          ).length
        }{' '}
        個缺欄設定 ·{' '}
        {Object.values(cfg.excluded).filter((e) => e.length).length} 條規則調整
        · {cfg.order.filter((k, i) => k !== original.order[i]).length}{' '}
        個位置變動
      </p>
      {diff.map((d) => (
        <div key={d.label} className="rg-output">
          <b>{d.label}</b>
          <span>原始　{d.from}</span>
          <span>範本　{d.to}</span>
        </div>
      ))}
    </details>
  );
}
function Ops({
  cfg,
  open,
  field,
  order,
  query,
  reset,
}: {
  cfg: Profile;
  open: Open;
  field: string;
  order?: number;
  query: string;
  reset: () => void;
}) {
  const [group, choose] = useState('全部');
  const [mode, setMode] = useState(order ? '算子對照' : '白話說明');
  const list = entries.filter(
    (e) =>
      (group === '全部' || e.category === group) &&
      (!order ||
        order === e.op.order ||
        (order === -7 && e.op.order >= 7 && e.op.order <= 16)) &&
      (!field ||
        e.fields.some((k) => sourceOf(k) === field) ||
        e.op.lists.function_descriptions?.some(
          (x) => sourceOf(x.key) === field,
        )) &&
      e.search.includes(query.toLowerCase()),
  );
  return (
    <div className="guide">
      <h2 aria-live="polite">算子對照 · {list.length} 項</h2>
      <p>
        算子是流程中的一個處理步驟。順序依原始連線排列，原名中的編號可能不同。R
        開頭是取代規則代碼。
      </p>
      <div className="rg-actions">
        {['白話說明', '算子對照', '技術語法'].map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
            {m}
          </button>
        ))}
        <select
          aria-label="規則分類"
          value={group}
          onChange={(e) => choose(e.target.value)}
        >
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <button
          onClick={() => {
            reset();
            choose('全部');
          }}
        >
          重設搜尋
        </button>
      </div>
      {(field || order) && (
        <p>
          已定位至{' '}
          {field || (order === -7 ? '地址全形數字轉半形' : title(order!))}。
          <button className="link" onClick={() => open('ops')}>
            查看全部算子
          </button>
        </p>
      )}
      <MaintenanceGuide />
      <details className="guide-block">
        <summary>語法速查與來源版本</summary>
        {syntax.map(([symbol, text]) => (
          <div className="definition" key={symbol}>
            <code>{symbol}</code>
            <span>{text}</span>
          </div>
        ))}
        <small>來源 SHA-256 · {registry.sourceSha256}</small>
      </details>
      {!list.length && (
        <p role="status">找不到符合的算子，請改用欄名或重設搜尋。</p>
      )}
      <table className="rules">
        <thead>
          <tr>
            <th>執行順序與功能</th>
            <th>{mode === '白話說明' ? '處理內容' : '欄位範圍'}</th>
          </tr>
        </thead>
        <tbody>
          {list.map((entry) => {
            const { op, fields, rule } = entry,
              n = op.order;
            const item = cards.find((c) => c.orders.includes(n));
            const inputs = [...new Set(fields.map(sourceOf))];
            return (
              <tr key={n}>
                <td>
                  <small>
                    {n} · {entry.category} · {status(cfg, [n])}
                  </small>
                  <b>{title(n)}</b>
                  {mode !== '白話說明' && (
                    <>
                      <div>{op.name}</div>
                      <small>
                        {op.class}　{rule?.id}
                      </small>
                    </>
                  )}
                </td>
                <td>
                  {mode === '白話說明' ? (
                    <>
                      <p>{item?.note ?? notes[n][0]}</p>
                      {rule && (
                        <div className="rg-example">
                          <span className="rg-value">{notes[n][2]}</span> →{' '}
                          <b>{valueText(notes[n][3])}</b>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div>{entry.scope}</div>
                      {!!cfg.excluded[n]?.length && (
                        <small>本版本略過　{cfg.excluded[n].join('、')}</small>
                      )}
                      <small>
                        上游　
                        {op.inputs.map((i) => i.from_op).join('、') || '起點'}
                        　→　下游　
                        {op.outputs
                          .map((i) => i.to_op || '流程結果')
                          .join('、') || '終點'}
                      </small>
                      {mode === '技術語法' && (
                        <code>
                          {rule
                            ? op.parameters.replace_what +
                              ' → ' +
                              (op.parameters.replace_by ?? '清空符合片段')
                            : op.class}
                        </code>
                      )}
                    </>
                  )}
                  {mode !== '白話說明' && <Detail entry={entry} />}
                  {!!inputs.length && (
                    <button
                      className="link"
                      onClick={() => open('sim', field || inputs[0], n)}
                    >
                      試算這一步的範例
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
export function Rules({
  applied,
  startField,
}: {
  applied: Active | null;
  startField?: string;
}) {
  const [version, setVersion] = useState(applied ? 'current' : 'original');
  const [published, store] = useState<Active[]>([]);
  const [pending, wait] = useState(false),
    [feedback, note] = useState('');
  const [view, setView] = useState<View>(startField ? 'cards' : 'home');
  const [field, setField] = useState(startField || '');
  const [order, setOrder] = useState<number>();
  const [query, search] = useState('');
  const anchor = useRef<HTMLDivElement>(null);
  const cfg =
    version === 'current' && applied
      ? applied.config
      : (published.find((x) => String(x.id) === version)?.config ?? original);
  async function load() {
    wait(true);
    note('');
    try {
      const list = await profiles();
      for (const x of list)
        if (!validateProfile(x.config).enabled || !Number.isSafeInteger(x.id))
          throw Error();
      store(list);
      note(list.length ? '請從上方選單選擇版本。' : '尚無已啟用的發布範本。');
      if (
        version !== 'current' &&
        version !== 'original' &&
        !list.some((x) => String(x.id) === version)
      )
        setVersion('original');
    } catch {
      note('範本讀取失敗，請稍後重試。');
    } finally {
      wait(false);
    }
  }
  const open: Open = (next, name = '', n) => {
    setView(next);
    setField(name);
    setOrder(next === 'cards' ? undefined : n);
    search(
      next === 'cards' && n
        ? (cards.find((c) => c.orders.includes(n))?.title ?? '')
        : '',
    );
    requestAnimationFrame(() => {
      anchor.current?.focus({ preventScroll: true });
      anchor.current?.scrollIntoView({ block: 'start' });
    });
  };
  const shortcuts: Record<string, string> = {
    手機補零: '九碼手機',
    電話變空白: '電話',
    聯絡人拆分: '聯絡人',
    分機處理: '分機',
    手機被清空: '手機',
    手機變成空白: '手機變空白',
    身分證驗證: '身分證',
    清洗後手機: '手機',
  };
  const q =
      view === 'home'
        ? (shortcuts[query.trim()] ?? query.trim())
        : query.trim(),
    term = q.toLowerCase();
  const match = (s: string) => s.toLowerCase().includes(term);
  const props = {
    cfg,
    field: requiredColumns.includes(field) ? field : '手機',
    open,
  };
  return (
    <div className="rg-center">
      <section className="panel rg-intro">
        <div className="rg-heading">
          <h2>清洗規則與操作教學</h2>
          <small>{registry.version} · v2.rmp</small>
        </div>
        <div className="rg-actions">
          <label>
            檢視版本
            <select
              aria-label="檢視版本"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
            >
              {applied && (
                <option value="current">
                  本次使用 · {applied.config.name} v{applied.id}
                </option>
              )}
              <option value="original">原始清洗流程</option>
              {published
                .filter((x) => x.id !== applied?.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.config.name} · v{x.id}
                  </option>
                ))}
            </select>
          </label>
          <button disabled={pending} onClick={load}>
            {pending ? '讀取中…' : '讀取已發布範本'}
          </button>
        </div>
        <small>僅供查閱。切換版本不會改變工作中的檔案或設定。{feedback}</small>
        {cfg !== original && <Versions cfg={cfg} />}
      </section>
      <section ref={anchor} className="panel rg-body" tabIndex={-1}>
        {view === 'home' ? (
          <>
            <div className="rg-counts">
              {[
                [11, '來源欄位'],
                [25, '標準輸出欄'],
                [36, '取代規則'],
                [44, '流程算子'],
              ].map(([n, t]) => (
                <div key={t}>
                  <strong>{n}</strong>
                  {t}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="rg-actions rg-menu">
            <button onClick={() => open('home')}>← 教學首頁</button>
            {sections.map(([id, t]) => (
              <button
                key={id}
                aria-pressed={view === id}
                onClick={() => open(id)}
              >
                {t}
              </button>
            ))}
          </div>
        )}
        {!['fields', 'sim'].includes(view) && (
          <div className="rg-search">
            <input
              type="search"
              value={query}
              aria-label="搜尋規則"
              placeholder="搜尋欄位、問題、算子或規則 ID"
              onChange={(e) => search(e.target.value)}
            />
            {query && <button onClick={() => search('')}>清除搜尋</button>}
          </div>
        )}
        {view === 'home' && (
          <>
            <div className="rg-actions rg-hot">
              {[
                ['手機補零', 'sim', '手機'],
                ['電話變空白', 'faq', ''],
                ['缺少性別', 'fields', '性別'],
                ['全形數字', 'cards', '居住地址'],
                ['聯絡人拆分', 'fields', '聯絡人'],
                ['分機處理', 'sim', '連絡電話'],
              ].map(([t, id, f]) => (
                <button
                  key={t}
                  onClick={() => {
                    open(id as View, f);
                    if (id === 'faq') search('電話');
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            {q ? (
              <div className="rg-matches">
                <h3>搜尋結果</h3>
                {requiredColumns
                  .filter((k) =>
                    match(
                      [k, 'Clean_' + k, ...(cfg.aliases[k] ?? [])].join(' '),
                    ),
                  )
                  .map((k) => (
                    <button key={k} onClick={() => open('fields', k)}>
                      欄位 · {k}
                    </button>
                  ))}
                {cards
                  .filter((c) =>
                    match([c.title, c.note, ...c.fields].join(' ')),
                  )
                  .map((c) => (
                    <button
                      key={c.title}
                      onClick={() => open('cards', '', c.orders[0])}
                    >
                      規則 · {c.title}
                    </button>
                  ))}
                {entries
                  .filter((e) => match(e.search))
                  .map((e) => (
                    <button
                      key={e.op.order}
                      onClick={() => open('ops', '', e.op.order)}
                    >
                      算子 {e.op.order} · {title(e.op.order)} {e.rule?.id}
                    </button>
                  ))}
                <FAQ query={q} open={open} />
              </div>
            ) : (
              <>
                <div className="rg-home">
                  {sections.map(([id, t, desc, path]) => (
                    <button aria-label={t} key={id} onClick={() => open(id)}>
                      <svg aria-hidden="true" viewBox="0 0 24 24">
                        <path d={path} />
                      </svg>
                      <span>
                        {t}
                        <small>{desc}</small>
                      </span>
                      <span aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
                <h3>清洗範例</h3>
                <div className="rg-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>欄位</th>
                        <th>原始</th>
                        <th>清洗後</th>
                      </tr>
                    </thead>
                    <tbody>
                      {['居住地址', '連絡電話', '手機', '聯絡人'].map((f) => {
                        const v = examples[f][f === '手機' ? 2 : 0],
                          r = simulateSteps(f, v, cfg);
                        return (
                          <tr key={f}>
                            <td>
                              <button
                                className="link"
                                onClick={() => open('fields', f)}
                              >
                                {f}
                              </button>
                            </td>
                            <td>{v}</td>
                            <td>
                              {Object.keys(r.row)
                                .filter(
                                  (k) =>
                                    k.startsWith('Clean_') && sourceOf(k) === f,
                                )
                                .map((k) => valueText(r.row[k]))
                                .join(' ／ ')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
        <div key={view + field + order}>
          {view === 'flow' && <Flow query={q} open={open} />}
          {view === 'fields' && <Fields {...props} />}
          {view === 'cards' && <Cards {...props} field={field} query={q} />}
          {view === 'sim' && <Simulator {...props} order={order} />}
          {view === 'faq' && <FAQ query={q} open={open} />}
          {view === 'ops' && (
            <Ops
              cfg={cfg}
              open={open}
              field={field}
              order={order}
              query={q}
              reset={() => {
                search('');
                setField('');
                setOrder(undefined);
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
}
