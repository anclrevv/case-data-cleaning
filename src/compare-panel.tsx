import { useEffect, useRef, useState } from 'react';
import type { CompareRequest, CompareResponse } from './compare';
import type { Profile } from './templates';

export function ComparePanel({
  before,
  after,
  onBusy,
  onError,
}: {
  before: Profile;
  after: Profile;
  onBusy: (busy: boolean) => void;
  onError: (error: boolean) => void;
}) {
  const [allowBlank, consent] = useState(false);
  const worker = useRef<Worker | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CompareResponse>();
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  function stop(out?: CompareResponse) {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
    setResult(out);
    onError(!!out && 'error' in out);
  }
  async function compare(input?: File) {
    if (!input) return;
    stop();
    if (!/\.xlsx$/i.test(input.name) || input.size > 25 * 1024 * 1024)
      return stop({ error: '請選擇 25 MB 以內的 XLSX。' });
    setBusy(true);
    let runner: Worker | undefined;
    try {
      runner = new Worker(new URL('./compare.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.current = runner;
      runner.onmessage = (event: MessageEvent<CompareResponse>) => {
        if (worker.current === runner) stop(event.data);
      };
      runner.onerror = () => {
        if (worker.current === runner)
          stop({ error: '試跑中斷，請重新選檔。' });
      };
      const buffer = await input.arrayBuffer();
      if (worker.current === runner)
        runner.postMessage(
          { before, after, buffer, allowBlank } satisfies CompareRequest,
          [buffer],
        );
    } catch {
      if (!runner || worker.current === runner)
        stop({ error: '無法開啟試跑檔，請重新選檔。' });
    }
  }
  return (
    <section className="import-info">
      <strong>選用 · 在本機比對整份虛構 XLSX</strong>
      <p>
        兩版均先按草稿的別名對應，再比較清洗結果。含多個候選別名時請先調整虛構檔。上限一萬列、二十萬格，僅顯示前
        20 項差異。切換分頁即清除。
      </p>
      {after.optional.length > 0 && (
        <label>
          <input
            type="checkbox"
            checked={allowBlank}
            disabled={busy}
            onChange={(e) => {
              consent(e.target.checked);
              stop();
            }}
          />{' '}
          缺少選填欄時，允許本次試跑模擬留空（{after.optional.join('、')}）
        </label>
      )}
      <input
        hidden
        type="file"
        accept=".xlsx"
        ref={file}
        aria-label="比對檔案"
        onChange={(e) => {
          void compare(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <button disabled={busy} onClick={() => file.current?.click()}>
        選擇比對檔
      </button>
      {(busy || result) && (
        <button onClick={() => stop()}>
          {busy ? '取消比對' : '清除比對結果'}
        </button>
      )}
      {result &&
        ('error' in result ? (
          <p role="alert">{result.error}</p>
        ) : (
          <>
            <p>
              辨識 {result.report.mappingCount} 個別名 · 模擬留空{' '}
              {result.report.blankNames.join('、') || '無'}
            </p>
            <p role="status">
              保留 {result.report.retained} 列 · 移除尾空{' '}
              {result.report.removed} 列 · 差異 {result.report.changedRows} 列、
              {result.report.changedCells} 格 · 欄序移動{' '}
              {result.report.orderChanges} 欄 · 電話空白格增減{' '}
              {result.report.phoneDelta}
            </p>
            {result.report.examples.map((x) => (
              <div className="delta" key={x.row + x.field}>
                <strong>
                  第 {x.row} 列 · {x.field}
                </strong>
                <span>現行　{x.before}</span>
                <span>草稿　{x.after}</span>
              </div>
            ))}
          </>
        ))}
    </section>
  );
}
