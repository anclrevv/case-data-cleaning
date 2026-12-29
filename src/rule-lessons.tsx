import './rule-lessons.css';

export type RuleLessonProps = {
  query: string;
  open: (
    view: 'fields' | 'cards' | 'sim' | 'ops',
    field?: string,
    order?: number,
  ) => void;
};

type Lesson = {
  title: string;
  purpose: string;
  processing: string;
  caution: string;
  fields: string[];
  orders: number[];
};
const flow: Lesson[] = [
  {
    title: '讀取與檢查來源',
    purpose: '確認第一張工作表的第一列是欄名，避免欄位錯配。',
    processing:
      '需要 11 個標準來源欄。欄位名稱對應，不依欄位位置。性別可在單獨缺少時選擇留空。完整空白的尾端列會移除。',
    caution:
      '個案姓名欄必須提供。其他缺欄可核對來源別名或套用允許留空的範本。重複或空白欄名、來源已含 Clean_ 或 Extracted_ 欄都會停止。中間空列、0、false、額外欄有值的列仍保留。',
    fields: [
      '個案姓名',
      '性別',
      '區別',
      '里別',
      '身分證字號',
      '出生日期',
      '連絡電話',
      '手機',
      '居住地址',
      '戶籍地址',
      '聯絡人',
    ],
    orders: [1],
  },
  {
    title: '建立清洗與擷取副本',
    purpose: '保留輸入原貌，讓清洗結果可逐欄比較。',
    processing:
      '建立 Clean_ 欄副本。聯絡人另有 Extracted_聯絡人姓名、Extracted_聯絡人電話兩個工作欄。',
    caution:
      '原始欄不會被覆寫。來源數字型態轉文字只作用於文字規則所需的副本。出生日期保留來源型態。',
    fields: [
      '個案姓名',
      '性別',
      '區別',
      '里別',
      '身分證字號',
      '出生日期',
      '連絡電話',
      '手機',
      '居住地址',
      '戶籍地址',
      '聯絡人',
    ],
    orders: [2],
  },
  {
    title: '整理空白並清除指定無效值',
    purpose: '讓欄內空白格式一致，減少後續規則漏判。',
    processing:
      '換行與 Tab 換空格，連續半形、全形及 NBSP 合併，移除頭尾空格。整格為「.」「無」「未知」才清空。',
    caution:
      '只清理副本。「無名」等包含這些字的正常內容會保留。聯絡人姓名有自己的末段清理。',
    fields: [
      'Clean_個案姓名',
      'Clean_性別',
      'Clean_區別',
      'Clean_里別',
      'Clean_身分證字號',
      'Clean_出生日期',
      'Clean_連絡電話',
      'Clean_手機',
      'Clean_居住地址',
      'Clean_戶籍地址',
      'Clean_聯絡人',
    ],
    orders: [3, 4, 5, 6],
  },
  {
    title: '地址全形數字轉半形',
    purpose: '統一地址中的數字字形，方便檢視和比對。',
    processing:
      '只對居住地址與戶籍地址副本逐一轉換 ０到９，例如「虛構街１２號」變成「虛構街12號」。',
    caution: '只轉數字，不改地址內容、標點或其他欄位。',
    fields: ['居住地址', '戶籍地址'],
    orders: [7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
  },
  {
    title: '擷取本人的電話',
    purpose: '從電話文字中取得可格式化的主號與分機。',
    processing:
      '從開頭辨識 04 市話、09 手機、9／4 開頭九碼或 2 開頭八碼。保留符合的片段。',
    caution:
      '只取第一段符合格式的前綴，尾端備註可能捨棄。其他區碼不會被當成有效市話。',
    fields: ['連絡電話', '手機'],
    orders: [17, 18, 19, 20, 21],
  },
  {
    title: '擷取聯絡人姓名與電話',
    purpose: '將合併在聯絡人欄的姓名和電話拆開。',
    processing:
      '先複製聯絡人原文，再擷取姓名。電話從分隔符後擷取，必要時尋找第一支 09 手機。',
    caution:
      '擷取只保留符合規則的內容。姓名原文仍在聯絡人欄。超出規則格式的電話可能清空。',
    fields: ['聯絡人'],
    orders: [22, 23, 24, 25, 26, 27, 28, 29],
  },
  {
    title: '建立聯絡人清洗副本',
    purpose: '讓聯絡人姓名與電話格式調整不影響擷取結果。',
    processing: '由 Extracted_ 欄建立 Clean_聯絡人姓名及 Clean_聯絡人電話。',
    caution:
      'Extracted_ 是擷取中間值。Clean_ 是供最終輸出的清洗值。兩者都不同於原始聯絡人欄。',
    fields: ['聯絡人'],
    orders: [30],
  },
  {
    title: '統一電話與分機格式',
    purpose: '將可辨識電話整理成一致格式並清掉不合規號碼。',
    processing:
      '分機符號統一為 #。移除連字號及指定空白。04 市話整理為 04-xxxxxxxx。適用時補 0 或 04。最後只留合規 04 市話或 09 十碼手機。',
    caution:
      '其他區碼、過長號碼及帶分機的手機可能被清空。手機補零只針對特定九碼情況。不可推測錯誤號碼。',
    fields: ['連絡電話', '手機', '聯絡人'],
    orders: [31, 32, 33, 34, 35, 36, 37],
  },
  {
    title: '清理聯絡人姓名並排列欄位',
    purpose: '完成姓名副本清理，依契約輸出標準欄序。',
    processing:
      '移除聯絡人姓名頭尾空白及整格無效字。按預設 25 個標準欄排列，額外欄接在最後。',
    caution:
      '範本可調整標準欄順序。額外欄不會混入標準欄。身分證字號只做文字清理，並未驗證檢查碼。',
    fields: ['聯絡人'],
    orders: [38, 39, 40],
  },
  {
    title: '輸出清洗檔',
    purpose: '提供完整清洗資料下載。',
    processing: '輸出一張工作表，保留清洗後的所有資料列與額外欄。',
    caution:
      '下載前核對筆數、欄序、前導零與日期型態。本流程不會去除中間空列或重複資料。',
    fields: [],
    orders: [41, 42, 43, 44],
  },
];

type Faq = {
  q: string;
  a: string;
  sample: string;
  field?: string;
  order?: number;
  view?: 'fields' | 'cards' | 'sim' | 'ops';
};
export const faq: Faq[] = [
  {
    q: '缺少必要欄位怎麼辦？',
    a: '來源標準欄共 11 欄，個案姓名、性別、區別、里別、身分證字號、出生日期、連絡電話、手機、居住地址、戶籍地址、聯絡人。欄名需唯一且非空白。已發布範本可將允許留空欄設定為缺欄留空。個案姓名不可設為選填。',
    sample:
      '先核對第一列。若「生日」確實是完整出生日期，選來對應並核對本機樣本。若整欄都缺少，讀取允許該欄留空的範本，勾選本次留空再確認套用。若整欄有標題但沒有內容，請先確認是否漏匯。',
    field: '個案姓名',
    order: 1,
    view: 'fields',
  },
  {
    q: 'Excel 欄位順序不同會影響輸出嗎？',
    a: '預設依 25 個標準輸出欄排列，未列入標準欄的來源額外欄依來源順序附在末尾。已發布範本可調整標準欄順序。',
    sample: '若兩個額外欄原在第 2、5 欄，輸出時仍依彼此原順序排在標準欄之後。',
    order: 40,
    view: 'ops',
  },
  {
    q: '缺少性別欄或性別空白怎麼辦？',
    a: '性別值可空白。只有來源單獨缺少性別欄時，才可選擇補成空欄。套用範本後，其他設為選填的欄位也可逐次確認留空。',
    sample: '缺性別且其餘十欄齊全，可選留空。',
    field: '性別',
    order: 1,
    view: 'fields',
  },
  {
    q: '來源多出的欄位會怎樣？',
    a: '額外欄會保留，不參與標準欄規則，輸出時接在標準欄最後。額外欄若有值，也能使該列保留。',
    sample: '「備註」欄含「合成測試」的列不會被判成空白尾列。',
    order: 40,
    view: 'ops',
  },
  {
    q: '公式欄會重新計算嗎？',
    a: '不會。匯入時使用儲存的儲存格值，不執行 Excel 公式。來源檔應先重新計算並儲存。',
    sample: '把公式結果更新後儲存，再選擇該檔。',
    order: 1,
    view: 'ops',
  },
  {
    q: '筆數會如何改變？',
    a: '只移除資料末端完全空白的列。中間空列、重複列及含 0、false、空白字元或額外欄資料的列都保留。',
    sample: '100 列中末端有 2 列所有來源欄皆空，輸出 98 列。',
    order: 1,
    view: 'ops',
  },
  {
    q: '為什麼手機變空白？',
    a: '預設會清空不符合 09 開頭十碼的手機。請對照原始手機欄，確認有無缺碼或全形數字。非空電話副本會移除指定空格與半形連字號，全形空格先由通用步驟正規化。',
    sample:
      '「912-345-678」先成為「912345678」再依規則補零。空格值不會變成電話。',
    field: '手機',
    order: 21,
    view: 'sim',
  },
  {
    q: '九碼手機一定會補零嗎？',
    a: '只在指定規則符合時補上 0。最後仍要通過 09 開頭十碼驗證。若規則不符合，會在驗證步驟清空。',
    sample: '「912345678」→「0912345678」。帶分機的九碼手機不符合此補零規則。',
    field: '手機',
    order: 20,
    view: 'sim',
  },
  {
    q: '04 市話如何處理？',
    a: '辨識 04 加八碼的號碼，整理為 04-xxxxxxxx。指定情況下 4 開頭九碼會補成 04-xxxxxxxx。分機以 # 接續。',
    sample: '「423456789轉12」→「04-23456789#12」。',
    field: '連絡電話',
    order: 34,
    view: 'sim',
  },
  {
    q: '02 等其他區碼或不合格式電話為何會清空？',
    a: '末段驗證只接受規則指定的 04 市話或 09 十碼手機。02 等區碼、帶分機的手機及其他不合格式值不符合條件，會在清洗副本清空，原始欄仍保留。',
    sample: '合成值「02-12345678」→ Clean_連絡電話 空白。',
    field: '連絡電話',
    order: 37,
    view: 'sim',
  },
  {
    q: '過長電話會怎樣？全形數字能辨識嗎？',
    a: '擷取步驟從欄位開頭取得符合格式的片段，多出的尾碼可能被截去。電話規則使用半形數字，沒有把全形電話數字轉成半形的步驟。請比對原始與清洗值，勿將清洗結果當作號碼正確性證明。',
    sample:
      '過長號碼可能只留下符合的前綴。「０９１２３４５６７８」不是全形轉換地址規則的處理對象。',
    field: '連絡電話',
    order: 17,
    view: 'sim',
  },
  {
    q: '地址數字會轉換嗎？流程會校正地址嗎？',
    a: '僅把居住地址與戶籍地址副本中的全形 ０至９轉半形。不查地名、不補門牌、不驗證或校正地址內容。原欄不變。',
    sample: '「虛構街１２號」→「虛構街12號」。其他地址文字原樣保留。',
    field: '居住地址',
    order: 7,
    view: 'sim',
  },
  {
    q: '電話分機會怎麼寫？',
    a: '「分機」、「轉」、全形星號／井號等指定符號會統一成半形 #。規則可保留符合格式的分機數字。',
    sample: '「04-23456789分機12」→「04-23456789#12」。',
    field: '連絡電話',
    order: 31,
    view: 'sim',
  },
  {
    q: '流程會補上未知或無嗎？',
    a: '不會。整格剛好是「無」或「未知」會在清洗副本清空，不會補入替代文字。像「未知先生」不會命中整格規則。',
    sample: '「未知」→ 空白。「未知先生」保留。',
    field: '個案姓名',
    order: 6,
    view: 'sim',
  },
  {
    q: '身分證字號會驗證格式或檢查碼嗎？',
    a: '不會。身分證字號僅做一般空白整理和指定無效值清理，沒有格式、身分證字母或檢查碼驗證。',
    sample: '「X000000000」是合成示例，不代表此處已驗證。',
    field: '身分證字號',
    order: 6,
    view: 'sim',
  },
  {
    q: '聯絡人相關的五個輸出欄是哪些？',
    a: '依序為聯絡人（原始值）、Extracted_聯絡人姓名、Clean_聯絡人姓名、Extracted_聯絡人電話、Clean_聯絡人電話。原始值始終保留。',
    sample: '「合成乙-0912-345-678」拆出姓名與電話，再各自產生清洗副本。',
    field: '聯絡人',
    order: 22,
    view: 'sim',
  },
  {
    q: '一格有多支電話會全部保留嗎？',
    a: '不保證。部分規則擷取開頭符合的號碼或尋找第一支 09 手機，可能捨棄後續號碼及備註。',
    sample: '請在模擬器輸入合成的雙號字串，檢查原始聯絡人和擷取欄。',
    field: '聯絡人',
    order: 28,
    view: 'sim',
  },
  {
    q: 'Clean_ 和 Extracted_ 有什麼差別？',
    a: 'Extracted_ 是從聯絡人原文拆出的中間欄。Clean_ 是清洗副本或其後續格式化結果。原始聯絡人欄也會保留。',
    sample:
      'Extracted_聯絡人電話 → Clean_聯絡人電話。分機格式整理只改 Clean_ 副本。',
    field: '聯絡人',
    order: 30,
    view: 'sim',
  },
  {
    q: '全形手機號碼會自動轉換嗎？',
    a: '地址轉半形的規則只用在地址。若電話被清空，請回原始欄核對，確認後在來源更正並重新匯入。',
    sample: '０９１２３４５６７８ 在原始流程中會被清空。',
    field: '手機',
    view: 'sim',
  },
  {
    q: '系統會自動校正錯誤地址嗎？',
    a: '不會查核路名、門牌或郵遞區號。請回到原始地址欄核對，向資料提供者確認後再修改來源。',
    sample: '「虛構街１２號」仍是虛構街，只改變數字字形。',
    field: '居住地址',
    view: 'fields',
  },
];

export function Flow({ query, open }: RuleLessonProps) {
  const q = query.trim().toLocaleLowerCase();
  const steps = flow.filter(
    (x) =>
      !q ||
      [x.title, x.purpose, x.processing, x.caution, ...x.fields]
        .join(' ')
        .toLocaleLowerCase()
        .includes(q),
  );
  return (
    <section className="lesson-section" aria-label="清洗流程">
      <header className="lesson-head">
        <div>
          <p className="lesson-kicker">規則導覽</p>
          <h2>清洗流程</h2>
          <p>
            以下說明原始流程，範本啟用狀態請見規則一覽。按流程順序展開每一步，查看目的、處理方式、注意事項與相關欄位。
          </p>
        </div>
        <button className="lesson-link" onClick={() => open('ops')}>
          查看完整算子對照　↗
        </button>
      </header>
      <ol className="lesson-flow">
        {steps.map((s) => (
          <li key={s.title}>
            <span className="lesson-node" aria-hidden="true">
              {flow.indexOf(s) + 1}
            </span>
            <details>
              <summary>
                {s.title}
                <span className="lesson-summary-hint">展開步驟說明</span>
              </summary>
              <div className="lesson-body">
                <p>
                  <b>目的</b>
                  {s.purpose}
                </p>
                <p>
                  <b>處理</b>
                  {s.processing}
                </p>
                <p>
                  <b>注意</b>
                  {s.caution}
                </p>
                <div className="lesson-tags">
                  <span>相關欄位</span>
                  {s.fields.length ? (
                    s.fields.map((f) => (
                      <button key={f} onClick={() => open('fields', f)}>
                        {f}
                      </button>
                    ))
                  ) : (
                    <span>整份資料</span>
                  )}
                  {s.orders.map((n) => (
                    <button
                      className="lesson-order"
                      key={n}
                      onClick={() => open('ops', undefined, n)}
                    >
                      算子 {n}
                    </button>
                  ))}
                </div>
                {!!s.fields.length && s.orders[0] >= 3 && s.orders[0] < 40 && (
                  <button
                    className="lesson-inline"
                    onClick={() => open('sim', s.fields[0], s.orders[0])}
                  >
                    用合成值試看此步驟
                  </button>
                )}
              </div>
            </details>
          </li>
        ))}
      </ol>
      {!steps.length && <p className="lesson-empty">沒有符合的流程步驟。</p>}
    </section>
  );
}

export function FAQ({ query, open }: RuleLessonProps) {
  const q = query.trim().toLocaleLowerCase();
  const items = faq.filter(
    (x) =>
      !q ||
      [x.q, x.a, x.sample, x.field ?? '']
        .join(' ')
        .toLocaleLowerCase()
        .includes(q),
  );
  return (
    <section
      className="lesson-section lesson-faq"
      aria-label="清洗規則常見問題"
    >
      <header className="lesson-head">
        <div>
          <p className="lesson-kicker">快速查找</p>
          <h2>常見問題與排除</h2>
          <p>
            以原始流程為例，搜尋問題、欄名或說明文字。每題附合成例子及相關頁面捷徑。
          </p>
        </div>
        <span className="lesson-count">
          {items.length} / {faq.length} 題
        </span>
      </header>
      <div className="lesson-faq-grid">
        {items.map((x, i) => (
          <details key={x.q} className="lesson-question">
            <summary>
              <span className="lesson-qnum">
                {String(faq.indexOf(x) + 1).padStart(2, '0')}
              </span>
              {x.q}
            </summary>
            <div className="lesson-answer">
              <p>{x.a}</p>
              <p className="lesson-example">
                <b>合成例子</b>
                {x.sample}
              </p>
              {x.field && x.view !== 'fields' && (
                <button onClick={() => open('fields', x.field)}>
                  看「{x.field}」欄位
                </button>
              )}
              {x.view && (
                <button onClick={() => open(x.view!, x.field, x.order)}>
                  {x.view === 'sim'
                    ? '開啟合成模擬'
                    : x.view === 'ops'
                      ? '查看算子對照'
                      : x.view === 'cards'
                        ? '查看規則卡片'
                        : '查看欄位說明'}
                  {x.order ? ` · 算子 ${x.order}` : ''} ↗
                </button>
              )}
            </div>
          </details>
        ))}
      </div>
      {!items.length && (
        <p className="lesson-empty">找不到符合的問題或欄位。</p>
      )}
      <button
        className="lesson-link lesson-all-ops"
        onClick={() => open('ops')}
      >
        前往完整算子對照　→
      </button>
    </section>
  );
}
