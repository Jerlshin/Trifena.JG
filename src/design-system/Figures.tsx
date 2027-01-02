import { type ReactNode, useId } from 'react';

export function Stat({
  label,
  value,
  note,
  tip,
  children,
}: {
  label: string;
  value: string;
  note?: string;
  /** The lantern that explains this number. */
  tip?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="stat">
      {tip ? (
        <div className="lit">
          <span className="quiet">{label}</span>
          {tip}
        </div>
      ) : (
        <span className="quiet">{label}</span>
      )}
      <strong>{value}</strong>
      {note && <span className="quiet">{note}</span>}
      {children}
    </div>
  );
}
/** Progress toward a limit or a target. `expected` marks where an even pace would be today. */
export function Meter({
  label,
  ratio,
  expected,
  tone = 'accent',
  detail,
  bare,
}: {
  label: string;
  /** Leaves the name to assistive technology when the row already shows it. */
  bare?: boolean;
  ratio: number;
  expected?: number;
  tone?: 'accent' | 'warning' | 'danger';
  detail?: string;
}) {
  const id = useId();
  const percent = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  return (
    <div className="stack tight">
      <span className={bare ? 'sr-only' : 'line quiet'} id={id}>
        <span className="grow">{label}</span>
        {detail && <span>{detail}</span>}
      </span>
      <div
        className={`meter ${tone}`}
        role="progressbar"
        aria-labelledby={id}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: `${percent}%` }} />
        {expected !== undefined && expected > 0 && expected < 1 && (
          <b style={{ left: `${expected * 100}%` }} />
        )}
      </div>
    </div>
  );
}
