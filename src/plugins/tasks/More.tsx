import { useHandoff } from '@core/capture/handoff';
import { addDaysLocalDate as add, isValidLocalDate } from '@shared/dates/localDate';
import { describe } from '@shared/repeat';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { choices, isOpen, isWaiting, type Row, resumed, ruleOf, startOf, waitFor } from './engine';
import { dayName } from './parse';
import type { Model } from './useTasks';

/** Everything a row can do besides being finished or opened. The same list for touch and keys. */
export function More({
  item,
  model,
  close,
  focus,
  choose,
}: {
  item: Row;
  model: Model;
  close: () => void;
  focus?: (row: Row) => void;
  choose: (row: Row) => void;
}) {
  const t = item.payload;
  const { today } = model;
  const hand = useHandoff('tasks');
  const [who, name] = useState(t.waiting ?? '');
  const start = startOf(t);
  const [again, look] = useState<string>(start && start > today ? start : add(today, 7));
  const rule = ruleOf(t);
  const block = hand(
    'rhythm',
    { title: t.title, day: t.due ?? today, at: t.at, minutes: t.estimateMins },
    item,
  );
  const act = (run: () => unknown) => () => {
    run();
    close();
  };
  const days = choices(today, model.weekStart).filter(([, day]) => day !== t.due || t.from);
  const movable = isOpen(t) && model.may(item, { due: today, moved: undefined, from: undefined });
  const editable = model.canEdit(item);
  return (
    <Sheet title={t.title} close={close}>
      {movable && (
        <section className="stack" aria-label="Move to another day">
          <h3 className="eyebrow">Move to</h3>
          <div className="task-choices">
            {days.map(([label, day]) => (
              <Action key={label} tone="tonal" onClick={act(() => model.put(item, day))}>
                <span>{label}</span>
                {label !== 'Today' && label !== 'Tomorrow' && <small>{dayName(day, today)}</small>}
              </Action>
            ))}
          </div>
          <label className="field">
            Pick a day
            <input
              type="date"
              value={t.due ?? ''}
              onChange={(e) => {
                if (isValidLocalDate(e.target.value))
                  act(() => model.put(item, e.target.value as never))();
              }}
            />
          </label>
          {rule && (
            <p className="quiet">
              Only this once. After that it goes on as before: {describe(rule, undefined, t.anchor)}
              .
            </p>
          )}
          {t.due && !rule && (
            <Action tone="ghost" className="start" onClick={act(() => model.put(item, null))}>
              Take the day off
            </Action>
          )}
        </section>
      )}
      {editable && isOpen(t) && (
        <form
          className="record-block"
          aria-label="Waiting"
          onSubmit={(e) => {
            e.preventDefault();
            if (!who.trim() || !isValidLocalDate(again)) return;
            model.update(
              item,
              waitFor(who, again),
              `Waiting for ${who.trim()}. Back on ${dayName(again, today)}.`,
            );
            close();
          }}
        >
          <h3 className="eyebrow">Waiting</h3>
          <div className="controls">
            <label className="field">
              Waiting for
              <input
                maxLength={80}
                placeholder="Sam, or a parcel"
                value={who}
                onChange={(e) => name(e.target.value)}
              />
            </label>
            <label className="field">
              Look again on
              <input
                type="date"
                min={add(today, 1)}
                value={again}
                onChange={(e) => look(e.target.value)}
              />
            </label>
          </div>
          <div className="line">
            <Action type="submit" disabled={!who.trim() || !(again > today)}>
              {isWaiting(t, today) ? 'Keep waiting' : 'Let it wait'}
            </Action>
            {t.waiting && (
              <Action
                tone="ghost"
                onClick={act(() => model.update(item, resumed(), 'Nothing to wait for any more.'))}
              >
                Stop waiting
              </Action>
            )}
          </div>
        </form>
      )}
      <div className="sheet-actions">
        {focus && isOpen(t) && <Action onClick={act(() => focus(item))}>Start focus</Action>}
        {isOpen(t) && block && <Action onClick={act(block)}>Block time</Action>}
        {editable && isOpen(t) && t.stage !== 'Doing' && (
          <Action onClick={act(() => model.move(item, 'Doing'))}>Take in hand</Action>
        )}
        {editable && model.circle && t.assignee !== model.uid && (
          <Action
            onClick={act(() =>
              model.update(item, { assignee: model.uid }, 'This one is yours now.'),
            )}
          >
            Claim
          </Action>
        )}
        {model.canAdd && <Action onClick={act(() => choose(item))}>Choose several</Action>}
        {editable && (
          <Action tone="ghost" onClick={act(() => model.trash(item))}>
            Move to Trash
          </Action>
        )}
      </div>
    </Sheet>
  );
}
