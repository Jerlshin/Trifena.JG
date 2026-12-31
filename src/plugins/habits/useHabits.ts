import { useSpace } from '@core/connections/Spaces';
import { useItems } from '@core/data/items';
import { useRows } from '@core/data/useRows';
import { useDaylightSignal } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { useEffect, useMemo, useState } from 'react';
import { clockIn } from './capture';
import {
  anchorNow,
  anchorOf,
  archived,
  arranged,
  asOf,
  type Break,
  type Check,
  clear,
  credit,
  type Entry,
  type Frame,
  type Habit,
  key,
  type Marks,
  type Month,
  moved,
  paused,
  pointAt,
  resumed,
  tally,
  tap,
} from './engine';
import { checkIn, monthPath } from './store';
import { noted } from './words';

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
/** As many habits as a dashboard asks for. A shorter answer holds all of them. */
const asked = 40;

/** Habits and what was noted in the fourteen days up to `date`, which takes one or two months. */
export function useHabits(date: Day, today: Day = date) {
  const state = useItems<Habit>('habits');
  const { uid, repo, mine, space, profile, canAdd, items, weekStart, whole, path: list } = state;
  const { pushToast } = useShellStore.getState();
  const { settings, lowBattery: battery, lifeAreas } = state.context('habits');
  const on = (name: string) => featureEnabled(settings, name, true);
  const lowBattery = !!battery && on('lowBattery');
  const active = useMemo(
    () => arranged(items.filter((h) => h.payload.state === 'Active')),
    [items],
  );
  const complete = whole || active.length < asked;
  const canLog = canAdd && (mine || !!space.circle);
  const path = canLog ? `users/${uid}/habitRollups` : '';
  const month = date.slice(0, 7);
  const previous = add(date, -13).slice(0, 7);
  const current = useRows<Month>(repo, path, { id: month }, 1);
  const before = useRows<Month>(repo, month === previous ? '' : path, { id: previous }, 1);
  const [now, then] = [current.rows?.[0], before.rows?.[0]];
  const marks: Marks = useMemo(() => ({ ...then?.marks, ...now?.marks }), [then, now]);
  const frame: Frame = { today, weekStart, since: `${previous}-01` as Day };
  const day = tally(active, date, marks, frame);
  useDaylightSignal('habits', date, canLog ? (day.ratio ?? 0) : 0, canLog && day.resting > 0);

  const low = (h: Entry, d: Day) => (d === today && lowBattery) || !!marks[key(h.id, d)]?.low;
  const checkOf = (h: Entry, d: Day): Check => marks[key(h.id, d)] ?? clear;

  /** Saves at once. `make` gets what was there before, which an older month has to be asked for. */
  function log(h: Entry, d: Day, make: (old: Check) => Check, say?: string) {
    if (!canLog) return;
    const send = (held: Month | undefined, known: boolean) => {
      const next = make(held?.marks[key(h.id, d)] ?? clear);
      const options = {
        ...frame,
        known,
        lowBattery: d === today && lowBattery,
        at: d === today ? clockIn(profile.timezone) : undefined,
        every: complete ? undefined : () => repo.all<Entry>(list),
      };
      const desk = { repo, uid, timezone: profile.timezone, root: space.root };
      const { undo } = checkIn(desk, h, d, next, held, active, options);
      pushToast({
        message: say ?? noted(asOf(h.payload, d), next, low(h, d)),
        undoLabel: 'Undo',
        onUndo: undo,
      });
    };
    if (d.startsWith(month)) return send(now, current.settled);
    if (d.startsWith(previous)) return send(then, before.settled);
    void repo.read<Month>(monthPath(uid, d)).then(
      (held) => send(held ?? undefined, true),
      () => send(undefined, false),
    );
  }
  /** What a tap on the ring does. */
  function press(h: Entry, d: Day) {
    const p = asOf(h.payload, d);
    const gentle = low(h, d);
    log(h, d, (old) => {
      const mark = marks[key(h.id, d)];
      // Enough for a low battery, but noted before it was one: this makes it count.
      const enough = credit(p, old, gentle) === 1 && !old.skip && mark && mark.score !== 1;
      return enough && p.mode === 'Target' ? old : tap(p, old, gentle);
    });
  }
  const rest = (h: Entry, d: Day) =>
    log(
      h,
      d,
      (old) => ({ ...old, skip: !old.skip }),
      checkOf(h, d).skip ? `${h.payload.title} · not resting` : `${h.payload.title} · resting`,
    );

  /** The same kind of change to several habits, with one way back. */
  function many(rows: Entry[], make: (h: Entry) => Partial<Habit>, say: string) {
    const done = rows.flatMap((h) => {
      const patch = make(h);
      if (!state.update(h, patch)) return [];
      const back = Object.fromEntries(
        Object.keys(patch).map((name) => [name, h.payload[name as keyof Habit]]),
      ) as Partial<Habit>;
      return [{ row: { ...h, payload: { ...h.payload, ...patch } }, back }];
    });
    if (!done.length) return false;
    pushToast({
      message: say,
      undoLabel: 'Undo',
      onUndo: () => {
        for (const { row, back } of done) void state.update(row, back);
      },
    });
    return true;
  }
  const named = (rows: Entry[]) =>
    rows.length === 1 ? (rows[0]?.payload.title ?? '') : `${rows.length} habits`;
  /** The day something last changed here, for habits paused before breaks had dates. */
  const changed = (h: Entry) => getTodayLocalDate(profile.timezone, new Date(h.updatedAt));
  function place(h: Entry, by: 1 | -1 | [from: number, to: number]) {
    const rows = active.filter((x) => anchorOf(x) === anchorOf(h));
    const at = rows.indexOf(h);
    const [from, to] = typeof by === 'number' ? [at, at + by] : by;
    for (const { row, rank } of moved(rows, from, to)) void state.update(row, { rank });
  }
  return {
    ...state,
    date,
    today,
    settings,
    on,
    lowBattery,
    canLog,
    active,
    marks,
    frame,
    day,
    /** Months this page follows live, once something is known about them. */
    follows: [
      ...(current.settled || now ? [month] : []),
      ...(before.settled || then ? [previous] : []),
    ],
    areas: resolveLifeAreas(lifeAreas),
    part: anchorNow(clockIn(profile.timezone)),
    low,
    checkOf,
    pointOf: (h: Entry, d: Day) => pointAt(h, d, marks, frame),
    log,
    press,
    rest,
    pause: (rows: Entry[], rest: Break) =>
      many(rows, (h) => paused(h.payload, rest, today), `${named(rows)} on a break`),
    resume: (h: Entry) =>
      many([h], () => resumed(h.payload, today, changed(h)), `${named([h])} goes on today`),
    archive: (h: Entry) =>
      many([h], () => archived(h.payload, today), `${named([h])} is put away. Its history stays.`),
    place,
  };
}
export type Model = ReturnType<typeof useHabits>;

/** Older months, kept for five minutes, with what this page follows live on top of them. */
export function useMonths(
  model: Pick<Model, 'repo' | 'uid' | 'marks' | 'canLog' | 'follows'>,
  months: string[],
) {
  const { repo, uid, marks, canLog, follows } = model;
  const [held, hold] = useState<Record<string, Marks>>({});
  const [failed, fail] = useState(false);
  const [tries, again] = useState(0);
  const missing = canLog ? months.filter((m) => !follows.includes(m) && !(m in held)) : [];
  const wanted = missing.join();
  useEffect(() => {
    let live = true;
    fail(false);
    if (!wanted) return;
    void Promise.all(
      wanted
        .split(',')
        .map(async (m) => [m, (await repo.read<Month>(monthPath(uid, m), 300_000))?.marks ?? {}]),
    ).then(
      (found) => live && hold((old) => ({ ...old, ...Object.fromEntries(found) })),
      () => live && fail(true),
    );
    return () => {
      live = false;
    };
    // `tries` asks once more after a failure.
  }, [repo, uid, wanted, tries]);
  const all = useMemo(
    () => Object.assign({}, ...Object.values(held), marks) as Marks,
    [held, marks],
  );
  return { marks: all, ready: !missing.length, failed, retry: () => again((n) => n + 1) };
}
