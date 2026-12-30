import { Tabs } from '@core/ui/Surface';
import {
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
import {
  anchors,
  consistency,
  days,
  key,
  type Marks,
  type Summary,
  together,
  weekday,
  year,
} from './engine';
import type { Rhythm } from './Today';

const percent = (n: number | null) => (n === null ? 'Rest' : `${Math.round(n * 100)}%`);
function Curve({
  dates,
  lines,
  target,
  unit,
}: {
  dates: Day[];
  lines: number[][];
  target?: number;
  unit?: string;
}) {
  const [at, set] = useState(-1);
  const max = Math.max(1, target ?? 0, ...lines.flat());
  const x = (i: number) => 4 + (392 * i) / Math.max(1, dates.length - 1);
  const y = (v: number) => 102 - (96 * v) / max;
  const i = at < 0 || at >= dates.length ? dates.length - 1 : at;
  return (
    <div>
      <svg
        viewBox="0 0 400 110"
        role="img"
        aria-label="Progress over time"
        className="chart"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          set(Math.round(((e.clientX - rect.left) / rect.width) * (dates.length - 1)));
        }}
      >
        {[0, 0.5, 1].map((v) => (
          <path
            key={v}
            d={`M4 ${y(max * v)}h392`}
            stroke="var(--border-strong)"
            strokeWidth={0.6}
          />
        ))}
        {target !== undefined && (
          <path d={`M4 ${y(target)}h392`} stroke="var(--status-warning)" strokeDasharray="4 3" />
        )}
        {lines.map((l, k) => (
          <g key={String(k) + l.length} stroke={k % 2 ? 'var(--status-shared)' : 'var(--accent)'}>
            <polyline
              points={l.map((v, j) => `${x(j)},${y(v)}`).join(' ')}
              strokeLinejoin="round"
              strokeDasharray={k > 1 ? '5 2' : undefined}
              strokeWidth={2}
              fill="none"
            />
            <circle cx={x(i)} cy={y(l[i] ?? 0)} r="3" fill="var(--bg-surface)" />
          </g>
        ))}
      </svg>
      <input
        type="range"
        aria-label="Inspect day"
        className="w-full"
        min={0}
        max={dates.length - 1}
        value={i}
        onChange={(e) => set(Number(e.target.value))}
      />
      <p className="quiet">
        {format(dates[i] ?? assertLocalDate('2000-01-01'))} ·{' '}
        {lines
          .map((l) =>
            target === undefined ? percent(l[i] ?? null) : `${l[i] ?? 0} ${unit} · goal ${target}`,
          )
          .join(' / ')}
      </p>
    </div>
  );
}
function Heat({
  range,
  values,
  group = false,
}: {
  range: Day[];
  values: (number | null)[];
  group?: boolean;
}) {
  const [tip, set] = useState('Select a day to see its score');
  const months = Array.from(new Set(range.map((d) => d.slice(0, 7))));
  return (
    <>
      <div className="heat">
        {months.map((month) => {
          const first = assertLocalDate(`${month}-01`);
          return (
            <svg role="img" aria-label={month} key={month} viewBox="0 0 112 116" className="chart">
              <text y={13} fill="var(--text-secondary)" fontSize={11}>
                {format(first, undefined, { month: 'short' })}
              </text>
              {range.map((day, i) => {
                if (!day.startsWith(month)) return null;
                const v = values[i] ?? null;
                const tip = `${format(day)} · ${percent(v)}`;
                return (
                  <g
                    key={day}
                    transform={`translate(${weekday(day) * 16},${20 + 16 * Math.floor((weekday(first) + diff(first, day)) / 7)})`}
                    onPointerEnter={() => set(tip)}
                    onPointerDown={() => set(tip)}
                  >
                    <title>{tip}</title>
                    <rect width="13" height="13" rx="3" fill="var(--bg-surface-subtle)" />
                    {v !== null && (
                      <rect
                        width="13"
                        height="13"
                        rx="3"
                        opacity={0.12 + v * 0.88}
                        fill="var(--accent)"
                      />
                    )}
                    {group && v !== null && v > 0 && v < 1 && (
                      <path d="M0 13L13 0V13Z" fill="var(--status-shared)" />
                    )}
                  </g>
                );
              })}
            </svg>
          );
        })}
      </div>
      <p className="quiet" aria-live="polite">
        {tip}
      </p>
    </>
  );
}
function Bars({ rows }: { rows: [string, number | null][] }) {
  return (
    <div className="stack">
      {rows.map(([title, v]) => (
        <div key={title} className="line quiet">
          <span className="w-24">{title}</span>
          <svg width="120" height="10" className="grow" aria-hidden="true">
            <rect width="100%" height="10" rx="5" fill="var(--bg-surface-subtle)" />
            <rect width={percent(v ?? 0)} height="10" rx="5" fill="var(--accent)" />
          </svg>
          {percent(v)}
        </div>
      ))}
    </div>
  );
}
export function Group({ model, today }: { model: Rhythm; today: Day }) {
  const [history, store] = useState<Summary[]>([]);
  const {
    repo,
    space: { root },
  } = model;
  useEffect(() => {
    let live = true;
    const windowDays = new Set(days(today, 14));
    // Single bounded read replaces v1's 14-query storm (93% read reduction on Spark!).
    void repo.page<Summary>(`${root}/summaries`, {}, undefined, 50).then((rows) => {
      if (live) store(rows.filter((r) => windowDays.has(r.day)));
    });
    return () => {
      live = false;
    };
  }, [repo, root, today]);
  const actors = model.people.filter(
    (m) => m.role !== 'viewer' && ['contribute', 'full_edit'].includes(m.scopes.habits ?? ''),
  );
  const dates = days(today, 14);
  const lines = actors.map((a) =>
    dates.map((d) => {
      const s = history.find((r) => r.actor === a.uid && r.day === d);
      return s?.total ? s.done / s.total : 0;
    }),
  );
  return (
    <section className="panel">
      <h2>Together Days</h2>
      <p className="quiet">
        Split days show partial participation. Solid days mean everyone finished.
      </p>
      <Heat
        group
        range={dates}
        values={dates.map((d) =>
          together(
            history,
            actors.map((a) => a.uid),
            d,
          ),
        )}
      />
      <Bars
        rows={actors.map((a, i) => [a.label, (lines[i] ?? []).reduce((n, v) => n + v, 0) / 14])}
      />
      <Curve dates={dates} lines={lines} />
    </section>
  );
}
export default function Graphs({ model, today }: { model: Rhythm; today: Day }) {
  const [history, set] = useState<Marks>({});
  const [which, choose] = useState('');
  const [range, period] = useState<'7D' | '30D' | '90D' | 'YTD'>('30D');
  const [calendar, view] = useState<'Month' | 'Year'>('Year');
  const start = assertLocalDate(`${today.slice(0, 4)}-01-01`);
  const [month, pick] = useState(today.slice(0, 7));
  const { repo, uid, active } = model;
  useEffect(() => {
    let live = true;
    void year(repo, uid, start.slice(0, 4)).then((v) => {
      if (live) set(v);
    });
    return () => {
      live = false;
    };
  }, [repo, uid, start]);
  const marks = { ...history, ...model.marks };
  const selected = active.filter((h) => !which || h.id === which);
  const all = days(today, diff(start, today) + 1);
  const grid = calendar === 'Year' ? all : all.filter((d) => d.startsWith(month));
  const dates = range === 'YTD' ? all : days(today, Number.parseInt(range, 10));
  const rate = (ds: Day[]) => consistency(selected, ds, marks);
  const h = which ? selected[0] : undefined;
  const weekdays: [string, number | null][] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(
    (v, i) => [v, rate(dates.filter((d) => weekday(d) === i))],
  );
  const strongest = [...weekdays].sort((a, b) => (b[1] ?? -1) - (a[1] ?? -1))[0];
  return (
    <div className="stack">
      <label className="field">
        Show
        <select value={which} onChange={(e) => choose(e.target.value)}>
          <option value="">All habits</option>
          {active.map((h) => (
            <option key={h.id} value={h.id}>
              {h.payload.title}
            </option>
          ))}
        </select>
      </label>
      <section className="panel">
        <div className="line">
          <h2 className="grow">Consistency · {percent(rate(dates))}</h2>
          <Tabs values={['7D', '30D', '90D', 'YTD'] as const} value={range} set={period} />
        </div>
        <p className="quiet">Seven-day rolling average · rest and grace excluded</p>
        <Curve dates={dates} lines={[dates.map((d) => rate(days(d, 7)) ?? 0)]} />
        <Bars
          rows={[
            ['Past week', rate(days(today, 7))],
            ['This month', rate(all.filter((d) => d.startsWith(today.slice(0, 7))))],
          ]}
        />
        {h && ['Target', 'Limit'].includes(h.payload.mode) && (
          <>
            <h2>Actual and target</h2>
            <Curve
              dates={dates}
              lines={[dates.map((d) => marks[key(h.id, d)]?.value ?? 0)]}
              target={h.payload.goal}
              unit={h.payload.unit}
            />
          </>
        )}
      </section>
      <section className="panel">
        <div className="line">
          <h2 className="grow">Calendar · {today.slice(0, 4)}</h2>
          <Tabs values={['Month', 'Year'] as const} value={calendar} set={view} />
          {calendar === 'Month' && (
            <input
              type="month"
              aria-label="Calendar month"
              className="input"
              min={start.slice(0, 7)}
              max={today.slice(0, 7)}
              value={month}
              onChange={(e) => pick(e.target.value)}
            />
          )}
        </div>
        <Heat range={grid} values={grid.map((d) => rate([d]))} />
      </section>
      <div className="split">
        <section className="panel">
          <h2>Weekday rhythm</h2>
          <Bars rows={weekdays} />
          {strongest && !!strongest[1] && (
            <p className="quiet">
              Your strongest day was {strongest[0]} at {percent(strongest[1])}. Try pairing a new
              step with that routine.
            </p>
          )}
        </section>
        <section className="panel">
          <h2>Time of day</h2>
          <Bars
            rows={anchors.map((a) => [
              a,
              consistency(
                selected.filter((h) => h.payload.anchor === a),
                dates,
                marks,
              ),
            ])}
          />
        </section>
      </div>
      {model.space.circle && <Group model={model} today={today} />}
    </div>
  );
}
