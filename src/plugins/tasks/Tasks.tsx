import { LoadMoreBar } from '@core/connections/Spaces';
import { revise } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Sharing, Totals } from '@core/ui/Sharing';
import { Movable, Sort } from '@core/ui/Sort';
import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import { TagInput } from '@core/ui/TagInput';
import { useDroppable } from '@dnd-kit/core';
import {
  addDaysLocalDate as addDays,
  formatLocalDate,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { Command } from 'cmdk';
import { Play, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { parse, type Repeat, type Stage, stages, type Task, transition } from './engine';

type Row = Item<Task>;

function useTasks() {
  const model = useItems<Task>('tasks');
  const today = getTodayLocalDate(model.profile.timezone);
  const order = ['high', 'normal', 'low'];
  const items = [...model.items].sort(
    (a, b) =>
      order.indexOf(a.payload.priority) - order.indexOf(b.payload.priority) ||
      a.payload.rank - b.payload.rank,
  );
  const due = items.filter(
    (i) => i.payload.due && i.payload.due <= today && i.payload.stage !== 'Done',
  );
  const overdue = due.filter((i) => i.payload.due && i.payload.due < today);
  function move(i: Row, stage: Stage) {
    return model.update(i, transition(i.payload, stage, today));
  }
  return { ...model, items, due, overdue, today, move };
}

type Model = ReturnType<typeof useTasks>;

function Add({
  model,
  done,
  onAdded,
}: {
  model: Model;
  done?: () => void;
  onAdded?: (task: Task) => void;
}) {
  const [text, set] = useState('');
  const task = parse(text, model.today, model.index);
  if (!model.canAdd) return null;
  const hasParsed =
    Boolean(task.due) ||
    task.priority !== 'normal' ||
    task.repeat !== 'Never' ||
    task.tags.length > 0 ||
    Boolean(task.estimateMins);

  return (
    <form
      className="stack tight"
      onSubmit={(e) => {
        e.preventDefault();
        if (!task.title) return;
        void model.save(makeItem(model.uid, task, !model.mine));
        onAdded?.(task);
        set('');
        done?.();
      }}
    >
      <div className="line">
        <input
          aria-label="New task"
          className="input grow"
          maxLength={240}
          placeholder="Call home fri !high #family 15m"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <button className="action primary" type="submit" disabled={!task.title}>
          Add task
        </button>
      </div>
      {text.trim() && hasParsed && (
        <div className="chips" aria-live="polite">
          {task.due && <span className="pill accent">Due {formatLocalDate(task.due)}</span>}
          {task.priority !== 'normal' && (
            <span className={`pill ${task.priority === 'high' ? 'warning' : 'neutral'}`}>
              {task.priority} priority
            </span>
          )}
          {task.repeat !== 'Never' && <span className="pill">{task.repeat}</span>}
          {task.estimateMins && <span className="pill tabular-nums">{task.estimateMins}m</span>}
          {task.tags.map((t) => (
            <span key={t} className="pill">
              #{t}
            </span>
          ))}
        </div>
      )}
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
  const isOverdue = !done && t.due && t.due < model.today;
  const subDone = t.subtasks.filter((s) => s.done).length;
  return (
    <div className="line rule">
      <button
        type="button"
        className="action ghost"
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
        onClick={() => (open ? open(item) : model.navigate(`/p/tasks/item/${item.id}`))}
      >
        <strong className={done ? 'struck' : ''}>{t.title}</strong>
        <span className="block quiet">
          {[
            t.due &&
              (isOverdue ? `Carried from ${formatLocalDate(t.due)}` : formatLocalDate(t.due)),
            t.priority === 'high' ? 'High priority' : '',
            t.estimateMins ? `${t.estimateMins}m` : '',
            t.subtasks.length ? `${subDone}/${t.subtasks.length} steps` : '',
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

export function Widget({ config }: { config?: Record<string, unknown> } = {}) {
  const model = useTasks();
  if (model.scope === 'summary_only') return <Totals plugin="tasks" />;
  const ctx = model.context('tasks');
  const tagFilter =
    typeof config?.filter === 'string' && config.filter
      ? config.filter.replace(/^#/, '').toLowerCase()
      : '';
  const customTitle = typeof config?.label === 'string' && config.label ? config.label : '';
  const list = model.due
    .filter((i) => !tagFilter || i.payload.tags.includes(tagFilter))
    .slice(0, ctx.lowBattery ? 2 : 4);
  return (
    <div className="widget stack">
      <span className="eyebrow">Focus</span>
      <h2>{customTitle || 'Today’s Top Focus'}</h2>
      {list.length ? (
        list.map((i) => <Card key={i.id} item={i} model={model} />)
      ) : (
        <p className="quiet">No tasks due right now. Add “today” or “fri” to schedule one.</p>
      )}
      <Add model={model} />
      <button className="action" type="button" onClick={() => model.navigate('/p/tasks')}>
        Open tasks
      </button>
    </div>
  );
}

function FocusTimer({ title }: { title: string }) {
  const [seconds, setSeconds] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSeconds((s) => {
        if (s <= 1) {
          setRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
  const secs = String(seconds % 60).padStart(2, '0');
  return (
    <div className="line scope">
      <span className="grow tabular-nums">
        Focus on {title}:{' '}
        <strong>
          {mins}:{secs}
        </strong>
      </span>
      <button type="button" className="action primary" onClick={() => setRunning(!running)}>
        {running ? <Square size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
        {running ? 'Pause' : 'Start 25m'}
      </button>
      {seconds !== 25 * 60 && (
        <button
          type="button"
          className="action ghost"
          onClick={() => {
            setRunning(false);
            setSeconds(25 * 60);
          }}
        >
          Reset
        </button>
      )}
    </div>
  );
}

function Detail({ model, item, close }: { model: Model; item: Row; close: () => void }) {
  const [row, edit] = useState(item);
  const t = row.payload;
  const [sub, set] = useState('');
  const [error, fail] = useState('');
  const ctx = model.context('tasks');
  const showTimer = featureEnabled(ctx.settings, 'focusTimer', true);
  const patch = (v: Partial<Task>) => edit({ ...row, payload: { ...t, ...v } });
  const save = async () => {
    try {
      await model.save(
        revise(row, {
          payload: {
            ...t,
            links: references(
              `${t.title}\n${t.notes ?? ''}`,
              model.index,
              t.links,
              model.space.root,
            ),
          },
        }),
      );
      close();
    } catch {
      fail('This task changed. Reopen it to review the latest version.');
    }
  };
  return (
    <Sheet title="Task details" close={close}>
      {showTimer && t.stage !== 'Done' && <FocusTimer title={t.title} />}
      {model.canEdit(item) ? (
        <>
          <label className="field">
            Title
            <input value={t.title} onChange={(e) => patch({ title: e.target.value })} />
          </label>
          <label className="field">
            Notes &amp; context
            <textarea
              maxLength={4000}
              placeholder="Confirmation number, details, or [[links]]…"
              value={t.notes ?? ''}
              onChange={(e) => patch({ notes: e.target.value })}
            />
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
          <TagInput value={t.tags} onChange={(tags) => patch({ tags })} />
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
              className="action danger"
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
      <Related id={row.id} pluginId="tasks" />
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
        .slice(0, stage === 'Done' ? 20 : 100)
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
  const ctx = model.context('tasks');
  const showBoard = featureEnabled(ctx.settings, 'board', true);
  const showLogbook = featureEnabled(ctx.settings, 'logbook', true);
  const availableTabs = [
    'Today',
    'Upcoming',
    'Inbox',
    ...(showBoard ? (['Board'] as const) : []),
    ...(showLogbook ? (['Logbook'] as const) : []),
  ] as const;
  type TabName = (typeof availableTabs)[number];

  const [tab, view] = useState<TabName>('Today');
  const [tagFilter, setTagFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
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

  const allTags = [...new Set(model.items.flatMap((i) => i.payload.tags))].sort();
  const matchesFilter = (i: Row) =>
    (!tagFilter || i.payload.tags.includes(tagFilter)) &&
    (!priorityFilter || i.payload.priority === priorityFilter);

  const list =
    tab === 'Today'
      ? model.due.filter(matchesFilter)
      : tab === 'Upcoming'
        ? model.items
            .filter(
              (i) =>
                i.payload.stage !== 'Done' &&
                i.payload.due &&
                i.payload.due > model.today &&
                matchesFilter(i),
            )
            .sort((a, b) => String(a.payload.due).localeCompare(String(b.payload.due)))
        : tab === 'Logbook'
          ? model.items.filter((i) => i.payload.stage === 'Done' && matchesFilter(i))
          : model.items.filter((i) => i.payload.stage === 'Inbox' && matchesFilter(i));

  if (model.scope === 'summary_only') return <Totals plugin="tasks" />;
  const ids = [...model.items.map((i) => i.id), ...stages];

  const triageOverdue = (targetDate: ReturnType<typeof getTodayLocalDate>) => {
    for (const item of model.overdue) {
      if (model.canEdit(item)) void model.update(item, { due: targetDate });
    }
  };

  return (
    <div className="page">
      <p className="eyebrow">
        {model.space.title} · {formatLocalDate(model.today)}
      </p>
      <div className="line">
        <h1 className="grow">Tasks &amp; Focus</h1>
        <ModuleMenu pluginId="tasks" />
      </div>
      <Totals plugin="tasks" />
      <Add
        model={model}
        onAdded={(added) => {
          if (!added.due && tab === 'Today') view('Inbox');
        }}
      />
      <Tabs values={availableTabs} value={tab} set={view} />

      {(allTags.length > 0 || model.items.length > 3) && tab !== 'Board' && (
        <div className="line">
          <select
            className="input"
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="">All priorities</option>
            <option value="high">High priority</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>
          {allTags.length > 0 && (
            <select
              className="input"
              aria-label="Filter by tag"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
            >
              <option value="">All tags</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {tab === 'Today' && model.overdue.length > 0 && model.canAdd && (
        <div className="line scope">
          <span className="grow">
            {model.overdue.length} carried over from earlier — move them gently whenever ready.
          </span>
          <button type="button" className="action tonal" onClick={() => triageOverdue(model.today)}>
            Move to Today
          </button>
          <button
            type="button"
            className="action ghost"
            onClick={() => triageOverdue(addDays(model.today, 1))}
          >
            Push to Tomorrow
          </button>
        </div>
      )}

      {tab === 'Board' ? (
        <div className="board">
          <Sort
            ids={ids}
            drop={(from, to) => {
              const i = model.items[from];
              const dest = model.items[to];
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
      <LoadMoreBar pluginId="tasks" />
      {current && model.items.some((i) => i.id === current.id) && (
        <Detail key={current.id} item={current} model={model} close={() => open(undefined)} />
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
