import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate,
  isValidLocalDate,
  getWeekStartLocalDate as weekOf,
} from '@shared/dates/localDate';
import { Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Bars, Columns } from '../../design-system/Charts';
import { Dated } from '../../design-system/Dated';
import { Action } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import type { Address } from './address';
import { details } from './Entry';
import {
  type Finish,
  groups,
  isOpen,
  logbook,
  longDone,
  perDay,
  type Row,
  span,
  timeSpent,
  unlogged,
} from './engine';
import { dayName } from './parse';
import { count, type Model, most } from './useTasks';

const page = 30;
function told(totals: number[], days: Day[], today: Day, weekly: boolean) {
  const all = totals.reduce((n, v) => n + v, 0);
  const span = weekly ? 'the last 52 weeks' : 'the last 30 days';
  if (!all) return `Nothing was finished in ${span}.`;
  const best = totals.indexOf(Math.max(...totals));
  const day = days[best];
  const when = !day
    ? ''
    : weekly
      ? ` Most were in the week from ${formatLocalDate(day)}, with ${totals[best]}.`
      : ` Most were ${day === today ? 'today' : `on ${dayName(day, today)}`}, with ${totals[best]}.`;
  return `${count(all)} finished in ${span}.${when}`;
}

/** What was finished, by day. Made from the tasks themselves, so it never needs keeping. */
export function Logbook({
  rows,
  model,
  address,
  filtered,
  open,
  clear,
}: {
  rows: Row[];
  model: Model;
  address: Address;
  /** Some filter is on, so an empty page does not mean an empty logbook. */
  filtered: boolean;
  open: (row: Row) => void;
  clear: () => void;
}) {
  const { today } = model;
  const [shown, more] = useState(page);
  const weekly = address.get('span') === 'year';
  const picked = address.get('day');
  const from = isValidLocalDate(picked) ? picked : undefined;
  const all = logbook(rows, model.profile.timezone);
  const start = weekly ? add(weekOf(today, model.weekStart), -51 * 7) : add(today, -29);
  const step = weekly ? 7 : 1;
  const days = Array.from({ length: weekly ? 52 : 30 }, (_, i) => add(start, i * step));
  const totals = perDay(all, days, step);
  const list = from ? all.filter((f) => f.day >= from && f.day < add(from, step)) : all;
  const byDay = groups(list, (f) => f.day);
  const spent = timeSpent(
    rows,
    { startDate: start, endDate: today },
    (t) =>
      (model.on('projects') && t.project) ||
      model.known.areas?.find((a) => a.id === t.areaId)?.label ||
      'Without a project',
  );
  if (!all.length)
    return (
      <Empty motif="swallows">
        <h2>{filtered ? 'Nothing matches these filters.' : 'A fresh logbook.'}</h2>
        <p>
          {filtered
            ? 'Try clearing a filter to see the rest of your tasks.'
            : 'Finished tasks will collect here, by day.'}
        </p>
        {filtered && (
          <Action tone="tonal" onClick={clear}>
            Clear filters
          </Action>
        )}
      </Empty>
    );
  return (
    <div className="stack">
      <section className="stack" aria-label="Finished">
        <div className="chapter-line">
          <h2>Finished</h2>
          <fieldset className="chips">
            <legend className="sr-only">How far back</legend>
            {(['month', 'year'] as const).map((name) => (
              <button
                key={name}
                type="button"
                className="action tonal"
                aria-pressed={weekly === (name === 'year')}
                onClick={() => address.set({ span: name === 'year' ? 'year' : '', day: '' })}
              >
                {name === 'year' ? 'A year' : '30 days'}
              </button>
            ))}
          </fieldset>
        </div>
        <Columns
          label="Finished tasks"
          finding={told(totals, days, today, weekly)}
          by={weekly ? 'Week from' : 'Day'}
          labels={days.map((d) => (weekly ? formatLocalDate(d) : dayName(d, today)))}
          series={[{ id: 'done', label: 'Finished', values: totals, slot: 1 }]}
          format={(n) => String(Math.round(n))}
          axis={(n) => (Number.isInteger(n) ? String(n) : '')}
          open={(i) => {
            const day = days[i];
            if (day) address.set({ day: day === from ? '' : day });
          }}
        />
      </section>
      {spent.sessions >= 5 && (
        <section className="stack" aria-label="Where time went">
          <h2>Where time went</h2>
          <p className="quiet">
            {`${span(spent.rows.reduce((n, r) => n + r.minutes, 0))} of focus on ${spent.sessions} days with a session, most of it on ${spent.rows[0]?.label}.`}
          </p>
          <Bars
            rows={spent.rows
              .slice(0, 8)
              .map((r) => ({ id: r.label, label: r.label, value: r.minutes }))}
            format={span}
          />
        </section>
      )}
      {from && (
        <p className="line">
          <span className="grow">
            {weekly
              ? `The week from ${formatLocalDate(from)}`
              : formatLocalDate(from, undefined, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
            : {count(list.reduce((n, f) => n + f.times, 0))}
          </span>
          <Action onClick={() => address.set({ day: '' })}>Show every day</Action>
        </p>
      )}
      <div className="task-days">
        {byDay.slice(0, shown).map(([day, items]) => (
          <Dated key={day} day={day} today={today}>
            {items.map((f) => (
              <Line key={`${f.row.id} ${f.day}`} finish={f} model={model} open={open} />
            ))}
          </Dated>
        ))}
      </div>
      {byDay.length > shown && (
        <Action className="start" onClick={() => more(shown + page)}>
          Show earlier days
        </Action>
      )}
      <Tidy rows={model.items} model={model} />
    </div>
  );
}
function Line({
  finish: { row, day, times, by },
  model,
  open,
}: {
  finish: Finish;
  model: Model;
  open: (row: Row) => void;
}) {
  const t = row.payload;
  const who = by && model.circle ? (model.nameOf(by) ?? 'someone who left') : '';
  const note = [
    times > 1 && `${times} times`,
    who && `by ${who}`,
    details({ ...t, waiting: undefined, stage: 'Done' }, model, { dated: false }),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="entry">
      <button type="button" className="entry-name" onClick={() => open(row)}>
        <strong>{t.title}</strong>
        {note && <small>{note}</small>}
      </button>
      {model.mayFinish(row) && (
        <Action
          tone="ghost"
          title="Not finished after all"
          aria-label={`Not finished on ${dayName(day, model.today)}: ${t.title}`}
          onClick={() => {
            // A task that is over goes back to the list. Of a repeating one a single finish goes.
            if (!isOpen(t) && (t.doneOn ?? day) === day && times === 1) model.move(row, 'Inbox');
            else model.update(row, unlogged(t, day), `One finish of “${t.title}” is taken out.`);
          }}
        >
          <Undo2 size={16} aria-hidden="true" />
        </Action>
      )}
    </div>
  );
}
/** Tasks from over a year ago stay unless someone wants them gone. Never without a word on backups. */
function Tidy({ rows, model }: { rows: Row[]; model: Model }) {
  const [asked, ask] = useState(false);
  const old = longDone(rows, model.today, model.profile.timezone).filter((r) => model.canEdit(r));
  if (!old.length) return null;
  const now = Math.min(old.length, most);
  return (
    <section className="record-block" aria-label="Tidy up">
      <h3 className="eyebrow">Tidy up</h3>
      <p className="quiet">
        {count(old.length)} {old.length === 1 ? 'was' : 'were'} finished over a year ago. They can
        stay, or move to Trash.
      </p>
      <Action className="start" onClick={() => ask(true)}>
        Tidy up…
      </Action>
      {asked && (
        <Sheet title="Tidy up old tasks" close={() => ask(false)}>
          <p>
            {count(now)} will move to Trash and are deleted for good after 30 days. The Logbook and
            Insights will no longer count them.
          </p>
          <p>Export a backup first if you may want them again.</p>
          <div className="sheet-actions">
            {model.mine && (
              <Action onClick={() => model.navigate('/settings/backup')}>Export a backup</Action>
            )}
            <Action
              tone="danger"
              onClick={() => {
                model.trash(...old.slice(0, most));
                ask(false);
              }}
            >
              Move {now} to Trash
            </Action>
          </div>
        </Sheet>
      )}
    </section>
  );
}
