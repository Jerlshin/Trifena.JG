import type { CSSProperties } from 'react';
import { Figure, lower, Rows, type Told } from './Figure';
import { around, clamp, type Format } from './geometry';

interface Part {
  value: number;
  label: string;
}
export interface GaugeProps extends Told {
  value: number | null;
  format: Format;
  /** The usual range, drawn as a pale stretch of the scale. */
  low?: number;
  high?: number;
  usualLabel?: string;
  /** Ends of the scale. Without them it fits the values. A value beyond an end moves that end. */
  min?: number;
  max?: number;
  target?: Part;
  /** A second amount on top of the value, such as time in the calendar on top of planned time. */
  second?: Part;
  /** Names the value once there is more than one. */
  valueLabel?: string;
  /** Stands upright and fills the height it is given. */
  vertical?: boolean;
}
/**
 * One value inside its usual range. Everything it knows is printed beneath, so there is nothing to
 * hover for: use it for a single reading, and `Trend` with a `band` for many.
 */
export function Gauge({
  label,
  finding,
  need,
  table = true,
  value,
  format,
  low,
  high,
  usualLabel = 'Usually',
  min,
  max,
  target,
  second,
  valueLabel = 'Now',
  vertical = false,
}: GaugeProps) {
  const total = (value ?? 0) + (second?.value ?? 0);
  const known = [low, high, target?.value, value === null ? undefined : total].filter(
    (v) => v !== undefined,
  );
  const [first, last] = around(known);
  const from = Math.min(min ?? (second ? 0 : first), ...known);
  const to = Math.max(max ?? last, ...known, from + 1e-9);
  const share = (v: number) => clamp(((v - from) / (to - from)) * 100, 0, 100);
  const place = (v: number): CSSProperties =>
    vertical ? { bottom: `${share(v)}%` } : { left: `${share(v)}%` };
  const stretch = (a: number, b: number): CSSProperties =>
    vertical
      ? { bottom: `${share(a)}%`, height: `${share(b) - share(a)}%` }
      : { left: `${share(a)}%`, width: `${share(b) - share(a)}%` };
  /** The label leans inward near an end, so it never leaves the scale. */
  const lean = (v: number): CSSProperties =>
    vertical
      ? { bottom: `${share(v)}%`, transform: `translateY(${share(v)}%)` }
      : { left: `${share(v)}%`, transform: `translateX(-${share(v)}%)` };
  const usual = low !== undefined && high !== undefined;
  const parts = [
    ...(value === null ? [] : [{ look: 'first', label: valueLabel, text: format(value) }]),
    ...(second ? [{ look: 'second', label: second.label, text: format(second.value) }] : []),
    ...(usual
      ? [{ look: 'usual', label: usualLabel, text: `${format(low)} to ${format(high)}` }]
      : []),
    ...(target ? [{ look: 'target', label: target.label, text: format(target.value) }] : []),
  ];
  const words = parts.map((p) => `${lower(p.label)} ${p.text}`).join(', ');
  return (
    <Figure
      form="gauge"
      label={label}
      finding={finding}
      need={need ?? (value === null ? 'No reading yet.' : undefined)}
      height={vertical ? 224 : 88}
      after={
        table && (
          <Rows
            label={label}
            head={['Measure', 'Value']}
            rows={() => parts.map((p) => [p.label, p.text])}
          />
        )
      }
    >
      <div className="gauge" data-vertical={vertical}>
        {/* biome-ignore lint/a11y/useSemanticElements: a native meter cannot show a range and a target */}
        <div
          className="gauge-scale"
          role="meter"
          aria-label={label}
          aria-valuemin={from}
          aria-valuemax={to}
          aria-valuenow={total}
          aria-valuetext={words}
        >
          <strong style={lean(total)}>{format(total)}</strong>
          <div className="gauge-track">
            {usual && <i className="gauge-usual" style={stretch(low, high)} />}
            {second && <i className="gauge-first" style={stretch(from, value ?? 0)} />}
            {second && <i className="gauge-second" style={stretch(value ?? 0, total)} />}
            {target && <b className="gauge-target" style={place(target.value)} />}
            <b className="gauge-marker" style={place(total)} />
          </div>
          <div className="gauge-ends">
            {/* Upright, the value stands in the same column, so an end gives way to it. */}
            <span hidden={vertical && share(total) < 12}>{format(from)}</span>
            <span hidden={vertical && share(total) > 86}>{format(to)}</span>
          </div>
        </div>
        <ul className="gauge-key quiet">
          {parts
            .filter((p) => p.look !== 'first' || second)
            .map((p) => (
              <li key={p.look}>
                <i data-look={p.look} />
                <span>
                  <bdi>{p.label}</bdi> <strong>{p.text}</strong>
                </span>
              </li>
            ))}
        </ul>
      </div>
    </Figure>
  );
}
