import { base, type Change, change, type Documents, revise } from '@core/data/documents';
import { monthsIn, readOnce } from '@core/plugins/live';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  daysInMonth,
  diffDaysLocalDate as diff,
  listDaysLocalDate as list,
  getWeekStartLocalDate as monday,
} from '@shared/dates/localDate';
import {
  anchors,
  type Break,
  type Check,
  type Entry,
  type Habit,
  type Mark,
  type Marks,
  type Month,
  type Period,
  type Rule,
  type Summary,
} from './habit';

export * from './habit';

export type WeekStart = 'monday' | 'sunday';
const most = 40;
const tiny = 1e-9;

export function days(end: Day, n: number) {
  return Array.from({ length: n }, (_, i) => add(end, i + 1 - n));
}
export function weekday(d: Day) {
  return diff(monday(d), d);
}
export function key(id: string, d: Day) {
  return `${id}_${d}`;
}

// Rules, and the days they ask for.

const fields = ['schedule', 'interval', 'goal', 'minGoal', 'perMonth'] as const;
export function ruleOf(h: Rule): Rule {
  return {
    schedule: h.schedule,
    days: [...h.days].sort((a, b) => a - b),
    interval: h.interval,
    goal: h.goal,
    ...(h.minGoal === undefined ? {} : { minGoal: h.minGoal }),
    ...(h.perMonth === undefined ? {} : { perMonth: h.perMonth }),
  };
}
const sameRule = (a: Rule, b: Rule) =>
  fields.every((f) => a[f] === b[f]) &&
  a.days.length === b.days.length &&
  a.days.every((d) => b.days.includes(d));

/**
 * The rule of a day. From the last period on it is the habit's own fields, so a change made by an app
 * that knows no periods counts from there and leaves the past alone.
 */
export function ruleAt(h: Habit, d: Day): Rule {
  const periods = h.periods ?? [];
  const at = periods.findLastIndex((p) => p.from <= d);
  return at >= periods.length - 1 ? h : (periods[Math.max(0, at)] ?? h);
}
/** The habit after a change of its rule. The past keeps the rule it was lived under. */
export function amended(before: Habit, after: Habit, today: Day): Habit {
  if (sameRule(before, after)) return after;
  const periods: Period[] = [...(before.periods ?? [{ from: before.start, ...ruleOf(before) }])];
  // What the habit says itself is the truth about the last one, whoever wrote it.
  const last = periods.pop();
  if (last && last.from < today) periods.push({ from: last.from, ...ruleOf(before) });
  // Nothing was lived under a rule from today, so correcting it leaves no trace.
  if (!periods.length) return { ...after, periods: undefined };
  return { ...after, periods: [...periods, { from: today, ...ruleOf(after) }].slice(-most) };
}
/** How a rule repeats: on days it names, or so often within a week or a month. */
const quotaOf = (r: Rule) =>
  r.schedule !== 'Weekly quota' ? undefined : r.perMonth ? ('month' as const) : ('week' as const);
export const timesOf = (r: Rule) => r.perMonth ?? r.interval;

export function onBreak(h: Habit, d: Day): Break | undefined {
  return h.breaks?.find((b) => b.from <= d && (!b.to || d <= b.to));
}
const away = (h: Habit, d: Day) => !!(h.vacationUntil && d <= h.vacationUntil) || !!onBreak(h, d);
function named(h: Habit, rule: Rule, d: Day) {
  const wd = weekday(d);
  // Fixed v1 bug: `Weekdays` schedule enforces Mon-Fri regardless of manual day toggles.
  if (rule.schedule === 'Weekdays' && wd >= 5) return false;
  if (!rule.days.includes(wd)) return false;
  return rule.schedule !== 'Every N days' || diff(h.start, d) % rule.interval === 0;
}
/** Whether a day may ask for it at all. A quota may still leave the day alone. */
export function scheduled(h: Habit, d: Day) {
  return d >= h.start && !away(h, d) && named(h, ruleAt(h, d), d);
}

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const times = (n: number) => (n === 1 ? 'Once' : n === 2 ? 'Twice' : `${n} times`);
export function ruleWords(r: Rule) {
  const chosen = [...r.days].sort((a, b) => a - b);
  const named = chosen.map((d) => weekdays[d]).join(', ');
  const some = chosen.length < 7;
  switch (r.schedule) {
    case 'Weekdays':
      return chosen.filter((d) => d < 5).length === 5
        ? 'Monday to Friday'
        : chosen
            .filter((d) => d < 5)
            .map((d) => weekdays[d])
            .join(', ');
    case 'Weekly quota':
      return `${times(timesOf(r))} a ${r.perMonth ? 'month' : 'week'}${some ? `, on ${named}` : ''}`;
    case 'Every N days':
      return `${r.interval === 1 ? 'Every day' : `Every ${r.interval} days`}${some ? `, on ${named}` : ''}`;
    default:
      return some ? named : 'Every day';
  }
}

// One check-in.

export function effectiveGoal(h: Pick<Habit, 'mode' | 'goal' | 'minGoal'>, lowBattery = false) {
  if (!lowBattery || h.mode !== 'Target') return h.goal;
  return h.minGoal && h.minGoal > 0
    ? Math.min(h.minGoal, h.goal)
    : Math.max(1, Math.ceil(h.goal / 3));
}
/** Steps from before they had an identity are known by the place they had then. */
export const stepIds = (h: Pick<Habit, 'steps' | 'stepIds'>) =>
  h.stepIds?.length === h.steps.length ? h.stepIds : h.steps.map((_, i) => `s${i}`);
export function stepsDone(h: Pick<Habit, 'steps' | 'stepIds'>, c: Check) {
  const done = new Set(c.done ?? c.steps?.map((i) => `s${i}`));
  return stepIds(h).filter((id) => done.has(id));
}
/** A check-in with these steps done, also in the words of an app that knows only places. */
export function withSteps(h: Habit, c: Check, done: string[]): Check {
  const ids = stepIds(h);
  return {
    ...c,
    skip: false,
    recorded: done.length > 0,
    done,
    steps: ids.flatMap((id, i) => (done.includes(id) ? [i] : [])),
  };
}
export function credit(
  h: Pick<Habit, 'mode' | 'goal' | 'minGoal' | 'steps' | 'stepIds'>,
  c: Check,
  lowBattery = !!c.low,
) {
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
      return stepsDone(h, c).length / Math.max(1, h.steps.length);
  }
}
/** All of it, or none. A limit that was passed keeps its count: it cannot be ticked away. */
export function toggle(h: Habit, c: Check, lowBattery = !!c.low): Check {
  const done = credit(h, c, lowBattery) === 1;
  if (h.mode === 'Limit')
    return { ...c, skip: false, recorded: !done || c.value > 0, value: c.value };
  if (h.mode === 'Routine') return withSteps(h, c, done ? [] : stepIds(h));
  return {
    ...c,
    skip: false,
    recorded: !done,
    value: done ? 0 : h.mode === 'Target' ? Math.max(c.value, effectiveGoal(h, lowBattery)) : 1,
    // Minutes of a timer go with the minutes they made.
    secs: done ? undefined : c.secs,
  };
}
export const counts = (h: Pick<Habit, 'mode'>) => h.mode === 'Target' || h.mode === 'Limit';
/** What one tap on the ring does: a tick, or one more portion of something that is counted. */
export function tap(h: Habit, c: Check, lowBattery = !!c.low): Check {
  if (h.mode === 'Limit' || (h.mode === 'Target' && h.by)) return more(c, h.by ?? 1);
  return toggle(h, c, lowBattery);
}
export function more(c: Check, by: number): Check {
  const value = Math.max(0, Math.round((c.value + by) * 1000) / 1000);
  return { ...c, skip: false, recorded: true, value };
}
/** Minutes someone timed, added to the day. Seconds are kept, so three short goes do not lose any. */
export function timed(c: Check, seconds: number): Check {
  const before = c.secs ?? 0;
  const secs = before + Math.max(0, Math.round(seconds));
  return { ...more(c, Math.round(secs / 60) - Math.round(before / 60)), secs };
}
export const inMinutes = (h: Pick<Habit, 'mode' | 'unit'>) =>
  h.mode === 'Target' && /^min(?:s|\.|ute|utes)?$/i.test(h.unit.trim());

// What happened on each day.

export type State =
  /** Before it began, or a day its rule leaves out. */
  | 'none'
  | 'break'
  | 'rest'
  | 'kept'
  | 'part'
  | 'open'
  /** A day a quota does not need. */
  | 'free';
export interface Point {
  day: Day;
  state: State;
  /** 0 to 1, or null where nothing counts. */
  credit: number | null;
  /** What it adds to a share, and to what. Rests, breaks and spare days add nothing to either. */
  got: number;
  of: number;
}
export interface Frame {
  /** Days after it have not come yet, and it still has time itself. Without it every day is over. */
  today?: Day;
  weekStart?: WeekStart;
  /** The first day whose check-ins are here. A week that began earlier is not held against anyone. */
  since?: Day;
}
export const scoreOf = (m?: Mark) => (m?.skip ? null : (m?.score ?? 0));
const blank = (day: Day, state: State): Point => ({ day, state, credit: null, got: 0, of: 0 });

function stretch(d: Day, unit: 'week' | 'month', weekStart?: WeekStart): [Day, Day] {
  if (unit === 'week') {
    const first = monday(d, weekStart);
    return [first, add(first, 6)];
  }
  const month = d.slice(0, 7);
  return [`${month}-01` as Day, `${month}-${daysInMonth(month)}` as Day];
}
interface Quota {
  points: Map<Day, Point>;
  unit: 'week' | 'month';
  /** How many times it is wanted in this week or month, after rests and breaks. */
  wanted: number;
  got: number;
}
/**
 * A week or month of a habit wanted so many times. What is missing in the end falls on its last free
 * days, so any part of a week shows the share that belongs to it, and a day that can still be made
 * up is never held against anyone.
 */
function quota(
  { id, payload: h }: Entry,
  d: Day,
  unit: 'week' | 'month',
  marks: Marks,
  { today, weekStart, since }: Frame,
): Quota {
  const [first, last] = stretch(d, unit, weekStart);
  const points = new Map<Day, Point>();
  const open: { day: Day; mark?: Mark }[] = [];
  let cut = 0;
  let rests = 0;
  let times = 0;
  for (const day of list(first, last)) {
    const rule = ruleAt(h, day);
    const mine = quotaOf(rule) === unit;
    if (day < h.start) {
      points.set(day, blank(day, 'none'));
      if (unit === 'month' && mine && named(h, rule, day)) cut++;
      continue;
    }
    if (!mine) {
      cut++;
      continue;
    }
    if (!named(h, rule, day)) {
      points.set(day, blank(day, 'none'));
      continue;
    }
    if (away(h, day)) {
      points.set(day, blank(day, 'break'));
      cut++;
      continue;
    }
    // Whoever changes it from three to four in the middle of a week means this week too.
    times = timesOf(rule);
    const mark = marks[key(id, day)];
    if (mark?.skip) {
      points.set(day, blank(day, 'rest'));
      rests++;
    } else open.push({ day, mark });
  }
  const room = open.length + rests;
  const asked = cut ? Math.ceil((times * room) / (room + cut)) : times;
  const wanted = Math.min(asked, open.length);
  let got = 0;
  for (const { day, mark } of open) {
    const value = scoreOf(mark) ?? 0;
    const give = Math.min(value, Math.max(0, wanted - got));
    got += give;
    points.set(day, {
      day,
      state: value === 1 ? 'kept' : value > 0 ? 'part' : 'free',
      credit: value > 0 ? value : null,
      got: give,
      of: give,
    });
  }
  let missing = wanted - got;
  for (const { day, mark } of [...open].reverse()) {
    if (missing <= tiny) break;
    const point = points.get(day) as Point;
    const take = Math.min(1 - (point.credit ?? 0), missing);
    missing -= take;
    const waiting = !!today && (day > today || (day === today && !mark?.recorded));
    // Earlier days of this week are not here, so nobody knows whether it was kept.
    if (waiting || take <= tiny || (since && first < since)) continue;
    points.set(day, {
      ...point,
      state: point.credit ? point.state : 'open',
      credit: point.credit ?? 0,
      of: point.of + take,
    });
  }
  if (today && points.has(today)) {
    const point = points.get(today) as Point;
    if (point.state === 'free' && got < wanted - tiny)
      points.set(today, { ...point, state: 'open', credit: 0 });
  }
  return { points, unit, wanted, got };
}
/** Every day asked for, with what it says and what it counts. */
export function history(h: Entry, dates: Day[], marks: Marks, frame: Frame = {}): Point[] {
  const known = new Map<string, Quota>();
  const { payload: p } = h;
  const { today, weekStart } = frame;
  return dates.map((day) => {
    if (day < p.start) return blank(day, 'none');
    const rule = ruleAt(p, day);
    const unit = quotaOf(rule);
    if (unit) {
      const id = `${unit} ${stretch(day, unit, weekStart)[0]}`;
      const found = known.get(id) ?? quota(h, day, unit, marks, frame);
      known.set(id, found);
      return found.points.get(day) ?? blank(day, 'none');
    }
    if (!named(p, rule, day)) return blank(day, 'none');
    if (away(p, day)) return blank(day, 'break');
    const mark = marks[key(h.id, day)];
    if (mark?.skip) return blank(day, 'rest');
    const value = scoreOf(mark) ?? 0;
    const waiting = !!today && (day > today || (day === today && !mark?.recorded));
    if (waiting) return { day, state: 'open', credit: 0, got: 0, of: 0 };
    return {
      day,
      state: value === 1 ? 'kept' : value > 0 ? 'part' : 'open',
      credit: value,
      got: value,
      of: 1,
    };
  });
}
export function pointAt(h: Entry, d: Day, marks: Marks, frame: Frame = {}): Point {
  return history(h, [d], marks, frame)[0] ?? blank(d, 'none');
}
/** "2 of 3 this week", for a habit that is wanted so many times. */
export function standing(h: Entry, d: Day, marks: Marks, frame: Frame = {}) {
  const unit = quotaOf(ruleAt(h.payload, d));
  if (!unit || d < h.payload.start) return undefined;
  const { got, wanted } = quota(h, d, unit, marks, frame);
  return { got: Math.floor(got + tiny), wanted, unit, met: got >= wanted - tiny };
}
/** Habits whose past counts: those in use, and those paused or put away since breaks were kept. */
export const counting = (rows: Entry[]) =>
  rows.filter(({ payload: { state, breaks } }) => state === 'Active' || breaks?.some((b) => !b.to));
/** The share of what was asked for that was kept, from 0 to 1. Null when nothing was asked for. */
export function consistency(habits: Entry[], dates: Day[], marks: Marks, frame: Frame = {}) {
  let got = 0;
  let of = 0;
  for (const h of habits)
    for (const point of history(h, dates, marks, frame)) {
      got += point.got;
      of += point.of;
    }
  return of > tiny ? Math.min(1, got / of) : null;
}

export interface Tally {
  /** Habits kept in full. */
  kept: number;
  /** Habits the day asked for. */
  total: number;
  resting: number;
  /** 0 to 1, with parts. Null when the day asked for nothing. */
  ratio: number | null;
}
/** One day across all habits, for the ring and for the people it is shared with. */
export function tally(habits: Entry[], day: Day, marks: Marks, frame: Frame = {}): Tally {
  let [kept, total, resting, got] = [0, 0, 0, 0];
  for (const h of habits) {
    const { state, credit: value, of } = pointAt(h, day, marks, frame);
    if (state === 'rest') resting++;
    // A run after the third one of a week is a gift. It asks for nothing and adds nothing.
    if (value === null || (of === 0 && state !== 'open')) continue;
    total++;
    got += value;
    if (value === 1) kept++;
  }
  return { kept, total, resting, ratio: total ? got / total : null };
}

// Strength, runs and patterns.

const half = 13;
/**
 * From 0 to 100 after each day. Every day that counted moves it toward what happened, half of the way
 * in 13 of them, so one missed day takes about five points from a strong habit.
 */
export function strength(points: Point[], start = 0): number[] {
  let at = start / 100;
  return points.map(({ got, of }) => {
    if (of > tiny) at += (got / of - at) * (1 - 2 ** (-of / half));
    return at * 100;
  });
}
/** Where a habit stood before the first day that is here, judged by its first two weeks of them. */
export function seed(points: Point[]) {
  const first = points.filter((p) => p.of > tiny).slice(0, half);
  const of = first.reduce((n, p) => n + p.of, 0);
  return of ? (first.reduce((n, p) => n + p.got, 0) / of) * 100 : 0;
}
/** The most days in a row that asked for it and got it. Rests and breaks do not end a run. */
export function longest(points: Point[]) {
  let best = 0;
  let run = 0;
  for (const { got, of, state } of points) {
    if (of <= tiny) continue;
    run = got >= of - tiny && state === 'kept' ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}
export const enough = 28;
/** Days that could have held it. A pattern needs four weeks of them. */
export const usable = (points: Point[]) =>
  points.filter((p) => p.of > tiny || p.state === 'free').length;
/** The share kept on each weekday, Monday first. Null where the day never asked. */
export function pattern(points: Point[]) {
  const sums = weekdays.map(() => ({ got: 0, of: 0 }));
  for (const p of points) {
    const sum = sums[weekday(p.day)];
    if (!sum) continue;
    sum.got += p.got;
    sum.of += p.of;
  }
  return sums.map(({ got, of }) => (of > tiny ? got / of : null));
}
export const clockParts = [
  ['Night', 0, 5],
  ['Early', 5, 8],
  ['Morning', 8, 12],
  ['Midday', 12, 14],
  ['Afternoon', 14, 18],
  ['Evening', 18, 22],
  ['Late', 22, 24],
] as const;
/** How many check-ins were noted in each part of the day. */
export function byClock(marks: (Mark | undefined)[]) {
  const hours = marks.flatMap((m) =>
    m?.at && !m.skip && m.recorded ? [Number(m.at.slice(0, 2))] : [],
  );
  return clockParts.map(([, from, to]) => hours.filter((x) => x >= from && x < to).length);
}

// Order.

/** Without a place of its own a habit stands where it was added. */
const place = (h: Entry) => h.payload.rank ?? Date.parse(h.createdAt) / 1000;
export const anchorOf = (h: Entry) =>
  anchors.find((a) => a.toLowerCase() === h.payload.anchor.toLowerCase()) ?? 'Anytime';
export const arranged = (rows: Entry[]) =>
  [...rows].sort(
    (a, b) =>
      anchors.indexOf(anchorOf(a)) - anchors.indexOf(anchorOf(b)) ||
      place(a) - place(b) ||
      (a.id < b.id ? -1 : 1),
  );
/** The new places after one moved. One change, unless two neighbours stand on the same spot. */
export function moved(rows: Entry[], from: number, to: number): { row: Entry; rank: number }[] {
  const row = rows[from];
  if (!row || from === to || to < 0 || to >= rows.length) return [];
  const rest = rows.filter((_, i) => i !== from);
  const [before, after] = [rest[to - 1], rest[to]];
  const low = before ? place(before) : undefined;
  const high = after ? place(after) : undefined;
  const rank =
    low === undefined ? (high ?? 0) - 60 : high === undefined ? low + 60 : (low + high) / 2;
  if ((low === undefined || rank > low) && (high === undefined || rank < high))
    return [{ row, rank }];
  rest.splice(to, 0, row);
  const first = place(rest[0] as Entry);
  return rest.map((r, i) => ({ row: r, rank: first + i * 60 }));
}
export const anchorNow = (clock: string) =>
  clock < '12:00' ? 'Morning' : clock < '17:00' ? 'Afternoon' : 'Evening';
/** The times of day with something in them: this one first, then any time, then the others. */
export function groups(rows: Entry[], now?: string) {
  const all = anchors.map((anchor) => ({
    anchor,
    rows: rows.filter((h) => anchorOf(h) === anchor),
  }));
  const order = (a: string) => (a === now ? 0 : a === 'Anytime' ? 1 : 2);
  return all
    .filter((g) => g.rows.length)
    .sort((a, b) => (now ? order(a.anchor) - order(b.anchor) : 0));
}
/** The habit to do next, in the order they are shown. */
export function upNext(rows: Entry[], day: Day, marks: Marks, frame: Frame, now?: string) {
  return groups(rows, now)
    .flatMap((g) => g.rows)
    .find((h) => {
      const { state } = pointAt(h, day, marks, frame);
      return state === 'open' || state === 'part';
    });
}

// Breaks.

const inOrder = (breaks: Break[]) => breaks.sort((a, b) => (a.from < b.from ? -1 : 1)).slice(-most);
/** Starts a break. One without an end also pauses the habit for apps that do not know breaks. */
export function paused(h: Habit, pause: Break, today: Day): Partial<Habit> {
  // Two breaks never cover one day, so ending one always ends it.
  const others = (h.breaks ?? []).filter(
    (b) => (b.to ?? '9999-12-31') < pause.from || (!!pause.to && b.from > pause.to),
  );
  const cut = (h.breaks ?? []).flatMap((b) =>
    !others.includes(b) && b.from < pause.from ? [{ ...b, to: add(pause.from, -1) }] : [],
  );
  const next: Break = {
    from: pause.from,
    ...(pause.to ? { to: pause.to } : {}),
    ...(pause.reason?.trim() ? { reason: pause.reason.trim().slice(0, 80) } : {}),
  };
  return {
    breaks: inOrder([...others, ...cut, next]),
    state: !pause.to && pause.from <= today ? 'Paused' : 'Active',
  };
}
/**
 * Goes on from today. `since` is the last change of a habit that was paused before breaks were kept,
 * so that the days it rested do not turn into missed ones.
 */
export function resumed(h: Habit, today: Day, since?: Day): Partial<Habit> {
  const yesterday = add(today, -1);
  const open = (h.breaks ?? []).some((b) => !b.to || (b.from <= today && b.to >= today));
  const breaks = (h.breaks ?? []).flatMap((b) => {
    if (b.to && (b.to < today || b.from > today)) return [b];
    return b.from >= today ? [] : [{ ...b, to: yesterday }];
  });
  if (!open && h.state !== 'Active' && since && since <= yesterday)
    breaks.push({ from: since < h.start ? h.start : since, to: yesterday });
  return { state: 'Active', breaks: inOrder(breaks) };
}
export function archived(h: Habit, today: Day): Partial<Habit> {
  const kept = h.breaks?.some((b) => !b.to && b.from <= today)
    ? { breaks: h.breaks }
    : paused(h, { from: today }, today);
  return { ...kept, state: 'Archived' };
}

// People who keep habits together.

export type Standing = 'full' | 'part' | 'rest' | 'none';
/** One person on one day. Nothing scheduled and nothing noted look the same from outside. */
export function personOn(records: Summary[], actor: string, day: Day): Standing {
  const found = records.find((r) => r.day === day && r.actor === actor);
  if (!found) return 'none';
  return found.total === 0 ? 'rest' : found.done === found.total ? 'full' : 'part';
}
/** The share of people who did all of their day. Whoever rests is not waited for. */
export function together(records: Summary[], actors: string[], day: Day) {
  const all = actors.map((uid) => personOn(records, uid, day)).filter((s) => s !== 'rest');
  if (!all.length && actors.length) return null;
  return all.filter((s) => s === 'full').length / Math.max(1, all.length);
}

// Saving.

export interface Logging extends Frame {
  /** The time on the clock, when it is noted on its own day. */
  at?: string;
  lowBattery?: boolean;
  /** False while this device does not know yet what the month holds. */
  known?: boolean;
  /** Counts for others are left to someone who knows every habit and the whole month. */
  uncounted?: boolean;
}
/** The one or two writes of a check-in, and the month as it will be. */
export function logBatch(
  uid: string,
  zone: string,
  root: string,
  h: Entry,
  day: Day,
  c: Check,
  month: Month | undefined,
  habits: Entry[],
  { at, lowBattery, known = true, uncounted, ...frame }: Logging = {},
) {
  const id = key(h.id, day);
  const old = month?.marks[id];
  // A day that was met with little strength stays met, also once the battery is full again.
  const gentle = lowBattery || (c.low && c.recorded);
  const low = h.payload.mode === 'Target' && gentle ? (true as const) : undefined;
  const mark: Mark = {
    root,
    value: c.value,
    steps: c.steps ?? [],
    skip: c.skip,
    note: c.note ?? '',
    recorded: c.recorded,
    timezone: zone,
    score: credit(asOf(h.payload, day), { ...c, low }),
    ...(c.done ? { done: c.done } : {}),
    ...(c.secs ? { secs: c.secs } : {}),
    ...(low ? { low } : {}),
    ...(at && c.recorded && !c.skip ? { at } : {}),
  };
  const marks = { ...month?.marks, [id]: mark };
  const next: Month = month ? revise(month, { marks }) : { ...base(day.slice(0, 7)), marks };
  const batch: Change[] = [
    {
      ...change(`users/${uid}/habitRollups`, { ...next, marks: sent(id, mark, old, known) }),
      mergeKey: id,
      ...(mark.score === null ? {} : { patch: true }),
    },
  ];
  const shared = exposed(habits, root);
  if (!uncounted && shared.some((x) => x.id === h.id)) {
    const summary = summaryOf(uid, shared, day, marks, frame);
    if (summary) batch.push(change(`${root}/summaries`, { ...summary, revision: next.revision }));
  }
  return { batch, next };
}
/** The habit with the goal it had on a day. */
export function asOf(h: Habit, day: Day): Habit {
  const { goal, minGoal } = ruleAt(h, day);
  return { ...h, goal, minGoal };
}
/**
 * Only the fields that change, so two devices do not undo each other. A score of null means a rest,
 * and null would remove the field, so a rest is sent whole.
 */
function sent(id: string, mark: Mark, old: Mark | undefined, known: boolean) {
  if (mark.score === null || (!old && known)) return { [id]: mark };
  const always = ['root', 'timezone', 'score', 'value', 'steps', 'recorded', 'skip'];
  const before = (old ?? { steps: [], note: '' }) as unknown as Record<string, unknown>;
  const after = mark as unknown as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)]))
    if (always.includes(name) || JSON.stringify(before[name]) !== JSON.stringify(after[name]))
      patch[name] = after[name] ?? null;
  return { [id]: patch as unknown as Mark };
}
/** The habits other people see the totals of. */
export const exposed = (habits: Entry[], root: string) =>
  habits.filter((x) => x.payload.summary || root.startsWith('circles/'));
/** Counts for others, without a name. Nothing at all when the day asked for nothing. */
export function summaryOf(
  uid: string,
  shared: Entry[],
  day: Day,
  marks: Marks,
  frame: Frame = {},
): Summary | undefined {
  const { kept, total, resting } = tally(shared, day, marks, frame);
  if (!total && !resting) return undefined;
  return { ...base(`${uid}_${day}`), day, actor: uid, done: kept, total };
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
      const value = scoreOf(mark);
      if (mark.root === root && value !== null && date >= start && date <= end)
        totals.set(date, (totals.get(date) ?? 0) + value);
    }
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}
