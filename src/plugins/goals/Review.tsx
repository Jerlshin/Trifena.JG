import { formatLocalDate as format } from '@shared/dates/localDate';
import { useEffect, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { isKept, isReviewed, reviewed, type Verdict } from './engine';
import { GoalForm } from './Form';
import { Ends } from './Goal';
import { Path, short, useWay, verdicts, Weeks } from './Path';
import { isNow, type Row } from './reading';
import { type History, type Lookup, type Model, useKeys } from './useGoals';

/** Everything worth asking about, those whose day has come first. */
export const askable = (model: Model, rows: readonly Row[]) =>
  rows
    .filter((r) => isReviewed(r.payload) && model.canEdit(r))
    .sort((a, b) =>
      (a.payload.nextReview ?? a.payload.start).localeCompare(
        b.payload.nextReview ?? b.payload.start,
      ),
    );
export const isDue = ({ payload: g }: Row, today: string) =>
  !!g.nextReview && g.nextReview <= today;

const answers = [
  ['k', 'Keep', 'kept'],
  ['c', 'Change', 'changed'],
  ['r', 'Rest', 'rested'],
  ['l', 'Let go', 'let go'],
] as const;

function One({
  model,
  history,
  lookup,
  row,
  place,
  next,
  close,
}: {
  model: Model;
  history: History;
  lookup: Lookup;
  row: Row;
  place: string;
  next: (said?: Verdict) => void;
  close: () => void;
}) {
  const { payload: goal } = row;
  const reading = lookup(row);
  const way = useWay(model, history, row, reading);
  const [note, say] = useState('');
  const [changing, change] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  // The next goal is read out, and the keys go on working from where the page is.
  useEffect(() => head.current?.focus(), []);
  const last = way.entries.findLast((e) => e.kind === 'review');
  const decide = (said: Verdict) => {
    if (!history.review(row, said, reading, note.trim())) return;
    if (said === 'let go') model.trash(model.newest(row));
    next(said);
  };
  const answer = (said: Verdict) => (said === 'changed' ? change(true) : decide(said));
  useKeys({
    ...Object.fromEntries(answers.map(([key, , said]) => [key, () => answer(said)])),
    arrowright: () => next(),
  });
  const { asOf } = goal.progress;
  return (
    <article className="goal" aria-labelledby="review-goal">
      <p className="quiet" role="status">
        {place}
      </p>
      <Ends model={model} row={row} id="review-goal" heading={head} />
      {isKept(goal) ? (
        <Weeks model={model} history={history} row={row} />
      ) : (
        way.points.length > 0 &&
        ((reading && isNow(reading)) || !!asOf) && <Path model={model} row={row} way={way} />
      )}
      {goal.body && (
        <p className="record-text" dir="auto">
          {goal.body}
        </p>
      )}
      {last?.said && (
        <p className="quiet">
          {[
            `Last time, on ${short(last.day, true)}: ${verdicts[last.said].toLowerCase()}.`,
            last.note,
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
      <label className="field">
        A line about it, if you like
        <input maxLength={280} value={note} onChange={(e) => say(e.target.value)} />
      </label>
      <div className="goal-answers">
        {answers.map(([key, label, said]) => (
          <Action
            key={key}
            tone={said === 'kept' ? 'primary' : 'tonal'}
            aria-keyshortcuts={key}
            onClick={() => answer(said)}
          >
            {label} <kbd>{key.toUpperCase()}</kbd>
          </Action>
        ))}
      </div>
      <p className="quiet">
        Rest sets it down with everything it has. Let go moves it to the Trash, where it stays for
        30 days.
      </p>
      <div className="line">
        <Action tone="ghost" onClick={() => next()}>
          Skip
        </Action>
        <Action tone="ghost" onClick={close}>
          Stop here
        </Action>
      </div>
      {changing && (
        <Sheet stowable title="Change goal" close={() => change(false)}>
          <GoalForm
            model={model}
            item={row}
            now={reading && isNow(reading) ? reading.value : undefined}
            done={() => {
              change(false);
              decide('changed');
            }}
          />
        </Sheet>
      )}
    </article>
  );
}

/** One goal after the other and nothing else on the page. Each answer is one key. */
export function Review({
  model,
  history,
  lookup,
  ids,
  rest,
  ask,
  close,
}: {
  model: Model;
  history: History;
  lookup: Lookup;
  /** The goals this began with. A goal that is put to rest on the way does not move the others. */
  ids: readonly string[];
  /** The others. They can be looked at as well, although their day has not come. */
  rest: readonly string[];
  ask: (ids: string[]) => void;
  close: () => void;
}) {
  const { today, items } = model;
  const [at, go] = useState(0);
  const [said, note] = useState<{ title: string; said: Verdict }[]>([]);
  const row = items.find((r) => r.id === ids[at]);
  useKeys({ escape: close });
  // Someone else may have taken one away in the meantime.
  useEffect(() => {
    if (!row && at < ids.length) go(at + 1);
  }, [row, at, ids.length]);
  if (at >= ids.length) {
    const left = items
      .filter((r) => isReviewed(r.payload))
      .flatMap((r) => r.payload.nextReview ?? [])
      .sort();
    const next = left[0] ?? reviewed({ review: 'Monthly' }, today);
    return (
      <section className="goal" aria-label="Review">
        <p className="lead" role="status">
          {said.length ? 'That was all of them.' : 'Nothing was changed.'}
        </p>
        {said.length > 0 && (
          <dl className="facts">
            {said.map((s, i) => (
              <div key={`${i} ${s.title}`}>
                <dt dir="auto">{s.title}</dt>
                <dd>{verdicts[s.said]}</dd>
              </div>
            ))}
          </dl>
        )}
        {left.length > 0 && next && (
          <p className="quiet">
            {next <= today
              ? 'Some are still open. They wait here for you.'
              : `The next look is around ${format(next, undefined, { dateStyle: 'long' })}.`}
          </p>
        )}
        <div className="line">
          <Action tone="primary" onClick={close}>
            Back to goals
          </Action>
          {rest.length > 0 && (
            <Action onClick={() => ask([...rest])}>
              Look at {rest.length === 1 ? 'one more' : `the other ${rest.length}`}
            </Action>
          )}
        </div>
      </section>
    );
  }
  if (!row) return null;
  return (
    <One
      key={row.id}
      model={model}
      history={history}
      lookup={lookup}
      row={row}
      place={`Review · ${at + 1} of ${ids.length}`}
      close={close}
      next={(answer) => {
        if (answer) note([...said, { title: row.payload.title, said: answer }]);
        go(at + 1);
      }}
    />
  );
}
