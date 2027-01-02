import { useSpace } from '@core/connections/Spaces';
import { Tip } from '@core/guide/Tip';
import type { TimelineEvent } from '@core/plugins/types';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate,
} from '@shared/dates/localDate';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Gauge } from '../../design-system/Gauge';
import { Action } from '../../design-system/Primitives';
import { useMedia } from '../../design-system/useMedia';
import { details } from './Entry';
import {
  candidates,
  capacity,
  capacityWords,
  freeTime,
  planned,
  type Row,
  reschedule,
  sheet,
  span,
  startOf,
  type Task,
  weekday,
} from './engine';
import { dayName } from './parse';
import type { Model } from './useTasks';

/** Takes a task off today: back to its own day, or on to tomorrow when it was due by now. */
function later(t: Task, model: Model): Partial<Task> {
  return t.due && t.due > model.today && t.from
    ? { from: undefined }
    : reschedule(t, add(model.today, 1));
}
const names = {
  carried: 'Carried over',
  due: 'Coming up',
  waiting: 'Waiting',
  undated: 'Without a day',
} as const;

/**
 * Once in the morning: what could be done on one side, what will be done today on the other. All of
 * it works by keys, and the keys are written on the page.
 */
export function Planner({ rows, model, back }: { rows: Row[]; model: Model; back: () => void }) {
  const { today } = model;
  // Under each other, the day itself comes first.
  const beside = useMedia('(min-width: 768px)');
  const estimates = model.on('estimates');
  const parts = candidates(rows, today);
  const { now, doing } = sheet(rows, today);
  const chosen = [...now, ...doing];
  const box = useRef<HTMLElement>(null);
  const typed = useRef<{ id: string; text: string; timer: number }>(undefined);
  const [said, say] = useState('');
  const [typing, show] = useState<{ id: string; text: string }>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  useEffect(() => () => window.clearTimeout(typed.current?.timer), []);

  const stops = () => [...(box.current?.querySelectorAll<HTMLButtonElement>('[data-plan]') ?? [])];
  /** The row that takes the focus once the one that had it stands on the other side. */
  const wanted = useRef<string>(undefined);
  useLayoutEffect(() => {
    const button = wanted.current && stops().find((b) => b.dataset.plan === wanted.current);
    if (button && document.activeElement !== button) button.focus();
  });
  const find = (id: string | undefined) => rows.find((r) => r.id === id);
  function shift(row: Row) {
    const on = chosen.some((r) => r.id === row.id);
    const patch = on ? later(row.payload, model) : planned(row.payload, today);
    if (!model.may(row, patch)) return;
    // The next one in the list takes the focus, so the same key can be pressed again.
    const all = stops().map((b) => b.dataset.plan);
    const at = all.indexOf(row.id);
    const next = all[at + 1] ?? all[at - 1];
    // It also takes a change back, so no notice covers the page.
    if (!model.update(row, patch)) return;
    wanted.current = next;
    say(
      on
        ? patch.due
          ? `“${row.payload.title}” is for tomorrow.`
          : `“${row.payload.title}” is off today’s sheet.`
        : `“${row.payload.title}” is on today’s sheet.`,
    );
  }
  /** Digits become minutes a moment after the last one, so 4 and 5 make 45. */
  function settle() {
    const last = typed.current;
    typed.current = undefined;
    show(undefined);
    if (!last) return;
    window.clearTimeout(last.timer);
    const row = find(last.id);
    const minutes = Math.min(480, Number(last.text));
    if (row && model.canEdit(row)) void model.update(row, { estimateMins: minutes || undefined });
  }
  function onKeyDown(e: KeyboardEvent) {
    wanted.current = undefined;
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault();
      settle();
      back();
      return;
    }
    const here = (e.target as HTMLElement).closest<HTMLElement>('[data-plan]');
    if (!here || e.ctrlKey || e.metaKey || e.altKey) return;
    const all = stops();
    const at = all.indexOf(here as HTMLButtonElement);
    const id = here.dataset.plan ?? '';
    if (e.key === 'j' || e.key === 'k') {
      e.preventDefault();
      settle();
      all[Math.max(0, Math.min(all.length - 1, at + (e.key === 'j' ? 1 : -1)))]?.focus();
    } else if (e.key === 't') {
      e.preventDefault();
      settle();
      const row = find(id);
      if (row) shift(row);
    } else if (/^\d$/.test(e.key) && estimates) {
      e.preventDefault();
      if (typed.current && typed.current.id !== id) settle();
      window.clearTimeout(typed.current?.timer);
      const text = `${typed.current?.text ?? ''}${e.key}`.slice(-3);
      typed.current = { id, text, timer: window.setTimeout(settle, 900) };
      show({ id, text });
    } else if (e.key === 'Enter' && typed.current) {
      e.preventDefault();
      settle();
    }
  }
  const line = (row: Row, on: boolean) => {
    const t = row.payload;
    const patch = on ? later(t, model) : planned(t, today);
    const word = on ? (patch.due ? 'Tomorrow' : 'Take off') : 'Today';
    return (
      <li key={row.id} className="entry">
        <button
          type="button"
          className="entry-name"
          data-plan={row.id}
          aria-keyshortcuts="t"
          onClick={() => shift(row)}
          disabled={!model.may(row, patch)}
        >
          <strong>{t.title}</strong>
          <small>
            {typing?.id === row.id
              ? `${typing.text} min`
              : details(t, model, { dated: startOf(t) !== today }) ||
                (estimates ? 'No estimate' : '')}
          </small>
        </button>
        <Action
          tone="ghost"
          tabIndex={-1}
          aria-label={`${word}: ${t.title}`}
          disabled={!model.may(row, patch)}
          onClick={() => shift(row)}
        >
          {on ? (
            word
          ) : (
            <>
              {word}
              <ArrowRight size={16} aria-hidden="true" />
            </>
          )}
        </Action>
      </li>
    );
  };
  const left = (Object.keys(names) as (keyof typeof names)[]).filter((k) => parts[k].length);
  const could = (
    <section className="stack" aria-label="What could be done">
      {left.length ? (
        left.map((key) => (
          <section key={key} className="chapter" aria-label={names[key]}>
            <h3>
              {names[key]} <span className="quiet">{parts[key].length}</span>
            </h3>
            <ul className="entries">{parts[key].slice(0, 30).map((row) => line(row, false))}</ul>
            {parts[key].length > 30 && (
              <p className="quiet">The first 30. The rest is in the lists.</p>
            )}
          </section>
        ))
      ) : (
        <p className="quiet">Nothing is waiting. The day is as full as you see it.</p>
      )}
    </section>
  );
  return (
    <section
      className="task-plan"
      aria-label="Plan today"
      ref={box}
      onKeyDown={onKeyDown}
      onPointerDown={() => (wanted.current = undefined)}
    >
      <div className="line">
        <Tip about="tasks.plan" name="planning today" grow>
          <h2 tabIndex={-1} ref={heading}>
            Plan today
          </h2>
        </Tip>
        <Action onClick={back}>
          <ArrowLeft size={16} aria-hidden="true" />
          Done planning
        </Action>
      </div>
      <p className="quiet task-keys">
        <kbd>j</kbd> <kbd>k</kbd> up and down, <kbd>t</kbd> to today and back
        {estimates && <>, digits for the minutes it takes</>}.
      </p>
      <p className="sr-only" role="status">
        {said}
      </p>
      <div className="task-plan-sides">
        {beside && could}
        <section className="task-sheet" aria-label="Today’s sheet">
          <h3>
            {formatLocalDate(today, undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </h3>
          <div className="task-sheet-body">
            {chosen.length ? (
              <ul className="entries">{chosen.map((row) => line(row, true))}</ul>
            ) : (
              <p className="quiet grow">Nothing due. The sheet is yours.</p>
            )}
            {estimates && <Edge tasks={chosen.map((r) => r.payload)} model={model} />}
          </div>
          {estimates && model.mine && <Hours model={model} />}
        </section>
        {!beside && could}
      </div>
    </section>
  );
}

/**
 * What stands in the calendar of a day, from the room for time. Only that one is asked, because all
 * of them together would cost a visit here more than the tasks themselves. Undefined when it failed.
 */
function useCalendar(day: Day): TimelineEvent[] | undefined {
  const { registry, configs, context, index } = useSpace();
  const [events, set] = useState<TimelineEvent[] | undefined>([]);
  const on = configs.some((c) => c.pluginId === 'rhythm' && c.enabled);
  const ask = useRef(context);
  ask.current = context;
  useEffect(() => {
    let live = true;
    const provider = on ? registry.getById('rhythm')?.timelineProvider : undefined;
    const answer = provider?.projectTimeline(ask.current('rhythm'), {
      startDate: day,
      endDate: day,
    });
    Promise.resolve(answer ?? []).then(
      (found) => live && set(found),
      () => live && set(undefined),
    );
    return () => {
      live = false;
    };
    // `index` changes with every record on screen, so a block made meanwhile counts at once.
  }, [day, on, registry, index]);
  return events;
}
/** How full the day is: estimates below, timed events from other rooms on top of them. */
export function Edge({
  tasks,
  model,
  brief = false,
}: {
  tasks: Task[];
  model: Model;
  /** Beside a list: lying down, and a sentence is enough when there is nothing to draw. */
  brief?: boolean;
}) {
  const { today } = model;
  const busy = useCalendar(today);
  const free = freeTime(model.settings)[weekday(today)] ?? 0;
  const day = capacity(tasks, busy ?? [], free);
  if (brief && !day.planned && !day.calendar)
    return (
      <p>
        {tasks.length
          ? 'Nothing on today’s sheet says how long it takes. With an estimate, such as 15m, you see how full the day is.'
          : `Nothing is planned. ${span(free)} are free.`}
      </p>
    );
  return (
    <Gauge
      vertical={!brief}
      label="How full today is"
      finding={`${capacityWords(day)}${busy ? '' : '. The calendar could not be read just now'}`}
      value={day.planned}
      valueLabel="Planned"
      second={day.calendar ? { value: day.calendar, label: 'In the calendar' } : undefined}
      target={{ value: free, label: 'Free hours' }}
      min={0}
      max={Math.ceil((Math.max(free, day.planned + day.calendar) + 30) / 60) * 60}
      format={span}
    />
  );
}
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function Hours({ model }: { model: Model }) {
  const free = freeTime(model.settings);
  return (
    <details>
      <summary className="quiet">Free hours of each weekday</summary>
      <div className="controls">
        {days.map((name, i) => (
          <label key={name} className="field">
            {name}
            <select
              value={free[i]}
              onChange={(e) =>
                void model.updateModuleSettings?.('tasks', {
                  ...model.settings,
                  free: free.map((n, k) => (k === i ? Number(e.target.value) : n)),
                })
              }
            >
              {[...new Set([...Array.from({ length: 33 }, (_, n) => n * 30), free[i] ?? 0])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n ? span(n) : 'None'}
                  </option>
                ))}
            </select>
          </label>
        ))}
      </div>
      <p className="quiet">
        Used only for the bar beside the sheet. {dayName(model.today, model.today)} counts as{' '}
        {days[weekday(model.today)]}.
      </p>
    </details>
  );
}
