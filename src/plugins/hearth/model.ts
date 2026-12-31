import { emitCoreEvent } from '@core/automations/engine';
import { permits } from '@core/connections/model';
import { revise } from '@core/data/documents';
import { makeItem, useItems } from '@core/data/items';
import { useLog } from '@core/data/logs';
import { binned } from '@core/data/save';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { type LocalDateString as Day, getTodayLocalDate } from '@shared/dates/localDate';
import { useEffect, useMemo, useRef, useState } from 'react';
import { grocery, mealKey } from './capture';
import {
  alreadyThere,
  type Fill,
  type Good,
  type HearthEntry,
  type Line,
  type Meal,
  mealsOf,
  type Planned,
  type Remembered,
  type Row,
  readGoods,
  type Slot,
  ticked,
  tickFields,
} from './engine';

/** What this person set for themselves. A circle has no settings of its own. */
interface Settings {
  /** The order of the aisles, by list. */
  aisles?: Record<string, string[]>;
  /** The rhythm of what is bought, by space, so it outlives the rows it came from. */
  usuals?: Record<string, Remembered>;
  /** Goods that are always in the kitchen. Filling the list leaves them unticked. */
  atHome?: string[];
}
export const parts = ['groceries', 'usuals', 'meals', 'cook', 'wishlists'] as const;
export type Part = (typeof parts)[number];

export function useHearth() {
  const model = useItems<HearthEntry>('hearth');
  const { profile, uid, items, deleted, space, updateModuleSettings } = model;
  const today = getTodayLocalDate(profile.timezone);
  const stored = (model.context('hearth').settings ?? {}) as Settings & Record<string, unknown>;
  const kept = useMemo(() => {
    const of = (kind: HearthEntry['kind']) => items.filter((i) => i.payload.kind === kind);
    const groceries = of('grocery');
    return {
      toBuy: groceries.filter((i) => !i.payload.checked),
      bought: groceries.filter((i) => i.payload.checked),
      recipes: of('recipe'),
      wishes: of('wishlist'),
      /** With what is in Trash. Shelves, rhythms and filled lists remember those as well. */
      every: [...items, ...deleted],
    };
  }, [items, deleted]);
  /** One new entry in whichever space is open. */
  function add(entry: Pick<HearthEntry, 'kind' | 'title'> & Partial<HearthEntry>, quiet = false) {
    return model.save(
      makeItem<HearthEntry>(
        uid,
        { body: '', tags: [], links: [], activity: {}, ...entry },
        !model.mine,
      ),
      quiet,
    );
  }
  function addGoods(goods: readonly Good[], list?: string, links: Reference[] = []) {
    const again = goods.filter((g) => alreadyThere(g, kept.toBuy, list));
    for (const good of goods)
      if (!again.includes(good))
        void add({ ...grocery(good, kept.every), links, ...(list ? { list } : {}) });
    if (again.length)
      useShellStore.getState().pushToast({
        message: `Already on the list: ${again.map((g) => g.title).join(', ')}.`,
      });
  }
  /** Everything that filling the list changes, with one way back for all of it. */
  function fill(plan: Fill, body: (line: Line) => string) {
    const now = (row: Row) => model.repo.find<Row>(`${model.path}/${row.id}`) ?? row;
    // A row someone takes off stays off. One that the plan takes off may come back with the plan.
    const bin = (row: Row) =>
      model.save(binned({ ...row, payload: { ...row.payload, from: undefined } }, uid), true);
    const made = plan.add.flatMap((line) => {
      const { title, qty, unit, aisle, from } = line;
      const item = makeItem<HearthEntry>(
        uid,
        {
          kind: 'grocery',
          title,
          qty,
          unit,
          aisle,
          from,
          checked: false,
          body: body(line),
          tags: [],
          links: [],
          activity: {},
        },
        !model.mine,
      );
      return model.save(item, true) ? [item] : [];
    });
    for (const { row, to } of plan.change)
      void model.update(row, { qty: to.qty, unit: to.unit, from: to.from, body: body(to) });
    for (const row of plan.drop) void bin(row);
    return () => {
      for (const item of made) void bin(now(item));
      for (const { row } of plan.change) {
        const { qty, unit, from, body: words } = row.payload;
        void model.update(now(row), { qty, unit, from, body: words });
      }
      for (const row of plan.drop)
        void model.save(
          revise(
            { ...now(row), payload: row.payload },
            {
              deletedAt: null,
              deletedBy: null,
              purgeAfter: null,
            },
          ),
          true,
        );
    };
  }
  return {
    ...model,
    ...kept,
    fill,
    today,
    on: (part: Part) => featureEnabled(stored, part),
    stored,
    remembered: stored.usuals?.[space.root] ?? {},
    set: (patch: Settings) => void updateModuleSettings?.('hearth', { ...stored, ...patch }),
    add,
    addGoods,
    addLine: (line: string, list?: string) => addGoods(readGoods(line), list),
    canTick: (item: Row) => model.canHelp(item, tickFields),
    tick: (item: Row, on: boolean, say?: string) =>
      model.update(item, ticked(item.payload, on, today, uid) as Partial<HearthEntry>, say),
  };
}
export type Model = ReturnType<typeof useHearth>;

/** The planned and cooked meals of this year and the last. Needs one read a year. */
export function useMeals(
  model: Pick<Model, 'uid' | 'mine' | 'scope' | 'canAdd' | 'space' | 'today'>,
) {
  const log = useLog<Meal>('hearth', 2);
  const meals = useMemo(() => mealsOf(log.marks), [log.marks]);
  const may = log.open && model.canAdd;
  const own = (m: Planned) =>
    may && (model.mine || m.by === model.uid || permits(model.scope, 'full_edit'));
  const bare = ({ title, state, recipe, eat }: Meal): Meal => ({
    title,
    state,
    ...(recipe ? { recipe } : {}),
    ...(eat ? { eat } : {}),
  });
  return {
    meals,
    ready: log.ready,
    open: log.open,
    may,
    own,
    on: (day: Day, slot?: Slot) => meals.filter((m) => m.day === day && (!slot || m.slot === slot)),
    plan: (day: Day, slot: Slot, meal: Meal, say?: string) =>
      log.write(day, mealKey(day, slot), bare(meal), say),
    change: (m: Planned, patch: Partial<Meal>, say?: string) =>
      log.write(m.day, m.key, bare({ ...m, ...patch }), say),
    remove: (m: Planned) => log.remove(m.day, m.key, `${m.title} is off the plan`),
    /** Whoever cooked says so. On someone else's plan that is a mark of one's own. */
    cooked(m: Pick<Planned, 'day' | 'slot'> & Meal & { key?: string; by?: string }) {
      const say = `${m.title} is written down as cooked`;
      const done = bare({ ...m, state: 'cooked' });
      if (m.key && own(m as Planned)) log.write(m.day, m.key, done, say);
      else log.write(m.day, mealKey(m.day, m.slot), done, say);
      emitCoreEvent({
        event: 'record.completed',
        on: 'meal.cooked',
        pluginId: 'hearth',
        itemId: m.recipe,
        root: model.space.root,
        day: m.day,
        data: { title: m.title },
      });
    },
  };
}
export type Meals = ReturnType<typeof useMeals>;

/** Keeps the screen on while something is read from it. Answers whether that really worked. */
export function useAwake() {
  const [awake, set] = useState(false);
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let live = true;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (!live) return void next.release();
        lock = next;
        set(true);
        next.addEventListener('release', () => set(false));
      } catch {
        set(false); // Older browsers and a low battery say no.
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, []);
  return awake;
}

export interface Timer {
  id: string;
  label: string;
  mins: number;
  ends: number;
  rung?: boolean;
}
/** Several timers at once. They count to a moment, so a page that slept is right when it wakes. */
export function useTimers() {
  const [timers, set] = useState<Timer[]>([]);
  const [now, look] = useState(() => Date.now());
  const sound = useRef<AudioContext>(undefined);
  const running = timers.some((t) => !t.rung);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => look(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (!timers.some((t) => !t.rung && t.ends <= now)) return;
    set((all) => all.map((t) => (t.ends <= now ? { ...t, rung: true } : t)));
    ring(sound.current);
  }, [timers, now]);
  useEffect(() => () => void sound.current?.close().catch(() => {}), []);
  return {
    timers,
    left: (t: Timer) => Math.max(0, Math.ceil((t.ends - now) / 1000)),
    start(id: string, label: string, mins: number) {
      // A browser lets a page make a sound only after a press such as this one.
      if (typeof AudioContext !== 'undefined') sound.current ??= new AudioContext();
      const at = Date.now();
      look(at);
      set((all) => [
        ...all.filter((t) => t.id !== id),
        { id, label, mins, ends: at + mins * 60_000 },
      ]);
    },
    more: (id: string, mins: number) => {
      const at = Date.now();
      look(at);
      set((all) =>
        all.map((t) =>
          t.id === id ? { ...t, rung: false, ends: Math.max(at, t.ends) + mins * 60_000 } : t,
        ),
      );
    },
    stop: (id: string) => set((all) => all.filter((t) => t.id !== id)),
  };
}
export type Timers = ReturnType<typeof useTimers>;
/** Three soft tones. */
function ring(context?: AudioContext) {
  if (!context) return;
  for (const at of [0, 0.45, 0.9]) {
    const tone = context.createOscillator();
    const loud = context.createGain();
    const from = context.currentTime + at;
    tone.frequency.value = 660;
    loud.gain.setValueAtTime(0, from);
    loud.gain.linearRampToValueAtTime(0.25, from + 0.03);
    loud.gain.exponentialRampToValueAtTime(0.001, from + 0.4);
    tone.connect(loud).connect(context.destination);
    tone.start(from);
    tone.stop(from + 0.42);
  }
}
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** One-letter shortcuts, only while no field and no sheet has the keyboard. */
export function useKeys(keys: Record<string, ((e: KeyboardEvent) => void) | false | undefined>) {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const at = e.target as HTMLElement | null;
      const typing =
        'input:not([type="checkbox"]), textarea, select, [contenteditable="true"], [role="dialog"]';
      if (at?.closest?.(typing)) return;
      if (document.querySelector('[role="dialog"]')?.getClientRects().length) return;
      const act = latest.current[e.key];
      if (!act) return;
      e.preventDefault();
      act(e);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
}
/** What can be seen. A room visited before stays in the page, hidden. */
const inView = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter((e) => e.getClientRects().length);
export const focusOn = (selector: string) => inView(selector)[0]?.focus();
/** Moves the keyboard to the next row, or the one before. */
export function stepRow(by: 1 | -1) {
  const rows = inView('.page .tick-row > input, .page button.entry-name');
  const at = rows.indexOf(document.activeElement as HTMLElement);
  rows[at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + by))]?.focus();
}
/** Does something with the row that has the keyboard: its tick, or the button that opens it. */
export function pressRow(what: 'tick' | 'open') {
  const at = document.activeElement;
  if (!at?.matches('.page .tick-row > input')) return;
  const target = what === 'tick' ? at : at.closest('.removable')?.querySelector('button');
  (target as HTMLElement | null | undefined)?.click();
}
