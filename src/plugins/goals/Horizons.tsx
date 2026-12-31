import type { LocalDateString as Day } from '@shared/dates/localDate';
import { type Span, Spans } from '../../design-system/Spans';
import { useMedia } from '../../design-system/useMedia';
import {
  type Goal,
  grouped,
  isCounted,
  isKept,
  percent,
  reachedOn,
  stampedOn,
  standing,
} from './engine';
import { stateWords } from './Goal';
import { Hill, shareOf } from './Hill';
import { short } from './Path';
import { isNow, isPast, type Row } from './reading';
import type { Lookup, Model } from './useGoals';

/** How far it is, or that nobody knows yet. */
export function farWords(model: Model, row: Row, lookup: Lookup) {
  const { payload: goal } = row;
  const reading = lookup(row);
  if (goal.state === 'Reached' && !goal.finish) return '';
  if (!isCounted(goal) && !goal.milestones.length) return '';
  if (goal.metric && !goal.progress.asOf && reading?.how !== 'live') return 'No number yet';
  if (isPast(model.c, goal, model.today) && reading?.how !== 'live') return '';
  const on = stampedOn(goal, model.zone);
  const old = goal.metric && goal.state === 'Active' && reading && !isNow(reading) && on;
  const far = standing(goal, reading?.value ?? goal.progress.value);
  return old && on < model.today ? `${far} on ${short(on)}` : far;
}
const spanOf = (goal: Goal, today: Day): Pick<Span<Day>, 'from' | 'to'> => {
  if (goal.state === 'Reached') return { from: goal.start, to: reachedOn(goal) ?? goal.due };
  // A goal past its date is still on its way, so its line goes on to today.
  return { from: goal.start, to: goal.due && goal.due < today ? today : goal.due };
};

/** All goals on one line of time, nearest first. */
export function Line({
  model,
  rows,
  lookup,
  open,
  table = true,
  sorted,
}: {
  model: Model;
  rows: readonly Row[];
  lookup: Lookup;
  open: (id: string) => void;
  table?: boolean;
  /** Under the names of their horizons. */
  sorted: boolean;
}) {
  const { today, parts } = model;
  const groups = grouped(rows);
  const [first] = groups
    .flatMap((g) => g.rows)
    .filter((r) => r.payload.state === 'Active' && r.payload.due && r.payload.due >= today)
    .sort((a, b) => (a.payload.due ?? '').localeCompare(b.payload.due ?? ''));
  const active = rows.filter((r) => r.payload.state === 'Active').length;
  return (
    <Spans
      axis="dates"
      label="Goals over time"
      finding={
        first?.payload.due
          ? `${active} active. The nearest is ${first.payload.title}, by ${short(first.payload.due, true)}.`
          : `${active} active, and none of them has a date ahead.`
      }
      today={today}
      table={table}
      kinds={
        rows.some((r) => r.payload.state === 'Resting')
          ? { solid: 'Active', outline: 'Resting' }
          : {}
      }
      rows={groups.flatMap(({ horizon, rows: own }) =>
        own.map((row): Span<Day> => {
          const { payload: goal } = row;
          return {
            id: row.id,
            label: goal.title,
            ...spanOf(goal, today),
            kind: goal.state === 'Resting' ? 'outline' : 'solid',
            ...(sorted && groups.length > 1 ? { group: horizon ?? 'Not sorted' } : {}),
            words: [
              farWords(model, row, lookup),
              goal.due ? `${short(goal.start, true)} to ${short(goal.due, true)}` : 'no date',
            ]
              .filter(Boolean)
              .join(', '),
            marks: parts.milestones
              ? goal.milestones.flatMap((m, i) => {
                  const at = m.done ? m.doneOn : m.due;
                  return at ? [{ id: m.id ?? String(i), at, label: m.title }] : [];
                })
              : [],
            open: () => open(row.id),
          };
        }),
      )}
    />
  );
}

/** One line for each goal, for lists and for a narrow screen. */
export function List({
  model,
  rows,
  lookup,
  open,
}: {
  model: Model;
  rows: readonly Row[];
  lookup: Lookup;
  open: (id: string) => void;
}) {
  return (
    <ul className="entries">
      {rows.map((row) => {
        const { payload: goal } = row;
        const reading = lookup(row);
        const known =
          goal.state !== 'Reached' &&
          !isKept(goal) &&
          (goal.progress.asOf || (reading && isNow(reading))) &&
          (isCounted(goal) || goal.milestones.length > 0);
        return (
          <li key={row.id} className="entry">
            <button type="button" className="entry-name" data-row onClick={() => open(row.id)}>
              <strong dir="auto">{goal.title}</strong>
              <small>
                {[stateWords(goal, model.today, false), farWords(model, row, lookup)]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </button>
            {known && (
              <span className="entry-value goal-far">
                <Hill
                  as="mini"
                  goal={goal}
                  share={shareOf(goal, reading?.value ?? goal.progress.value, model.today)}
                />
                {percent(goal, reading?.value ?? goal.progress.value)}%
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Everything at once: a line of time where there is room for it, and a list by date in the hand. */
export function Overview({
  model,
  rows,
  lookup,
  open,
}: {
  model: Model;
  rows: readonly Row[];
  lookup: Lookup;
  open: (id: string) => void;
}) {
  const wide = useMedia('(min-width: 768px)');
  const { horizons } = model.parts;
  if (wide && horizons)
    return <Line model={model} rows={rows} lookup={lookup} open={open} sorted />;
  const groups = grouped(rows);
  if (!horizons || groups.length < 2)
    return <List model={model} rows={[...rows].sort(byDate)} lookup={lookup} open={open} />;
  return (
    <>
      {groups.map((g) => (
        <section key={g.horizon ?? 'none'} className="record-block">
          <h3 className="eyebrow">{g.horizon ?? 'Not sorted'}</h3>
          <List model={model} rows={g.rows} lookup={lookup} open={open} />
        </section>
      ))}
    </>
  );
}
export const byDate = (a: Row, b: Row) =>
  (a.payload.due ?? '9999').localeCompare(b.payload.due ?? '9999') ||
  a.payload.title.localeCompare(b.payload.title) ||
  a.id.localeCompare(b.id);
