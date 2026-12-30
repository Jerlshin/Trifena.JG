import { revise } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import { Comments, Sharing, Totals } from '@core/ui/Sharing';
import { Movable, Sort } from '@core/ui/Sort';
import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import { useDroppable } from '@dnd-kit/core';
import { formatLocalDate, getTodayLocalDate, isValidLocalDate } from '@shared/dates/localDate';
import { Command } from 'cmdk';
import { useEffect, useState } from 'react';
import { parse, type Repeat, type Stage, stages, type Task, transition } from './engine';

type Row = Item<Task>;
function useTasks() {
  const model = useItems<Task>('tasks');
  const today = getTodayLocalDate(model.profile.timezone);
  const order = ['high', 'normal', 'low'];
  const items = model.items.sort(
    (a, b) =>
      order.indexOf(a.payload.priority) - order.indexOf(b.payload.priority) ||
      a.payload.rank - b.payload.rank,
  );
  const due = items.filter(
    (i) => i.payload.due && i.payload.due <= today && i.payload.stage !== 'Done',
  );
  function move(i: Row, stage: Stage) {
    return model.update(i, transition(i.payload, stage, today));
  }
  return { ...model, items, due, today, move };
}
type Model = ReturnType<typeof useTasks>;
function Add({ model, done }: { model: Model; done?: () => void }) {
  const [text, set] = useState('');
  const task = parse(text, model.today, model.index);
  if (!model.canAdd) return null;
  return (
    <form
      className="line"
      onSubmit={(e) => {
        e.preventDefault();
        if (!task.title) return;
        void model.save(makeItem(model.uid, task, !model.mine));
        set('');
        done?.();
      }}
    >
      <input
        aria-label="New task"
        className="input grow"
        maxLength={240}
        placeholder="Call home tomorrow !high #family"
        value={text}
        onChange={(e) => set(e.target.value)}
      />
      <button className="action primary" type="submit" disabled={!task.title}>
        Add task
      </button>
    </form>
  );
}
export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Add model={useTasks()} done={onComplete} />;
}
function Card({ item, model, open }: { item: Row; model: Model; open?: (i: Row) => void }) {
  const t = item.payload;
  const assigned = model.people.find((m) => m.uid === t.assignee);
  const done = t.stage === 'Done';
  return (
    <div className="line rule">
      <button
        type="button"
        className="action"
        disabled={!model.canEdit(item)}
        aria-label={`Complete ${t.title}`}
        aria-pressed={done}
        onClick={() => void model.move(item, done ? 'Inbox' : 'Done')}
      >
        {done ? '✓' : '○'}
      </button>
      <button
        type="button"
        className="grow text-left min-h-11 cursor-pointer"
        onClick={() => (open ? open(item) : model.navigate('/p/tasks'))}
      >
        <strong>{t.title}</strong>
        <span className="block quiet">
          {[
            t.due && formatLocalDate(t.due),
            t.priority === 'high' ? 'High priority' : '',
            ...t.tags.map((s) => `#${s}`),
            t.repeat !== 'Never' ? t.repeat : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </button>
      {assigned && <span className="scope">{assigned.label}</span>}
    </div>
  );
}
export function Widget() {
  const model = useTasks();
  if (model.scope === 'summary_only') return <Totals plugin="tasks" />;
  return (
    <div className="widget stack">
      <span className="eyebrow">Focus</span>
      <h2>Today’s Top Focus</h2>
      {model.due.length ? (
        model.due.slice(0, 3).map((i) => <Card key={i.id} item={i} model={model} />)
      ) : (
        <p className="quiet">No tasks due in this list. Add “today” to set a date.</p>
      )}
      <Add model={model} />
      <button className="action" type="button" onClick={() => model.navigate('/p/tasks')}>
        Open tasks
      </button>
    </div>
  );
}
function Detail({ model, item, close }: { model: Model; item: Row; close: () => void }) {
  const [row, edit] = useState(item);
  const t = row.payload;
  const [sub, set] = useState('');
  const [error, fail] = useState('');
  const patch = (v: Partial<Task>) => edit({ ...row, payload: { ...t, ...v } });
  const save = async () => {
    try {
      await model.save(
        revise(row, { payload: { ...t, links: references(t.title, model.index, t.links) } }),
      );
      close();
    } catch {
      fail('This task changed. Reopen it to review the latest version.');
    }
  };
  return (
    <Sheet title="Task details" close={close}>
      {model.canEdit(item) ? (
        <>
          <label className="field">
            Title
            <input value={t.title} onChange={(e) => patch({ title: e.target.value })} />
          </label>
          <label className="field">
            Link an item
            <select value="" onChange={(e) => patch({ title: `${t.title} [[${e.target.value}]]` })}>
              <option value="">Choose a reference</option>
              {model.index
                .filter((i) => i.id !== item.id)
                .map((i) => (
                  <option key={i.id} value={i.title}>
                    {i.title}
                  </option>
                ))}
            </select>
          </label>
          <div className="line">
            <label className="field grow">
              Due
              <input
                type="date"
                value={t.due ?? ''}
                onChange={(e) =>
                  patch({
                    due: isValidLocalDate(e.target.value) ? e.target.value : null,
                    anchor: isValidLocalDate(e.target.value)
                      ? Number(e.target.value.slice(8))
                      : undefined,
                  })
                }
              />
            </label>
            <label className="field grow">
              Repeat
              <select
                value={t.repeat}
                onChange={(e) => patch({ repeat: e.target.value as Repeat })}
              >
                {['Never', 'Daily', 'Weekly', 'Monthly'].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label className="field grow">
              Priority
              <select value={t.priority} onChange={(e) => patch({ priority: e.target.value })}>
                {['high', 'normal', 'low'].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
          </div>
          {model.space.circle && (
            <label className="field">
              Assigned to
              <select value={t.assignee} onChange={(e) => patch({ assignee: e.target.value })}>
                <option value="">Anyone</option>
                {model.people.map((m) => (
                  <option key={m.id} value={m.uid}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {t.subtasks.map((s, i) => (
            <label key={s.title} className="line">
              <input
                type="checkbox"
                checked={s.done}
                onChange={() =>
                  patch({
                    subtasks: t.subtasks.map((v, j) => (i === j ? { ...v, done: !v.done } : v)),
                  })
                }
              />
              {s.title}
            </label>
          ))}
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              patch({ subtasks: [...t.subtasks, { title: sub, done: false }] });
              set('');
            }}
          >
            <input
              className="input grow"
              aria-label="Subtask"
              value={sub}
              onChange={(e) => set(e.target.value)}
            />
            <button
              type="submit"
              disabled={!sub.trim() || t.subtasks.some((s) => s.title === sub)}
              className="action"
            >
              Add subtask
            </button>
          </form>
          <Sharing item={row} edit={edit} />
          <div className="line">
            <button
              type="button"
              className="action primary grow"
              disabled={!t.title.trim()}
              onClick={() => void save()}
            >
              Save task
            </button>
            <button
              type="button"
              className="action"
              onClick={() => {
                model.trash(item);
                close();
              }}
            >
              Move to Trash
            </button>
          </div>
          {error}
        </>
      ) : (
        <p>{t.title}</p>
      )}
      <Related id={row.id} />
      {(model.space.circle || item.shared) && <Comments item={item} plugin="tasks" />}
    </Sheet>
  );
}
function Lane({ stage, model, open }: { stage: Stage; model: Model; open: (i: Row) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section ref={setNodeRef} className={isOver ? 'panel scope' : 'panel'}>
      <h2>{stage}</h2>
      {model.items
        .filter((i) => i.payload.stage === stage)
        .map((i) => (
          <Movable enabled={model.canEdit(i)} id={i.id} key={i.id} label={i.payload.title}>
            <Card model={model} item={i} open={open} />
          </Movable>
        ))}
    </section>
  );
}
export default function Tasks() {
  const model = useTasks();
  const [tab, view] = useState<'Today' | 'Upcoming' | 'Inbox' | 'Board'>('Inbox');
  const [current, open] = useState<Row>();
  const focused = model.focus?.id;
  const [seen, remember] = useState<string>();
  useEffect(() => {
    if (focused && focused !== seen) {
      const selected = model.items.find((i) => i.id === focused);
      if (selected) {
        open(selected);
        remember(focused);
      }
    }
  }, [focused, seen, model.items]);
  const list =
    tab === 'Today'
      ? model.due
      : tab === 'Upcoming'
        ? model.items
            .filter(
              (i) => i.payload.stage !== 'Done' && i.payload.due && i.payload.due > model.today,
            )
            .sort((a, b) => String(a.payload.due).localeCompare(String(b.payload.due)))
        : model.items.filter((i) => i.payload.stage === 'Inbox');
  if (model.scope === 'summary_only') return <Totals plugin="tasks" />;
  const ids = [...model.items.map((i) => i.id), ...stages];
  return (
    <div className="page">
      <p className="eyebrow">
        {model.space.title} · {formatLocalDate(model.today)}
      </p>
      <h1>Tasks &amp; Focus</h1>
      <Totals plugin="tasks" />
      <Add model={model} />
      <Tabs values={['Today', 'Upcoming', 'Inbox', 'Board'] as const} value={tab} set={view} />
      {tab === 'Board' ? (
        <div className="board">
          <Sort
            ids={ids}
            drop={(from, to) => {
              const i = model.items[from],
                dest = model.items[to];
              if (!i) return;
              const stage = dest?.payload.stage ?? stages[to - model.items.length];
              if (!stage) return;
              const task = transition(i.payload, stage, model.today);
              if (dest) {
                task.priority = dest.payload.priority;
                task.rank = dest.payload.rank + (from < to ? 1 : -1);
              }
              void model.update(i, task);
            }}
          >
            {stages.map((s) => (
              <Lane key={s} stage={s} model={model} open={open} />
            ))}
          </Sort>
        </div>
      ) : list.length ? (
        <div className="panel">
          {list.map((i) => (
            <Card key={i.id} item={i} model={model} open={open} />
          ))}
        </div>
      ) : (
        <Empty>Space to breathe. Nothing is waiting here.</Empty>
      )}
      {current && model.items.some((i) => i.id === current.id) && (
        <Detail key={current.id} item={current} model={model} close={() => open(undefined)} />
      )}
      {model.deleted.map(
        (i) =>
          model.canEdit(i) && (
            <button
              className="action"
              type="button"
              key={i.id}
              onClick={() =>
                void model.save(revise(i, { deletedAt: null, deletedBy: null, purgeAfter: null }))
              }
            >
              Restore {i.payload.title}
            </button>
          ),
      )}
    </div>
  );
}
export function Commands({ query, close }: { query: string; close: () => void }) {
  const model = useTasks();
  const t = parse(query, model.today, model.index);
  return t.title ? (
    <Command.Item
      value={`capture-task ${query}`}
      onSelect={() => {
        void model.save(makeItem(model.uid, t, !model.mine));
        close();
      }}
    >
      Create task · {t.title}
    </Command.Item>
  ) : null;
}
