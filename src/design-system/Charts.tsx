import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';

/**
 * A small SVG chart kit. Marks carry the series colour and text stays in text colours. Every value
 * a tooltip shows is also in the table, and arrow keys move the same crosshair a pointer does.
 */
export interface Series {
  id: string;
  label: string;
  values: (number | null)[];
  /** Fixed slot, so a series keeps its colour when others are hidden. */
  slot: 1 | 2 | 3 | 4;
}
type Format = (value: number) => string;
const color = (slot: number) => `var(--series-${slot})`;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, set] = useState(320);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(([entry]) => {
      if (entry) set(Math.max(200, Math.round(entry.contentRect.width)));
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return { ref, width };
}
/** Clean tick values (1, 2, 2.5 or 5 times a power of ten) that cover the data. */
export function ticks(low: number, high: number, count = 3) {
  const span = high - low || Math.abs(high) || 1;
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  const first = Math.floor(low / step);
  const last = Math.max(first + 1, Math.ceil(high / step));
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}
function Legend({ series, line }: { series: Series[]; line: boolean }) {
  if (series.length < 2) return null;
  return (
    <div className="line quiet">
      {series.map((s) => (
        <span className="legend" key={s.id}>
          <i className={line ? 'key-line' : 'key-box'} style={{ background: color(s.slot) }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}
function Table({
  label,
  labels,
  series,
  format,
}: {
  label: string;
  labels: string[];
  series: Series[];
  format: Format;
}) {
  return (
    <details className="quiet">
      <summary>Show {label.toLowerCase()} as a table</summary>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Date</th>
              {series.map((s) => (
                <th scope="col" key={s.id}>
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((name, i) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {series.map((s) => (
                  <td key={s.id}>{s.values[i] == null ? '–' : format(s.values[i] ?? 0)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
interface PlotProps {
  label: string;
  labels: string[];
  series: Series[];
  format: Format;
  /** Shorter form for axis ticks. */
  axis?: Format;
  target?: { value: number; label: string };
  height?: number;
  table?: boolean;
}
const top = 10;
const bottom = 20;
function Plot({
  label,
  labels,
  series,
  format,
  axis = format,
  target,
  height = 168,
  table = true,
  band,
  children,
}: PlotProps & {
  band: boolean;
  children: (view: {
    x: (i: number) => number;
    y: (v: number) => number;
    zero: number;
    slot: number;
    at: number;
  }) => ReactNode;
}) {
  const { ref, width } = useWidth();
  const [at, set] = useState(-1);
  const all = series.flatMap((s) => s.values).filter((v) => v !== null);
  const marks = ticks(Math.min(0, ...all), Math.max(0, target?.value ?? 0, ...all, 0));
  const low = marks[0] ?? 0;
  const high = marks.at(-1) ?? 1;
  const names = marks.map(axis);
  const left = Math.min(72, Math.max(...names.map((n) => n.length)) * 6.6 + 8);
  const inner = width - left - 6;
  const slot = inner / Math.max(1, labels.length);
  const x = (i: number) =>
    band
      ? left + slot * (i + 0.5)
      : left + (labels.length < 2 ? inner / 2 : (inner * i) / (labels.length - 1));
  const y = (v: number) => top + ((high - v) / (high - low)) * (height - top - bottom);
  const last = labels.length - 1;
  const index = at < 0 || at > last ? -1 : at;
  const point = (e: PointerEvent<HTMLElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - left;
    const i = band ? Math.floor(px / slot) : Math.round((px / inner) * last);
    set(Math.max(0, Math.min(last, i)));
  };
  const step = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(inner / 76))));
  const read = (i: number) =>
    `${labels[i] ?? ''}: ${series
      .map((s) => `${s.label} ${s.values[i] == null ? 'no entry' : format(s.values[i] ?? 0)}`)
      .join(', ')}`;
  if (!labels.length) return null;
  return (
    <figure className="figure">
      <Legend series={series} line={!band} />
      <div className="plot" ref={ref} onPointerLeave={() => set(-1)}>
        <svg width={width} height={height} aria-hidden="true">
          {marks.map((v, i) => (
            <g key={v}>
              <path
                d={`M${left} ${y(v)}H${width - 6}`}
                stroke={v === 0 ? 'var(--border-strong)' : 'var(--border-subtle)'}
              />
              <text x={left - 6} y={y(v) + 4} textAnchor="end" className="tick">
                {names[i]}
              </text>
            </g>
          ))}
          {labels.map((name, i) =>
            i % step === 0 ? (
              <text
                key={name}
                x={x(i)}
                y={height - 4}
                textAnchor={!band && i === 0 ? 'start' : i === last && !band ? 'end' : 'middle'}
                className="tick"
              >
                {name}
              </text>
            ) : null,
          )}
          {index >= 0 && !band && (
            <path d={`M${x(index)} ${top}V${height - bottom}`} stroke="var(--border-strong)" />
          )}
          {children({ x, y, zero: y(Math.max(low, 0)), slot, at: index })}
          {target && (
            <g>
              <path
                d={`M${left} ${y(target.value)}H${width - 6}`}
                stroke="var(--text-secondary)"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
              <text x={width - 6} y={y(target.value) - 5} textAnchor="end" className="tick">
                {target.label}
              </text>
            </g>
          )}
        </svg>
        <input
          type="range"
          className="scrub"
          aria-label={`Inspect ${label.toLowerCase()}`}
          aria-valuetext={read(index < 0 ? last : index)}
          min={0}
          max={Math.max(0, last)}
          value={index < 0 ? last : index}
          onChange={(e) => set(Number(e.target.value))}
          onFocus={() => set((i) => (i < 0 ? last : i))}
          onBlur={() => set(-1)}
          onPointerMove={point}
          onPointerDown={point}
        />
        {index >= 0 && (
          <div
            className="tip surface-float"
            style={
              x(index) > width / 2 ? { right: width - x(index) + 10 } : { left: x(index) + 10 }
            }
          >
            <span className="quiet">{labels[index]}</span>
            {series.map((s) => (
              <span className="line" key={s.id}>
                <i className="key-line" style={{ background: color(s.slot) }} />
                <strong>{s.values[index] == null ? '–' : format(s.values[index] ?? 0)}</strong>
                {series.length > 1 && <span className="quiet">{s.label}</span>}
              </span>
            ))}
          </div>
        )}
      </div>
      {table && <Table label={label} labels={labels} series={series} format={format} />}
    </figure>
  );
}
function path(values: (number | null)[], x: (i: number) => number, y: (v: number) => number) {
  let pen = false;
  return values
    .map((v, i) => {
      if (v === null) {
        pen = false;
        return '';
      }
      const command = `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = true;
      return command;
    })
    .join('');
}
export function Trend(props: PlotProps) {
  return (
    <Plot {...props} band={false}>
      {({ x, y, at }) =>
        props.series.map((s) => {
          const end = s.values.findLastIndex((v) => v !== null);
          return (
            <g key={s.id}>
              <path
                d={path(s.values, x, y)}
                fill="none"
                stroke={color(s.slot)}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {[...new Set([end, at])]
                .filter((i) => i >= 0 && s.values[i] != null)
                .map((i) => (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(s.values[i] ?? 0)}
                    r={4}
                    fill={color(s.slot)}
                    stroke="var(--bg-surface)"
                    strokeWidth={2}
                  />
                ))}
            </g>
          );
        })
      }
    </Plot>
  );
}
function column(x: number, width: number, from: number, to: number) {
  const up = to <= from;
  const height = Math.abs(from - to);
  const r = Math.min(4, width / 2, height);
  const d = up ? 1 : -1;
  return `M${x} ${from}V${to + r * d}Q${x} ${to} ${x + r} ${to}H${x + width - r}Q${x + width} ${to} ${x + width} ${to + r * d}V${from}Z`;
}
export function Columns(props: PlotProps) {
  const n = props.series.length;
  return (
    <Plot {...props} band>
      {({ x, y, zero, slot, at }) => {
        const width = Math.max(2, Math.min(24, (slot * 0.72 - 2 * (n - 1)) / n));
        const start = (n * width + (n - 1) * 2) / 2;
        return props.series.map((s, k) => (
          <g key={s.id} fill={color(s.slot)}>
            {s.values.map((v, i) =>
              v ? (
                <path
                  key={props.labels[i]}
                  d={column(x(i) - start + k * (width + 2), width, zero, y(v))}
                  opacity={at < 0 || at === i ? 1 : 0.55}
                />
              ) : null,
            )}
          </g>
        ));
      }}
    </Plot>
  );
}
/** Ranked magnitudes in one hue. Each row names itself, so there is nothing to decode. */
export function Bars({
  rows,
  format,
}: {
  rows: { id: string; label: string; value: number; note?: string }[];
  format: Format;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.id}>
          <span className="line">
            <span className="grow">{r.label}</span>
            <strong>{format(r.value)}</strong>
          </span>
          <span className="track">
            <i style={{ width: `${Math.max(1, (r.value / max) * 100)}%` }} />
          </span>
          {r.note && <span className="quiet">{r.note}</span>}
        </li>
      ))}
    </ul>
  );
}
export function Spark({ values, label }: { values: (number | null)[]; label: string }) {
  const known = values.filter((v) => v !== null);
  if (known.length < 2) return null;
  const low = Math.min(...known);
  const span = Math.max(...known) - low || 1;
  const x = (i: number) => 3 + (94 * i) / Math.max(1, values.length - 1);
  const y = (v: number) => 25 - (20 * (v - low)) / span;
  const end = values.findLastIndex((v) => v !== null);
  return (
    <svg viewBox="0 0 100 28" className="spark" role="img" aria-label={label}>
      <path
        d={path(values, x, y)}
        fill="none"
        stroke="var(--border-strong)"
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <circle cx={x(end)} cy={y(values[end] ?? 0)} r={2.6} fill="var(--accent)" />
    </svg>
  );
}
