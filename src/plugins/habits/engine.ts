import { base, change, type Documents, revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { monthsIn, readOnce } from '@core/plugins/live';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getWeekStartLocalDate as monday,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';

export const modes = ['Binary', 'Target', 'Limit', 'Routine'] as const;
export const anchors = ['Morning', 'Afternoon', 'Evening', 'Anytime'] as const;
export const schedules = ['Daily', 'Weekdays', 'Weekly quota', 'Every N days'] as const;
export interface Habit {
  title: string;
  mode: (typeof modes)[number];
  goal: number;
  /** Minimum Viable Habit goal used when Energy-Adaptive Low-Battery Mode is active. */
  minGoal?: number;
  unit: string;
  steps: string[];
  start: Day;
  anchor: string;
  area: string;
  areaId?: string;
  cue: string;
  schedule: (typeof schedules)[number];
  days: number[];
  interval: number;
  state: 'Active' | 'Paused' | 'Archived';
  summary: boolean;
  /** Optional pause/vacation end date (rest days without consistency penalty). */
  vacationUntil?: Day;
}
export type Entry = Item<Habit>;
export interface Check {
  value: number;
  steps: number[];
  skip: boolean;
  note: string;
  recorded: boolean;
}
export const clear: Check = { value: 0, steps: [], skip: false, note: '', recorded: false };
export interface Mark extends Check {
  root?: string;
  score: number | null;
  timezone: string;
}
export type Marks = Record<string, Mark>;
export interface Month extends BaseDocument {
  marks: Marks;
}
export interface Summary extends BaseDocument {
  actor: string;
  day: Day;
  done: number;
  total: number;
}
export function days(end: Day, n: number) {
  return Array.from({ length: n }, (_, i) => add(end, i + 1 - n));
}
export function weekday(d: Day) {
  return diff(monday(d), d);
}
export function scheduled(h: Habit, d: Day) {
  if (d < h.start) return false;
  if (h.vacationUntil && d <= h.vacationUntil) return false;
  const wd = weekday(d);
  // Fixed v1 bug: `Weekdays` schedule enforces Mon-Fri regardless of manual day toggles.
  if (h.schedule === 'Weekdays' && wd >= 5) return false;
  if (!h.days.includes(wd)) return false;
  return h.schedule !== 'Every N days' || diff(h.start, d) % h.interval === 0;
}
export function effectiveGoal(h: Habit, lowBattery = false): number {
  if (!lowBattery || h.mode !== 'Target') return h.goal;
  return h.minGoal && h.minGoal > 0
    ? Math.min(h.minGoal, h.goal)
    : Math.max(1, Math.ceil(h.goal / 3));
}
export function credit(h: Habit, c: Check, lowBattery = false) {
  if (c.skip) return null;
  if (!c.recorded) return 0;
  switch (h.mode) {
    case 'Binary':
      return Number(c.value > 0);
    case 'Target':
      return Math.min(1, c.value / Math.max(1, effectiveGoal(h, lowBattery)));
    case 'Limit':
      return Number(c.value <= h.goal);
    case 'Routine':
      return c.steps.length / Math.max(1, h.steps.length);
  }
}
export function toggle(h: Habit, c: Check, lowBattery = false): Check {
  const done = credit(h, c, lowBattery) === 1;
  return {
    ...c,
    skip: false,
    recorded: !done,
    value: done || h.mode === 'Limit' ? 0 : h.mode === 'Target' ? effectiveGoal(h, lowBattery) : 1,
    steps: done ? [] : h.steps.map((_, i) => i),
  };
}
export function key(id: string, d: Day) {
  return `${id}_${d}`;
}
export function score(h: Entry, d: Day, marks: Marks) {
  if (!scheduled(h.payload, d)) return null;
  const m = marks[key(h.id, d)];
  return m ? m.score : 0;
}
export function consistency(habits: Entry[], dates: Day[], marks: Marks) {
  let done = 0,
    total = 0;
  for (const h of habits) {
    const groups = new Map<string, number[]>();
    for (const d of dates) {
      const value = score(h, d, marks);
      if (value === null) continue;
      const week = monday(d);
      const row = groups.get(week) ?? [];
      row.push(value);
      groups.set(week, row);
    }
    for (const values of groups.values()) {
      const goal =
        h.payload.schedule === 'Weekly quota'
          ? Math.min(h.payload.interval, values.length)
          : values.length;
      done += Math.min(
        goal,
        values.reduce((a, b) => a + b, 0),
      );
      total += goal;
    }
  }
  return total ? done / total : null;
}
export function together(records: Summary[], actors: string[], date: Day) {
  const values = actors.map((uid) => records.find((r) => r.day === date && r.actor === uid));
  return (
    values.filter((v) => v && v.total > 0 && v.done === v.total).length / Math.max(1, actors.length)
  );
}
export function logBatch(
  uid: string,
  zone: string,
  root: string,
  h: Entry,
  day: Day,
  c: Check,
  month: Month | undefined,
  habits: Entry[],
) {
  const id = key(h.id, day);
  const mark: Mark = {
    root,
    value: c.value,
    steps: c.steps,
    skip: c.skip,
    note: c.note,
    recorded: c.recorded,
    timezone: zone,
    score: credit(h.payload, c),
  };
  const marks = { ...month?.marks, [id]: mark };
  const next: Month = month ? revise(month, { marks }) : { ...base(day.slice(0, 7)), marks };
  const log = {
    ...base(id),
    revision: next.revision,
    habitId: h.id,
    localDate: day,
    root,
    ...mark,
  };
  const batch = [
    change(`users/${uid}/habitLogs`, log),
    { ...change(`users/${uid}/habitRollups`, next), mergeKey: id },
  ];
  const exposed = habits.filter((x) => x.payload.summary || root.startsWith('circles/'));
  if (exposed.some((x) => x.id === h.id)) {
    const values = exposed.map((x) => score(x, day, marks)).filter((v) => v !== null);
    const summary: Summary = {
      ...base(`${uid}_${day}`),
      revision: next.revision,
      day,
      actor: uid,
      done: values.filter((v) => v === 1).length,
      total: values.length,
    };
    batch.push(change(`${root}/summaries`, summary));
  }
  return { batch, next };
}
export async function year(repo: Documents, uid: string, year: string) {
  const months = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      repo.read<Month>(
        `users/${uid}/habitRollups/${year}-${String(i + 1).padStart(2, '0')}`,
        300_000,
      ),
    ),
  );
  return months.reduce<Marks>((all, m) => Object.assign(all, m?.marks), {});
}

export function rootFor(c: SpaceContext) {
  return (c.spaceType === 'personal' ? 'users/' : 'circles/') + c.spaceId;
}
// All rollups belong to the actor, including their own check-ins in a circle.
export async function activity(c: SpaceContext, range: DateRange) {
  const personal = c.spaceType === 'personal';
  if (!c.repo || c.readOnly || (personal && c.viewerUid !== c.spaceId)) return [];
  const root = rootFor(c);
  const start = assertLocalDate(range.startDate),
    end = assertLocalDate(range.endDate);
  const totals = new Map<string, number>();
  const months = await Promise.all(
    monthsIn(range).map((m) => readOnce<Month>(c, `users/${c.viewerUid}/habitRollups/${m}`)),
  );
  for (const rollup of months)
    for (const [id, mark] of Object.entries(rollup?.marks ?? {})) {
      const date = id.slice(-10);
      if (mark.root === root && mark.score !== null && date >= start && date <= end)
        totals.set(date, (totals.get(date) ?? 0) + mark.score);
    }
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}
