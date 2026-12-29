import { useEffect, useState } from 'react';
import { requiredColumns } from './engine';
import { profiles } from './auth-client/settings';
import { baseline, suggestions, type Active, type Mapping } from './templates';
import './mapping-form.css';

function message(e: unknown) {
  return e instanceof Error ? e.message : '設定操作失敗';
}

export function MappingForm({
  headers,
  disabled,
  apply,
  pending,
  samples,
  rowCount,
  reselect,
}: {
  pending: (b: boolean) => void;
  headers: string[];
  disabled: boolean;
  apply: (input: {
    profile: Active | null;
    mapping: Mapping;
    blank: string[];
  }) => void;
  samples: Record<string, string[]>;
  rowCount: number;
  reselect: () => void;
}) {
  const [list, setList] = useState<Active[]>();
  const [reading, setReading] = useState(false);
  const [confirmedHeader, setConfirmedHeader] = useState(false);
  const [profile, choose] = useState<Active | null>(null);
  const [mapping, map] = useState<Mapping>({});
  const [blank, leave] = useState<string[]>([]);
  const [manualConfirmed, confirmManual] = useState(false);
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
  if (!confirmedHeader && missing.length === requiredColumns.length)
    return (
      <div className="mapping">
        <p>
          第一列沒有任何標準欄名。請先確認這是標題列，以免把第一筆資料當作欄名。
        </p>
        <button disabled={disabled} onClick={() => setConfirmedHeader(true)}>
          確認第一列是標題，手動對應
        </button>
      </div>
    );

  const cfg = profile?.config ?? baseline();
  const suspicious = (target: string, source: string) =>
    target === '出生日期' &&
    /建檔|建立|登錄|匯入|申請|更新|受理|訪視/.test(source);
  const needsReview = Object.entries(mapping).some(
    ([target, source]) =>
      suspicious(target, source) || !cfg.aliases[target]?.includes(source),
  );
  const ready =
    missing.every((c) => mapping[c] || blank.includes(c)) &&
    new Set(Object.values(mapping)).size === Object.keys(mapping).length &&
    (!needsReview || manualConfirmed);
  const setMapping = (next: Mapping) => {
    map(next);
    confirmManual(false);
  };
  const summaryAliases = Object.entries(cfg.aliases).flatMap(
    ([target, names]) => names.map((name) => name + ' → ' + target),
  );
  const samplesFor = (key: string) =>
    Object.hasOwn(samples, key) ? samples[key] : [];
  const openInitially = missing.some((c) => c !== '性別');

  return (
    <details className="mapping mapping-ux" open={openInitially || undefined}>
      <summary>欄位對應與已發布範本{edited ? ' · 待確認套用' : ''}</summary>
      {missing.length > 0 && !edited && (
        <ol className="mapping-ux-guidance">
          {extras.length > 0 && (
            <li>
              <strong>欄名不同</strong>
              選擇意思相同的來源欄，核對本機樣本後再套用。
            </li>
          )}
          {missing.some((c) => c !== '個案姓名') && (
            <li>
              <strong>整欄缺少</strong>
              讀取範本，確認能否留空。沒有適合的範本時，請聯絡管理員。
            </li>
          )}
          <li>
            <strong>資料有誤</strong>請補齊資料後重新選檔。
            {missing.includes('出生日期') && '請勿用建檔日期代替出生日期。'}
          </li>
        </ol>
      )}
      {missing.includes('個案姓名') && (
        <p className="mapping-ux-empty">個案姓名必須提供，無法用範本留空。</p>
      )}
      <small>
        對應只用於本次檔案，輸出會改用標準欄名。額外欄位會保留。套用後若要修改，請重新選檔。
      </small>
      <div className="mapping-ux-actions">
        <button
          disabled={disabled || reading}
          onClick={async () => {
            if (edited && !confirm('讀取清單會重設尚未套用的對應，確定繼續？'))
              return;
            setReading(true);
            try {
              setList(await profiles());
              choose(null);
              setMapping({});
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
        {!extras.length && missing.length > 0 && (
          <button type="button" disabled={disabled} onClick={reselect}>
            改選其他檔案
          </button>
        )}
      </div>
      {!extras.length &&
        missing.some((c) => c !== '個案姓名' && !cfg.optional.includes(c)) && (
          <p className="mapping-ux-empty">
            沒有其他欄位可以對應。請確認能否使用範本留空，或補齊來源檔。
          </p>
        )}
      <fieldset disabled={reading || disabled} className="mapping-ux-fields">
        {error && <p role="alert">{error}</p>}
        {list &&
          (list.length ? (
            <label>
              使用範本
              <select
                value={profile?.id ?? 0}
                onChange={(e) => {
                  const next =
                    list.find((r) => r.id === Number(e.target.value)) ?? null;
                  choose(next);
                  setMapping(suggestions(headers, next?.config ?? baseline()));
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
          ) : (
            <p>
              {!missing.length
                ? '尚無已啟用的範本，可直接使用原始流程。'
                : extras.length
                  ? '尚無已啟用的範本，可手動對應。'
                  : '尚無已啟用的範本，請聯絡管理員或補齊資料。'}
            </p>
          ))}
        {profile && (
          <div className="mapping-ux-summary" aria-live="polite">
            <strong>{edited ? '待確認套用' : '範本摘要'}</strong>
            <p>
              別名：
              {summaryAliases.length ? summaryAliases.join('、') : '未設定別名'}
              {cfg.optional.length
                ? `；允許留空：${cfg.optional.join('、')}`
                : '；無允許留空欄位'}
            </p>
            <p>
              規則範圍：
              {Object.entries(cfg.excluded)
                .filter(([, v]) => v.length)
                .map(([k, v]) => `${k}（${v.join('、')}）`)
                .join('；') || '使用預設規則'}
              ；欄序：
              {cfg.order.join() === baseline().order.join()
                ? '標準欄序'
                : '自訂欄序'}
            </p>
            {(blank.length || Object.keys(mapping).length) > 0 && (
              <p>
                本次影響：
                {Object.entries(mapping)
                  .map(([c, s]) => `${s} 將作為${c}`)
                  .join('；')}
                {blank.length
                  ? `${Object.keys(mapping).length ? '；' : ''}${rowCount} 筆${blank.join('、')}將留空`
                  : ''}
              </p>
            )}
          </div>
        )}
        {missing
          .filter((c) => extras.length || cfg.optional.includes(c))
          .map((c) => (
            <div className="mapping-ux-row" key={c}>
              <label>
                {c}
                {extras.length ? (
                  <select
                    aria-label={'對應 ' + c}
                    value={mapping[c] ?? ''}
                    disabled={blank.includes(c)}
                    onChange={(e) => {
                      const next = { ...mapping };
                      if (e.target.value) next[c] = e.target.value;
                      else delete next[c];
                      setMapping(next);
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
                ) : (
                  <span className="mapping-ux-no-select">
                    {cfg.optional.includes(c)
                      ? '此欄可確認留空。'
                      : '請補齊來源或改用適合的範本。'}
                  </span>
                )}
              </label>
              {headers.filter((h) => cfg.aliases[c]?.includes(h)).length >
                1 && <small>符合多個別名，請人工確認。</small>}
              {mapping[c] && (
                <div className="mapping-ux-evidence">
                  <strong>
                    {mapping[c]} → {c}
                  </strong>
                  {suspicious(c, mapping[c]) && (
                    <p className="mapping-ux-warning" role="alert">
                      注意：「{mapping[c]}
                      」可能不是出生日期。請核對欄位用途，日期格式相同仍可能代表不同資料。
                    </p>
                  )}
                  {cfg.aliases[c]?.includes(mapping[c]) &&
                  !suspicious(c, mapping[c]) ? (
                    <span>核准別名，可直接確認套用。</span>
                  ) : (
                    <>
                      <p>
                        請確認「{mapping[c]}」與「{c}
                        」代表相同資料。以下是本機樣本（最多 3 筆）：
                      </p>
                      {samplesFor(mapping[c]).length ? (
                        <ul>
                          {samplesFor(mapping[c])
                            .slice(0, 3)
                            .map((s, i) => (
                              <li key={i}>{s || '（空白）'}</li>
                            ))}
                        </ul>
                      ) : (
                        <p>沒有非空白樣本可供核對，請先確認原始檔。</p>
                      )}
                    </>
                  )}
                </div>
              )}
              {c !== '個案姓名' && cfg.optional.includes(c) && (
                <label className="mapping-ux-blank">
                  <input
                    type="checkbox"
                    checked={blank.includes(c)}
                    onChange={(e) => {
                      const next = { ...mapping };
                      delete next[c];
                      setMapping(next);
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
            </div>
          ))}
        {needsReview && (
          <label className="mapping-ux-confirm">
            <input
              type="checkbox"
              aria-label="我已核對來源欄位與目標欄位的意思相同"
              checked={manualConfirmed}
              onChange={(e) => confirmManual(e.target.checked)}
            />
            我已核對來源欄位與目標欄位的意思相同
          </label>
        )}
        <div className="mapping-ux-actions">
          <button
            className="button"
            disabled={!ready || disabled || (!profile && !missing.length)}
            onClick={() => apply({ profile, mapping, blank })}
          >
            確認套用
          </button>
          {edited && (
            <button
              onClick={() => {
                choose(null);
                setMapping({});
                leave([]);
              }}
            >
              取消對應
            </button>
          )}
        </div>
      </fieldset>
    </details>
  );
}
