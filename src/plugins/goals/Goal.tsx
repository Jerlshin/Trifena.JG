import { useHandoff } from '@core/capture/handoff';
import { Facts } from '@core/facts/Facts';
import { RecordFoot } from '@core/ui/Record';
import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { type ReactNode, type Ref, type TouchEvent, useEffect, useRef, useState } from 'react';
import { SettledInput } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import { added, Entries, EntryForm, stands, stepOf, stepWords } from './Entries';
import {
  aimOf,
  amount,
  currencyOf,
  daysTaken,
  type Goal,
  isCounted,
  isKept,
  isReached,
  lastSeven,
  reachedOn,
  readNumber,
  remaining,
  scaleOf,
  seemsDown,
  signed,
  stampedOn,
  turnedDown,
} from './engine';
import { GoalForm } from './Form';
import { Hill, shareOf } from './Hill';
import { Milestones } from './Milestones';
import { Ahead, Path, short, useWay, Weeks } from './Path';
import { isNow, type Reading, type Row } from './reading';
import { type History, type Model, useMoves } from './useGoals';

/** "24 books", "72 kg", "3 runs a week" or "4 milestones": the far end of the path. */
export function aimWords(goal: Goal) {
  if (isKept(goal)) return `${amount(goal, aimOf(goal))} a week`;
  if (isCounted(goal)) return amount(goal, aimOf(goal));
  const { length } = goal.milestones;
  return length ? `${length} ${length === 1 ? 'milestone' : 'milestones'}` : '';
}
const month = (day: Day, today: Day) =>
  format(day, undefined, {
    month: 'long',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
/** What stands above the title: its horizon and its time, or since when it rests. */
export function stateWords(goal: Goal, today: Day, horizons: boolean) {
  const on = reachedOn(goal);
  const time =
    goal.state === 'Reached'
      ? `Reached${on ? ` ${format(on, undefined, { dateStyle: 'long' })}` : ''}`
      : goal.state === 'Resting'
        ? `Resting${goal.restedOn ? ` since ${month(goal.restedOn, today)}` : ''}`
        : goal.start > today
          ? `Begins ${format(goal.start, undefined, { dateStyle: 'long' })}`
          : remaining(goal, today);
  return [horizons && goal.horizon, time].filter(Boolean).join(' · ');
}

/** Whether a number can be noted here at all. Links move by themselves. */
export const canNote = (model: Model, history: History, row: Row) => {
  const { payload: goal } = row;
  return (
    history.open &&
    goal.state === 'Active' &&
    isCounted(goal) &&
    !goal.metric &&
    (model.canEdit(row) || model.canAdd)
  );
};
export function addStep(history: History, row: Row) {
  const { payload: goal } = row;
  const step = stepOf(goal);
  if (step === undefined || goal.direction === 'down') return false;
  const typed = { value: step, scale: scaleOf(goal) };
  return history.note(row, { typed, kind: 'add', day: history.today }, added(goal.title));
}
/** The one thing done here every day, with one press. */
function Step({
  history,
  row,
  more,
}: {
  history: History;
  row: Row;
  /** The same with a day and a note. */
  more: () => void;
}) {
  const { payload: goal } = row;
  const [text, type] = useState('');
  const down = goal.direction === 'down';
  const step = stepOf(goal);
  const typed = readNumber(text, currencyOf(goal));
  const valid = !!typed && (down || typed.value !== 0);
  const wrong = !!text.trim() && !typed;
  return (
    <div className="goal-step">
      {!down && step !== undefined && (
        <Action
          tone="primary"
          aria-label={`${stepWords(goal, step)} to ${goal.title}`}
          onClick={() => void addStep(history, row)}
        >
          {stepWords(goal, step)}
        </Action>
      )}
      <form
        className="quick-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!typed || !valid) return;
          const words = down ? stands(goal.title) : added(goal.title);
          const kind = down ? ('at' as const) : ('add' as const);
          if (history.note(row, { typed, kind, day: history.today }, words)) type('');
        }}
      >
        <input
          className="input"
          inputMode="decimal"
          aria-label={down ? `Where ${goal.title} stands now` : `Another amount for ${goal.title}`}
          placeholder={down ? 'Where it stands now' : 'Another amount'}
          aria-invalid={wrong}
          value={text}
          onChange={(e) => type(e.target.value)}
        />
        <Action type="submit" tone="tonal" disabled={!valid}>
          {down ? 'Save' : 'Add'}
        </Action>
      </form>
      <Action tone="ghost" onClick={more}>
        Another day or a note
      </Action>
      {wrong && <p role="alert">This is not a number. At most two decimals work here.</p>}
    </div>
  );
}

/** Where a linked number comes from, or why it does not come. */
function Source({
  model,
  row,
  reading,
  week,
  relink,
}: {
  model: Model;
  row: Row;
  reading: Reading | undefined;
  /** What the last seven days changed. */
  week: number | undefined;
  relink: () => void;
}) {
  const { payload: goal } = row;
  const { metric } = goal;
  const saved = stampedOn(goal, model.zone);
  const last = saved ? `This is the last number, from ${short(saved, true)}.` : '';
  if (reading?.how === 'theirs')
    return (
      <p className="quiet">
        {metric ? `Follows ${metric.label}. ` : ''}
        {last || 'No number has been shared yet.'}
      </p>
    );
  if (!metric || goal.state === 'Reached') return null;
  const name = model.registry.getById(metric.plugin)?.displayName ?? 'its module';
  if (!reading) return <p className="quiet">Reading the latest number from {name}…</p>;
  if (reading.how === 'later')
    return (
      <p className="quiet">
        {name} is still arriving. {last}
      </p>
    );
  if (reading.how === 'gone') {
    const on = model.configs.some((c) => c.pluginId === metric.plugin && c.enabled);
    return (
      <div className="leaf plain">
        <p>
          {on
            ? `${name} does not offer “${metric.label}” now. The goal keeps its last number until you choose another one.`
            : `Turn on ${name} to keep it current.`}{' '}
          {last}
        </p>
        {on && model.canEdit(row) && (
          <div className="line">
            <Action onClick={relink}>Follow something else</Action>
          </div>
        )}
      </div>
    );
  }
  return (
    <p className="quiet">
      Moves by itself from {name}: {metric.label}
      {isKept(goal) ? '' : `, since ${short(goal.start, true)}`}.
      {week !== undefined && !isKept(goal) && ` Last seven days: ${signed(goal, week)}.`}
    </p>
  );
}

/** What there is to say when it is done, and the way to the Journal. */
function Finish({ model, row }: { model: Model; row: Row }) {
  const { payload: goal } = row;
  const { finish } = goal;
  const handoff = useHandoff('goals');
  if (!finish) return null;
  const editable = model.canEdit(row);
  const days = daysTaken(goal);
  const write = handoff(
    'journal',
    {
      title: goal.title,
      body: [
        `Reached: ${goal.title}${isCounted(goal) ? `, ${amount(goal, finish.value)}` : ''}${days ? `, in ${days} ${days === 1 ? 'day' : 'days'}` : ''}.`,
        finish.line ?? '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      day: finish.day,
      tags: goal.tags,
    },
    row,
  );
  if (!editable && !finish.line) return null;
  return (
    <div className="leaf">
      {editable ? (
        <label className="field">
          What helped
          <SettledInput
            maxLength={1000}
            placeholder="One line to remember"
            value={finish.line ?? ''}
            commit={(line) =>
              void model.update(row, { finish: { ...finish, line: line.trim() || undefined } })
            }
          />
        </label>
      ) : (
        <p>{finish.line}</p>
      )}
      {editable && write && (
        <div className="line">
          <Action onClick={write}>Write about it in the Journal</Action>
        </div>
      )}
    </div>
  );
}
function Arrived({
  model,
  row,
  value,
  reached,
}: {
  model: Model;
  row: Row;
  value: number;
  reached: () => void;
}) {
  const { payload: goal } = row;
  const { reach } = useMoves(model);
  const [line, say] = useState('');
  const over = isKept(goal);
  return (
    <form
      className="leaf"
      onSubmit={(e) => {
        e.preventDefault();
        if (reach(row, value, line.trim() || undefined)) reached();
      }}
    >
      <strong className="lead">{over ? 'Its time is over.' : 'You made it.'}</strong>
      {model.canEdit(row) && (
        <>
          <label className="field">
            What helped, in one line
            <input maxLength={1000} value={line} onChange={(e) => say(e.target.value)} />
          </label>
          <div className="line">
            <Action type="submit" tone="primary">
              {over ? 'Close it' : 'Mark as reached'}
            </Action>
          </div>
        </>
      )}
    </form>
  );
}

/** The title where the path begins, and what it leads to where it ends. */
export function Ends({
  model,
  row,
  id,
  heading,
}: {
  model: Model;
  row: Row;
  id: string;
  /** Set where the title takes the focus when the page turns. */
  heading?: Ref<HTMLHeadingElement>;
}) {
  const { payload: goal } = row;
  const aim = aimWords(goal);
  return (
    <header className="goal-ends">
      <div>
        <p className="eyebrow">{stateWords(goal, model.today, model.parts.horizons)}</p>
        <h2 id={id} dir="auto" ref={heading} tabIndex={heading ? -1 : undefined}>
          {goal.title}
        </h2>
      </div>
      {aim && (
        <p className="goal-aim">
          <strong>{aim}</strong>
          {goal.due && goal.state !== 'Reached' && (
            <small>by {format(goal.due, undefined, { dateStyle: 'medium' })}</small>
          )}
        </p>
      )}
    </header>
  );
}

/** One goal, as wide as the page: the way so far, then what to do, then what belongs to it. */
export function GoalPage({
  model,
  history,
  row,
  reading,
  editing,
  edit,
  noting,
  note,
  moved,
  children,
}: {
  model: Model;
  history: History;
  row: Row;
  reading: Reading | undefined;
  editing: boolean;
  edit: (on: boolean) => void;
  noting: boolean;
  note: (on: boolean) => void;
  /** After it was reached or taken away. */
  moved: (state?: Goal['state']) => void;
  /** Stands between the title and the path on a phone, such as the way to the next goal. */
  children?: ReactNode;
}) {
  const { today, parts } = model;
  const { payload: goal, id } = row;
  const { rest, wake } = useMoves(model);
  const roomy = useMedia('(min-width: 768px)');
  const [looking, look] = useState(false);
  // What people say about a goal is a read of its own, so it waits until it is opened.
  const told = !!model.space.circle || row.shared;
  const [foot, reveal] = useState(false);
  const way = useWay(model, history, row, reading);
  const editable = model.canEdit(row);
  const active = goal.state === 'Active';
  const counted = isCounted(goal);
  const now = reading && isNow(reading) ? reading.value : undefined;
  // Nothing is known about a linked number that was never read. Zero would be a claim.
  const known = now !== undefined || !!goal.progress.asOf || !goal.metric;
  const reached = active && now !== undefined && isReached(goal, now, today);
  const kept = isKept(goal);
  /** A few words stand under the title. A longer text has its own place further down. */
  const why = !!goal.body && goal.body.length <= 220;
  const down = editable && now !== undefined && seemsDown(goal, way.points);
  return (
    <article className="goal" data-state={goal.state} aria-labelledby={`goal-${id}`}>
      <Ends model={model} row={row} id={`goal-${id}`} />
      {why && (
        <section aria-label="Why it matters">
          <p className="goal-why" dir="auto">
            {goal.body}
          </p>
        </section>
      )}
      {children}
      {(counted || goal.milestones.length > 0) && (
        <Hill
          as={roomy ? 'wide' : 'hand'}
          goal={goal}
          share={shareOf(goal, known ? (now ?? goal.progress.value) : undefined, today)}
          stones={parts.milestones}
        />
      )}
      {canNote(model, history, row) && <Step history={history} row={row} more={() => note(true)} />}
      {kept ? (
        <div className="goal-weeks">
          <Weeks model={model} history={history} row={row} />
        </div>
      ) : counted || (parts.milestones && goal.milestones.length > 0) ? (
        known && <Path model={model} row={row} way={way} />
      ) : (
        editable && <p className="quiet">Add a milestone and the path begins here.</p>
      )}
      <Source
        model={model}
        row={row}
        reading={reading}
        week={lastSeven(way.points, today)}
        relink={() => edit(true)}
      />
      {down && now !== undefined && (
        <div className="leaf plain">
          <p>
            It was over its number from the first day. Is it meant to come down from{' '}
            {amount(goal, now)} to {amount(goal, aimOf(goal))}?
          </p>
          <div className="line">
            <Action tone="tonal" onClick={() => void model.update(row, turnedDown(goal, now))}>
              Yes, it comes down
            </Action>
            <Action onClick={() => void model.update(row, { direction: 'up' })}>
              No, it goes up
            </Action>
          </div>
        </div>
      )}
      {reached && !down && (
        <Arrived model={model} row={row} value={now} reached={() => moved('Reached')} />
      )}
      {goal.state === 'Reached' && <Finish model={model} row={row} />}
      <div className="goal-below">
        <div className="stack">
          {parts.milestones && <Milestones model={model} row={row} />}
          {goal.body && !why && (
            <section aria-label="Why it matters" className="record-block">
              <h3 className="eyebrow">Why it matters</h3>
              <p className="record-text" dir="auto">
                {goal.body}
              </p>
            </section>
          )}
          {counted && <Entries key={id} model={model} history={history} row={row} />}
        </div>
        <div className="stack">
          {active && parts.forecast && counted && !kept && !reached && now !== undefined && (
            <Ahead model={model} way={way} />
          )}
          {editable && active && !goal.links.length && !goal.metric && (
            <section aria-label="What moves this" className="record-block">
              <h3 className="eyebrow">What moves this</h3>
              <p className="quiet">
                Link the habits, tasks, notes or trips that move it, and they stand here.
              </p>
            </section>
          )}
          {goal.tags.length > 0 && (
            // Every other module is asked for these, so it waits until someone wants to know.
            <details className="disclosure" onToggle={(e) => look(e.currentTarget.open)}>
              <summary>What your other rooms know about this</summary>
              {looking &&
                goal.tags.map((tag) => (
                  <Facts
                    key={tag}
                    about={{ tag }}
                    except="goals"
                    title={`From your other rooms: #${tag}`}
                  />
                ))}
              <p className="quiet">
                Books, trips, entries and hours with the same tag as this goal stand here.
              </p>
            </details>
          )}
          {told ? (
            <>
              {goal.links.length > 0 && (
                <section aria-label="What moves this" className="record-block">
                  <h3 className="eyebrow">What moves this</h3>
                  <ul className="goal-threads">
                    {goal.links.map((l) => (
                      <li key={`${l.targetPlugin}:${l.targetId}`}>
                        <small>{model.registry.getById(l.targetPlugin)?.displayName}</small>
                        <Action
                          tone="ghost"
                          onClick={() => model.jump({ id: l.targetId, pluginId: l.targetPlugin })}
                        >
                          {l.label}
                        </Action>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <details className="disclosure" onToggle={(e) => reveal(e.currentTarget.open)}>
                <summary>Links, sharing and comments</summary>
                {foot && (
                  <RecordFoot model={model} item={row} plugin="goals" close={() => moved()} />
                )}
              </details>
            </>
          ) : (
            <RecordFoot
              model={model}
              item={row}
              plugin="goals"
              edit={() => edit(true)}
              close={() => moved()}
            />
          )}
          {editable && (
            <div className="line">
              {told && <Action onClick={() => edit(true)}>Edit</Action>}
              {active ? (
                <Action onClick={() => rest(row) && moved('Resting')}>Let it rest</Action>
              ) : (
                <Action
                  aria-label={`Pick it up again: ${goal.title}`}
                  onClick={() => wake(row) && moved('Active')}
                >
                  Pick it up again
                </Action>
              )}
            </div>
          )}
        </div>
      </div>
      {editing && editable && (
        <Sheet stowable title="Edit goal" close={() => edit(false)}>
          <GoalForm model={model} item={row} now={now} done={() => edit(false)} />
        </Sheet>
      )}
      {noting && canNote(model, history, row) && (
        <Sheet stowable title="Add progress" close={() => note(false)}>
          <EntryForm model={model} history={history} row={row} done={() => note(false)} />
        </Sheet>
      )}
    </article>
  );
}

/** Left and right on a phone. What starts on a chart or in a field belongs to it. */
export function useSwipe(turn: (by: 1 | -1) => void) {
  const from = useRef<{ x: number; y: number } | undefined>(undefined);
  const latest = useRef(turn);
  useEffect(() => {
    latest.current = turn;
  });
  return {
    onTouchStart(e: TouchEvent) {
      const touch = e.touches.length === 1 ? e.touches[0] : undefined;
      const own =
        e.target instanceof Element &&
        e.target.closest('input, textarea, select, .table-scroll, [role=dialog]');
      from.current = touch && !own ? { x: touch.clientX, y: touch.clientY } : undefined;
    },
    onTouchEnd(e: TouchEvent) {
      const touch = e.changedTouches[0];
      const start = from.current;
      from.current = undefined;
      if (!touch || !start) return;
      const [x, y] = [touch.clientX - start.x, touch.clientY - start.y];
      if (Math.abs(x) > 64 && Math.abs(x) > 2 * Math.abs(y)) latest.current(x < 0 ? 1 : -1);
    },
  };
}
