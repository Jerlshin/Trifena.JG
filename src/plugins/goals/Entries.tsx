import { formatLocalDate as format, isValidLocalDate } from '@shared/dates/localDate';
import { useState } from 'react';
import { Bars } from '../../design-system/Charts';
import { Rows } from '../../design-system/Figure';
import { Action } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import {
  amount,
  bare,
  byMonth,
  byPerson,
  currencyOf,
  type Entry,
  earlierDay,
  type Goal,
  isKept,
  type Level,
  levels,
  readNumber,
  scaleOf,
  signed,
  toText,
} from './engine';
import { short, verdicts } from './Path';
import type { Row } from './reading';
import type { History, Model } from './useGoals';

const modes = ['Add', 'New total'] as const;
type Mode = (typeof modes)[number];
export const added = (title: string) => (goal: Goal, value: number) =>
  `${signed(goal, value)} for ${title}`;
export const stands = (title: string) => (goal: Goal, value: number) =>
  `${title} stands at ${amount(goal, value)}`;

/** One line of the history: how much, on which day, and a note if there is something to say. */
export function EntryForm({
  model,
  history,
  row,
  entry,
  done,
}: {
  model: Model;
  history: History;
  row: Row;
  /** The line to correct. */
  entry?: Entry;
  done: () => void;
}) {
  const { payload: goal, id } = row;
  const { today } = model;
  const currency = currencyOf(goal);
  const old = entry?.add ?? entry?.at;
  const [mode, choose] = useState<Mode>(() =>
    entry
      ? entry.add === undefined
        ? 'New total'
        : 'Add'
      : goal.direction === 'down'
        ? 'New total'
        : 'Add',
  );
  const [text, type] = useState(old === undefined ? '' : toText(old, currency, entry?.s ?? 0));
  const [day, on] = useState<string>(entry?.day ?? today);
  const [note, say] = useState(entry?.note ?? '');
  const typed = readNumber(text, currency);
  const kind = mode === 'Add' ? 'add' : 'at';
  const first = earlierDay(goal.start, today);
  const dated = isValidLocalDate(day) && day <= today && (day >= first || day === entry?.day);
  const valid = !!typed && dated && (kind === 'at' || typed.value !== 0);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!typed || !valid || !isValidLocalDate(day)) return;
        const words = kind === 'add' ? added(goal.title) : stands(goal.title);
        if (history.note(row, { typed, kind, day, note: note.trim() }, words, entry)) done();
      }}
    >
      {!isKept(goal) && (
        <fieldset className="choices">
          <legend>What it is</legend>
          <Tabs values={modes} value={mode} set={choose} />
        </fieldset>
      )}
      <div className="controls">
        <label className="field">
          {kind === 'add' ? 'How much' : 'Where it stood'}
          {currency || goal.unit ? ` in ${currency || goal.unit}` : ''}
          <input
            required
            inputMode="decimal"
            value={text}
            aria-invalid={!!text.trim() && !typed}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <label className="field">
          Day
          <input
            type="date"
            required
            min={first}
            max={today}
            value={day}
            onChange={(e) => on(e.target.value)}
          />
        </label>
      </div>
      {!!text.trim() && !typed && (
        <p role="alert">This is not a number. At most two decimals work here.</p>
      )}
      {!dated && (
        <p role="alert">
          The day has to lie between {format(first, undefined, { dateStyle: 'medium' })} and today.
        </p>
      )}
      <label className="field">
        Note
        <input maxLength={280} value={note} onChange={(e) => say(e.target.value)} />
      </label>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!valid}>
          {entry ? 'Save changes' : kind === 'add' ? 'Add it' : 'Save the total'}
        </Action>
        {entry && (
          <Action
            tone="ghost"
            onClick={() => {
              const now = history.of(row).find((e) => e.key === entry.key);
              if (!now || history.remove({ ...row, id }, now)) done();
            }}
          >
            Take it out
          </Action>
        )}
      </div>
    </form>
  );
}

/** A change without its unit, which the page has said already. */
const plain = (goal: Goal, value: number) =>
  `${value < 0 ? '−' : '+'}${bare(goal, Math.abs(value))}`;
const monthOf = (month: string, style: 'long' | 'short' = 'long') => {
  const day = `${month}-01`;
  return isValidLocalDate(day) ? format(day, undefined, { month: style, year: 'numeric' }) : month;
};
/** What each month added, with the days behind it in the table. */
function Months({
  goal,
  all,
  nameOf,
}: {
  goal: Goal;
  all: Level[];
  nameOf: (uid: string) => string;
}) {
  const months = byMonth(all);
  const [best] = [...months].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  if (!best || months.length < 2) return null;
  // A bar shows a size. Which way a month went is in its number.
  const shown = months.slice(-12);
  const label = `${goal.title} by month`;
  return (
    <figure className="figure" aria-label={label}>
      <p className="finding">
        {`${monthOf(best.month)} moved it most: ${signed(goal, best.value)}.`}
      </p>
      <Bars
        rows={shown.map(({ month, value }) => ({
          id: month,
          label: monthOf(month),
          value: Math.abs(value),
          ...(value < 0 !== (goal.direction === 'down') && value
            ? { note: goal.direction === 'down' ? 'Up in this month' : 'Down in this month' }
            : {}),
        }))}
        format={(v) => bare(goal, v)}
      />
      <Rows
        label={label}
        head={[
          'Day',
          currencyOf(goal) || !goal.unit ? 'Change' : `Change in ${goal.unit}`,
          'After it',
          'By',
          'Note',
        ]}
        rows={() =>
          all
            .filter((e) => e.key)
            .map((e) => [
              short(e.day, true),
              plain(goal, e.moved),
              bare(goal, e.value),
              nameOf(e.by),
              e.note ?? '',
            ])
        }
      />
    </figure>
  );
}

const few = 5;
/** Every line of the history, newest first. Each can be corrected or taken out. */
export function Entries({ model, history, row }: { model: Model; history: History; row: Row }) {
  const { payload: goal } = row;
  const { people, uid, circle, zone } = model;
  const [more, show] = useState(few);
  const [chosen, choose] = useState<Entry>();
  const entries = history.of(row);
  const all = levels(goal, entries, zone);
  const lines = [
    ...all.filter((e) => e.key),
    ...entries
      .filter((e) => e.kind === 'review')
      .map((e) => ({ ...e, moved: 0, value: 0 }) satisfies Level),
  ].sort((a, b) => b.day.localeCompare(a.day) || b.t - a.t);
  if (!history.open || !lines.length) return null;
  const nameOf = (id: string) =>
    id === uid ? 'You' : (people.find((p) => p.uid === id)?.label ?? (id ? 'Someone' : ''));
  const parts = byPerson(
    all,
    people.map((p) => p.uid),
  );
  const correct = (e: Entry) =>
    !goal.metric && e.kind !== 'review' && (model.canEdit(row) || e.by === uid);
  const words = (e: Level) =>
    e.kind === 'review'
      ? `Review: ${e.said ? verdicts[e.said] : 'looked at'}`
      : e.first
        ? `${amount(goal, e.value)} at the beginning of this history`
        : e.at !== undefined && (goal.metric || e.add === undefined)
          ? `Stood at ${amount(goal, e.value)}`
          : plain(goal, e.moved);
  return (
    <section aria-label="History" className="record-block">
      <h3 className="eyebrow">History ({lines.length})</h3>
      {circle && !goal.metric && parts.length > 0 && (
        <dl className="facts" aria-label="Each person’s part">
          {parts.map((p) => (
            <div key={p.uid}>
              <dt>{nameOf(p.uid)}</dt>
              <dd>
                {signed(goal, p.value)} on {p.days} {p.days === 1 ? 'day' : 'days'}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {!goal.metric && <Months goal={goal} all={all} nameOf={nameOf} />}
      <ul className="entries goal-history">
        {lines.slice(0, more).map((e) => {
          const text = (
            <>
              <strong>{words(e)}</strong>
              <small>
                {[short(e.day, true), circle && nameOf(e.by), e.note].filter(Boolean).join(' · ')}
              </small>
            </>
          );
          return (
            <li key={e.key} className="entry">
              {correct(e) ? (
                <button type="button" className="entry-name" onClick={() => choose(e)}>
                  {text}
                </button>
              ) : (
                <span className="entry-name">{text}</span>
              )}
            </li>
          );
        })}
      </ul>
      {lines.length > more && (
        <Action tone="ghost" onClick={() => show(more + 20)}>
          Show {Math.min(20, lines.length - more)} more
        </Action>
      )}
      {chosen && (
        <Sheet title="Correct this line" close={() => choose(undefined)}>
          <p className="quiet">
            {`${words({ ...chosen, moved: 0, value: 0, ...all.find((e) => e.key === chosen.key) })} of ${short(chosen.day, true)}, kept for ${goal.title}.`}
          </p>
          <EntryForm
            model={model}
            history={history}
            row={row}
            entry={chosen}
            done={() => choose(undefined)}
          />
        </Sheet>
      )}
    </section>
  );
}
/** The number without its unit, for a button that stands beside it. */
export const stepWords = (goal: Goal, step: number) =>
  `+${currencyOf(goal) ? amount(goal, step) : bare(goal, step)}`;
/** What one press adds: the usual step, or one whole unit. Money has no such unit. */
export const stepOf = (goal: Goal) =>
  goal.step ?? (currencyOf(goal) ? undefined : 10 ** scaleOf(goal));
