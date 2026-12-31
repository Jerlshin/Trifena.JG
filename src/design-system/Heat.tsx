import {
  addDaysLocalDate as add,
  addMonthsLocalDate as addMonths,
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getWeekStartLocalDate as monday,
} from '@shared/dates/localDate';
import { type ReactNode, useMemo, useState } from 'react';
import { Figure, type KeyEntry, Readout, Rows, useMarkId, useWidth, Weave } from './Figure';
import { clamp } from './geometry';
import { Action } from './Primitives';

const weekday = (day: Day) => diff(monday(day), day);
const percent = (v: number | null) => (v === null ? 'Rest' : `${Math.round(v * 100)}%`);

/** One cell. Its strength is the value, and with steps it also fills from below, so shape tells too. */
function Cell({
  x,
  y,
  width = 13,
  height = 13,
  value,
  steps,
  split,
  paused,
  marked,
  weave,
  chosen,
  title,
  onPick,
  onOpen,
}: {
  x: number;
  y: number;
  width?: number;
  height?: number;
  value: number | null;
  steps?: number;
  split: boolean;
  paused: boolean;
  marked: boolean;
  weave: string;
  chosen: boolean;
  title: string;
  onPick: () => void;
  onOpen?: () => void;
}) {
  const level = value === null ? 0 : steps ? Math.ceil(clamp(value, 0, 1) * steps) / steps : value;
  const r = Math.min(3, width / 3);
  const tall = steps ? height * level : height;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the slider below does the same by keyboard
    <g
      transform={`translate(${x.toFixed(2)},${y})`}
      onPointerEnter={onPick}
      onPointerDown={onPick}
      onClick={onOpen}
      data-open={!!onOpen}
    >
      <title>{title}</title>
      <rect width={width} height={height} rx={r} fill="var(--bg-surface-subtle)" />
      {paused && <rect width={width} height={height} rx={r} fill={weave} opacity={0.6} />}
      {value !== null && (!steps || level > 0) && (
        <rect
          y={height - tall}
          width={width}
          height={tall}
          rx={r}
          opacity={steps ? 0.45 + level * 0.55 : 0.12 + level * 0.88}
          fill="var(--accent)"
        />
      )}
      {split && value !== null && value > 0 && value < 1 && (
        <path d={`M0 ${height}L${width} 0V${height}Z`} fill="var(--status-shared)" />
      )}
      {marked && (
        <path
          d={`M${width - 6} 0H${width}V6Z`}
          fill="var(--text-primary)"
          stroke="var(--bg-surface)"
          strokeWidth={0.75}
        />
      )}
      {chosen && (
        <rect
          x={-1}
          y={-1}
          width={width + 2}
          height={height + 2}
          rx={r + 1}
          fill="none"
          stroke="var(--text-primary)"
          strokeWidth={1.75}
        />
      )}
    </g>
  );
}
export interface HeatProps {
  range: Day[];
  /** 0 to 1 for each day, or null for a day that does not count. */
  values: (number | null)[];
  /** Splits partly filled days, for days several people share. */
  group?: boolean;
  /** Names the figure. With it come the sentence, the key and the table. */
  label?: string;
  finding?: string;
  need?: string;
  table?: boolean;
  /**
   * `months`: a small calendar for each month. `weeks`: a column for each week, falling back to
   * months where it is narrow. `year`: a row for each month, a column for each date. `strip`: one
   * row, where each entry of `range` may also stand for a week.
   */
  layout?: 'months' | 'weeks' | 'year' | 'strip';
  /** Whole steps instead of a smooth scale: 3 for part credit, 5 for moods or hours. */
  steps?: number;
  /** Days that do not count, woven, such as a break. */
  breaks?: Day[];
  /** Days with a small mark in the corner, such as days with writing. */
  marks?: Day[];
  /** What breaks and marks are called in the key. */
  keys?: { breaks?: string; marks?: string };
  /** The value in words. The day is added in front. */
  say?: (day: Day, value: number | null) => string;
  onOpen?: (day: Day) => void;
}
export function Heat({
  range,
  values,
  group = false,
  label,
  finding,
  need,
  table = true,
  layout = 'months',
  steps,
  breaks = [],
  marks = [],
  keys = {},
  say = (_, value) => percent(value),
  onOpen,
}: HeatProps) {
  const [picked, set] = useState<number>();
  const [touched, touch] = useState(false);
  const { ref, width } = useWidth();
  const id = useMarkId();
  // Unnamed calendars begin at their first day. Named ones begin where the last value is.
  const index = picked ?? (label ? range.findLastIndex((_, i) => values[i] != null) : 0);
  const active = range[index] ? index : 0;
  const selected = range[active];
  // Writing out a year of dates takes longer than drawing it, so it happens once and not per hover.
  const names = useMemo(() => range.map((day) => format(day)), [range]);
  const paused = new Set(breaks);
  const marked = new Set(marks);
  const words = (day: Day, i: number) =>
    [
      say(day, values[i] ?? null),
      paused.has(day) && (keys.breaks ?? 'Break'),
      marked.has(day) && keys.marks,
    ]
      .filter(Boolean)
      .join(', ');
  const tip = selected ? `${names[active]} · ${words(selected, active)}` : 'No days here';
  const pick = (i: number) => {
    touch(true);
    set(clamp(i, 0, range.length - 1));
  };
  const form = layout === 'weeks' && width < 560 ? 'months' : layout;
  const cell = (day: Day, i: number, x: number, y: number, size?: [number, number]) => (
    <Cell
      key={day}
      x={x}
      y={y}
      width={size?.[0]}
      height={size?.[1]}
      value={values[i] ?? null}
      steps={steps}
      split={group}
      paused={paused.has(day)}
      marked={marked.has(day)}
      weave={`url(#${id})`}
      chosen={touched && i === active}
      title={`${names[i]} · ${words(day, i)}`}
      onPick={() => pick(i)}
      onOpen={onOpen && (() => onOpen(day))}
    />
  );
  const months = Array.from(new Set(range.map((d) => d.slice(0, 7))));
  const short = (month: string) =>
    format(assertLocalDate(`${month}-01`), undefined, { month: 'short' });
  const defs = (
    <defs>
      <Weave id={id} ink="var(--border-strong)" />
    </defs>
  );
  let drawing: ReactNode;
  if (form === 'months')
    drawing = (
      <div className="heat">
        {months.map((month, m) => {
          const first = assertLocalDate(`${month}-01`);
          return (
            <svg role="img" aria-label={month} key={month} viewBox="0 0 112 116" className="chart">
              {!m && defs}
              <text y={13} fill="var(--text-secondary)" fontSize={11}>
                {short(month)}
              </text>
              {range.map((day, i) =>
                day.startsWith(month)
                  ? cell(
                      day,
                      i,
                      weekday(day) * 16,
                      20 + 16 * Math.floor((weekday(first) + diff(first, day)) / 7),
                    )
                  : null,
              )}
            </svg>
          );
        })}
      </div>
    );
  else {
    const start = range[0];
    const weeks = start
      ? Math.floor((weekday(start) + diff(start, range.at(-1) ?? start)) / 7) + 1
      : 1;
    const left = form === 'strip' ? 0 : 30;
    const columns = form === 'weeks' ? weeks : form === 'year' ? 31 : Math.max(1, range.length);
    const step = Math.min(form === 'strip' ? 28 : 18, (width - left - 2) / columns);
    const size = Math.max(2, step - (step > 9 ? 2.5 : 1));
    const tall = form === 'strip' ? 28 : size;
    const top = form === 'weeks' ? 18 : 2;
    const height =
      form === 'strip' ? tall + 4 : top + 2 + step * (form === 'weeks' ? 7 : months.length);
    drawing = (
      <svg className="heat-sheet" width={width} height={height} aria-hidden="true">
        {defs}
        {form === 'year' &&
          months.map((month, m) =>
            // On a phone the rows are lower than a word, so every second month is named.
            step < 12 && m % 2 ? null : (
              <text key={month} y={top + m * step + size / 2 + 4} className="tick">
                {short(month)}
              </text>
            ),
          )}
        {form === 'weeks' &&
          start &&
          months.map((month, m) => {
            const first = assertLocalDate(`${month}-01`);
            const column = Math.floor((weekday(start) + Math.max(0, diff(start, first))) / 7);
            // A month that begins the sheet halfway has no room for its name beside the next one.
            if (!m && first < start && Number(start.slice(8)) > 14) return null;
            return (
              <text key={month} x={left + column * step} y={11} className="tick">
                {short(month)}
              </text>
            );
          })}
        {form === 'weeks' &&
          start &&
          [0, 2, 4].map((d) => (
            <text key={d} y={top + d * step + size / 2 + 4} className="tick">
              {format(add(monday(start), d), undefined, { weekday: 'short' })}
            </text>
          ))}
        {range.map((day, i) => {
          if (form === 'strip') return cell(day, i, 1 + i * step, 2, [size, tall]);
          if (form === 'year')
            return cell(
              day,
              i,
              left + (Number(day.slice(8)) - 1) * step,
              top + months.indexOf(day.slice(0, 7)) * step,
              [size, size],
            );
          const at = weekday(start ?? day) + diff(start ?? day, day);
          return cell(day, i, left + Math.floor(at / 7) * step, top + (at % 7) * step, [
            size,
            size,
          ]);
        })}
      </svg>
    );
  }
  /** Up and down go where the eye goes: to the cell above or below. */
  const vertical = (day: Day, by: 1 | -1) => {
    if (form === 'strip') return undefined;
    const next = form === 'year' ? addMonths(day, by) : add(day, form === 'weeks' ? by : by * 7);
    const i = range.indexOf(next);
    return i < 0 ? undefined : i;
  };
  const scrub = selected && (
    <input
      className="curve-input"
      type="range"
      min={0}
      max={range.length - 1}
      value={active}
      aria-label={label ? `Explore ${label}` : 'Explore calendar'}
      aria-description={onOpen ? 'Press Enter to open the day' : undefined}
      aria-valuetext={tip}
      onChange={(e) => pick(Number(e.target.value))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onOpen) onOpen(selected);
        const sideways = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        const upright = { ArrowUp: -1, ArrowDown: 1 }[e.key] as 1 | -1 | undefined;
        const week = form === 'weeks' && sideways ? active + sideways * 7 : undefined;
        const next = upright ? vertical(selected, upright) : week;
        if (!upright && week === undefined) return;
        e.preventDefault();
        if (next !== undefined && next >= 0 && next < range.length) pick(next);
      }}
    />
  );
  if (!label)
    return (
      <>
        <div ref={ref}>{drawing}</div>
        {scrub}
        <p className="quiet" aria-live="polite">
          {tip}
        </p>
      </>
    );
  const legend: KeyEntry[] = [
    ...(breaks.length ? [{ label: keys.breaks ?? 'Break', look: 'rest' as const }] : []),
    ...(marks.length && keys.marks ? [{ label: keys.marks, look: 'corner' as const }] : []),
  ];
  return (
    <Figure
      form="heat"
      label={label}
      finding={finding}
      need={need ?? (selected ? undefined : 'No days here yet.')}
      height={form === 'strip' ? 90 : 220}
      legend={legend}
      after={
        table && (
          <Rows
            label={label}
            head={['Day', 'Value']}
            rows={() => range.map((day, i) => [names[i], words(day, i)])}
          />
        )
      }
    >
      <div ref={ref}>{drawing}</div>
      {scrub}
      <Readout
        open={
          onOpen &&
          selected && (
            <Action tone="ghost" onClick={() => onOpen(selected)}>
              Open
            </Action>
          )
        }
      >
        {tip}
      </Readout>
    </Figure>
  );
}
