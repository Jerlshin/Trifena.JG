import { emitCoreEvent } from '@core/automations/engine';
import { useList, useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import { useItems } from '@core/data/items';
import { useDaylightSignal } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { Command } from 'cmdk';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { Ring } from '../../design-system/Ring';
import { Empty, Sheet } from '../../design-system/Surface';
import {
  anchors,
  type Check,
  clear,
  consistency,
  credit,
  days,
  type Entry,
  effectiveGoal,
  type Habit,
  key,
  logBatch,
  type Month,
  type Summary,
  scheduled,
  score,
  toggle,
} from './engine';

export function useDay() {
  const { profile } = useSpace();
  const zone = profile.timezone;
  const [today, set] = useState(() => getTodayLocalDate(zone));
  useEffect(() => {
    const tick = () => set(getTodayLocalDate(zone));
    tick();
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, [zone]);
  return today;
}
export function useHabits(date: Day) {
  const state = useItems<Habit>('habits');
  const { uid, repo, scope, mine, space, profile, canAdd } = state;
  const active = state.items.filter((h) => h.payload.state === 'Active');
  const canLog = canAdd && (mine || !!space.circle);
  const path = canLog ? `users/${uid}/habitRollups` : '';
  const month = date.slice(0, 7);
  const previous = add(date, -13).slice(0, 7);
  const current = useList<Month>(repo, path, { id: month }, 1)[0];
  const before = useList<Month>(repo, month === previous ? '' : path, { id: previous }, 1)[0];
  const marks = { ...before?.marks, ...current?.marks };
  useDaylightSignal(
    'habits',
    date,
    canLog ? (consistency(active, [date], marks) ?? 0) : 0,
    canLog && active.some((h) => !!marks[key(h.id, date)]?.skip),
  );
  function log(h: Entry, d: Day, c: Check, undo = true) {
    if (!canLog) return;
    const old = marks[key(h.id, d)] ?? clear;
    const previousMonth = d.startsWith(month) ? current : before;
    const { batch, next } = logBatch(
      uid,
      profile.timezone,
      space.root,
      h,
      d,
      c,
      previousMonth,
      active,
    );
    repo.post(batch);
    if (h.payload.mode === 'Routine' && credit(h.payload, c) === 1)
      emitCoreEvent({
        event: 'habit.routine_finished',
        pluginId: 'habits',
        itemId: h.id,
        day: d,
        data: { title: h.payload.title, anchor: h.payload.anchor },
      });
    if (undo)
      useShellStore.getState().pushToast({
        message: c.skip ? 'Grace day saved' : 'Check-in updated',
        undoLabel: 'Undo',
        onUndo: () =>
          repo.post(logBatch(uid, profile.timezone, space.root, h, d, old, next, active).batch),
      });
  }
  return { ...state, scope, canLog, active, marks, log };
}
export type Rhythm = ReturnType<typeof useHabits>;
export function CheckIn({
  h,
  d,
  model,
  close,
}: {
  h: Entry;
  d: Day;
  model: Rhythm;
  close: () => void;
}) {
  const [c, set] = useState<Check>(model.marks[key(h.id, d)] ?? clear);
  const { title, mode, steps, unit, goal } = h.payload;
  const save = (v: Check) => {
    model.log(h, d, v);
    close();
  };
  return (
    <Sheet stowable title={title} close={close}>
      <span className="eyebrow">
        {format(d)} · {model.space.title}
      </span>
      {mode === 'Routine' ? (
        steps.map((s, i) => (
          <button
            type="button"
            className="action"
            key={s}
            aria-pressed={c.steps.includes(i)}
            onClick={() =>
              set({
                ...c,
                steps: c.steps.includes(i) ? c.steps.filter((x) => x !== i) : [...c.steps, i],
              })
            }
          >
            {s}
          </button>
        ))
      ) : mode === 'Binary' ? (
        <button
          type="button"
          className="action"
          aria-pressed={!!c.value}
          onClick={() => set({ ...c, value: c.value ? 0 : 1 })}
        >
          Completed
        </button>
      ) : (
        <div className="line">
          <label className="field grow">
            {mode === 'Limit' ? 'At most' : 'Goal'} {goal} {unit}
            <input
              type="number"
              min={0}
              value={c.value}
              onChange={(e) => set({ ...c, value: Math.max(0, Number(e.target.value)) })}
            />
          </label>
          <button
            className="action"
            type="button"
            onClick={() => set({ ...c, value: c.value + 1 })}
          >
            +1
          </button>
        </div>
      )}
      <label className="field">
        Private note
        <textarea
          maxLength={240}
          value={c.note}
          onChange={(e) => set({ ...c, note: e.target.value })}
        />
      </label>
      <div className="line">
        <button
          className="action primary grow"
          type="button"
          onClick={() => save({ ...c, recorded: true, skip: false })}
        >
          Save check-in
        </button>
        <button className="action" type="button" onClick={() => save({ ...c, skip: true })}>
          Grace day
        </button>
        <button className="action" type="button" onClick={() => save(clear)}>
          Clear
        </button>
      </div>
    </Sheet>
  );
}
export function List({
  model,
  date,
  finish,
  edit,
  anchorFilter,
}: {
  model: Rhythm;
  date: Day;
  finish?: () => void;
  edit?: (h: Entry) => void;
  anchorFilter?: string;
}) {
  const [open, set] = useState<Entry>();
  const [expandedRoutine, setExpandedRoutine] = useState<string | null>(null);
  const { marks, active, log, canLog } = model;
  const ctx = model.context('habits');
  const lowBattery = Boolean(ctx.lowBattery) && featureEnabled(ctx.settings, 'lowBattery', true);
  const groupByAnchor = featureEnabled(ctx.settings, 'anchors', true) && !anchorFilter;
  const showCues = featureEnabled(ctx.settings, 'cues', true);

  const visibleHabits = anchorFilter
    ? active.filter((h) => h.payload.anchor.toLowerCase() === anchorFilter.toLowerCase())
    : active;

  const renderRow = (h: Entry) => {
    const p = h.payload;
    const c = marks[key(h.id, date)] ?? clear;
    const amount = credit(p, c, lowBattery);
    const rest = !scheduled(p, date);
    const targetValue = effectiveGoal(p, lowBattery);
    const isExpanded = expandedRoutine === h.id;
    return (
      <div key={h.id} className="stack tight rule">
        <m.div initial={{ y: 3 }} animate={{ opacity: 1, y: 0 }} className="habit-row line">
          {canLog && !rest && (
            <m.button
              type="button"
              whileTap={{ scale: 0.88 }}
              aria-label={`Check ${p.title}`}
              aria-pressed={amount === 1}
              onClick={() => {
                log(h, date, toggle(p, c, lowBattery));
                finish?.();
              }}
            >
              <Ring value={amount ?? 0} />
            </m.button>
          )}
          <div className="habit-name grow">
            <strong>{p.title}</strong>
            <p className="quiet">
              {rest
                ? p.vacationUntil && date <= p.vacationUntil
                  ? 'Paused'
                  : 'Rest'
                : c.skip
                  ? 'Grace day'
                  : `${p.anchor} · ${
                      p.mode === 'Routine'
                        ? `${c.steps.length} of ${p.steps.length} steps`
                        : p.mode === 'Binary'
                          ? p.area || 'Check in'
                          : `${c.value} / ${targetValue} ${p.unit}${lowBattery && p.mode === 'Target' && targetValue < p.goal ? ' (gentle)' : ''}`
                    }`}
            </p>
            {showCues && p.cue && (
              <p className="quiet">
                After {p.cue}, I will {p.title}
              </p>
            )}
          </div>
          {canLog && !rest && (
            <>
              {(p.mode === 'Target' || p.mode === 'Limit') && (
                <>
                  {c.value > 0 && (
                    <button
                      type="button"
                      className="action ghost"
                      aria-label={`Decrease ${p.title}`}
                      onClick={() =>
                        log(h, date, {
                          ...c,
                          recorded: true,
                          skip: false,
                          value: Math.max(0, c.value - 1),
                        })
                      }
                    >
                      −1
                    </button>
                  )}
                  <button
                    type="button"
                    className="action tonal"
                    onClick={() =>
                      log(h, date, { ...c, recorded: true, skip: false, value: c.value + 1 })
                    }
                  >
                    +1
                  </button>
                </>
              )}
              {p.mode === 'Routine' && (
                <button
                  type="button"
                  className="action tonal"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedRoutine(isExpanded ? null : h.id)}
                >
                  Steps
                </button>
              )}
              {!c.skip && (
                <button
                  type="button"
                  className="action ghost"
                  aria-label={`Grace day for ${p.title}`}
                  onClick={() => log(h, date, { ...c, skip: true })}
                >
                  Grace
                </button>
              )}
              <button
                type="button"
                className="action ghost"
                aria-label={`Log ${p.title}`}
                onClick={() => set(h)}
              >
                Log
              </button>
            </>
          )}
          {edit && model.canEdit(h) && (
            <button type="button" className="action ghost" onClick={() => edit(h)}>
              Edit
            </button>
          )}
        </m.div>
        {p.mode === 'Routine' && isExpanded && canLog && !rest && (
          <div className="chips routine-steps">
            {p.steps.map((stepLabel, idx) => {
              const done = c.steps.includes(idx);
              return (
                <button
                  key={stepLabel}
                  type="button"
                  className="action"
                  aria-pressed={done}
                  onClick={() => {
                    const nextSteps = done ? c.steps.filter((x) => x !== idx) : [...c.steps, idx];
                    log(h, date, { ...c, recorded: true, skip: false, steps: nextSteps });
                  }}
                >
                  {done ? '✓ ' : '○ '}
                  {stepLabel}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  if (!groupByAnchor) {
    return (
      <div className="stack">
        {visibleHabits.map(renderRow)}
        {open && <CheckIn model={model} h={open} d={date} close={() => set(undefined)} />}
      </div>
    );
  }

  const groups = anchors
    .map((anchor) => ({
      anchor,
      rows: visibleHabits.filter((h) => h.payload.anchor === anchor),
    }))
    .filter((g) => g.rows.length > 0);
  const other = visibleHabits.filter(
    (h) => !anchors.includes(h.payload.anchor as (typeof anchors)[number]),
  );
  if (other.length) groups.push({ anchor: 'Anytime', rows: other });

  return (
    <div className="stack">
      {groups.map((group) => (
        <div key={group.anchor} className="stack tight">
          {groups.length > 1 && <span className="eyebrow">{group.anchor}</span>}
          {group.rows.map(renderRow)}
        </div>
      ))}
      {open && <CheckIn model={model} h={open} d={date} close={() => set(undefined)} />}
    </div>
  );
}
export function Pulse({ root, title, date }: { root: string; title: string; date: Day }) {
  const { repo, profile } = useSpace();
  const summaries = useList<Summary>(repo, `${root}/summaries`, { day: date }, 10);
  const [sent, set] = useState(false);
  const done = summaries.reduce((n, v) => n + v.done, 0),
    total = summaries.reduce((n, v) => n + v.total, 0);
  const cheer = { ...base(`${profile.uid}_${date}`), day: date, actor: profile.uid };
  return (
    <div className="line scope">
      <Ring value={total ? done / total : 0} />
      <span className="grow">
        {title} · {total ? `${done} of ${total}` : 'No check-ins yet'}
      </span>
      <button
        type="button"
        className="action"
        disabled={sent}
        onClick={() => {
          set(true);
          repo.post([change(`${root}/cheers`, cheer)]);
        }}
      >
        {sent ? 'Cheered' : 'Cheer ♡'}
      </button>
    </div>
  );
}
export function Widget({ config }: { config?: Record<string, unknown> } = {}) {
  const date = useDay();
  const model = useHabits(date);
  const { space, mine, active, marks, navigate, spaces } = model;
  const partner = spaces.find(
    (s) => s.root.startsWith('users/') && s.role !== 'owner' && s.scopes.habits !== 'private',
  );
  const cheers = useList<Summary>(model.repo, mine ? `${space.root}/cheers` : '', { day: date }, 5);
  const customTitle = typeof config?.label === 'string' && config.label ? config.label : '';
  const anchorFilter =
    typeof config?.filter === 'string' && config.filter ? config.filter : undefined;
  const fortnight = days(date, 14).map((day) => ({ day, rate: consistency(active, [day], marks) }));
  const describe = ({ day, rate }: (typeof fortnight)[number]) =>
    `${format(day)} · ${rate === null ? 'Rest' : `${Math.round(rate * 100)}%`}`;
  return (
    <div className="widget stack tracking-widget">
      <h2>{customTitle || 'Today’s Habits & Momentum'}</h2>
      {model.canLog ? (
        <>
          <div className="line">
            <Ring size={62} value={consistency(active, [date], marks) ?? 0} />
            <div
              className="fortnight"
              role="img"
              aria-label={`Last fourteen days. ${fortnight.map(describe).join(', ')}`}
            >
              {fortnight.map((point) => (
                <i
                  key={point.day}
                  title={describe(point)}
                  style={{
                    height: `${point.rate === null ? 8 : 22 + point.rate * 76}%`,
                    opacity: point.rate === null ? 0.36 : 1,
                  }}
                />
              ))}
            </div>
          </div>
          {active.length ? (
            <List model={model} date={date} anchorFilter={anchorFilter} />
          ) : (
            <Empty>Give one small ritual a place in your day.</Empty>
          )}
        </>
      ) : (
        <Pulse date={date} root={space.root} title={space.title} />
      )}
      {mine && partner && <Pulse root={partner.root} title={partner.title} date={date} />}
      {!!cheers.length && <span className="quiet">{cheers.length} cheers today ♡</span>}
      <button className="action" type="button" onClick={() => navigate('/p/habits')}>
        Open habits
      </button>
    </div>
  );
}
export function Capture({ onComplete }: { onComplete: () => void }) {
  const date = useDay(),
    model = useHabits(date);
  return model.active.length ? (
    <List date={date} model={model} finish={onComplete} />
  ) : (
    <button
      type="button"
      className="action"
      onClick={() => {
        onComplete();
        model.navigate('/p/habits');
      }}
    >
      Create your first habit
    </button>
  );
}
export function Matrix({ date, model }: { date: Day; model: Rhythm }) {
  const [count, set] = useState(7);
  const range = days(date, count);
  return (
    <section className="matrix stack">
      <div className="line">
        <h2 className="grow">Habit matrix</h2>
        <button type="button" className="action" onClick={() => set(count === 7 ? 14 : 7)}>
          {count} days ⇄
        </button>
      </div>
      <div className="matrix-scroll">
        <div className="matrix-days" aria-hidden="true">
          <span />
          {range.map((day) => (
            <span key={day}>{format(day, undefined, { weekday: 'short' })}</span>
          ))}
        </div>
        {model.active.map((h) => (
          <div key={h.id} className="matrix-line">
            <strong>{h.payload.title}</strong>
            {range.map((d) => {
              const v = score(h, d, model.marks);
              return (
                <button
                  key={d}
                  type="button"
                  className="day-cell"
                  aria-label={`${h.payload.title} ${format(d)}`}
                  aria-pressed={v === 1}
                  disabled={!scheduled(h.payload, d)}
                  onClick={() =>
                    model.log(h, d, toggle(h.payload, model.marks[key(h.id, d)] ?? clear))
                  }
                >
                  <svg aria-hidden="true" viewBox="0 0 44 44">
                    <rect
                      x="3"
                      y="3"
                      width="38"
                      height="38"
                      rx="10"
                      fill={v === 1 ? 'var(--accent)' : 'var(--accent-soft)'}
                    />
                    <text
                      fontSize="12"
                      x="22"
                      y="26"
                      textAnchor="middle"
                      fill={v === 1 ? 'var(--text-on-accent)' : 'var(--text-primary)'}
                    >
                      {v === null ? '–' : d.slice(-2)}
                    </text>
                  </svg>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
export function Commands({ close }: { close: () => void }) {
  const day = useDay();
  const { active, log, marks } = useHabits(day);
  return (
    <Command.Group heading="Check in today">
      {active
        .filter((i) => scheduled(i.payload, day))
        .map((h) => (
          <Command.Item
            key={h.id}
            onSelect={() => {
              log(h, day, toggle(h.payload, marks[key(h.id, day)] ?? clear));
              close();
            }}
          >
            Toggle {h.payload.title}
          </Command.Item>
        ))}
    </Command.Group>
  );
}
