import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { useState } from 'react';
import { Bars, Columns, Trend } from '../../design-system/Charts';
import { Heat } from '../../design-system/Heat';
import { Problem, Skeleton } from '../../design-system/Primitives';
import { Tabs } from '../../design-system/Surface';
import {
  anchorOf,
  anchors,
  consistency,
  counting,
  days,
  type Entry,
  enough,
  type Frame,
  tally,
  weekday,
} from './engine';
import { daysOfYear, monthsOf, percent, shortDay, weekdayNames } from './figures';
import { type Model, useMonths } from './useHabits';

const spans = { '7 days': 7, '30 days': 30, '90 days': 90, Year: 365 } as const;
type Span = keyof typeof spans;

/** All habits together, over weeks or a year. One habit has a page of its own. */
export default function Graphs({ model, open }: { model: Model; open: (h: Entry) => void }) {
  const { today } = model;
  const [span, reach] = useState<Span>('30 days');
  const habits = counting(model.items);
  const first = [today, ...habits.map((h) => h.payload.start)].sort()[0] ?? today;
  const thisYear = Number(today.slice(0, 4));
  const [year, choose] = useState(thisYear);
  const calendar = daysOfYear(year, first, today);
  const range = days(today, spans[span]).filter((d) => d >= first);
  // Seven days before the first one, for the average that is drawn on it.
  const early = days(range[0] ?? today, 7)[0] ?? today;
  const months = [
    ...new Set([
      ...monthsOf(early, today),
      ...monthsOf(calendar[0] ?? today, calendar.at(-1) ?? today),
    ]),
  ];
  const { marks, ready, failed, retry } = useMonths(model, months);
  if (failed)
    return (
      <Problem retry={retry}>
        The earlier months could not be read. What you noted today is safe.
      </Problem>
    );
  if (!ready) return <Skeleton label="Opening your history…" />;
  const since = (d: Day) => `${d.slice(0, 7)}-01` as Day;
  const frame: Frame = { ...model.frame, since: since(early) };
  const rate = (rows: Entry[], on: Day[]) => consistency(rows, on, marks, frame);
  const now = rate(habits, range);
  const weekdays = weekdayNames.map((_, i) =>
    rate(
      habits,
      range.filter((d) => weekday(d) === i),
    ),
  );
  const best = Math.max(...weekdays.map((v) => v ?? 0));
  const strongest = weekdayNames.filter((_, i) => weekdays[i] === best);
  const each = habits
    .map((h) => ({ h, v: rate([h], range) }))
    .filter((x): x is { h: Entry; v: number } => x.v !== null)
    .sort((a, b) => b.v - a.v);
  const parts = anchors
    .map((anchor) => ({
      anchor,
      v: rate(
        habits.filter((h) => anchorOf(h) === anchor),
        range,
      ),
    }))
    .filter((x): x is { anchor: (typeof anchors)[number]; v: number } => x.v !== null);
  const yearFrame = { ...model.frame, since: since(calendar[0] ?? today) };
  const cells = calendar.map((d) => tally(habits, d, marks, yearFrame));
  const whole = cells.filter((c) => c.total > 0 && c.kept === c.total).length;
  const years = Array.from(
    { length: Math.max(1, thisYear - Number(first.slice(0, 4)) + 1) },
    (_, i) => thisYear - i,
  );
  return (
    <div className="rhythm-report">
      <div className="habit-wide">
        <Tabs values={Object.keys(spans) as Span[]} value={span} set={reach} />
      </div>
      <section className="chapter" aria-label="Consistency">
        <h2>Consistency</h2>
        <Trend
          label="Share kept, averaged over seven days"
          finding={
            now === null
              ? undefined
              : `Kept ${percent(now)} of what was planned. Rests and breaks are left out.`
          }
          need={range.length < 3 ? 'A line shows after three days.' : undefined}
          labels={range.map(shortDay)}
          series={[
            {
              id: 'share',
              label: 'Kept in seven days',
              slot: 'water',
              values: range.map((d) => {
                const v = rate(habits, days(d, 7));
                return v === null ? null : v * 100;
              }),
            },
          ]}
          format={(v) => `${Math.round(v)}%`}
        />
      </section>
      <section className="chapter" aria-label="Weekday rhythm">
        <h2>Weekday rhythm</h2>
        <Columns
          label="Share kept on each weekday"
          by="Weekday"
          finding={
            !best
              ? 'No weekday stands out yet.'
              : strongest.length > 2
                ? `Much the same all week, at best ${percent(best)}.`
                : `${strongest.join(' and ')} went best, at ${percent(best)}.`
          }
          need={
            days(today, enough).filter((d) => d >= first).length < enough
              ? 'A pattern appears after four weeks.'
              : span === '7 days'
                ? 'Seven days are too few for a pattern. Choose a longer time above.'
                : undefined
          }
          labels={weekdayNames.map((n) => n.slice(0, 3))}
          series={[
            {
              id: 'share',
              label: 'Kept',
              slot: 1,
              values: weekdays.map((v) => (v === null ? null : Math.round(v * 100))),
            },
          ]}
          format={(v) => `${Math.round(v)}%`}
        />
      </section>
      {each.length > 0 && (
        <section className="chapter habit-each" aria-label="Each habit">
          <h2>Each habit</h2>
          <Bars
            rows={each.map(({ h, v }) => ({
              id: h.id,
              label: h.payload.title,
              value: v,
              open: () => open(h),
            }))}
            format={percent}
          />
        </section>
      )}
      {parts.length > 1 && model.on('anchors') && (
        <section className="chapter" aria-label="Time of day">
          <h2>Time of day</h2>
          <Bars
            rows={parts.map(({ anchor, v }) => ({ id: anchor, label: anchor, value: v }))}
            format={percent}
          />
        </section>
      )}
      <section className="chapter" aria-label="Day by day">
        <div className="line">
          <h2 className="grow">{year}</h2>
          {years.length > 1 && (
            <label className="field habit-year">
              <span className="sr-only">Year</span>
              <select value={year} onChange={(e) => choose(Number(e.target.value))}>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <Heat
          label={`All habits in ${year}`}
          finding={`${whole} ${whole === 1 ? 'day' : 'days'} with everything kept.`}
          layout="weeks"
          range={calendar}
          values={cells.map((c) => c.ratio)}
          say={(d, v) => {
            const c = cells[calendar.indexOf(d)];
            return v === null || !c ? 'Nothing planned' : `${c.kept} of ${c.total} kept`;
          }}
        />
        <p className="sr-only">{format(today)} is the last day shown.</p>
      </section>
    </div>
  );
}
