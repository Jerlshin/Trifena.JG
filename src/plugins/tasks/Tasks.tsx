import { Tip } from '@core/guide/Tip';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import { useShellStore } from '@core/state/shellStore';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { Totals } from '@core/ui/Sharing';
import {
  DndContext,
  MouseSensor,
  pointerWithin,
  useDraggable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Dated } from '../../design-system/Dated';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Empty, Tabs } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import { type Name, useAddress } from './address';
import { Board } from './Board';
import { Bulk } from './Bulk';
import { Compose } from './Compose';
import { Detail, type Draft, Form, saveDraft, touched } from './Detail';
import { Entry } from './Entry';
import {
  byImportance,
  daysOf,
  type Filters,
  fits,
  groups,
  isOpen,
  isWaiting,
  noFilters,
  type Row,
  reschedule,
  sheet,
  startOf,
  type Task,
  upcoming,
} from './engine';
import { applied, Choices, FilterBar, SearchField } from './Filter';
import { Focus, Running } from './Focus';
import { Logbook } from './Logbook';
import { More } from './More';
import { Edge, Planner } from './Planner';
import { ProjectPage } from './Project';
import { dayName } from './parse';
import { useSession } from './session';
import { count, type Model, useTasks } from './useTasks';
import { WeekAhead } from './Week';

/** How long a finished line stays, struck through, before it leaves the sheet. */
const linger = 900;

export default function Tasks() {
  const model = useTasks();
  const address = useAddress();
  const laptop = useMedia('(min-width: 1024px)');
  const beside = useMedia('(min-width: 768px)');
  const { active, open: openId } = useOpenRecord(model, 'tasks');
  const { session, end } = useSession(model.uid);
  const [drafts] = useState(() => new Map<string, Draft>());
  const [asked, ask] = useState<string>();
  const [focused, focusOn] = useState<string>();
  const [chosen, choose] = useState<ReadonlySet<string>>();
  const last = useRef<string>(undefined);
  const [leaving, leave] = useState<ReadonlyMap<string, Row>>(new Map());
  const box = useRef<HTMLDivElement>(null);
  const { today, items, on, uid } = model;

  const planner = on('planner') && model.canAdd;
  const tabs = [
    'Today',
    'Upcoming',
    'Inbox',
    ...(on('board') ? ['Board' as const] : []),
    ...(on('logbook') ? ['Logbook' as const] : []),
  ] as const;
  const view = address.get('view');
  const tab = tabs.find((t) => t.toLowerCase() === view) ?? 'Today';
  const planning = planner && view === 'plan';

  const given = items.some((r) => r.payload.assignee === uid && isOpen(r.payload));
  const who = address.get('who') || (model.circle && !beside && given ? 'mine' : '');
  const filters: Filters = {
    ...noFilters,
    q: address.get('q'),
    who: who === 'mine' && model.circle ? who : '',
    only: address.get('only'),
    project: on('projects') ? address.get('project') : '',
    tag: address.get('tag'),
    area: address.get('area'),
    priority: address.get('priority'),
  };
  const now = applied({ model, filters });
  const wide =
    !!(filters.q || filters.project) || filters.only === 'waiting' || filters.only === 'nodate';
  const clear = () => address.clear({ who: model.circle ? 'all' : '' });
  const turn = (name: (typeof tabs)[number]) =>
    address.set({
      view: name === 'Today' ? '' : name.toLowerCase(),
      day: '',
      ...(wide ? { q: '', project: '', only: '' } : {}),
    });
  // A visit from a link or the search shows that task, whatever was here before.
  useEffect(() => {
    if (model.visit) focusOn(undefined);
  }, [model.visit]);
  const place = `${view} ${filters.project}`;
  useEffect(() => {
    if (place) choose(undefined);
  }, [place]);

  const shown = items.map((r) => leaving.get(r.id) ?? r);
  const fitting = shown.filter((r) => fits(r.payload, filters, uid, today));
  const { now: due, carried, doing } = sheet(fitting, today);
  const first = [...due, ...carried, ...doing].find((r) => !leaving.has(r.id));

  /** Unsaved words are kept before another task takes their place. */
  function put(id: string) {
    const draft = drafts.get(id);
    if (!draft || !touched(draft) || !draft.row.payload.title.trim()) return;
    if (!saveDraft(draft, model)) return;
    drafts.delete(id);
    useShellStore
      .getState()
      .pushToast({ message: `Your changes to “${draft.row.payload.title.trim()}” are saved.` });
  }
  function show(row: Row | undefined) {
    if (active && active.id !== row?.id) {
      if (beside) put(active.id);
      else drafts.delete(active.id);
    }
    openId(row?.id);
  }
  const start = (row: Row) => {
    if (active && beside) put(active.id);
    openId(undefined);
    focusOn(row.id);
  };
  const focus = on('focusTimer')
    ? (row: Row) => {
        if (model.may(row, { spent: {} })) start(row);
      }
    : undefined;

  useRoomVerbs(
    model.scope === 'summary_only'
      ? []
      : [
          model.canAdd && [
            'New task',
            () =>
              document.querySelector<HTMLInputElement>('#workspace .task-compose input')?.focus(),
          ],
          planner && ['Plan today', () => address.set({ view: 'plan', day: '' })],
          focus && first && ['Start focus', () => focus(active ?? first)],
          ...turns(tabs, turn),
        ],
  );
  if (model.scope === 'summary_only') return <Totals plugin="tasks" />;
  if (!model.ready && !items.length) return <Skeleton label="Opening tasks…" />;

  const task = focused ? items.find((r) => r.id === focused) : undefined;
  if (task && focus) return <Focus model={model} item={task} back={() => focusOn(undefined)} />;

  function finish(row: Row, done: boolean) {
    if (leaving.has(row.id)) return;
    if (!model.move(row, done ? 'Done' : 'Inbox') || !done) return;
    leave((was) => new Map(was).set(row.id, row));
    window.setTimeout(
      () =>
        leave((was) => {
          const next = new Map(was);
          next.delete(row.id);
          return next;
        }),
      linger,
    );
  }
  function pick(row: Row, range = false) {
    const ids = [...(box.current?.querySelectorAll<HTMLElement>('[data-task]') ?? [])].map(
      (node) => node.dataset.task ?? '',
    );
    const [a, b] = [ids.indexOf(last.current ?? ''), ids.indexOf(row.id)];
    const next = new Set(chosen);
    if (range && chosen?.size && a >= 0 && b >= 0)
      for (const id of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(id);
    else if (next.has(row.id)) next.delete(row.id);
    else next.add(row.id);
    last.current = row.id;
    choose(next);
  }
  const shared = {
    model,
    open: show,
    more: (row: Row) => ask(row.id),
    chosen,
    choose: pick,
  };
  const list = (rows: Row[], { dated = false, project = true } = {}) =>
    rows.map((r) => (
      <Carry key={r.id} row={r} enabled={laptop && !wide && !chosen && !leaving.has(r.id)}>
        <Entry
          {...shared}
          item={r}
          dated={dated}
          project={project}
          leaving={leaving.has(r.id)}
          current={beside && active?.id === r.id}
          finish={finish}
        />
      </Carry>
    ));
  /** What was just typed is always seen, so a filter that would hide it goes. */
  function added(t: Task) {
    const hiding = (Object.keys(noFilters) as (keyof Filters & Name)[]).filter(
      (name) => filters[name] && !fits(t, { ...noFilters, [name]: filters[name] }, uid, today),
    );
    const away = Object.fromEntries(hiding.map((name) => [name, name === 'who' ? 'all' : '']));
    const inbox = !startOf(t) && (planning || (!wide && ['Today', 'Upcoming'].includes(tab)));
    if (hiding.length || inbox)
      address.set({ ...away, ...(inbox ? { view: 'inbox', day: '' } : {}) });
    return inbox ? 'It is in the Inbox.' : undefined;
  }
  const compose = (
    <Compose
      explained
      model={model}
      within={filters.project ? { project: filters.project } : undefined}
      onAdded={added}
    />
  );
  const picked = isValidLocalDate(address.get('day')) ? (address.get('day') as Day) : undefined;
  const week = upcoming(fitting, today);
  const ahead = picked
    ? fitting.filter((r) => daysOf(r.payload, picked, picked).length).sort(byImportance)
    : week;
  const nothing = (title: string, words: string, more?: ReactNode) => (
    <Empty motif="swallows">
      <h2>{now.length ? 'Nothing matches these filters.' : title}</h2>
      <p>{now.length ? 'Try clearing a filter to see the rest of your tasks.' : words}</p>
      {now.length ? (
        <Action tone="tonal" onClick={clear}>
          Clear filters
        </Action>
      ) : (
        more
      )}
    </Empty>
  );

  function body() {
    if (filters.project)
      return (
        <ProjectPage
          key={filters.project}
          name={model.projects.find((p) => p.name === filters.project)?.name ?? filters.project}
          rows={fitting}
          all={projectRows(items, filters.project, uid, today)}
          model={model}
          list={(rows) => list(rows, { dated: true, project: false })}
          rename={(project) => address.set({ project })}
        />
      );
    if (wide) {
      const open = fitting.filter((r) => isOpen(r.payload)).sort(byStart);
      const done = fitting.filter((r) => !isOpen(r.payload));
      if (!fitting.length) return nothing('', '');
      return (
        <section className="stack" aria-label="Found tasks">
          <p className="quiet" role="status">
            {count(fitting.length)} found
            {done.length > 0 && `, ${done.length} of them finished`}.
          </p>
          <Long rows={open} list={(rows) => list(rows, { dated: true })} />
          {done.length > 0 && (
            <section className="chapter">
              <h2>Finished</h2>
              <Long rows={done.sort(newest)} list={(rows) => list(rows, { dated: true })} />
            </section>
          )}
        </section>
      );
    }
    if (tab === 'Board')
      return <Board rows={fitting} model={model} shared={{ ...shared, finish }} />;
    if (tab === 'Logbook')
      return (
        <Logbook
          rows={items.filter((r) => fits(r.payload, filters, uid, today))}
          model={model}
          address={address}
          filtered={!!now.length}
          open={show}
          clear={clear}
        />
      );
    if (tab === 'Upcoming')
      return (
        <div className="stack">
          {!laptop && week.length > 0 && (
            <WeekAhead rows={fitting} model={model} onDay={(day) => address.set({ day })} />
          )}
          {picked && (
            <p className="line">
              <span className="grow">
                {dayName(picked, today)}: {count(ahead.length)}
              </span>
              <Action onClick={() => address.set({ day: '' })}>Show every day</Action>
            </p>
          )}
          {ahead.length ? (
            <div className="task-days">
              {groups(ahead, (r) => picked ?? startOf(r.payload)).map(([day, rows]) => (
                <Dated key={day} day={day} today={today}>
                  {list(rows)}
                </Dated>
              ))}
            </div>
          ) : (
            !picked && nothing('Space to breathe.', 'Nothing is planned for later.')
          )}
        </div>
      );
    if (tab === 'Inbox') {
      const inbox = fitting
        .filter((r) => r.payload.stage === 'Inbox' && !isWaiting(r.payload, today))
        .sort(byImportance);
      return inbox.length ? (
        <section className="task-inbox" aria-label="Inbox">
          <Long rows={inbox} list={(rows) => list(rows, { dated: true })} />
        </section>
      ) : (
        nothing('Space to breathe.', 'Nothing is waiting here right now.')
      );
    }
    return (
      <TodaySheet
        model={model}
        rows={{ due, carried, doing }}
        list={list}
        fold={!beside}
        empty={nothing(
          'Nothing due. The sheet is yours.',
          'Choose something for today, or leave it as it is.',
          planner && (
            <Action tone="tonal" onClick={() => address.set({ view: 'plan' })}>
              Plan today
            </Action>
          ),
        )}
      />
    );
  }
  const current = asked ? items.find((r) => r.id === asked) : undefined;
  const pane = active && (
    <Detail beside={beside} id={active.id} close={() => show(undefined)}>
      <Form
        key={active.id}
        item={active}
        model={model}
        drafts={drafts}
        focus={focus}
        close={() => {
          openId(undefined);
          choose(undefined);
        }}
      />
    </Detail>
  );
  const running = on('focusTimer') && session;
  const here = running && session.root === model.space.root;
  const onIt = here ? items.find((r) => r.id === session.id) : undefined;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape ends choosing, as its button does
    <div
      className="page broad showcase"
      ref={box}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !chosen || e.defaultPrevented) return;
        e.preventDefault();
        choose(undefined);
      }}
    >
      <Heading
        room="tasks"
        title="Tasks"
        kicker={`${model.space.title} · ${formatLocalDate(today)}`}
        tip={<Tip about="tasks.room" name="Tasks" />}
      >
        <ModuleMenu pluginId="tasks">
          <Totals plugin="tasks" />
        </ModuleMenu>
      </Heading>
      <div className="page-stock">
        {running && (
          <Running
            session={session}
            title={
              onIt?.payload.title ??
              (here ? 'A task that is no longer here' : 'A task in another space')
            }
            open={onIt && (() => start(onIt))}
            end={end}
          />
        )}
        {planning ? (
          <>
            <Planner rows={items} model={model} back={() => address.set({ view: '' })} />
            {compose}
          </>
        ) : (
          <Drop
            drop={(id, day) => {
              const row = items.find((r) => r.id === id);
              if (row && model.may(row, reschedule(row.payload, day))) model.put(row, day);
            }}
          >
            {beside && compose}
            <div className="task-desk" data-open={beside && !!active} data-rail={laptop}>
              {laptop && (
                <aside className="task-rail" aria-label="Filters">
                  <SearchField address={address} q={filters.q} />
                  <Choices model={model} address={address} filters={filters} rows={items} />
                </aside>
              )}
              <div className="task-main">
                <Tabs values={tabs} value={wide ? ('' as (typeof tabs)[number]) : tab} set={turn} />
                <FilterBar
                  rail={laptop}
                  model={model}
                  address={address}
                  filters={filters}
                  rows={items}
                  clear={clear}
                />
                {body()}
              </div>
              {beside && pane}
              {laptop && !active && !wide && tab !== 'Board' && tab !== 'Logbook' && (
                <aside className="leaf task-glance" aria-label="Today at a glance">
                  {on('estimates') && (
                    <Edge
                      brief
                      tasks={[...due, ...carried, ...doing].map((r) => r.payload)}
                      model={model}
                    />
                  )}
                  <WeekAhead
                    drop
                    rows={fitting}
                    model={model}
                    onDay={(day) =>
                      address.set(day === today ? { view: '', day: '' } : { view: 'upcoming', day })
                    }
                  />
                  <div className="line">
                    {planner && (
                      <Action tone="tonal" onClick={() => address.set({ view: 'plan', day: '' })}>
                        Plan today
                      </Action>
                    )}
                    {focus && first && <Action onClick={() => focus(first)}>Start focus</Action>}
                  </div>
                </aside>
              )}
            </div>
            {!beside && !chosen && compose}
          </Drop>
        )}
        {chosen && (
          <Bulk
            rows={items.filter((r) => chosen.has(r.id))}
            model={model}
            end={() => choose(undefined)}
          />
        )}
      </div>
      {!beside && pane}
      {current && (
        <More
          key={current.id}
          item={current}
          model={model}
          focus={focus}
          choose={(row) => pick(row)}
          close={() => ask(undefined)}
        />
      )}
      <datalist id="task-projects">
        {model.projects.map((p) => (
          <option key={p.name} value={p.name} />
        ))}
      </datalist>
    </div>
  );
}
const newest = (a: Row, b: Row) =>
  (b.payload.doneOn ?? b.updatedAt).localeCompare(a.payload.doneOn ?? a.updatedAt);
const byStart = (a: Row, b: Row) =>
  (startOf(a.payload) ?? '9').localeCompare(startOf(b.payload) ?? '9') || byImportance(a, b);
const projectRows = (rows: Row[], project: string, uid: string, today: string) =>
  rows.filter((r) => fits(r.payload, { ...noFilters, project }, uid, today));

/** Long lists begin with a page, so a search through years draws at once. */
function Long({ rows, list }: { rows: Row[]; list: (rows: Row[]) => ReactNode }) {
  const [shown, more] = useState(60);
  return (
    <>
      <div className="entries">{list(rows.slice(0, shown))}</div>
      {rows.length > shown && (
        <Action className="start" onClick={() => more(shown + 100)}>
          Show more
        </Action>
      )}
    </>
  );
}
/** A row can be pulled onto a day of the week ahead with a mouse. Everyone else has its menu. */
function Carry({ row, enabled, children }: { row: Row; enabled: boolean; children: ReactNode }) {
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({
    id: row.id,
    disabled: !enabled,
  });
  return (
    <div
      ref={setNodeRef}
      className="task-carry"
      data-dragging={isDragging || undefined}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      {...(enabled ? listeners : {})}
    >
      {children}
    </div>
  );
}
function Drop({ drop, children }: { drop: (id: string, day: Day) => void; children: ReactNode }) {
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragEnd={({ active, over }) => {
        const day = String(over?.id ?? '');
        if (isValidLocalDate(day)) drop(String(active.id), day);
      }}
    >
      {children}
    </DndContext>
  );
}

function TodaySheet({
  model,
  rows: { due, carried, doing },
  list,
  fold,
  empty,
}: {
  model: Model;
  rows: { due: Row[]; carried: Row[]; doing: Row[] };
  list: (rows: Row[], how?: { dated?: boolean }) => ReactNode;
  /** On a phone what is carried over is folded under the day, with its number. */
  fold: boolean;
  empty: ReactNode;
}) {
  const { today } = model;
  const done = model.items.filter((r) => (r.payload.activity[today] ?? 0) > 0).length;
  const movable = carried.filter((r) => model.may(r, reschedule(r.payload, today)));
  const triage = (day: Day) =>
    model.many(
      movable,
      (t) => reschedule(t, day),
      (n) => `${count(n)} moved to ${dayName(day, today)}.`,
    );
  const buttons = movable.length > 0 && (
    <>
      <Action tone="tonal" onClick={() => triage(today)}>
        Move to Today
      </Action>
      <Action tone="ghost" onClick={() => triage(add(today, 1))}>
        Push to Tomorrow
      </Action>
    </>
  );
  const over = <div className="entries">{list(carried, { dated: true })}</div>;
  return (
    <div className="stack task-day">
      {due.length > 0 ? (
        <section className="chapter">
          <h2>Due today</h2>
          <div className="entries">{list(due)}</div>
        </section>
      ) : (
        !carried.length && !doing.length && empty
      )}
      {doing.length > 0 && (
        <section className="chapter">
          <h2>In hand</h2>
          <div className="entries">{list(doing)}</div>
        </section>
      )}
      {carried.length > 0 &&
        (fold ? (
          <details className="chapter" open={!due.length || undefined}>
            <summary>
              Carried over <span className="quiet">{carried.length}</span>
            </summary>
            <div className="line">{buttons}</div>
            {over}
          </details>
        ) : (
          <section className="chapter">
            <div className="chapter-line">
              <h2>Carried over</h2>
              {buttons}
            </div>
            <p className="quiet">From earlier days. Move them whenever you are ready.</p>
            {over}
          </section>
        ))}
      {done > 0 && (
        <p className="quiet task-kept" role="status">
          {count(done)} finished today.
        </p>
      )}
    </div>
  );
}
