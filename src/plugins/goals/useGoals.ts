import { emitCoreEvent } from '@core/automations/engine';
import { type Change, entryId, revise } from '@core/data/documents';
import { useItems } from '@core/data/items';
import { logKey, type Mark, useLog } from '@core/data/logs';
import { type Desk, keepItem, Unsaved } from '@core/data/save';
import { useNoted } from '@core/data/useRows';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { type LocalDateString as Day, getTodayLocalDate } from '@shared/dates/localDate';
import { useEffect, useRef, useState } from 'react';
import {
  type Entry,
  entriesOf,
  type Finish,
  type Goal,
  isCounted,
  isKept,
  laterDay,
  measuredIn,
  progressAfter,
  progressOnward,
  reviewed,
  type Step,
  scaleOf,
  settled,
  stampedOn,
  type Typed,
  type Verdict,
  wayOf,
} from './engine';
import { isNow, isPast, known, type Reading, type Row, stand } from './reading';

/** Goals of this space, and what its settings leave switched on. Reads nothing beyond the list. */
export function useGoals() {
  const model = useItems<Goal>('goals');
  const { context, mine, space, profile, registry } = model;
  const c = context('goals');
  const zone = profile.timezone;
  const desk: Desk = {
    repo: model.repo,
    root: space.root,
    plugin: 'goals',
    uid: model.uid,
    timezone: zone,
    owner: space.role === 'owner',
    personal: mine,
    manifest: registry.getById('goals'),
  };
  const newest = (row: Row) => {
    const held = model.repo.find<Row>(`${model.path}/${row.id}`);
    return held && held.revision > row.revision ? held : row;
  };
  return {
    ...model,
    c,
    zone,
    desk,
    newest,
    circle: !!space.circle,
    today: getTodayLocalDate(zone),
    parts: {
      horizons: featureEnabled(c.settings, 'horizons'),
      milestones: featureEnabled(c.settings, 'milestones'),
      forecast: featureEnabled(c.settings, 'forecast'),
      reviews: featureEnabled(c.settings, 'reviews'),
    },
    /** The new goal and marks of its history in one step. Undefined when it could not be kept. */
    commit(row: Row, payload: Goal, extra: Change[] = [], quiet = false) {
      const before = newest(row);
      try {
        return keepItem(desk, revise(before, { payload }), before, { extra, quiet }).item;
      } catch (error) {
        if (!(error instanceof Unsaved)) throw error;
        useShellStore.getState().pushToast({ message: error.message, tone: 'warning' });
        return undefined;
      }
    },
  };
}
export type Model = ReturnType<typeof useGoals>;
export type Lookup = (row: Row) => Reading | undefined;

/**
 * Where each goal stands. What this module knows alone is there at once. A linked number arrives
 * from its module, and until then there is none, because the last one may be long out of date.
 */
export function useStandings(
  model: Model,
  rows: readonly Row[],
  historyOf?: (row: Row) => Entry[],
): Lookup {
  const { c, today, settled: isSettled, allReady, configs, index, repo } = model;
  const noted = useNoted(repo);
  const [asked, set] = useState<Record<string, Reading>>({});
  const linked = rows.filter((r) => !known(c, r.payload, today));
  const key = JSON.stringify([
    model.space.root,
    today,
    isSettled,
    allReady,
    configs.map((x) => x.enabled && x.pluginId),
    linked.map(({ id, payload: g }) => [id, g.metric, g.start, g.direction, g.state, g.restedOn]),
  ]);
  useEffect(() => {
    let live = true;
    void Promise.all(
      linked.map(async (r) => [r.id, await stand(c, r.payload, today)] as const),
    ).then((all) => {
      if (live) set(Object.fromEntries(all));
    });
    return () => {
      live = false;
    };
  }, [key, index, noted]);
  return (row) => known(c, row.payload, today, historyOf?.(row)) ?? asked[row.id];
}

/**
 * Linked goals that are not open are read once a day for their daily number, and then rest. The day
 * is noted on this device. Without it the next visit reads them again and nothing else changes.
 */
export function useDailyLook(model: Model, actives: readonly Row[]) {
  const { uid, space, today, settled: complete } = model;
  const key = `trifena.goals.looked.${uid}.${space.root.replace('/', '.')}`;
  const [looked] = useState(() => {
    try {
      return localStorage.getItem(key) === today;
    } catch {
      return false;
    }
  });
  return {
    ask: !looked,
    note(lookup: Lookup) {
      if (looked || !complete) return;
      const linked = actives.filter((r) => r.payload.metric);
      if (!linked.length || linked.some((r) => (lookup(r)?.how ?? 'later') === 'later')) return;
      try {
        localStorage.setItem(key, today);
      } catch {
        // Nothing is lost.
      }
    },
  };
}

const plainMark = ({ by: _, ...rest }: Mark<Step>): Step => rest;
const seconds = () => Math.floor(Date.now() / 1000);

/** The history of these goals and everything that writes to it. */
export function useHistory(model: Model, rows: readonly Row[]) {
  const { today, zone, uid, circle, weekStart, repo } = model;
  const first = rows.reduce((year, r) => Math.min(year, Number(r.payload.start.slice(0, 4))), 9999);
  const years = Math.min(10, Math.max(1, Number(today.slice(0, 4)) - first + 1));
  const log = useLog<Step>('goals', years);
  // An Undo may be pressed long after this was drawn, and has to begin from what is there then.
  const latest = useRef(log);
  latest.current = log;
  const of = (row: Row) => entriesOf(log.marks, row.id, row.payload);

  interface Line {
    day: Day;
    key: string;
    step: Step | null;
  }
  /** Changes lines of the history and keeps the number on the goal in step with them. */
  function write(row: Row, make: (goal: Goal) => Goal, lines: Line[], say?: string) {
    const { marks, change } = latest.current;
    const before = model.newest(row);
    const old = lines.map((l) => ({
      ...l,
      step: marks[l.key] ? plainMark(marks[l.key] as Mark<Step>) : null,
    }));
    const goal = make(before.payload);
    const next: Record<string, Mark<Step>> = { ...marks };
    const activity = { ...goal.activity };
    for (const { key, day, step } of lines) {
      const counts = Number(!!step && step.kind !== 'review') - Number(!!marks[key]);
      if (step) next[key] = { ...step, by: marks[key]?.by ?? uid };
      else delete next[key];
      if (!counts) continue;
      const n = (activity[day] ?? 0) + counts;
      if (n > 0) activity[day] = n;
      else delete activity[day];
    }
    const [lead, ...rest] = lines.map((l) => change(l.day, l.key, l.step));
    // In a circle one step may touch one line. The others follow on their own.
    const together = circle ? [lead] : [lead, ...rest];
    if (model.canEdit(before)) {
      const at = { today, zone, weekStart };
      const after = entriesOf(next, row.id, goal);
      const progress = latest.current.ready
        ? progressAfter(goal, entriesOf(marks, row.id, goal), after, at)
        : progressOnward(goal, after, at);
      const kept = model.commit(
        before,
        { ...goal, progress, activity },
        together.filter((l) => l !== undefined),
      );
      if (!kept) return false;
    } else if (lead) repo.post([lead]);
    if (circle) for (const l of rest) repo.post([l]);
    if (say)
      useShellStore.getState().pushToast({
        message: say,
        undoLabel: 'Undo',
        onUndo: () => void write(row, (g) => g, old),
      });
    return true;
  }
  return {
    ...log,
    today,
    of,
    years,
    /** Adds to the number, or says where it stands. With `old`, corrects that line instead. */
    note(
      row: Row,
      { typed, kind, day, note }: { typed: Typed; kind: 'add' | 'at'; day: Day; note?: string },
      say: (goal: Goal, amount: number) => string,
      old?: Entry,
    ) {
      const before = model.newest(row).payload;
      const { goal, mark } = measuredIn(before, typed, kind);
      const step: Step = {
        kind: kind === 'add' ? 'add' : 'reading',
        ...mark,
        t: old?.t ?? seconds(),
        ...(note ? { note } : {}),
      };
      const key = old?.day === day ? old.key : logKey(row.id, day, uid, entryId());
      const lines: Line[] = [{ day, key, step }];
      if (old && old.key !== key) lines.push({ day: old.day, key: old.key, step: null });
      return write(row, () => goal, lines, say(goal, mark.add ?? mark.at ?? 0));
    },
    remove(row: Row, entry: Entry) {
      return write(row, (g) => g, [{ day: entry.day, key: entry.key, step: null }], 'Taken out');
    },
    /** One line about what someone decided, on the path of the goal. */
    review(row: Row, said: Verdict, reading: Reading | undefined, note: string) {
      const { change } = latest.current;
      const { payload: goal } = model.newest(row);
      const scale = scaleOf(goal);
      const step: Step = {
        kind: 'review',
        said,
        t: seconds(),
        ...(reading && isNow(reading) ? { at: reading.value, ...(scale ? { s: scale } : {}) } : {}),
        ...(note ? { note } : {}),
      };
      const key = logKey(row.id, today, uid, entryId());
      return model.commit(
        row,
        {
          ...goal,
          ...(said === 'rested' ? { state: 'Resting' as const, restedOn: today } : {}),
          nextReview: reviewed(goal, today),
          reviewedOn: today,
        },
        [change(today, key, step)],
      );
    },
  };
}
export type History = ReturnType<typeof useHistory>;

/**
 * Small things that are written while the page is open: a linked number once on a day it changed, so
 * the path has points and others see how far it is, and what an older version left out.
 */
export function useKeeping(
  model: Model,
  history: History,
  rows: readonly Row[],
  opened: Row | undefined,
  lookup: Lookup,
) {
  const { today, zone, uid } = model;
  const done = useRef(new Set<string>());
  const once = (name: string) => {
    if (done.current.has(name)) return false;
    done.current.add(name);
    return true;
  };
  /**
   * Someone who may only add writes to the history alone, and two devices may add at once. The
   * number on the goal, which dashboards read, then waits for the next person who may change it.
   */
  const isBehind = (row: Row, value: number) => {
    const { payload: goal } = row;
    return (
      isCounted(goal) &&
      !goal.metric &&
      goal.progress.base !== undefined &&
      goal.progress.value !== value &&
      !isPast(model.c, goal, today) &&
      model.canEdit(row)
    );
  };
  // The log and the list have to be complete first, or this would not know what is there already.
  const ready = history.open && history.settled && model.settled;
  useEffect(() => {
    if (!ready) return;
    for (const row of rows) {
      const { payload: goal } = row;
      const reading = lookup(row);
      if (reading?.how === 'counted' && goal.state === 'Active' && isBehind(row, reading.value)) {
        const progress = {
          ...goal.progress,
          value: reading.value,
          asOf: new Date().toISOString(),
        };
        if (once(`count ${row.id} ${reading.value}`))
          model.commit(row, { ...goal, progress }, [], true);
        continue;
      }
      if (reading?.how !== 'live' || goal.state !== 'Active' || !model.canEdit(row)) continue;
      const { value, asOf } = goal.progress;
      if (asOf && (value === reading.value || stampedOn(goal, zone) === today)) continue;
      if (history.of(row).some((e) => e.day === today && e.kind === 'reading')) continue;
      if (!once(`${row.id} ${today}`)) continue;
      const scale = scaleOf(goal);
      const step: Step = {
        kind: 'reading',
        at: reading.value,
        t: seconds(),
        ...(scale ? { s: scale } : {}),
      };
      const nearer = asOf && wayOf(goal) * (reading.value - value) > 0;
      model.commit(
        row,
        {
          ...goal,
          progress: { ...goal.progress, value: reading.value, asOf: reading.asOf },
          ...(nearer || (isKept(goal) && reading.value > value)
            ? { activity: { ...goal.activity, [today]: (goal.activity[today] ?? 0) + 1 } }
            : {}),
        },
        [history.change(today, logKey(row.id, today, uid, 'r'), step)],
        true,
      );
    }
    if (!opened || !model.canEdit(opened)) return;
    const found = settled(opened.payload, history.of(opened), zone);
    if (!found || !once(`settle ${opened.id}`)) return;
    const { progress, start } = opened.payload;
    const on = laterDay(start, stampedOn(opened.payload, zone) ?? start);
    const scale = scaleOf(opened.payload);
    const opening: Step = {
      kind: 'reading',
      at: progress.value,
      first: true,
      t: Math.floor((Date.parse(progress.asOf) || 0) / 1000),
      ...(scale ? { s: scale } : {}),
    };
    model.commit(
      opened,
      { ...opened.payload, ...found.patch },
      found.opens ? [history.change(on, logKey(opened.id, on, uid, 'first'), opening)] : [],
      true,
    );
  });
}

/** What one press on a goal does. Each keeps a way back. */
export function useMoves(model: Model) {
  const { today } = model;
  return {
    reach(row: Row, value: number, line?: string) {
      const { payload: goal } = model.newest(row);
      const finish: Finish = { day: today, value, ...(line ? { line } : {}) };
      const kept = model.update(row, {
        state: 'Reached',
        finish,
        restedOn: undefined,
        progress: { ...goal.progress, value, asOf: new Date().toISOString() },
        activity: { ...goal.activity, [today]: (goal.activity[today] ?? 0) + 1 },
      });
      if (!kept) return false;
      emitCoreEvent({
        event: 'goal.reached',
        pluginId: 'goals',
        itemId: row.id,
        root: model.space.root,
        day: today,
        data: { title: goal.title },
      });
      return true;
    },
    rest: (row: Row) =>
      model.update(row, { state: 'Resting', restedOn: today }, `${row.payload.title} rests`),
    wake: (row: Row) =>
      model.update(
        row,
        { state: 'Active', restedOn: undefined, finish: undefined },
        `${row.payload.title} is active again`,
      ),
  };
}

/**
 * Single letters for a room, as everywhere else. They wait while someone types or a sheet is open.
 * After `g` the shell expects the name of a room, so the next letter is left to it.
 */
export function useKeys(keys: Record<string, (() => void) | false | undefined>) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    let chord = 0;
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const target = e.target instanceof Element ? e.target : null;
      // A slider keeps its own arrows: they walk along the path.
      if (target?.closest('input, textarea, select, [contenteditable], [role=dialog]')) return;
      if ([...document.querySelectorAll('[role=dialog]')].some((d) => d.getClientRects().length))
        return;
      const key = e.key.toLowerCase();
      const after = chord;
      chord = key === 'g' ? e.timeStamp : 0;
      if (after && e.timeStamp - after < 900) return;
      const run = latest.current[key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    document.addEventListener('keydown', press, true);
    return () => document.removeEventListener('keydown', press, true);
  }, []);
}
