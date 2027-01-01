import {
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { Play } from 'lucide-react';
import { useState } from 'react';
import { Action, Problem } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';
import {
  anchorOf,
  asOf,
  type Check,
  clear,
  counts,
  type Entry,
  inMinutes,
  key,
  more,
  scheduled,
  stepIds,
  stepsDone,
  withSteps,
} from './engine';
import { useTimer } from './timer';
import { type Model, useMonths } from './useHabits';
import { progress, step } from './words';

/** Everything one day of a habit can hold: how much, which steps, a note, or a rest. */
export function CheckIn({
  h,
  day,
  model,
  close,
  open,
  edit,
  pause,
}: {
  h: Entry;
  day: Day;
  model: Model;
  close: () => void;
  open?: () => void;
  edit?: () => void;
  pause?: () => void;
}) {
  const [d, go] = useState(day);
  const { marks, ready, failed, retry } = useMonths(model, [d.slice(0, 7)]);
  const [draft, set] = useState<{ d: Day; c: Check }>();
  const old = marks[key(h.id, d)] ?? clear;
  const c = draft?.d === d ? draft.c : old;
  const change = (next: Partial<Check>) => set({ d, c: { ...c, ...next } });
  const p = asOf(h.payload, d);
  const { timing, begin } = useTimer(model.uid);
  /** Closed first, because what runs may open the next sheet. */
  const act = (run: () => unknown) => () => {
    close();
    run();
  };
  const save = (next: Check) => act(() => model.log(h, d, () => next));
  const asks = scheduled(h.payload, d);
  const rows = model.active.filter((x) => anchorOf(x) === anchorOf(h));
  const at = rows.findIndex((x) => x.id === h.id);
  const done = stepsDone(p, c);
  return (
    <Sheet stowable title={p.title} close={close}>
      <p className="eyebrow">
        {d === model.today ? 'Today' : format(d)} · {model.space.title}
      </p>
      {failed && <Problem retry={retry}>What you noted on this day could not be read.</Problem>}
      {!asks ? (
        <p className="quiet">This day is not planned for it. Choose another day below.</p>
      ) : (
        <>
          {p.mode === 'Routine' && (
            <section aria-label="Steps">
              {stepIds(p).map((id, i) => (
                <TickRow
                  key={id}
                  label={p.steps[i] ?? ''}
                  on={done.includes(id)}
                  set={(on) =>
                    change(withSteps(p, c, on ? [...done, id] : done.filter((x) => x !== id)))
                  }
                />
              ))}
            </section>
          )}
          {p.mode === 'Binary' && (
            <TickRow
              choice
              label="Kept"
              on={c.recorded && c.value > 0}
              set={(on) => change({ value: Number(on), recorded: on, skip: false })}
            />
          )}
          {counts(p) && (
            <section className="habit-amount" aria-label="Amount">
              <Action
                aria-label={`Take away ${step(p)}`}
                disabled={!c.value}
                onClick={() => change(more(c, -(p.by ?? 1)))}
              >
                −{p.by ?? 1}
              </Action>
              <label className="field">
                {p.unit || 'Amount'}
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={c.value}
                  onChange={(e) =>
                    change({
                      value: Math.max(0, Number(e.target.value)),
                      recorded: true,
                      skip: false,
                    })
                  }
                />
              </label>
              <Action
                tone="tonal"
                aria-label={`Add ${step(p)}`}
                onClick={() => change(more(c, p.by ?? 1))}
              >
                +{p.by ?? 1}
              </Action>
              <p className="quiet">{progress(p, c, model.low(h, d))}</p>
              {inMinutes(p) && model.on('timers') && d === model.today && (
                <Action
                  tone="ghost"
                  disabled={!!timing}
                  onClick={act(() => begin(model.space.root, h.id, d))}
                >
                  <Play size={16} aria-hidden="true" />
                  {timing ? 'A timer is running already' : 'Start a timer'}
                </Action>
              )}
            </section>
          )}
          <label className="field">
            Private note
            <textarea
              maxLength={240}
              value={c.note ?? ''}
              onChange={(e) => change({ note: e.target.value })}
            />
          </label>
          <div className="sheet-actions">
            <Action
              tone="primary"
              disabled={!ready && !failed}
              onClick={save({ ...c, recorded: c.recorded || p.mode === 'Limit' || counts(p) })}
            >
              Save check-in
            </Action>
            <Action onClick={save({ ...c, skip: !c.skip })}>
              {c.skip ? 'Not resting' : 'Rest day'}
            </Action>
            {(c.recorded || c.skip || !!c.note) && (
              <Action tone="ghost" onClick={save(clear)}>
                Clear
              </Action>
            )}
          </div>
        </>
      )}
      <label className="field">
        Another day
        <input
          type="date"
          min={h.payload.start}
          max={model.today}
          value={d}
          onChange={(e) => {
            const { value } = e.target;
            if (isValidLocalDate(value) && value <= model.today && value >= h.payload.start)
              go(assertLocalDate(value));
          }}
        />
      </label>
      <div className="sheet-actions">
        {open && <Action onClick={act(open)}>Open its page</Action>}
        {edit && model.canEdit(h) && <Action onClick={act(edit)}>Edit</Action>}
        {pause && model.canEdit(h) && <Action onClick={act(pause)}>Take a break</Action>}
        {model.canEdit(h) && at > 0 && (
          <Action tone="ghost" onClick={act(() => model.place(h, -1))}>
            Move up
          </Action>
        )}
        {model.canEdit(h) && at >= 0 && at < rows.length - 1 && (
          <Action tone="ghost" onClick={act(() => model.place(h, 1))}>
            Move down
          </Action>
        )}
      </div>
    </Sheet>
  );
}
