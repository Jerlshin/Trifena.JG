import { Tip } from '@core/guide/Tip';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
  listDaysLocalDate as listDays,
  shiftMonth,
} from '@shared/dates/localDate';
import { median } from '@shared/stats';
import { useMemo, useState } from 'react';
import { Bars, Columns, Trend } from '../../design-system/Charts';
import { Ledger } from '../../design-system/Ledger';
import { Tabs } from '../../design-system/Surface';
import { readingOf } from './Day';
import {
  apart,
  averages,
  byKind,
  cycles,
  type Days,
  hasNamed,
  least,
  type Noted,
  sides,
  usualOf,
} from './engine';
import { type Dates, Nights, short } from './Nights';
import { measures as catalog, type Measure, type Prefs } from './prefs';
import { useBody, type usePrefs } from './useBody';
import { averageFinding, distance, kilos, length, plain, pressed, title } from './words';

export const ranges = ['14 days', '30 days', 'A year'] as const;
export type Range = (typeof ranges)[number];
const lengths: Record<Range, number> = { '14 days': 14, '30 days': 30, 'A year': 365 };
const dated = (day: Day) => format(day, undefined, { day: 'numeric', month: 'short' });
const known = <T,>(v: T | null): v is T => v !== null;
type View = Dates & { year: boolean };

/** A year in months: the days of each and its name. */
const monthsOf = (range: Day[]) => {
  const groups: Day[][] = [];
  for (let m = range[0]?.slice(0, 7) ?? ''; m <= (range.at(-1) ?? ''); m = shiftMonth(m, 1))
    groups.push(range.filter((d) => d.startsWith(m)));
  return groups.filter((g) => g.length);
};
const monthName = ([first]: Day[]) =>
  first ? format(first, undefined, { month: 'short', year: '2-digit' }) : '';

function SleepYear({ days, range }: View) {
  const months = monthsOf(range);
  const values = months.map((m) => median(m.map((d) => days.get(d)?.slept ?? null).filter(known)));
  const seen = values.filter(known);
  return (
    <Trend
      label="Length of sleep by month"
      finding={
        seen.length
          ? `A middle night lasted between ${length(Math.min(...seen))} and ${length(Math.max(...seen))}, month by month.`
          : ''
      }
      need={seen.length < 2 ? 'A line needs nights from two months.' : undefined}
      by="Month"
      from="data"
      labels={months.map(monthName)}
      series={[{ id: 'sleep', label: 'Middle night', values, slot: 'water' }]}
      format={length}
      axis={(v) => `${Math.round(v / 6) / 10} h`}
    />
  );
}
export function MoveChart({ days, range, year }: View) {
  // Three hundred days would be hairs, so a year is drawn by month.
  const groups = year ? monthsOf(range) : range.map((d) => [d]);
  const kinds = byKind(days, groups);
  const total = kinds.reduce((n, k) => n + k.mins.reduce((a, b) => a + b, 0), 0);
  const active = range.filter((d) => days.get(d)?.moved).length;
  const walked = range.flatMap((day) =>
    (days.get(day)?.moves ?? []).map((move) => ({ day, move })),
  );
  return (
    <div className="stack">
      <Columns
        stacked
        label="Movement by kind"
        finding={total ? `${length(total)} of movement on ${active} of ${range.length} days.` : ''}
        need={total ? undefined : 'Movement with minutes is drawn here.'}
        by={year ? 'Month' : 'Day'}
        labels={groups.map((g) => (year ? monthName(g) : g[0] ? short(g[0]) : ''))}
        series={kinds.map((k, i) => ({
          id: k.kind,
          label: title(k.kind),
          values: k.mins,
          slot: ([2, 1, 4, 3] as const)[i] ?? 3,
        }))}
        format={length}
        axis={(v) => String(v)}
      />
      {walked.some((w) => w.move.metres) && (
        <details className="disclosure">
          <summary>Every movement with its distance</summary>
          <Ledger
            caption="Movement with distance"
            rows={walked.toReversed()}
            rowKey={({ day, move }) => `${day} ${move.id}`}
            columns={[
              { label: 'Kind', role: 'lead', cell: ({ move }) => title(move.kind || 'Movement') },
              { label: 'Day', cell: ({ day }) => dated(day) },
              {
                label: 'Distance',
                cell: ({ move }) => (move.metres ? distance(move.metres) : 'not noted'),
              },
              {
                label: 'Time',
                role: 'figure',
                cell: ({ move }) => (move.mins ? length(move.mins) : 'not noted'),
              },
            ]}
          />
        </details>
      )}
    </div>
  );
}
function MeasureChart({ measure, days, range, today }: View & { measure: Measure }) {
  const { label, unit, places } = catalog[measure];
  const get = readingOf(measure);
  const say = (v: number) => (measure === 'weight' ? kilos(v) : `${plain(v, places)} ${unit}`);
  const single = range.map((d) => {
    const noted = days.get(d);
    return noted ? get(noted) : null;
  });
  const seen = single.filter(known);
  const labels = range.map(dated);
  const tick = (v: number) => plain(v, places);
  const need = seen.length ? undefined : `${label} is drawn here once there is a number.`;
  if (measure === 'pressure') {
    const low = range.map((d) => days.get(d)?.m.dia ?? null);
    const last = range.findLast((d) => pressed(days.get(d)?.m ?? {}));
    return (
      <Trend
        label={label}
        finding={
          last ? `Last noted on ${dated(last)}: ${pressed(days.get(last)?.m ?? {})} ${unit}.` : ''
        }
        need={need}
        from="data"
        labels={labels}
        series={[
          { id: 'sys', label: 'Upper', values: single, slot: 'water' },
          { id: 'dia', label: 'Lower', values: low, slot: 2, woven: true },
        ]}
        format={say}
        axis={tick}
      />
    );
  }
  const line = averages(days, range, get);
  const usual = usualOf(days, today, get);
  // An average of a week is no more exact than a tenth of a kilogram.
  const said = measure === 'weight' ? (v: number) => `${plain(Math.round(v / 10), 1)} kg` : say;
  return (
    <Trend
      label={label}
      finding={averageFinding(label, line.at(-1) ?? null, monthAgo(days, today, get), said)}
      need={need}
      from="data"
      labels={labels}
      series={[
        { id: measure, label: 'Seven-day average', values: line, slot: 'water', dots: single },
      ]}
      {...(usual ? { band: { low: usual.low, high: usual.high }, bandLabel: 'Your usual' } : {})}
      format={say}
      axis={tick}
    />
  );
}
const monthAgo = (days: Days, today: Day, get: (d: Noted) => number | null) =>
  averages(days, [add(today, -28)], get)[0] ?? null;

const results = {
  Sleep: { get: (d: Noted) => d.slept, after: 1, words: 'the night after' },
  Movement: { get: (d: Noted) => d.moved || null, after: 0, words: 'on days with movement' },
  Water: { get: (d: Noted) => d.ml, after: 0, words: 'the same day' },
} as const;
type Result = keyof typeof results;
/** Two middle values side by side. It says how many days stand behind them, and never why. */
function Compare({ days, range, prefs, allowed }: View & { prefs: Prefs; allowed: Result[] }) {
  const names = useMemo(() => {
    const used = new Map<string, number>();
    for (const d of range) {
      const noted = days.get(d);
      for (const n of [...(noted?.factors ?? []), ...Object.keys(noted?.sym ?? {})])
        used.set(n, (used.get(n) ?? 0) + 1);
    }
    return [...used].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  }, [days, range]);
  const [name, choose] = useState('');
  const [wish, look] = useState<Result>('Sleep');
  const factor = names.includes(name) ? name : (names[0] ?? '');
  const result = allowed.includes(wish) ? wish : (allowed[0] ?? 'Movement');
  const { get, after, words } = results[result];
  const say = (v: number) =>
    result === 'Water' ? `${Math.round(v).toLocaleString()} ml` : length(v);
  const given = [days, range, hasNamed(factor), get, after] as const;
  const found = factor ? sides(...given) : null;
  const counted = factor ? apart(...given) : { with: [], without: [] };
  const count = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
  return (
    <section className="chapter" aria-labelledby="with-without">
      <Tip about="body.compare" name="with and without">
        <h2 id="with-without">With and without</h2>
      </Tip>
      {!factor ? (
        <p className="quiet">
          Tick a factor such as {title(prefs.factors[0] ?? 'outdoors').toLowerCase()} on some days.
          Those days can then stand beside the others.
        </p>
      ) : (
        <>
          <div className="controls">
            <label className="field">
              Factor or symptom
              <select value={factor} onChange={(e) => choose(e.target.value)}>
                {names.map((n) => (
                  <option key={n} value={n}>
                    {title(n)}
                  </option>
                ))}
              </select>
            </label>
            {allowed.length > 1 && (
              <label className="field">
                Beside it
                <select value={result} onChange={(e) => look(e.target.value as Result)}>
                  {allowed.map((r) => (
                    <option key={r} value={r}>
                      {r}, {results[r].words}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {found ? (
            <>
              <p>
                {result}, {words}: {count(found.with.n)} with, {found.without.n} without. Not a
                cause.
              </p>
              <Bars
                rows={[
                  {
                    id: 'with',
                    label: `With ${title(factor).toLowerCase()}`,
                    value: found.with.mid,
                    note: `Middle of ${count(found.with.n)}`,
                  },
                  {
                    id: 'without',
                    label: 'Without',
                    value: found.without.mid,
                    note: `Middle of ${count(found.without.n)}`,
                  },
                ]}
                format={say}
              />
            </>
          ) : (
            <p className="quiet">
              At least {least} days on each side are needed. So far {counted.with.length} with and{' '}
              {counted.without.length} without.
            </p>
          )}
        </>
      )}
    </section>
  );
}
function PastCycles({ days, year, since }: View & { since: Day }) {
  const all = year ? cycles(days, since) : [];
  const past = all.filter((c) => c.length !== null);
  const sizes = past.map((c) => c.length ?? 0);
  return (
    <section className="chapter" aria-labelledby="past-cycles">
      <Tip about="body.cycle" name="past cycles">
        <h2 id="past-cycles">Past cycles</h2>
      </Tip>
      {past.length ? (
        <>
          <p>
            {past.length === 1
              ? `One cycle lasted ${sizes[0]} days.`
              : `${past.length} cycles lasted ${Math.min(...sizes)} to ${Math.max(...sizes)} days.`}{' '}
            This is what was noted. Nothing is predicted.
          </p>
          <Ledger
            caption="Past cycles"
            rows={all.toReversed()}
            rowKey={(c) => c.start}
            columns={[
              { label: 'Began', role: 'lead', cell: (c) => dated(c.start) },
              { label: 'Noted', cell: (c) => `${c.days} ${c.days === 1 ? 'day' : 'days'} noted` },
              {
                label: 'Length',
                role: 'figure',
                cell: (c) => (c.length === null ? 'Still open' : `${c.length} days`),
              },
            ]}
          />
        </>
      ) : (
        <p className="quiet">
          {year
            ? 'A length appears once two beginnings are noted.'
            : 'Choose “A year” above to see the length of past cycles.'}
        </p>
      )}
    </section>
  );
}

/** What the days say together. Everything is counted from days with a record. */
export function LookBack({
  today,
  settings,
  range: chosen,
  choose,
}: {
  today: Day;
  settings: ReturnType<typeof usePrefs>;
  range: Range;
  choose: (range: Range) => void;
}) {
  const { prefs, feature } = settings;
  const size = lengths[chosen];
  const { days, full, since } = useBody(today, { span: Math.max(size, 35) - 1 });
  const range = useMemo(() => listDays(add(today, 1 - size), today), [today, size]);
  const view = { days, range, today, year: size > 31 };
  const allowed: Result[] = [
    ...(feature('sleep') ? (['Sleep'] as const) : []),
    'Movement',
    ...(feature('hydration') ? (['Water'] as const) : []),
  ];
  return (
    <div className="stack">
      <Tabs values={ranges} value={chosen} set={choose} />
      {!full && (
        <p className="quiet" role="status">
          Some months are still on their way.
        </p>
      )}
      {feature('sleep') && (view.year ? <SleepYear {...view} /> : <Nights {...view} />)}
      <div className="look-more">
        <MoveChart {...view} />
        {feature('measures') &&
          prefs.measures.map((m) => <MeasureChart key={m} measure={m} {...view} />)}
      </div>
      {feature('care') && <Compare {...view} prefs={prefs} allowed={allowed} />}
      {feature('cycle') && <PastCycles {...view} since={since} />}
    </div>
  );
}
