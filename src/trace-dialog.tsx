import { useEffect, useRef } from 'react';
import type { RowTrace } from './row-trace';
import { friendly, sourceOf, title, valueText, entries } from './rule-catalog';
export function TraceDialog({
  trace,
  close,
  learn,
}: {
  trace: RowTrace;
  close: () => void;
  learn: (name: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const last = trace.steps
    .filter((x) => x.order !== 30 && x.order !== 2)
    .at(-1);
  const rule = entries.find((x) => x.orders.includes(last?.order ?? 0));
  return (
    <dialog
      ref={dialog}
      className="rg-dialog"
      aria-labelledby="trace-title"
      onCancel={close}
    >
      <div className="rg-heading">
        <h2 id="trace-title">{friendly(trace.field)}</h2>
        <button onClick={close}>關閉</button>
      </div>
      <small>Excel 第 {trace.sourceRow} 列 · 本次套用的清洗設定</small>
      <p role="status">{trace.reason}</p>
      {last && (
        <div className="rg-tint">
          <b>
            {last.after === '' ? '清空原因' : '最後變更'} · {title(last.order)}
          </b>
          <p>{rule?.note}</p>
        </div>
      )}
      {trace.steps.map((x) => (
        <div className="rg-step" key={x.order + x.field}>
          <b>
            {x.order} · {title(x.order)}
          </b>
          <span className="rg-value">
            {x.before == null ? '' : valueText(x.before) + ' → '}
            {valueText(x.after)}
          </span>
        </div>
      ))}
      <button className="button" onClick={() => learn(sourceOf(trace.field))}>
        查看相關清洗規則
      </button>
    </dialog>
  );
}
