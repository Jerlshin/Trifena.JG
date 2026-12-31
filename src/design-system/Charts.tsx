import { type PointerEvent, type ReactNode, useState } from 'react';
import {
  color,
  cut,
  Figure,
  type KeyEntry,
  lower,
  Mark,
  Rows,
  type Told,
  useMarkId,
  useWidth,
  Weave,
} from './Figure';
import { around, clamp, type Format, type Range, type Tone, ticks } from './geometry';

export { ticks } from './geometry';
/**
 * A small SVG chart kit. Marks carry the series colour and text stays in text colours. Every value
 * a tooltip shows is also in the table, and arrow keys move the same crosshair a pointer does.
 */
export interface Series {
  id: string;
  label: string;
  values: (number | null)[];
  /** Fixed slot, so a series keeps its colour when others are hidden. `water` for a single trace. */
  slot: Tone;
  /** Single readings as faint dots behind the line, such as the days behind a weekly average. */
  dots?: (number | null)[];
  /** A dashed line or woven columns, for losses, debts and plans. */
  woven?: boolean;
  /** Its own words and ticks, for `scales="own"`. */
  format?: Format;
  axis?: Format;
}
/** Something that happened at one place on the axis. */
export interface Note {
  index: number;
  label: string;
  /**
   * `mark`: a fine line with its name, such as a changed rule or a review. `stone`: a stone on the
   * line itself, such as a milestone. `open`: a hollow dot where a value is not certain.
   */
  kind?: 'mark' | 'stone' | 'open';
}
interface PlotProps extends Told {
  labels: string[];
  series: Series[];
  format: Format;
  /** Shorter form for axis ticks. */
  axis?: Format;
  /** What the labels are, as the first heading of the table. */
  by?: string;
  /**
   * A level across the plot, or one value for each label, such as an even pace. `say` puts a place
   * into words, such as "2 ahead of an even pace", instead of naming the value there.
   */
  target?: {
    value: number | (number | null)[];
    label: string;
    say?: (index: number) => string | undefined;
  };
  /** The usual range: the same all along, or one for each label. Belongs to the first series. */
  band?: Range | (Range | null)[];
  bandLabel?: string;
  notes?: Note[];
  /** Stretches that do not count, such as a break, from and to an index. */
  shade?: { from: number; to: number; label: string }[];
  height?: number;
  /** Pressing a place opens what is behind it, by click, tap or Enter. */
  open?: (index: number) => void;
}
interface View {
  x: (i: number) => number;
  y: (v: number) => number;
  zero: number;
  slot: number;
  at: number;
  weave: (tone: Tone) => string;
}
const bottom = 20;
const isSeen = (v: number | null | undefined): v is number => v !== null && v !== undefined;
const at = <T,>(value: T | (T | null)[] | undefined, index: number) =>
  Array.isArray(value) ? value[index] : value;

function Plot({
  label,
  finding,
  need,
  labels,
  series,
  format,
  axis = format,
  by = 'Date',
  target,
  band,
  bandLabel = 'Usual range',
  notes = [],
  shade = [],
  height = 168,
  table = true,
  open,
  columns,
  stacked = false,
  own = false,
  data = false,
  children,
}: PlotProps & {
  columns: boolean;
  stacked?: boolean;
  own?: boolean;
  data?: boolean;
  children: (view: View, series: Series[]) => ReactNode;
}) {
  const { ref, width } = useWidth();
  const id = useMarkId();
  const [chosen, set] = useState(-1);
  const last = labels.length - 1;
  const index = chosen < 0 || chosen > last ? -1 : chosen;
  const named = notes.filter((n) => (n.kind ?? 'mark') === 'mark');
  const top = named.length ? 26 : 10;
  const panes = own ? series.map((s) => [s]) : [series];
  const gap = 30;
  const tall = own ? Math.max(72, height * 0.5) : height - top - bottom;
  const full = own ? 22 + panes.length * (tall + gap) - gap + bottom : height;
  const scales = panes.map((group, p) => {
    const known = group.flatMap((s) => [...s.values, ...(s.dots ?? [])]).filter(isSeen);
    if (stacked)
      for (const i of labels.keys()) {
        const values = group.map((s) => s.values[i] ?? 0);
        known.push(values.reduce((n, v) => n + Math.max(0, v), 0));
        known.push(values.reduce((n, v) => n + Math.min(0, v), 0));
      }
    if (p === 0) {
      known.push(...[target?.value ?? []].flat().filter(isSeen));
      for (const r of [band ?? []].flat()) if (r) known.push(r.low, r.high);
    }
    const [low, high] = data ? around(known) : [Math.min(0, ...known), Math.max(0, ...known)];
    const marks = ticks(
      low,
      high,
      Math.max(2, Math.round(tall / 46)),
      known.every(Number.isInteger),
    );
    const from = own ? 22 + p * (tall + gap) : top;
    const lowest = marks[0] ?? 0;
    const highest = marks.at(-1) ?? 1;
    return {
      group,
      from,
      marks,
      names: marks.map(group[0]?.axis ?? group[0]?.format ?? axis),
      y: (v: number) => from + ((highest - v) / (highest - lowest)) * tall,
      zero: clamp(0, lowest, highest),
    };
  });
  const longest = Math.max(...scales.flatMap((s) => s.names.map((n) => n.length)));
  const left = Math.min(72, longest * 6.6 + 8);
  const inner = width - left - 6;
  const slot = inner / Math.max(1, labels.length);
  const x = (i: number) =>
    columns
      ? left + slot * (i + 0.5)
      : left + (labels.length < 2 ? inner / 2 : (inner * i) / (labels.length - 1));
  const point = (e: PointerEvent<HTMLElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - left;
    const i = columns ? Math.floor(px / slot) : Math.round((px / inner) * last);
    set(clamp(i, 0, last));
  };
  const step = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(inner / 76))));
  const say = (s: Series, i: number) =>
    isSeen(s.values[i]) ? (s.format ?? format)(s.values[i]) : 'no entry';
  const total = (i: number) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0);
  const range = (i: number) => {
    const r = at<Range>(band, i);
    return r ? `${format(r.low)} to ${format(r.high)}` : '';
  };
  const aim = (i: number) => {
    const value = at<number>(target?.value, i);
    return isSeen(value) ? format(value) : '';
  };
  const beyond = (i: number) =>
    target?.say?.(i) ??
    (Array.isArray(target?.value) && aim(i) ? `${lower(target.label)} ${aim(i)}` : '');
  /** What else is true at this place, in words. */
  const beside = (i: number) =>
    [
      ...notes.filter((n) => n.index === i).map((n) => n.label),
      ...shade.filter((s) => i >= s.from && i <= s.to).map((s) => s.label),
    ].join(', ');
  const read = (i: number) =>
    [
      `${labels[i] ?? ''}: ${series.map((s) => `${s.label} ${say(s, i)}`).join(', ')}`,
      stacked && `together ${format(total(i))}`,
      beyond(i),
      Array.isArray(band) && range(i) && `${lower(bandLabel)} ${range(i)}`,
      beside(i),
    ]
      .filter(Boolean)
      .join(', ');
  const empty = !series.some((s) => s.values.some(isSeen));
  if (!labels.length && !need) return null;

  const goal =
    target && typeof target.value === 'number' && !/\d/.test(target.label)
      ? `${target.label}, ${format(target.value)}`
      : (target?.label ?? '');
  const legend: KeyEntry[] = [
    ...(series.length > 1 && !own
      ? series.map((s, k) => ({
          label: s.label,
          tone: s.slot,
          look: columns
            ? s.woven || (stacked && k)
              ? ('weave' as const)
              : ('box' as const)
            : ('line' as const),
        }))
      : []),
    ...(band ? [{ label: bandLabel, look: 'band' as const, tone: series[0]?.slot }] : []),
    // Over columns there is no free place for a name, so it stands in the key.
    ...(target && (columns || Array.isArray(target.value))
      ? [{ label: goal, look: 'dash' as const }]
      : []),
    ...[...new Set(shade.map((s) => s.label))].map((label) => ({
      label,
      look: 'rest' as const,
    })),
  ];
  const head = [
    by,
    ...series.map((s) => s.label),
    ...(stacked ? ['Together'] : []),
    ...(target ? [target.label] : []),
    ...(band ? [bandLabel] : []),
    ...(notes.length || shade.length ? ['Notes'] : []),
  ];
  const cells = () =>
    labels.map((name, i) => [
      name,
      ...series.map((s) => (isSeen(s.values[i]) ? say(s, i) : '–')),
      ...(stacked ? [format(total(i))] : []),
      ...(target ? [aim(i) || '–'] : []),
      ...(band ? [range(i) || '–'] : []),
      ...(notes.length || shade.length ? [beside(i)] : []),
    ]);
  const names = labels.map((name, i) => ({ key: `${i} ${name}`, name, i }));
  const weave = (tone: Tone) => `url(#${id}${tone})`;
  const main = scales[0];

  return (
    <Figure
      form={columns ? 'columns' : 'trend'}
      label={label}
      finding={finding}
      need={need ?? (empty ? 'No entries in this time.' : undefined)}
      height={full}
      legend={legend}
      after={table && <Rows label={label} head={head} rows={cells} />}
    >
      <div className="plot" ref={ref} onPointerLeave={() => set(-1)}>
        <svg width={width} height={full} aria-hidden="true">
          <defs>
            {series.map((s) => (
              <Weave key={s.id} id={`${id}${s.slot}`} tone={s.slot} />
            ))}
            <Weave id={`${id}rest`} ink="var(--border-strong)" />
          </defs>
          {shade.map((s) => {
            const half = columns ? slot / 2 : inner / Math.max(1, last) / 2;
            const start = clamp(x(s.from) - half, left, width - 6);
            const end = clamp(x(s.to) + half, left, width - 6);
            return (
              <rect
                key={`${s.from} ${s.label}`}
                x={start}
                y={main?.from}
                width={end - start}
                height={full - bottom - (main?.from ?? 0)}
                fill={`url(#${id}rest)`}
                opacity={0.4}
              />
            );
          })}
          {scales.map(({ group, from, marks, names, y }) => (
            <g key={group[0]?.id ?? label}>
              {own && (
                <text x={left} y={from - 9} className="tick strong">
                  {cut(group[0]?.label ?? '', Math.floor(inner / 6.4))}
                </text>
              )}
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
            </g>
          ))}
          {names.map(({ key, name, i }) =>
            i % step === 0 ? (
              <text
                key={key}
                x={x(i)}
                y={full - 4}
                textAnchor={
                  !i && last && x(i) < left + 22
                    ? 'start'
                    : i && x(i) > width - 28
                      ? 'end'
                      : 'middle'
                }
                className="tick"
              >
                {cut(name, Math.max(3, Math.floor((slot * step) / 6)))}
              </text>
            ) : null,
          )}
          {main && band && !columns && (
            <Band
              ranges={labels.map((_, i) => at<Range>(band, i) ?? null)}
              x={x}
              y={main.y}
              ink={color(series[0]?.slot ?? 1)}
              edge={labels.length < 2 ? [left, width - 6] : undefined}
            />
          )}
          {main && <Marks notes={named} x={x} left={left} right={width - 6} to={full - bottom} />}
          {index >= 0 && !columns && (
            <path d={`M${x(index)} ${main?.from}V${full - bottom}`} stroke="var(--border-strong)" />
          )}
          <g className="drawn">
            {scales.map(({ group, y, zero }) => (
              <g key={group[0]?.id ?? label}>
                {children({ x, y, zero: y(zero), slot, at: index, weave }, group)}
              </g>
            ))}
          </g>
          {main && columns && band && (
            <g stroke="var(--text-primary)" strokeWidth={1.5}>
              {names.map(({ key, i }) => {
                const r = at<Range>(band, i);
                if (!r) return null;
                return (
                  <path
                    key={key}
                    d={`M${x(i)} ${main.y(r.low)}V${main.y(r.high)}m-3 0h6M${x(i) - 3} ${main.y(r.low)}h6`}
                  />
                );
              })}
            </g>
          )}
          {main &&
            notes
              .filter((n) => n.kind === 'stone' || n.kind === 'open')
              .map((n) => {
                const values = series[0]?.values ?? [];
                const value = values[n.index] ?? values.slice(0, n.index).findLast(isSeen) ?? 0;
                return (
                  <circle
                    key={`${n.index} ${n.label}`}
                    cx={x(n.index)}
                    cy={main.y(value)}
                    r={n.kind === 'stone' ? 5.5 : 4}
                    fill={n.kind === 'stone' ? 'var(--text-secondary)' : 'var(--bg-surface)'}
                    stroke={n.kind === 'stone' ? 'var(--bg-surface)' : color(series[0]?.slot ?? 1)}
                    strokeWidth={2}
                  />
                );
              })}
          {main && target && (
            <Target
              value={target.value}
              label={goal}
              view={{ x, y: main.y, slot, left, right: width - 6, columns }}
            />
          )}
        </svg>
        <input
          type="range"
          className="scrub"
          aria-label={`Inspect ${label}`}
          aria-description={open ? 'Press Enter to open' : undefined}
          aria-valuetext={read(index < 0 ? last : index)}
          min={0}
          max={Math.max(0, last)}
          value={index < 0 ? Math.max(0, last) : index}
          onChange={(e) => set(Number(e.target.value))}
          onFocus={() => set((i) => (i < 0 ? last : i))}
          onBlur={() => set(-1)}
          onPointerMove={point}
          onPointerDown={point}
          onClick={(e) => {
            // Assistive technology may press without a place. Enter below covers that case.
            if (open && e.detail && index >= 0) open(index);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && open && index >= 0) open(index);
          }}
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
                <strong>{isSeen(s.values[index]) ? say(s, index) : '–'}</strong>
                {series.length > 1 && <span className="quiet">{s.label}</span>}
              </span>
            ))}
            {stacked && (
              <span>
                <strong>{format(total(index))}</strong> <span className="quiet">together</span>
              </span>
            )}
            {beyond(index) && (
              <span className="quiet">
                {target?.say?.(index) ?? `${target?.label} ${aim(index)}`}
              </span>
            )}
            {Array.isArray(band) && range(index) && (
              <span className="quiet">
                {bandLabel} {range(index)}
              </span>
            )}
            {beside(index) && <span className="quiet">{beside(index)}</span>}
          </div>
        )}
      </div>
    </Figure>
  );
}
function Band({
  ranges,
  x,
  y,
  ink,
  edge,
}: {
  ranges: (Range | null)[];
  x: (i: number) => number;
  y: (v: number) => number;
  ink: string;
  /** One value has no width of its own, so its range runs across the plot. */
  edge?: [number, number];
}) {
  const only = ranges[0];
  if (edge && only)
    return (
      <path
        d={`M${edge[0]} ${y(only.high)}H${edge[1]}V${y(only.low)}H${edge[0]}Z`}
        fill={ink}
        opacity={0.14}
      />
    );
  const runs: { i: number; r: Range }[][] = [[]];
  ranges.forEach((r, i) => {
    if (r) runs.at(-1)?.push({ i, r });
    else if (runs.at(-1)?.length) runs.push([]);
  });
  const line = (points: string[]) => `M${points.join('L')}`;
  return runs
    .filter((run) => run.length)
    .map((run) => {
      const high = run.map(({ i, r }) => `${x(i).toFixed(1)} ${y(r.high).toFixed(1)}`);
      const low = run.map(({ i, r }) => `${x(i).toFixed(1)} ${y(r.low).toFixed(1)}`);
      return (
        <g key={run[0]?.i}>
          <path d={`${line([...high, ...[...low].reverse()])}Z`} fill={ink} opacity={0.14} />
          <path d={`${line(high)}${line(low)}`} stroke={ink} opacity={0.45} fill="none" />
        </g>
      );
    });
}
/** Dated marks above the plot. A name is written only where it fits, and always read out. */
function Marks({
  notes,
  x,
  left,
  right,
  to,
}: {
  notes: Note[];
  x: (i: number) => number;
  left: number;
  right: number;
  to: number;
}) {
  let reach = left - 8;
  return [...notes]
    .sort((a, b) => a.index - b.index)
    .map((n) => {
      const px = x(n.index);
      const text = cut(n.label, 22);
      const wide = text.length * 6.2;
      const start = clamp(px - wide / 2, left, right - wide);
      const fits = start > reach + 8;
      if (fits) reach = start + wide;
      return (
        <g key={`${n.index} ${n.label}`}>
          <path d={`M${px} 18V${to}`} stroke="var(--border-strong)" strokeDasharray="1 3" />
          <path d={`M${px} 14L${px + 4} 18L${px} 22L${px - 4} 18Z`} fill="var(--text-secondary)" />
          {fits && (
            <text x={start + wide / 2} y={10} textAnchor="middle" className="tick">
              {text}
            </text>
          )}
        </g>
      );
    });
}
function Target({
  value,
  label,
  view: { x, y, slot, left, right, columns },
}: {
  value: number | (number | null)[];
  label: string;
  view: {
    x: (i: number) => number;
    y: (v: number) => number;
    slot: number;
    left: number;
    right: number;
    columns: boolean;
  };
}) {
  const look = { stroke: 'var(--text-secondary)', strokeWidth: 1.5, fill: 'none' } as const;
  if (Array.isArray(value)) {
    const half = Math.min(18, slot * 0.46);
    const d = columns
      ? value.map((v, i) => (isSeen(v) ? `M${x(i) - half} ${y(v)}H${x(i) + half}` : '')).join('')
      : path(value, x, y);
    return <path d={d} {...look} strokeDasharray={columns ? undefined : '6 4'} />;
  }
  return (
    <g>
      <path d={`M${left} ${y(value)}H${right}`} {...look} strokeDasharray="6 4" />
      {!columns && (
        // At the very top of the plot there is no room above the line, so the name hangs below it.
        <text
          x={right}
          y={y(value) < 16 ? y(value) + 14 : y(value) - 5}
          textAnchor="end"
          className="tick lifted"
        >
          {cut(label, Math.floor((right - left) / 6.4))}
        </text>
      )}
    </g>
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
/**
 * Change over time. `from="data"` lets the scale begin near the values, for measures such as weight
 * where zero says nothing. `scales="own"` sets each series in its own frame with its own scale, over
 * the same dates and under one cursor.
 */
export function Trend({
  from = 'zero',
  scales = 'shared',
  ...props
}: PlotProps & { from?: 'zero' | 'data'; scales?: 'shared' | 'own' }) {
  return (
    <Plot
      {...props}
      columns={false}
      data={from === 'data'}
      own={scales === 'own' && props.series.length > 1}
    >
      {({ x, y, at }, group) =>
        group.map((s) => {
          const end = s.values.findLastIndex((v) => v !== null);
          // A value between two gaps has no line, so it needs a dot to be seen at all.
          const alone = s.values.flatMap((v, i) =>
            v !== null && !isSeen(s.values[i - 1]) && !isSeen(s.values[i + 1]) ? [i] : [],
          );
          return (
            <g key={s.id}>
              {s.dots?.map((v, i) =>
                isSeen(v) && i < props.labels.length ? (
                  <circle
                    key={`${s.id} ${props.labels[i]} ${x(i)}`}
                    cx={x(i)}
                    cy={y(v)}
                    r={2}
                    fill={color(s.slot)}
                    opacity={0.45}
                  />
                ) : null,
              )}
              <path
                d={path(s.values, x, y)}
                fill="none"
                stroke={color(s.slot)}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={s.woven ? '7 5' : undefined}
              />
              {[...new Set([...alone, end, at])]
                .filter((i) => isSeen(s.values[i]))
                .map((i) => (
                  <Mark key={i} tone={s.slot} x={x(i)} y={y(s.values[i] ?? 0)} />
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
/** Amounts by day, week or category, always from zero. `stacked` piles the series up. */
export function Columns({ stacked = false, ...props }: PlotProps & { stacked?: boolean }) {
  const n = stacked ? 1 : props.series.length;
  const lift = new Map<string, number>();
  const base = new Map<string, number>();
  if (stacked)
    for (const i of props.labels.keys())
      for (const side of [1, -1]) {
        let sum = 0;
        let top = '';
        for (const s of props.series) {
          const v = s.values[i] ?? 0;
          if (Math.sign(v) !== side) continue;
          base.set(`${s.id} ${i}`, sum);
          sum += v;
          top = `${s.id} ${i}`;
        }
        if (top) lift.set(top, 1);
      }
  return (
    <Plot {...props} stacked={stacked} columns>
      {({ x, y, zero, slot, at, weave }, group) => {
        const width = Math.max(2, Math.min(24, (slot * 0.72 - 2 * (n - 1)) / n));
        const start = (n * width + (n - 1) * 2) / 2;
        return group.map((s, k) => (
          <g key={s.id} fill={s.woven || (stacked && k) ? weave(s.slot) : color(s.slot)}>
            {s.values.map((v, i) => {
              if (!v) return null;
              const from = base.get(`${s.id} ${i}`);
              const left = x(i) - start + (stacked ? 0 : k * (width + 2));
              const opacity = at < 0 || at === i ? 1 : 0.55;
              const key = `${left} ${props.labels[i]}`;
              if (from === undefined)
                return <path key={key} d={column(left, width, zero, y(v))} opacity={opacity} />;
              // A gap of paper keeps the parts of one column apart.
              const foot = y(from) - (from ? Math.sign(v) * 2 : 0);
              const head = y(from + v);
              if (Math.sign(v) * (foot - head) < 0.5) return null;
              return lift.has(`${s.id} ${i}`) ? (
                <path key={key} d={column(left, width, foot, head)} opacity={opacity} />
              ) : (
                <path
                  key={key}
                  d={`M${left} ${foot}V${head}H${left + width}V${foot}Z`}
                  opacity={opacity}
                />
              );
            })}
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
  rows: {
    id: string;
    label: string;
    value: number;
    note?: string;
    /** A second value as a tick across the bar, such as a usual month. */
    mark?: { value: number; label: string };
    open?: () => void;
  }[];
  format: Format;
}) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.value, r.mark?.value ?? 0]));
  return (
    <ul className="bars">
      {rows.map((r) => {
        const name = r.open ? (
          <button type="button" className="grow bar-open" dir="auto" onClick={r.open}>
            {r.label}
          </button>
        ) : (
          <span className="grow" dir="auto">
            {r.label}
          </span>
        );
        return (
          <li key={r.id}>
            <span className="line">
              {name}
              <strong>{format(r.value)}</strong>
            </span>
            <span className="track">
              <i style={{ width: `${Math.max(1, (r.value / max) * 100)}%` }} />
              {r.mark && <b style={{ left: `${(r.mark.value / max) * 100}%` }} />}
            </span>
            {(r.note || r.mark) && (
              <span className="quiet">
                {[r.mark && `${r.mark.label} ${format(r.mark.value)}`, r.note]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </li>
        );
      })}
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
