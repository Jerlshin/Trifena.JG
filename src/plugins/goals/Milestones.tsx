import { entryId } from '@core/data/documents';
import { Tip } from '@core/guide/Tip';
import { useShellStore } from '@core/state/shellStore';
import { type LocalDateString as Day, isValidLocalDate } from '@shared/dates/localDate';
import { ArrowDown, ArrowUp, Pencil } from 'lucide-react';
import { useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';
import { type Goal, type Milestone, named } from './engine';
import { short } from './Path';
import type { Row } from './reading';
import type { Model } from './useGoals';

/** Marks one as done or open. It says so, because a key may have done it from anywhere on the page. */
export function tick(model: Model, row: Row, id: string, done: boolean, say?: string) {
  const { today } = model;
  const goal = model.newest(row).payload;
  const milestones = named(goal.milestones).map((m) =>
    m.id === id ? { ...m, done, doneOn: done ? today : undefined } : m,
  );
  const patch: Partial<Goal> = {
    milestones,
    ...(done ? { activity: { ...goal.activity, [today]: (goal.activity[today] ?? 0) + 1 } } : {}),
  };
  if (!model.update(row, patch) || !say) return;
  useShellStore.getState().pushToast({
    message: say,
    undoLabel: 'Undo',
    onUndo: () => tick(model, row, id, !done),
  });
}

function EditMilestone({
  model,
  row,
  id,
  close,
}: {
  model: Model;
  row: Row;
  id: string;
  close: () => void;
}) {
  const all = named(row.payload.milestones);
  const at = all.findIndex((m) => m.id === id);
  const [opened] = useState(all[at]);
  const [title, name] = useState(opened?.title ?? '');
  const [due, until] = useState<string>(opened?.due ?? '');
  const [doneOn, on] = useState<string>(opened?.doneOn ?? '');
  const m = all[at];
  if (!m) return null;
  const { today } = model;
  const keep = (milestones: Milestone[]) => model.update(row, { milestones });
  const move = (by: 1 | -1) => {
    const next = [...all];
    next.splice(at, 1);
    next.splice(at + by, 0, m);
    keep(next);
  };
  const day = (text: string): Day | undefined => (isValidLocalDate(text) ? text : undefined);
  const valid = !!title.trim() && (!doneOn || doneOn <= today);
  return (
    <Sheet title="Milestone" close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          const next: Milestone = {
            ...m,
            title: title.trim(),
            due: day(due),
            doneOn: m.done ? day(doneOn) : undefined,
          };
          if (keep(all.map((x) => (x.id === id ? next : x)))) close();
        }}
      >
        <label className="field">
          Name
          <input required maxLength={140} value={title} onChange={(e) => name(e.target.value)} />
        </label>
        <div className="controls">
          <label className="field">
            By
            <input type="date" value={due} onChange={(e) => until(e.target.value)} />
          </label>
          {m.done && (
            <label className="field">
              Done on
              <input type="date" max={today} value={doneOn} onChange={(e) => on(e.target.value)} />
            </label>
          )}
        </div>
        <div className="line">
          <span className="quiet grow">
            Place {at + 1} of {all.length}
          </span>
          <Action aria-label="Earlier in the list" disabled={at === 0} onClick={() => move(-1)}>
            <ArrowUp size={16} aria-hidden="true" />
          </Action>
          <Action
            aria-label="Later in the list"
            disabled={at === all.length - 1}
            onClick={() => move(1)}
          >
            <ArrowDown size={16} aria-hidden="true" />
          </Action>
        </div>
        <div className="sheet-actions">
          <Action type="submit" tone="primary" disabled={!valid}>
            Save changes
          </Action>
          <Action
            tone="ghost"
            onClick={() => {
              if (!keep(all.filter((x) => x.id !== id))) return;
              close();
              useShellStore.getState().pushToast({
                message: `${m.title} removed`,
                undoLabel: 'Undo',
                onUndo: () => {
                  const now = named(model.newest(row).payload.milestones);
                  if (now.some((x) => x.id === id)) return;
                  keep([...now.slice(0, at), m, ...now.slice(at)]);
                },
              });
            }}
          >
            Remove
          </Action>
        </div>
      </form>
    </Sheet>
  );
}

export function Milestones({ model, row }: { model: Model; row: Row }) {
  const { payload: goal } = row;
  const { today } = model;
  const editable = model.canEdit(row);
  const [chosen, choose] = useState<string>();
  const all = named(goal.milestones);
  if (!all.length && (!editable || goal.state === 'Reached')) return null;
  const note = (m: Milestone) =>
    m.done
      ? m.doneOn && `Done ${short(m.doneOn)}`
      : m.due && `${m.due < today ? 'Planned for' : 'By'} ${short(m.due)}`;
  return (
    <section aria-label={`Milestones for ${goal.title}`} className="record-block">
      <Tip about="goals.milestones" name="milestones">
        <h3 className="eyebrow">Milestones</h3>
      </Tip>
      {all.map((m) => (
        <div className="removable" key={m.id}>
          <TickRow
            label={m.title}
            note={note(m) || undefined}
            on={m.done}
            disabled={!editable}
            set={(done) => tick(model, row, m.id ?? '', done)}
          />
          {editable && (
            <Action
              tone="ghost"
              aria-label={`Change milestone ${m.title}`}
              onClick={() => choose(m.id)}
            >
              <Pencil size={16} aria-hidden="true" />
            </Action>
          )}
        </div>
      ))}
      {editable && goal.state !== 'Reached' && (
        <QuickAdd
          label={`New milestone for ${goal.title}`}
          placeholder="Add a milestone"
          maxLength={140}
          add={(title) =>
            model.update(row, {
              milestones: [
                ...named(model.newest(row).payload.milestones),
                { id: entryId(), title, done: false },
              ],
            })
          }
        />
      )}
      {chosen && (
        <EditMilestone
          key={chosen}
          model={model}
          row={row}
          id={chosen}
          close={() => choose(undefined)}
        />
      )}
    </section>
  );
}
