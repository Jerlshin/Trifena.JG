import { type PointerEvent, useState } from 'react';
import { Figure, type KeyEntry, lower, Rows, type Told, useWidth } from './Figure';
import { clamp, type Format } from './geometry';
import { Tabs } from './Surface';
import { useMedia } from './useMedia';

/** One area of life, or anything else worth an axis of its own. */
export interface Spoke {
  id: string;
  label: string;
  now: number | null;
  usual?: number | null;
  intent?: number | null;
}
/**
 * Several areas against the person's own usual shape. Never for ranking: the order of the axes
 * shapes the outline, so keep it fixed. Phones begin with the list, and both are one tap apart.
 */
export function Radar({
  label,
  finding,
  need,
  table = true,
  spokes,
  max,
  format,
  names = { now: 'Now', usual: 'Usual', intent: 'Intention' },
}: Told & {
  /** Three to eight are drawn. More, or fewer, are shown as the list alone. */
  spokes: Spoke[];
  /** The value at the rim, the same for every axis. */
  max?: number;
  format: Format;
  names?: { now: string; usual: string; intent: string };
}) {
  const phone = useMedia('(max-width: 767px)');
  const { ref, width } = useWidth();
  const [form, choose] = useState<'Shape' | 'List'>();
  const [chosen, set] = useState(-1);
  const can = spokes.length > 2 && spokes.length < 9;
  const shown = can ? (form ?? (phone ? 'List' : 'Shape')) : 'List';
  const has = (key: 'usual' | 'intent') => spokes.some((s) => typeof s[key] === 'number');
  const rim =
    max ?? Math.max(1, ...spokes.flatMap((s) => [s.now ?? 0, s.usual ?? 0, s.intent ?? 0]));
  const say = (v: number | null | undefined) => (typeof v === 'number' ? format(v) : 'no entry');
  const read = (s: Spoke | undefined) =>
    s
      ? [
          `${s.label}: ${lower(names.now)} ${say(s.now)}`,
          has('usual') && `${lower(names.usual)} ${say(s.usual)}`,
          has('intent') && `${lower(names.intent)} ${say(s.intent)}`,
        ]
          .filter(Boolean)
          .join(', ')
      : '';
  const legend: KeyEntry[] = [
    { label: names.now, look: 'band' },
    ...(has('usual') ? [{ label: names.usual, look: 'dash' as const }] : []),
    ...(has('intent') ? [{ label: names.intent, look: 'mark' as const }] : []),
  ];

  const radius = Math.min(108, width * 0.29);
  const height = 2 * radius + 92;
  const cx = width / 2;
  const cy = height / 2;
  const turn = (i: number) => (i / spokes.length) * 2 * Math.PI - Math.PI / 2;
  const spot = (i: number, v: number) => {
    const r = clamp(v / rim, 0, 1) * radius;
    return [cx + Math.cos(turn(i)) * r, cy + Math.sin(turn(i)) * r] as const;
  };
  const join = (points: (readonly [number, number])[]) =>
    points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
  /** Closed when every axis has a value. Otherwise only neighbours are joined, so a gap shows. */
  const outline = (key: 'now' | 'usual') => {
    if (spokes.every((s) => typeof s[key] === 'number'))
      return `M${join(spokes.map((s, i) => spot(i, s[key] ?? 0)))}Z`;
    return spokes
      .map((s, i) => {
        const j = (i + 1) % spokes.length;
        const next = spokes[j]?.[key];
        return typeof s[key] === 'number' && typeof next === 'number'
          ? `M${join([spot(i, s[key]), spot(j, next)])}`
          : '';
      })
      .join('');
  };
  const closed = spokes.every((s) => s.now !== null);
  const point = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const angle = Math.atan2(e.clientY - box.top - cy, e.clientX - box.left - cx) + Math.PI / 2;
    const i = Math.round((angle / (2 * Math.PI)) * spokes.length);
    set((i + spokes.length) % spokes.length);
  };
  const active = spokes[chosen];
  const nothing = !spokes.some((s) => s.now !== null);
  const share = (v: number) => `${clamp(v / rim, 0, 1) * 100}%`;
  return (
    <Figure
      form="radar"
      label={label}
      finding={finding}
      need={need ?? (nothing ? 'Nothing to compare yet.' : undefined)}
      height={height}
      legend={legend}
      after={
        table && (
          <Rows
            label={label}
            head={[
              'Area',
              names.now,
              ...(has('usual') ? [names.usual] : []),
              ...(has('intent') ? [names.intent] : []),
            ]}
            rows={() =>
              spokes.map((s) => [
                s.label,
                say(s.now),
                ...(has('usual') ? [say(s.usual)] : []),
                ...(has('intent') ? [say(s.intent)] : []),
              ])
            }
          />
        )
      }
    >
      {can && <Tabs values={['Shape', 'List'] as const} value={shown} set={choose} />}
      <div ref={ref}>
        {shown === 'List' ? (
          <ul className="bars radar-list">
            {spokes.map((s) => (
              <li key={s.id}>
                <span className="line">
                  <span className="grow" dir="auto">
                    {s.label}
                  </span>
                  <strong>{s.now === null ? '–' : format(s.now)}</strong>
                </span>
                <span className="track">
                  {s.now !== null && <i style={{ width: share(s.now) }} />}
                  {typeof s.usual === 'number' && <b style={{ left: share(s.usual) }} />}
                  {typeof s.intent === 'number' && <u style={{ left: share(s.intent) }} />}
                </span>
                {(has('usual') || has('intent')) && (
                  <span className="quiet">
                    {[
                      typeof s.usual === 'number' && `${names.usual} ${format(s.usual)}`,
                      typeof s.intent === 'number' && `${names.intent} ${format(s.intent)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="plot radar" style={{ height }} onPointerLeave={() => set(-1)}>
            <svg width={width} height={height} aria-hidden="true">
              {[1 / 3, 2 / 3, 1].map((ring) => (
                <path
                  key={ring}
                  d={`M${join(spokes.map((_, i) => spot(i, rim * ring)))}Z`}
                  fill="none"
                  stroke="var(--border-subtle)"
                />
              ))}
              {spokes.map((s, i) => (
                <path
                  key={s.id}
                  d={`M${cx} ${cy}L${join([spot(i, rim)])}`}
                  stroke={i === chosen ? 'var(--border-strong)' : 'var(--border-subtle)'}
                />
              ))}
              <g className="drawn">
                {closed && <path d={outline('now')} fill="var(--water)" opacity={0.18} />}
                <path
                  d={outline('now')}
                  fill="none"
                  stroke="var(--water)"
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
                <path
                  d={outline('usual')}
                  fill="none"
                  stroke="var(--text-secondary)"
                  strokeWidth={1.5}
                  strokeDasharray="5 4"
                />
                {spokes.map((s, i) => {
                  if (s.now === null) return null;
                  const [x, y] = spot(i, s.now);
                  return (
                    <circle
                      key={s.id}
                      cx={x}
                      cy={y}
                      r={i === chosen ? 5 : 3.5}
                      fill="var(--water)"
                      stroke="var(--bg-surface)"
                      strokeWidth={2}
                    />
                  );
                })}
                {spokes.map((s, i) => {
                  if (typeof s.intent !== 'number') return null;
                  const [x, y] = spot(i, s.intent);
                  return (
                    <path
                      key={s.id}
                      d={`M${x} ${y - 5}L${x + 5} ${y}L${x} ${y + 5}L${x - 5} ${y}Z`}
                      fill="var(--text-secondary)"
                      stroke="var(--bg-surface)"
                      strokeWidth={1.5}
                    />
                  );
                })}
              </g>
            </svg>
            {spokes.map((s, i) => {
              const cos = Math.cos(turn(i));
              const sin = Math.sin(turn(i));
              const side = Math.abs(cos) > 0.2;
              return (
                <span
                  key={s.id}
                  className="radar-name"
                  aria-hidden="true"
                  dir="auto"
                  style={{
                    left: cx + cos * (radius + 12),
                    top: cy + sin * (radius + 12),
                    maxWidth: side ? cx - Math.abs(cos) * (radius + 12) : width * 0.6,
                    transform: `translate(${(cos - 1) * 50}%, ${(sin - 1) * 50}%)`,
                  }}
                >
                  {s.label}
                </span>
              );
            })}
            <input
              type="range"
              className="scrub"
              aria-label={`Inspect ${label}`}
              aria-valuetext={read(active ?? spokes[0])}
              min={0}
              max={spokes.length - 1}
              value={Math.max(0, chosen)}
              onChange={(e) => set(Number(e.target.value))}
              onFocus={() => set((i) => Math.max(0, i))}
              onBlur={() => set(-1)}
              onPointerMove={point}
              onPointerDown={point}
            />
            {active && (
              <div className="tip surface-float radar-tip">
                <span className="quiet" dir="auto">
                  {active.label}
                </span>
                <strong>{say(active.now)}</strong>
                {has('usual') && (
                  <span className="quiet">
                    {names.usual} {say(active.usual)}
                  </span>
                )}
                {has('intent') && (
                  <span className="quiet">
                    {names.intent} {say(active.intent)}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Figure>
  );
}
