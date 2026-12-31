import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as formatDay,
} from '@shared/dates/localDate';
import { type PointerEvent, useState } from 'react';
import { cut, Figure, type KeyEntry, Rows, type Told, useMarkId, useWidth, Weave } from './Figure';
import { around, clamp, dateTicks, type Format, lowest, ticks } from './geometry';

export interface Ahead {
  day: Day;
  /** The expected level from this day on. */
  value: number;
  low?: number;
  high?: number;
  /** What changes on this day, such as the name of a bill. */
  label?: string;
}
/**
 * What is ahead, in steps. The range is woven because it has not happened. The named days, today,
 * the lowest point and the floor are written on it as far as they fit, and all are in the table.
 */
export function Runway({
  label,
  finding,
  need,
  table = true,
  points,
  past = [],
  today,
  format,
  axis = format,
  floor,
  target,
  low = true,
  smooth = false,
  from = 'zero',
  names = { value: 'Expected', range: 'Likely range', past: 'So far' },
  height = 220,
}: Told & {
  /** In order of days, from today on. Only days on which something changes are needed. */
  points: Ahead[];
  /** What has already happened, drawn as a plain line. */
  past?: { day: Day; value: number }[];
  today: Day;
  format: Format;
  axis?: Format;
  /** An amount not to go below. */
  floor?: { value: number; label: string };
  /** An amount to reach. */
  target?: { value: number; label: string };
  /** Name the lowest point. */
  low?: boolean;
  /** Straight lines between days instead of steps, for a forecast that grows evenly. */
  smooth?: boolean;
  /** `data` lets the scale begin near the values, as on `Trend`, where zero says nothing. */
  from?: 'zero' | 'data';
  names?: { value: string; range: string; past: string };
  height?: number;
}) {
  const { ref, width } = useWidth();
  const id = useMarkId();
  const [chosen, set] = useState(-1);
  const all: (Ahead & { before?: true })[] = [
    ...past.map((p) => ({ ...p, before: true as const })),
    ...points,
  ];
  const first = all[0]?.day ?? today;
  const end = all.at(-1)?.day ?? today;
  const span = Math.max(1, diff(first, end));
  const known = all.flatMap((p) => [p.value, p.low ?? p.value, p.high ?? p.value]);
  if (floor) known.push(floor.value);
  if (target) known.push(target.value);
  const [lower, upmost] =
    from === 'data' ? around(known) : [Math.min(0, ...known), Math.max(0, ...known)];
  const marks = ticks(lower, upmost, 5, known.every(Number.isInteger));
  const bottom = marks[0] ?? 0;
  const peak = marks.at(-1) ?? 1;
  const ticksWide = Math.max(...marks.map((m) => axis(m).length));
  const left = Math.min(80, ticksWide * 6.6 + 8);
  const right = width - 6;
  const top = 30;
  const foot = height - 20;
  const x = (day: Day) => left + clamp(diff(first, day) / span, 0, 1) * (right - left);
  const y = (v: number) => top + ((peak - v) / (peak - bottom || 1)) * (foot - top);
  const trace = (list: { day: Day; at: number }[], back = false) =>
    list
      .map((p, i) => {
        const before = list[i - 1];
        if (!before) return `${x(p.day)} ${y(p.at)}`;
        // Walking back along the lower edge, a step falls before it moves.
        const corner = back ? `${x(before.day)} ${y(p.at)}` : `${x(p.day)} ${y(before.at)}`;
        return smooth ? `${x(p.day)} ${y(p.at)}` : `${corner}L${x(p.day)} ${y(p.at)}`;
      })
      .join('L');
  const upper = points.map((p) => ({ day: p.day, at: p.high ?? p.value }));
  const under = points.map((p) => ({ day: p.day, at: p.low ?? p.value })).reverse();
  const ranged = points.some((p) => p.low !== undefined || p.high !== undefined);
  const least = low ? lowest(points) : undefined;
  const dated = (day: Day) => formatDay(day, undefined, { day: 'numeric', month: 'short' });
  const say = (p: (typeof all)[number] | undefined) =>
    p
      ? [
          `${formatDay(p.day)}: ${format(p.value)}`,
          p.low !== undefined &&
            p.high !== undefined &&
            p.low < p.high &&
            `between ${format(p.low)} and ${format(p.high)}`,
          p.label,
          p === least && 'the lowest point',
        ]
          .filter(Boolean)
          .join(', ')
      : '';
  // The biggest steps are named first, and a name only where nothing else is written.
  const boxes: { x: number; y: number; wide: number }[] = [];
  const room = (cx: number, cy: number, text: string) => {
    const wide = text.length * 6.3;
    const start = clamp(cx - wide / 2, left + 2, Math.max(left + 2, right - wide));
    const free = boxes.every(
      (b) => start > b.x + b.wide + 6 || start + wide + 6 < b.x || Math.abs(cy - b.y) > 14,
    );
    if (!free || cy < top - 4 || cy > foot) return undefined;
    boxes.push({ x: start, y: cy, wide });
    return start + wide / 2;
  };
  const written: { key: string; text: string; x: number; y: number }[] = [];
  /** Takes the first place that is free. */
  const write = (key: string, text: string, ...places: [number, number][]) => {
    for (const [px, py] of places) {
      const at = room(px, py, text);
      if (at === undefined) continue;
      written.push({ key, text, x: at, y: py });
      return;
    }
  };
  if (floor)
    write('floor', cut(floor.label, 26), [right, y(floor.value) - 5], [right, y(floor.value) + 14]);
  if (target)
    write(
      'target',
      cut(target.label, 26),
      [left, y(target.value) - 5],
      [left, y(target.value) + 14],
    );
  if (least && points.length > 1) {
    const text = `${dated(least.day)}, ${format(least.value)}`;
    const px = x(least.day);
    const py = y(least.value);
    const aside = text.length * 3.2 + 12;
    write('least', text, [px, py + 20], [px, py - 13], [px + aside, py - 13], [px, py - 30]);
  }
  points
    .flatMap((p, i) => {
      const change = p.value - (points[i - 1]?.value ?? p.value);
      return p.label && p !== least ? [{ p, change }] : [];
    })
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .forEach(({ p, change }) => {
      const edge = change > 0 ? (p.high ?? p.value) : (p.high ?? p.value) - change;
      write(p.day, cut(p.label ?? '', 18), [x(p.day), y(edge) - 10], [x(p.day), y(edge) - 24]);
    });
  const active = all[chosen];
  const point = (e: PointerEvent<HTMLElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const far = all.map((p) => Math.abs(x(p.day) - px));
    set(far.indexOf(Math.min(...far)));
  };
  const legend: KeyEntry[] = [
    ...(past.length ? [{ label: names.past, look: 'trace' as const }] : []),
    ...(ranged || past.length
      ? [{ label: names.value, look: past.length ? ('dash' as const) : ('trace' as const) }]
      : []),
    ...(ranged ? [{ label: names.range, look: 'weave' as const }] : []),
  ];
  const labelled = all.some((p) => p.label);
  return (
    <Figure
      form="runway"
      label={label}
      finding={finding}
      need={need ?? (points.length ? undefined : 'Nothing known ahead yet.')}
      height={height}
      legend={legend}
      after={
        table && (
          <Rows
            label={label}
            head={[
              'Date',
              names.value,
              ...(ranged ? [names.range] : []),
              ...(labelled ? ['Change'] : []),
            ]}
            rows={() =>
              all.map((p) => [
                formatDay(p.day),
                format(p.value),
                ...(ranged
                  ? [
                      p.low === undefined || p.high === undefined
                        ? '–'
                        : `${format(p.low)} to ${format(p.high)}`,
                    ]
                  : []),
                ...(labelled ? [p.label ?? ''] : []),
              ])
            }
          />
        )
      }
    >
      <div className="plot" ref={ref} onPointerLeave={() => set(-1)}>
        <svg width={width} height={height} aria-hidden="true">
          <defs>
            <Weave id={id} tone="water" />
          </defs>
          {marks.map((v) => (
            <g key={v}>
              <path
                d={`M${left} ${y(v)}H${right}`}
                stroke={v === 0 ? 'var(--border-strong)' : 'var(--border-subtle)'}
              />
              <text x={left - 6} y={y(v) + 4} textAnchor="end" className="tick">
                {axis(v)}
              </text>
            </g>
          ))}
          {dateTicks(first, end, right - left).map(({ day, label }, i, list) => (
            <text
              key={day}
              x={x(day)}
              y={height - 4}
              textAnchor={
                x(day) < left + 14
                  ? 'start'
                  : i === list.length - 1 && x(day) > right - 18
                    ? 'end'
                    : 'middle'
              }
              className="tick"
            >
              {label}
            </text>
          ))}
          {floor && (
            <path
              d={`M${left} ${y(floor.value)}H${right}`}
              stroke="var(--text-secondary)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}
          {target && (
            <path
              d={`M${left} ${y(target.value)}H${right}`}
              stroke="var(--text-secondary)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}
          <path d={`M${x(today)} ${top - 12}V${foot}`} stroke="var(--sun)" strokeWidth={2} />
          <text
            x={x(today)}
            y={top - 17}
            textAnchor={x(today) < left + 20 ? 'start' : x(today) > right - 20 ? 'end' : 'middle'}
            className="tick strong"
          >
            Today
          </text>
          <g className="drawn">
            {ranged && points.length > 1 && (
              <path d={`M${trace(upper)}L${trace(under, true)}Z`} fill={`url(#${id})`} />
            )}
            {past.length > 0 && (
              <path
                d={`M${past.map((p) => `${x(p.day)} ${y(p.value)}`).join('L')}`}
                fill="none"
                stroke="var(--water)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {ranged && past.length > 0 && (
              <path
                d={`M${trace(points.map((p) => ({ day: p.day, at: p.value })))}`}
                fill="none"
                stroke="var(--bg-surface)"
                strokeWidth={6}
              />
            )}
            <path
              d={`M${trace(points.map((p) => ({ day: p.day, at: p.value })))}`}
              fill="none"
              stroke="var(--water)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeDasharray={past.length ? '6 4' : undefined}
            />
            {points.length === 1 && points[0] && (
              <circle cx={x(points[0].day)} cy={y(points[0].value)} r={4} fill="var(--water)" />
            )}
          </g>
          {least && points.length > 1 && (
            <circle
              cx={x(least.day)}
              cy={y(least.value)}
              r={5}
              fill="var(--bg-surface)"
              stroke="var(--water)"
              strokeWidth={2.5}
            />
          )}
          {written.map((w) => (
            <text key={w.key} x={w.x} y={w.y} textAnchor="middle" className="tick lifted">
              {w.text}
            </text>
          ))}
          {active && (
            <g>
              <path d={`M${x(active.day)} ${top}V${foot}`} stroke="var(--border-strong)" />
              <circle
                cx={x(active.day)}
                cy={y(active.value)}
                r={4}
                fill="var(--water)"
                stroke="var(--bg-surface)"
                strokeWidth={2}
              />
            </g>
          )}
        </svg>
        <input
          type="range"
          className="scrub"
          aria-label={`Inspect ${label}`}
          aria-valuetext={say(active ?? points[0])}
          min={0}
          max={Math.max(0, all.length - 1)}
          value={chosen < 0 ? Math.min(past.length, all.length - 1) : chosen}
          onChange={(e) => set(Number(e.target.value))}
          onFocus={() => set((i) => (i < 0 ? Math.min(past.length, all.length - 1) : i))}
          onBlur={() => set(-1)}
          onPointerMove={point}
          onPointerDown={point}
        />
        {active && (
          <div
            className="tip surface-float"
            style={
              x(active.day) > width / 2
                ? { right: width - x(active.day) + 10 }
                : { left: x(active.day) + 10 }
            }
          >
            <span className="quiet">{formatDay(active.day)}</span>
            <strong>{format(active.value)}</strong>
            {active.low !== undefined && active.high !== undefined && active.low < active.high && (
              <span className="quiet">
                {format(active.low)} to {format(active.high)}
              </span>
            )}
            {active.label && <span dir="auto">{active.label}</span>}
          </div>
        )}
      </div>
    </Figure>
  );
}
