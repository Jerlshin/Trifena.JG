import { type PointerEvent, useState } from 'react';
import { cut, Figure, type KeyEntry, lower, Readout, Rows, type Told, useWidth } from './Figure';
import { around, clamp, type Format, ticks } from './geometry';
import { Action } from './Primitives';

export interface Dot {
  id: string;
  x: number;
  y: number;
  /** How many cases stand behind it. Area grows with it. Dots in the same place are added up. */
  size?: number;
  label: string;
  /** Recent dots are filled, earlier ones only outlined. */
  recent?: boolean;
  /** Likely range of y, as a fine line through the dot. `likely()` gives one for a share. */
  low?: number;
  high?: number;
}
export interface Axis {
  label: string;
  format: Format;
  min?: number;
  max?: number;
}
const corners = ['top left', 'top right', 'bottom left', 'bottom right'];
/**
 * Two measures against each other. `diagonal` compares said with happened, `quadrants` names the
 * four corners, `middle` draws a typical value and its range along x.
 */
export function Scatter({
  label,
  finding,
  need,
  table = true,
  points,
  x: across,
  y: up,
  diagonal,
  quadrants,
  middle = [],
  middleLabel = 'Middle and usual range',
  recentLabel = 'Recent',
  height = 280,
  open,
}: Told & {
  points: Dot[];
  x: Axis;
  y: Axis;
  /** Names the line where both measures agree. */
  diagonal?: string;
  /** Top left, top right, bottom left, bottom right. */
  quadrants?: [string, string, string, string];
  middle?: { x: number; y: number; low: number; high: number }[];
  middleLabel?: string;
  recentLabel?: string;
  height?: number;
  open?: (id: string) => void;
}) {
  const { ref, width } = useWidth();
  const [chosen, set] = useState(-1);
  const spots = new Map<string, Dot[]>();
  for (const p of points) spots.set(`${p.x} ${p.y}`, [...(spots.get(`${p.x} ${p.y}`) ?? []), p]);
  const dots = [...spots.values()]
    .map((all) => ({
      all,
      x: all[0]?.x ?? 0,
      y: all[0]?.y ?? 0,
      size: all.reduce((n, p) => n + (p.size ?? 1), 0),
      recent: all.some((p) => p.recent),
      low: all[0]?.low,
      high: all[0]?.high,
    }))
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const scale = (axis: Axis, values: number[], count: number) => {
    const [low, high] = around(values);
    const marks = ticks(axis.min ?? low, axis.max ?? high, count, values.every(Number.isInteger));
    const from = axis.min ?? marks[0] ?? 0;
    const to = axis.max ?? marks.at(-1) ?? 1;
    return { from, to, marks: marks.filter((m) => m >= from && m <= to) };
  };
  const ys = scale(
    up,
    [
      ...points.flatMap((p) => [p.y, p.low ?? p.y, p.high ?? p.y]),
      ...middle.flatMap((m) => [m.low, m.high]),
    ],
    4,
  );
  const names = ys.marks.map(up.format);
  const left = Math.min(80, Math.max(...names.map((n) => n.length)) * 6.6 + 8);
  const right = width - 8;
  const top = 22;
  const foot = height - 38;
  // Words in the corners get a strip of their own, so a dot never lies on one.
  const strip = quadrants ? 20 : 0;
  const xs = scale(across, [...points.map((p) => p.x), ...middle.map((m) => m.x)], width / 110);
  const x = (v: number) =>
    left + 10 + ((v - xs.from) / (xs.to - xs.from || 1)) * (right - left - 20);
  const y = (v: number) =>
    foot - strip - ((v - ys.from) / (ys.to - ys.from || 1)) * (foot - top - 2 * strip);
  const radius = (size: number) => clamp(4 * Math.sqrt(size), 4, 14);
  const sized = points.some((p) => (p.size ?? 1) > 1) || dots.length < points.length;
  /** `most` cuts names on the page, so that the values after them always have room. */
  const say = (d: (typeof dots)[number] | undefined, most = 999) => {
    if (!d) return '';
    const names = d.all.map((p) => cut(p.label, most));
    const who =
      names.length > 3
        ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
        : names.join(', ');
    const range =
      d.low !== undefined && d.high !== undefined
        ? `, likely ${up.format(d.low)} to ${up.format(d.high)}`
        : '';
    return `${who}: ${lower(across.label)} ${across.format(d.x)}, ${lower(up.label)} ${up.format(d.y)}${range}`;
  };
  const point = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    const far = dots.map((d) => (x(d.x) - px) ** 2 + (y(d.y) - py) ** 2);
    set(far.indexOf(Math.min(...far)));
  };
  const active = dots[chosen];
  const id = active?.all[0]?.id;
  const legend: KeyEntry[] = [
    ...(points.some((p) => p.recent) && points.some((p) => !p.recent)
      ? [
          { label: recentLabel, look: 'stone' as const, tone: 1 as const },
          { label: 'Earlier', look: 'ring' as const, tone: 1 as const },
        ]
      : []),
    ...(diagonal ? [{ label: diagonal, look: 'dash' as const }] : []),
    ...(middle.length ? [{ label: middleLabel, look: 'band' as const, tone: 2 as const }] : []),
  ];
  return (
    <Figure
      form="scatter"
      label={label}
      finding={finding}
      need={need ?? (points.length ? undefined : 'Nothing to compare yet.')}
      height={height + 40}
      legend={legend}
      after={
        table && (
          <Rows
            label={label}
            head={[
              'Entry',
              across.label,
              up.label,
              ...(sized ? ['Number'] : []),
              ...(points.some((p) => p.low !== undefined) ? ['Likely range'] : []),
            ]}
            rows={() =>
              points.map((p) => [
                p.label,
                across.format(p.x),
                up.format(p.y),
                ...(sized ? [p.size ?? 1] : []),
                ...(points.some((q) => q.low !== undefined)
                  ? [
                      p.low === undefined || p.high === undefined
                        ? '–'
                        : `${up.format(p.low)} to ${up.format(p.high)}`,
                    ]
                  : []),
              ])
            }
          />
        )
      }
    >
      <div className="plot" ref={ref}>
        <svg width={width} height={height} aria-hidden="true">
          <text x={left} y={12} className="tick strong">
            {cut(up.label, Math.floor((right - left) / 6.4))}
          </text>
          {ys.marks.map((v, i) => (
            <g key={v}>
              <path d={`M${left} ${y(v)}H${right}`} stroke="var(--border-subtle)" />
              <text x={left - 6} y={y(v) + 4} textAnchor="end" className="tick">
                {names[i]}
              </text>
            </g>
          ))}
          <path d={`M${left} ${foot}H${right}`} stroke="var(--border-strong)" />
          {xs.marks.map((v) => (
            <text key={v} x={x(v)} y={foot + 15} textAnchor="middle" className="tick">
              {across.format(v)}
            </text>
          ))}
          <text x={right} y={height - 4} textAnchor="end" className="tick strong">
            {cut(across.label, Math.floor((right - left) / 6.4))}
          </text>
          {quadrants && (
            <g>
              <path
                d={`M${(left + right) / 2} ${top}V${foot}M${left} ${(top + foot) / 2}H${right}`}
                stroke="var(--border-strong)"
              />
              {quadrants.map((word, i) => (
                <text
                  key={corners[i]}
                  x={i % 2 ? right - 6 : left + 6}
                  y={i < 2 ? top + 12 : foot - 7}
                  textAnchor={i % 2 ? 'end' : 'start'}
                  className="tick strong"
                >
                  {cut(word, Math.floor((right - left) / 2 / 7))}
                </text>
              ))}
            </g>
          )}
          {diagonal && (
            <path
              d={`M${x(Math.max(xs.from, ys.from))} ${y(Math.max(xs.from, ys.from))}L${x(Math.min(xs.to, ys.to))} ${y(Math.min(xs.to, ys.to))}`}
              stroke="var(--text-secondary)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}
          <g className="drawn">
            {middle.length > 1 && (
              <>
                <path
                  d={`M${[
                    ...middle.map((m) => `${x(m.x)} ${y(m.high)}`),
                    ...[...middle].reverse().map((m) => `${x(m.x)} ${y(m.low)}`),
                  ].join('L')}Z`}
                  fill="var(--series-2)"
                  opacity={0.16}
                />
                <path
                  d={`M${middle.map((m) => `${x(m.x)} ${y(m.y)}`).join('L')}`}
                  fill="none"
                  stroke="var(--series-2)"
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              </>
            )}
            {dots.map((d) =>
              d.low !== undefined && d.high !== undefined ? (
                <path
                  key={d.all[0]?.id}
                  d={`M${x(d.x)} ${y(d.low)}V${y(d.high)}m-4 0h8M${x(d.x) - 4} ${y(d.low)}h8`}
                  stroke="var(--series-1)"
                  strokeWidth={1.5}
                  opacity={0.7}
                />
              ) : null,
            )}
            {dots.map((d) => (
              <circle
                key={d.all[0]?.id}
                cx={x(d.x)}
                cy={y(d.y)}
                r={radius(d.size)}
                fill={
                  d.recent || !points.some((p) => p.recent)
                    ? 'var(--series-1)'
                    : 'var(--bg-surface)'
                }
                stroke={
                  d.recent || !points.some((p) => p.recent)
                    ? 'var(--bg-surface)'
                    : 'var(--series-1)'
                }
                strokeWidth={d.recent ? 2 : 1.5}
              />
            ))}
          </g>
          {active && (
            <circle
              cx={x(active.x)}
              cy={y(active.y)}
              r={radius(active.size) + 4}
              fill="none"
              stroke="var(--text-primary)"
              strokeWidth={2}
            />
          )}
        </svg>
        <input
          type="range"
          className="scrub"
          aria-label={`Inspect ${label}`}
          aria-description={open ? 'Press Enter to open' : undefined}
          aria-valuetext={say(active ?? dots[0])}
          min={0}
          max={Math.max(0, dots.length - 1)}
          value={Math.max(0, chosen)}
          onChange={(e) => set(Number(e.target.value))}
          onFocus={() => set((i) => Math.max(0, i))}
          onPointerMove={point}
          onPointerDown={point}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && open && id) open(id);
          }}
        />
      </div>
      <Readout
        open={
          open &&
          (id ? (
            <Action tone="ghost" onClick={() => open(id)}>
              Open
            </Action>
          ) : null)
        }
      >
        {active ? say(active, 28) : `${points.length} ${points.length === 1 ? 'entry' : 'entries'}`}
      </Readout>
    </Figure>
  );
}
