import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Sharing, Totals } from '@core/ui/Sharing';
import { Movable, Sort } from '@core/ui/Sort';
import { TagInput } from '@core/ui/TagInput';
import { useDroppable } from '@dnd-kit/core';
import {
  addDaysLocalDate as addDays,
  type LocalDateString as Day,
  formatLocalDate,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { Command } from 'cmdk';
import { Play, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Dated } from '../../design-system/Dated';
import { Action, Heading, Problem } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { Tick } from '../../design-system/Tick';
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
      className="stack tight task-compose"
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
        <Action tone="primary" type="submit" disabled={!task.title}>
          Add task
        </Action>
      </div>
      {text.trim() && hasParsed && (
        <div className="chips" aria-live="polite">
          {task.due && <span className="pill accent">Due {formatLocalDate(task.due)}</span>}
          {task.priority !== 'normal' && (
            <span className={task.priority === 'high' ? 'pill warning' : 'pill'}>
              {task.priority} priority
            </span>
          )}
          {task.repeat !== 'Never' && <span className="pill">{task.repeat}</span>}
          {task.estimateMins && <span className="pill">{task.estimateMins}m</span>}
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

function summary(t: Task, today: string, dated = true) {
  const steps = t.subtasks.filter((s) => s.done).length;
  const late = t.stage !== 'Done' && t.due && t.due < today;
  return [
    dated && t.due && (late ? `Carried from ${formatLocalDate(t.due)}` : formatLocalDate(t.due)),
    t.priority === 'high' ? 'High priority' : '',
    t.estimateMins ? `${t.estimateMins}m` : '',
    t.subtasks.length ? `${steps}/${t.subtasks.length} steps` : '',
    ...t.tags.map((s) => `#${s}`),
    t.repeat !== 'Never' ? t.repeat : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
/** The compact dashboard line. The module page has room for `Entry`. */
function Card({ item, model }: { item: Row; model: Model }) {
  const t = item.payload;
  const done = t.stage === 'Done';
  const assigned = model.people.find((m) => m.uid === t.assignee);
  return (
    <div className="line rule">
      <Action
        tone="ghost"
        disabled={!model.canEdit(item)}
        aria-label={`Complete ${t.title}`}
        aria-pressed={done}
        onClick={() => void model.move(item, done ? 'Inbox' : 'Done')}
      >
        {done ? '✓' : '○'}
      </Action>
      <button
        type="button"
        className="task-link"
        onClick={() => model.navigate(`/p/tasks/item/${item.id}`)}
      >
        <strong className={done ? 'struck' : ''}>{t.title}</strong>
        <span className="quiet">{summary(t, model.today)}</span>
      </button>
      {assigned && <span className="pill shared">{assigned.label}</span>}
    </div>
  );
}
function Entry({
  item,
  model,
  open,
  dated,
  next,
}: {
  item: Row;
  model: Model;
  open: (i: Row) => void;
  dated?: boolean;
  /** On the board, a tap moves a card on without dragging. */
  next?: Stage;
}) {
  const t = item.payload;
  const done = t.stage === 'Done';
  const assigned = model.people.find((m) => m.uid === t.assignee);
  const note = summary(t, model.today, dated);
  return (
    <div className="entry" data-priority={done ? undefined : t.priority}>
      <Tick
        label={`Complete ${t.title}`}
        on={done}
        disabled={!model.canEdit(item)}
        set={(on) => void model.move(item, on ? 'Done' : 'Inbox')}
      />
      <button type="button" className="entry-name" onClick={() => open(item)}>
        <strong className={done ? 'struck' : ''}>{t.title}</strong>
        {note && <small>{note}</small>}
      </button>
      {assigned && <span className="pill shared">{assigned.label}</span>}
      {next && model.canEdit(item) && (
        <Action
          tone="ghost"
          aria-label={`Move ${t.title} to ${next}`}
          onClick={() => void model.move(item, next)}
        >
          {next}
        </Action>
      )}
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
      <Action onClick={() => model.navigate('/p/tasks')}>Open tasks</Action>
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
    <section className="focus-timer" aria-label="Focus timer">
      <div className="grow">
        <p className="eyebrow">Focus</p>
        <p className="lead">{title}</p>
      </div>
      <strong className="amount" role="timer">
        {mins}:{secs}
      </strong>
      <div className="line">
        <Action tone="primary" onClick={() => setRunning(!running)}>
          {running ? (
            <Square size={14} aria-hidden="true" />
          ) : (
            <Play size={14} aria-hidden="true" />
          )}
          {running ? 'Pause' : 'Start 25m'}
        </Action>
        {seconds !== 25 * 60 && (
          <Action
            tone="ghost"
            onClick={() => {
              setRunning(false);
              setSeconds(25 * 60);
            }}
          >
            Reset
          </Action>
        )}
      </div>
    </section>
  );
}

function Detail({ model, item, close }: { model: Model; item: Row; close: () => void }) {
  const [opened] = useState(item);
  const [row, edit] = useState(item);
  const t = row.payload;
  const [sub, set] = useState('');
  const [error, fail] = useState('');
  const ctx = model.context('tasks');
  const showTimer = featureEnabled(ctx.settings, 'focusTimer', true);
  const patch = (v: Partial<Task>) => edit({ ...row, payload: { ...t, ...v } });
  const save = async () => {
    try {
      const saved = model.edit(opened, {
        ...row,
        payload: {
          ...t,
          links: references(`${t.title}\n${t.notes ?? ''}`, model.index, t.links, model.space.root),
        },
      });
      if (!saved) return fail('This task changed. Reopen it to review the latest version.');
      await saved;
      close();
    } catch {
      fail('This task could not be saved. Check your access or your connection.');
    }
  };
  return (
    <Sheet stowable title="Task details" close={close}>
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
                  <option key={`${i.pluginId}:${i.id}`} value={i.title}>
                    {i.title}
                  </option>
                ))}
            </select>
          </label>
          <div className="controls">
            <label className="field">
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
            <label className="field">
              Stage
              <select
                value={t.stage}
                onChange={(e) =>
                  edit({
                    ...row,
                    payload: transition(t, e.target.value as Stage, model.today),
                  })
                }
              >
                {stages.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label className="field">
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
            <label className="field">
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
          <section className="record-block" aria-label="Steps">
            <h3 className="eyebrow">Steps</h3>
            {t.subtasks.map((s, i) => (
              <label key={s.title} className="check-line">
                <input
                  type="checkbox"
                  checked={s.done}
                  onChange={() =>
                    patch({
                      subtasks: t.subtasks.map((v, j) => (i === j ? { ...v, done: !v.done } : v)),
                    })
                  }
                />
                <span className={s.done ? 'struck' : ''}>{s.title}</span>
              </label>
            ))}
            <form
              className="line one-row"
              onSubmit={(e) => {
                e.preventDefault();
                patch({ subtasks: [...t.subtasks, { title: sub.trim(), done: false }] });
                set('');
              }}
            >
              <input
                className="input grow"
                aria-label="Subtask"
                placeholder="A smaller first step"
                value={sub}
                onChange={(e) => set(e.target.value)}
              />
              <Action
                type="submit"
                disabled={!sub.trim() || t.subtasks.some((s) => s.title === sub.trim())}
              >
                Add subtask
              </Action>
            </form>
          </section>
          <Sharing item={row} edit={edit} />
          {error && <Problem>{error}</Problem>}
          <div className="sheet-actions">
            <Action tone="primary" disabled={!t.title.trim()} onClick={() => void save()}>
              Save task
            </Action>
            <Action
              tone="danger"
              onClick={() => {
                model.trash(item);
                close();
              }}
            >
              Move to Trash
            </Action>
          </div>
        </>
      ) : (
        <>
          <p className="lead">{t.title}</p>
          <p className="quiet">{summary(t, model.today)}</p>
          {t.notes && <p className="record-text">{t.notes}</p>}
        </>
      )}
      <Related id={row.id} pluginId="tasks" />
      {(model.space.circle || item.shared) && <Comments item={item} plugin="tasks" />}
    </Sheet>
  );
}

function Lane({ stage, model, open }: { stage: Stage; model: Model; open: (i: Row) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const rows = model.items.filter((i) => i.payload.stage === stage);
  return (
    <section ref={setNodeRef} className="lane" data-over={isOver} aria-label={`${stage} lane`}>
      <h2>
        {stage} <span className="quiet">{rows.length}</span>
      </h2>
      {rows.slice(0, stage === 'Done' ? 20 : 100).map((i) => (
        <Movable enabled={model.canEdit(i)} id={i.id} key={i.id} label={i.payload.title}>
          <Entry
            model={model}
            item={i}
            open={open}
            dated
            next={stage === 'Inbox' ? 'Doing' : undefined}
          />
        </Movable>
      ))}
      {rows.length === 0 && <p className="quiet">Nothing here. Drag a card in, or let it be.</p>}
    </section>
  );
}
/** The last day a finished task was worked on. Older records without activity use their due date. */
function finishedOn(t: Task, updated: string) {
  const day = Object.keys(t.activity).sort().at(-1) ?? t.due ?? updated.slice(0, 10);
  return isValidLocalDate(day) ? day : null;
}
function byDay(rows: Row[], day: (row: Row) => Day | null) {
  const groups = new Map<Day, Row[]>();
  for (const row of rows) {
    const key = day(row);
    if (key) groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups];
}

export default function Tasks() {
  const model = useTasks();
  const ctx = model.context('tasks');
  const showBoard = featureEnabled(ctx.settings, 'board', true);
  const showLogbook = featureEnabled(ctx.settings, 'logbook', true);
  const showTimer = featureEnabled(ctx.settings, 'focusTimer', true);
  const availableTabs = [
    'Today',
    'Upcoming',
    'Inbox',
    ...(showBoard ? (['Board'] as const) : []),
    ...(showLogbook ? (['Logbook'] as const) : []),
  ] as const;
  type TabName = (typeof availableTabs)[number];

  const [chosen, view] = useState<TabName>('Today');
  const tab: TabName = availableTabs.find((t) => t === chosen) ?? 'Today';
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

  useRoomVerbs(
    model.scope === 'summary_only'
      ? []
      : [
          model.canAdd && [
            'New task',
            () =>
              document.querySelector<HTMLInputElement>('#workspace .task-compose input')?.focus(),
          ],
          ...turns(availableTabs, view),
        ],
  );
  if (model.scope === 'summary_only') return <Totals plugin="tasks" />;
  const { today } = model;
  const allTags = [...new Set(model.items.flatMap((i) => i.payload.tags))].sort();
  const shown = model.items.filter(
    (i) =>
      (!tagFilter || i.payload.tags.includes(tagFilter)) &&
      (!priorityFilter || i.payload.priority === priorityFilter),
  );
  const waiting = shown.filter((i) => i.payload.stage !== 'Done');
  const carried = waiting.filter((i) => i.payload.due && i.payload.due < today);
  const now = waiting.filter((i) => i.payload.due === today);
  const list =
    tab === 'Upcoming'
      ? waiting
          .filter((i) => i.payload.due && i.payload.due > today)
          .sort((a, b) => String(a.payload.due).localeCompare(String(b.payload.due)))
      : tab === 'Logbook'
        ? shown
            .filter((i) => i.payload.stage === 'Done')
            .sort((a, b) =>
              String(finishedOn(b.payload, b.updatedAt)).localeCompare(
                String(finishedOn(a.payload, a.updatedAt)),
              ),
            )
        : tab === 'Inbox'
          ? waiting.filter((i) => i.payload.stage === 'Inbox')
          : [...carried, ...now];
  const ids = [...model.items.map((i) => i.id), ...stages];
  const first = now[0] ?? carried[0];
  const triageOverdue = (due: Day) => {
    for (const item of carried) if (model.canEdit(item)) void model.update(item, { due });
  };
  const rows = (items: Row[], dated = false) =>
    items.map((i) => <Entry key={i.id} item={i} model={model} open={open} dated={dated} />);

  return (
    <div className="page broad showcase tasks">
      <Heading title="Tasks" kicker={`${model.space.title} · ${formatLocalDate(today)}`}>
        <ModuleMenu pluginId="tasks">
          <Totals plugin="tasks" />
        </ModuleMenu>
      </Heading>
      <div className="page-stock">
        <Add
          model={model}
          onAdded={(added) => {
            if (!added.due && tab === 'Today') view('Inbox');
          }}
        />
        <Tabs values={availableTabs} value={tab} set={view} />

        {(allTags.length > 0 || model.items.length > 3) && tab !== 'Board' && (
          <div className="filters">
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
            {(tagFilter || priorityFilter) && (
              <Action
                tone="ghost"
                onClick={() => {
                  setTagFilter('');
                  setPriorityFilter('');
                }}
              >
                Clear filters
              </Action>
            )}
          </div>
        )}

        {tab === 'Board' ? (
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs keyboard focus
          <section className="lanes" aria-label="Board" tabIndex={0}>
            <Sort
              ids={ids}
              drop={(from, to) => {
                const i = model.items[from];
                const dest = model.items[to];
                if (!i) return;
                const stage = dest?.payload.stage ?? stages[to - model.items.length];
                if (!stage) return;
                const task = transition(i.payload, stage, today);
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
          </section>
        ) : list.length === 0 ? (
          <Empty motif="hill">
            <h2>
              {tagFilter || priorityFilter
                ? 'Nothing matches these filters.'
                : tab === 'Logbook'
                  ? 'A fresh logbook.'
                  : 'Space to breathe.'}
            </h2>
            <p>
              {tagFilter || priorityFilter
                ? 'Try clearing a filter to see the rest of your tasks.'
                : tab === 'Logbook'
                  ? 'Finished tasks will collect here, by day.'
                  : 'Nothing is waiting here right now.'}
            </p>
            {(tagFilter || priorityFilter) && (
              <Action
                tone="tonal"
                onClick={() => {
                  setTagFilter('');
                  setPriorityFilter('');
                }}
              >
                Clear filters
              </Action>
            )}
          </Empty>
        ) : tab === 'Upcoming' || tab === 'Logbook' ? (
          <div className="task-days">
            {byDay(list, (i) =>
              tab === 'Upcoming' ? i.payload.due : finishedOn(i.payload, i.updatedAt),
            ).map(([day, items]) => (
              <Dated key={day} day={day} today={today}>
                {rows(items)}
              </Dated>
            ))}
          </div>
        ) : tab === 'Inbox' ? (
          <section className="entries task-inbox" aria-label="Inbox">
            {rows(list, true)}
          </section>
        ) : (
          <div className="spread today">
            <div className="stack">
              {now.length > 0 && (
                <section className="chapter">
                  <h2>Due today</h2>
                  <div className="entries">{rows(now)}</div>
                </section>
              )}
              {carried.length > 0 && (
                <section className="chapter">
                  <div className="chapter-line">
                    <h2>Carried over</h2>
                    {model.canAdd && (
                      <>
                        <Action tone="tonal" onClick={() => triageOverdue(today)}>
                          Move to Today
                        </Action>
                        <Action tone="ghost" onClick={() => triageOverdue(addDays(today, 1))}>
                          Push to Tomorrow
                        </Action>
                      </>
                    )}
                  </div>
                  <p className="quiet">From earlier days. Move them whenever you are ready.</p>
                  <div className="entries">{rows(carried, true)}</div>
                </section>
              )}
            </div>
            <aside className="leaf focus-well" aria-label="Today at a glance">
              {showTimer && first && <FocusTimer key={first.id} title={first.payload.title} />}
              <p className="quiet">
                {list.length} waiting
                {list.some((i) => i.payload.estimateMins) &&
                  ` · about ${list.reduce((n, i) => n + (i.payload.estimateMins ?? 0), 0)} minutes`}
              </p>
            </aside>
          </div>
        )}
        <LoadMoreBar pluginId="tasks" />
      </div>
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
