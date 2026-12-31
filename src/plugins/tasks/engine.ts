import { entryId } from '@core/data/documents';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getTodayLocalDate,
  isValidLocalDate,
  listDaysLocalDate,
  shiftMonth,
  getWeekStartLocalDate as weekOf,
} from '@shared/dates/localDate';
import { firstOf, lateNext, nextOf, occurrences } from '@shared/repeat';
import { helped, startOf } from './rules';
import {
  anchored,
  baseOf,
  old,
  type Repeat,
  type Row,
  repeating,
  ruleOf,
  type Stage,
  type Subtask,
  type Task,
} from './task';

export { parse } from './parse';
export { finished, helped, soon, startOf } from './rules';
export * from './task';

export function nextDue(day: Day, repeat: Repeat, anchor = Number(day.slice(-2))) {
  const rule = old[repeat];
  return rule ? nextOf(rule, day, { anchor }) : null;
}

// ---- Finishing ----

/** One finish more or less on a day. A day without any leaves no trace. */
function counted(activity: Record<string, number>, day: string, by: number) {
  const { [day]: was = 0, ...rest } = activity;
  return was + by > 0 ? { ...rest, [day]: was + by } : rest;
}
/**
 * Moves a task to another stage. Finishing a repeating one logs it once and puts it on the next day
 * of its rhythm after today, however late it was. `by` is who finished it, in a circle.
 */
export function transition(t: Task, stage: Stage, today: Day, by?: string): Task {
  if (stage === t.stage) return t;
  if (t.stage === 'Done')
    return {
      ...t,
      stage,
      activity: counted(t.activity, t.doneOn ?? today, -1),
      doneOn: undefined,
      doneBy: undefined,
    };
  if (stage !== 'Done') return { ...t, stage };
  const base = baseOf(t) ?? today;
  const rule = ruleOf(t);
  const anchor = t.anchor ?? Number(base.slice(8));
  const due = rule ? lateNext(rule, base, today, anchor) : null;
  const logged = { activity: counted(t.activity, today, 1), doneOn: today, doneBy: by };
  if (!due) return { ...t, ...logged, stage };
  return {
    ...t,
    ...logged,
    stage: 'Inbox',
    due,
    from: undefined,
    moved: undefined,
    waiting: undefined,
    ...(anchored(rule) ? { anchor } : {}),
    subtasks: t.subtasks.map((s) => ({ ...s, done: false })),
  };
}
/** Takes one finish of a repeating task out again. Where it goes next stays as it is. */
export function unlogged(t: Task, day: string): Partial<Task> {
  return {
    activity: counted(t.activity, day, -1),
    ...(t.doneOn === day ? { doneOn: undefined, doneBy: undefined } : {}),
  };
}
/** Only the fields that differ, so that others change elsewhere undisturbed. */
export function changes(before: Task, after: Task, only?: readonly string[]): Partial<Task> {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof Task>;
  return Object.fromEntries(
    [...names].flatMap((name) =>
      JSON.stringify(before[name]) === JSON.stringify(after[name]) || (only && !only.includes(name))
        ? []
        : [[name, after[name]]],
    ),
  );
}

// ---- Moving ----

/**
 * Puts a task on another day. Of a repeating one this moves the coming occurrence only, and the
 * rhythm stays. It also ends a "not before", because the day was just chosen.
 */
export function reschedule(t: Task, day: Day | null): Partial<Task> {
  const cleared = { from: undefined, moved: undefined };
  if (!day) return { ...cleared, due: null, at: undefined };
  const base = baseOf(t);
  const rule = ruleOf(t);
  if (!rule || rule.after || !base || base === day) return { ...cleared, due: day };
  return { ...cleared, due: day, moved: { from: base, to: day } };
}
/** Lets the whole rhythm start again on a day, instead of moving one occurrence. */
export function rebased(t: Task, day: Day): Partial<Task> {
  const rule = ruleOf(t);
  const anchor = Number(day.slice(8));
  const due = rule ? firstOf(rule, day, anchor) : day;
  return { due, ...repeating(rule, due, anchor) };
}
/** Days worth one tap. A choice that means the same as another is left out. */
export function choices(today: Day, weekStart: 'monday' | 'sunday' = 'monday') {
  const saturday = add(weekOf(today), 5);
  const seen = new Set<Day>();
  return (
    [
      ['Today', today],
      ['Tomorrow', add(today, 1)],
      ['This weekend', saturday],
      ['Next week', add(weekOf(today, weekStart), 7)],
    ] as [string, Day][]
  ).filter(([, day]) => day >= today && !seen.has(day) && seen.add(day));
}
export const waitFor = (who: string, day?: Day): Partial<Task> => ({
  waiting: who.trim().slice(0, 80),
  ...(day ? { from: day } : {}),
});
/** Back on the list today. */
export const resumed = (): Partial<Task> => ({ waiting: undefined, from: undefined });

// ---- Steps ----

/** Steps from before they had identifiers get the same ones on every device. */
export const steps = (t: Pick<Task, 'subtasks'>) =>
  t.subtasks.map((s, i) => ({ ...s, id: s.id ?? `s${i}` }));
export const newStep = (title: string): Subtask => ({ id: entryId(), title, done: false });
export function moveStep<T>(list: T[], from: number, to: number) {
  const next = [...list];
  const [one] = next.splice(from, 1);
  if (one !== undefined) next.splice(Math.max(0, to), 0, one);
  return next;
}

// ---- Focus ----

/** Adds minutes of focus. After two years only the months are kept apart, on their first day. */
export function spend(spent: Record<string, number> | undefined, day: Day, minutes: number) {
  const oldest = shiftMonth(day.slice(0, 7), -24);
  const next: Record<string, number> = {};
  for (const [at, n] of [...Object.entries(spent ?? {}), [day, minutes] as const]) {
    const key = at.slice(0, 7) < oldest ? `${at.slice(0, 7)}-01` : at;
    next[key] = (next[key] ?? 0) + n;
  }
  return next;
}
export interface Session {
  root: string;
  id: string;
  /** Minutes it was meant to take. */
  plan: number;
  /** When it was started, or missing while it is paused. */
  at?: number;
  /** Milliseconds from before the last pause. */
  before: number;
}
/** From the clock and never from ticks, so a locked screen or a sleeping tab changes nothing. */
export const elapsed = ({ at, before }: Pick<Session, 'at' | 'before'>, now: number) =>
  before + (at === undefined ? 0 : Math.max(0, now - at));
export const clock = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
};
/** 220 → "3 h 40", 120 → "2 h", 20 → "20 min". */
export function span(minutes: number) {
  const total = Math.round(minutes);
  const [h, m] = [Math.floor(total / 60), total % 60];
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

// ---- Lists ----

const level = (priority: string) => (priority === 'high' ? 0 : priority === 'low' ? 2 : 1);
/** Things with a time first, in order of the day. Then by weight, then as they were arranged. */
export const byImportance = (a: Row, b: Row) =>
  level(a.payload.priority) - level(b.payload.priority) || a.payload.rank - b.payload.rank;
export const byTime = (a: Row, b: Row) =>
  (a.payload.at ?? '99').localeCompare(b.payload.at ?? '99') || byImportance(a, b);
const byStart = (a: Row, b: Row) =>
  String(startOf(a.payload)).localeCompare(String(startOf(b.payload))) || byTime(a, b);

export const isOpen = (t: Task) => t.stage !== 'Done';
export const isLate = (t: Task, today: string) => isOpen(t) && !!t.due && t.due < today;
/** Waiting for someone, and its day has not come. */
export const isWaiting = (t: Task, today: string) =>
  isOpen(t) && !!t.waiting && !((startOf(t) ?? '9') <= today);
/** On the sheet of a day: due, carried over, or allowed to begin. */
export const isForToday = (t: Task, today: string) =>
  isOpen(t) && (startOf(t) ?? '9') <= today && !isWaiting(t, today);

export interface Sheet {
  /** For today, in order. */
  now: Row[];
  /** From earlier days. */
  carried: Row[];
  /** In hand, without a day. They were only on the board before. */
  doing: Row[];
}
export function sheet(rows: Row[], today: string): Sheet {
  const here = rows.filter((r) => isForToday(r.payload, today));
  return {
    now: here.filter((r) => !isLate(r.payload, today)).sort(byTime),
    carried: here.filter((r) => isLate(r.payload, today)).sort(byStart),
    doing: rows
      .filter(({ payload: t }) => t.stage === 'Doing' && !startOf(t) && !isWaiting(t, today))
      .sort(byImportance),
  };
}
export const upcoming = (rows: Row[], today: string) =>
  rows
    .filter(({ payload: t }) => isOpen(t) && (startOf(t) ?? '') > today && !isWaiting(t, today))
    .sort(byStart);
/** What the plan of a day can be made of. */
export function candidates(rows: Row[], today: Day) {
  const open = rows.filter((r) => isOpen(r.payload));
  const { carried } = sheet(open, today);
  const near = add(today, 7);
  return {
    carried,
    due: upcoming(open, today).filter((r) => (startOf(r.payload) ?? '') <= near),
    waiting: open.filter((r) => isWaiting(r.payload, today)).sort(byStart),
    undated: open.filter((r) => !startOf(r.payload) && !r.payload.waiting).sort(byImportance),
  };
}
/** Puts a task on today's sheet without losing the day it is due. */
export function planned(t: Task, today: Day): Partial<Task> {
  // A "not before" of a day it was finished on says nothing about the next time.
  if (t.due && t.due > today && t.doneOn !== today)
    return { from: today, ...(t.waiting ? { waiting: undefined } : {}) };
  return { ...reschedule(t, today), ...(t.waiting ? { waiting: undefined } : {}) };
}

// ---- Filters ----

export const views = ['Today', 'Upcoming', 'Inbox', 'All', 'Board', 'Logbook'] as const;
export type View = (typeof views)[number];
export interface Filters {
  q: string;
  who: string;
  only: string;
  project: string;
  tag: string;
  area: string;
  priority: string;
}
export const noFilters: Filters = {
  q: '',
  who: '',
  only: '',
  project: '',
  tag: '',
  area: '',
  priority: '',
};
/** Names that differ in capitals or dashes mean the same project. */
export const nameKey = (name = '') =>
  name
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
export const quick = 15;
export function fits(t: Task, f: Filters, uid: string, today: string) {
  if (f.who === 'mine' && t.assignee !== uid) return false;
  if (f.only === 'waiting' && !isWaiting(t, today)) return false;
  if (f.only === 'nodate' && startOf(t)) return false;
  if (f.only === 'quick' && !(t.estimateMins && t.estimateMins <= quick)) return false;
  if (f.project && nameKey(t.project) !== nameKey(f.project)) return false;
  if (f.tag && !t.tags.includes(f.tag)) return false;
  if (f.area && t.areaId !== f.area) return false;
  if (f.priority && level(t.priority) !== level(f.priority)) return false;
  return says(t, f.q);
}
/** Every word typed appears somewhere in the task. */
export function says(t: Task, q: string) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [
    t.title,
    t.notes,
    t.project,
    t.section,
    t.waiting,
    ...t.tags.map((tag) => `#${tag}`),
    ...t.subtasks.map((s) => s.title),
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

// ---- Projects ----

export interface Project {
  name: string;
  sections: string[];
  open: number;
  done: number;
}
/** Every project, made from the names on tasks. The spelling used most recently is shown. */
export function projects(rows: Row[]): Project[] {
  const found = new Map<string, Project & { at: string }>();
  for (const { payload: t, updatedAt } of rows) {
    if (!t.project) continue;
    const key = nameKey(t.project);
    const p = found.get(key) ?? { name: t.project, sections: [], open: 0, done: 0, at: '' };
    if (updatedAt > p.at) Object.assign(p, { name: t.project, at: updatedAt });
    if (isOpen(t)) p.open += 1;
    else p.done += 1;
    if (t.section && !p.sections.some((s) => nameKey(s) === nameKey(t.section)))
      p.sections.push(t.section);
    found.set(key, p);
  }
  return [...found.values()]
    .map(({ at: _, ...p }) => ({ ...p, sections: p.sections.sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) => Number(!a.open) - Number(!b.open) || a.name.localeCompare(b.name));
}

// ---- Logbook ----

export interface Finish {
  row: Row;
  day: Day;
  times: number;
  by?: string;
}
/** The days a task was finished on. Older records without any use the day they were last changed. */
export function finishes(row: Row, timezone?: string): Finish[] {
  const { payload: t } = row;
  const days = Object.entries(t.activity).filter(([d, n]) => n > 0 && isValidLocalDate(d)) as [
    Day,
    number,
  ][];
  const by = (day: Day) => (day === t.doneOn ? t.doneBy : undefined);
  if (days.length || isOpen(t))
    return days.map(([day, times]) => ({ row, day, times, by: by(day) }));
  const day = t.doneOn ?? t.due ?? getTodayLocalDate(timezone, new Date(row.updatedAt));
  return [{ row, day, times: 1, by: by(day) }];
}
/** Everything that was finished, newest day first. */
export const logbook = (rows: Row[], timezone?: string) =>
  rows
    .flatMap((r) => finishes(r, timezone))
    .sort((a, b) => b.day.localeCompare(a.day) || b.row.updatedAt.localeCompare(a.row.updatedAt));
/** How many were finished on each of these days, or in the week that starts on each. */
export function perDay(log: Finish[], days: Day[], length = 1) {
  const first = days[0];
  const totals = days.map(() => 0);
  if (!first) return totals;
  for (const { day, times } of log) {
    const at = Math.floor(diff(first, day) / length);
    if (at in totals) totals[at] = (totals[at] ?? 0) + times;
  }
  return totals;
}
/** Finished over a year ago, and nothing left to do. */
export const longDone = (rows: Row[], today: Day, timezone?: string) =>
  rows.filter(
    (r) => !isOpen(r.payload) && finishes(r, timezone).every((f) => f.day < add(today, -365)),
  );
export function groups<T>(list: T[], key: (one: T) => Day | undefined | null) {
  const found = new Map<Day, T[]>();
  for (const one of list) {
    const day = key(one);
    if (day) found.set(day, [...(found.get(day) ?? []), one]);
  }
  return [...found];
}

// ---- The day and the week ----

export const freeByDefault = 360;
/** Free minutes from Monday to Sunday, as set in this module. */
export function freeTime(settings: Record<string, unknown> | undefined): number[] {
  const set = settings?.free;
  return Array.from({ length: 7 }, (_, i) => {
    const value = Array.isArray(set) ? Number(set[i]) : Number.NaN;
    return Number.isFinite(value) && value >= 0 && value <= 1440 ? value : freeByDefault;
  });
}
export const weekday = (day: Day) => diff(weekOf(day), day);
export interface Capacity {
  planned: number;
  calendar: number;
  free: number;
  /** Tasks on the sheet that say nothing about how long they take. */
  unknown: number;
}
/** What the sheet of a day holds, against the hours that are free that day. */
export function capacity(
  tasks: Task[],
  events: readonly { minutes?: number; at?: string }[],
  free: number,
): Capacity {
  return {
    planned: tasks.reduce((sum, t) => sum + (t.estimateMins ?? 0), 0),
    calendar: events.reduce((sum, e) => sum + (e.at && e.minutes ? e.minutes : 0), 0),
    free,
    unknown: tasks.filter((t) => !t.estimateMins).length,
  };
}
export function capacityWords({ planned, calendar, free, unknown }: Capacity) {
  const left = free - planned - calendar;
  // Estimates are rough, so what is left is not said to the minute.
  const about = span(Math.max(5, Math.round(Math.abs(left) / 5) * 5));
  return [
    `${span(planned)} planned`,
    calendar ? `${span(calendar)} in the calendar` : '',
    left > 2
      ? `about ${about} free`
      : left < -2
        ? `about ${about} more than today holds`
        : 'just full',
    unknown ? `${unknown} ${unknown === 1 ? 'has' : 'have'} no estimate` : '',
  ]
    .filter(Boolean)
    .join(', ');
}
/** The days a task falls on in a range, with the coming ones of its rhythm. */
export function daysOf(t: Task, from: Day, to: Day): { day: Day; repeating: boolean }[] {
  if (!isOpen(t) || !t.due) return [];
  const { due } = t;
  const rule = ruleOf(t);
  const own = due >= from && due <= to ? [{ day: due, repeating: !!rule }] : [];
  const base = baseOf(t);
  if (!rule || rule.after || !base) return own;
  const later = add(due > from ? due : from, due >= from ? 1 : 0);
  if (later > to) return own;
  const next = occurrences(rule, base, { from: later, to }, { anchor: t.anchor });
  return [...own, ...next.filter((d) => d > base).map((day) => ({ day, repeating: true }))];
}
export interface Load {
  day: Day;
  once: number;
  repeating: number;
  minutes: number;
}
export function week(rows: Row[], from: Day, length = 7): Load[] {
  const to = add(from, length - 1);
  const load = new Map(
    listDaysLocalDate(from, to).map((day) => [day, { day, once: 0, repeating: 0, minutes: 0 }]),
  );
  for (const { payload: t } of rows)
    for (const { day, repeating: again } of daysOf(t, from, to)) {
      const at = load.get(day);
      if (!at) continue;
      if (again) at.repeating += 1;
      else at.once += 1;
      at.minutes += t.estimateMins ?? 0;
    }
  return [...load.values()];
}
/** Minutes of focus by project, or by what `name` calls the rest. Most first. */
export function timeSpent(
  rows: Row[],
  range: { startDate: string; endDate: string },
  name: (t: Task) => string,
) {
  const totals = new Map<string, number>();
  let sessions = 0;
  for (const { payload: t } of rows)
    for (const [day, minutes] of Object.entries(t.spent ?? {})) {
      if (day < range.startDate || day > range.endDate) continue;
      sessions += 1;
      totals.set(name(t), (totals.get(name(t)) ?? 0) + minutes);
    }
  return {
    sessions,
    rows: [...totals]
      .map(([label, minutes]) => ({ label, minutes }))
      .sort((a, b) => b.minutes - a.minutes),
  };
}
/** Whether a person may do this to a task that someone else wrote and gave to them. */
export const allowed = (patch: Partial<Task>) =>
  Object.keys(patch).every((name) => (helped as readonly string[]).includes(name));
