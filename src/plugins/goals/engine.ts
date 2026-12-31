import type { Mark } from '@core/data/logs';
import {
  addDaysLocalDate as add,
  addMonthsLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  getWeekStartLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import {
  createMoney,
  formatMinorToPlainDecimal,
  formatMoney,
  getCurrencyExponent,
  parseAmountInput,
} from '@shared/money/minorUnits';
import { type Usual, usual } from '@shared/stats';
import type { Direction, Goal, Milestone, Progress, Scale } from './when';

export * from './when';

export const laterDay = (a: Day, b: Day) => [a, b].sort()[1] ?? a;
export const earlierDay = (a: Day, b: Day) => [a, b].sort()[0] ?? a;

/* The log ---------------------------------------------------------------------------------------- */

export type Verdict = 'kept' | 'changed' | 'rested' | 'let go';
/** One line of a goal's history. Its day is in the key. */
export interface Step {
  /** `add` moves the number. `reading` says where it stands. `review` changes nothing. */
  kind: 'add' | 'reading' | 'review';
  add?: number;
  at?: number;
  /** The decimals of `add` and `at`, where there are any. */
  s?: 1 | 2;
  /** When it was written, in seconds. It orders the entries of one day. */
  t: number;
  /** The total this log begins with. It was reached earlier, day by day, without a trace. */
  first?: true;
  said?: Verdict;
  note?: string;
}
export type Entry = Mark<Step> & { key: string; day: Day };

const plainId = (id: string) => id.replace(/[^A-Za-z0-9-]/g, '-');
/** Everything noted for one goal, oldest first. */
export function entriesOf(marks: Record<string, Mark<Step>>, id: string, goal: Goal): Entry[] {
  const own = `${plainId(id)}_`;
  const { epoch = 0 } = goal;
  return Object.entries(marks)
    .flatMap(([key, mark]) => {
      const day = key.startsWith(own) ? key.slice(own.length).split('_')[0] : undefined;
      if (!day || !isValidLocalDate(day)) return [];
      return mark.kind !== 'review' && mark.t < epoch ? [] : [{ ...mark, key, day }];
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.t - b.t || a.key.localeCompare(b.key));
}

/* Numbers ---------------------------------------------------------------------------------------- */

export const isKept = (goal: Goal) => goal.direction === 'keep';
/** It has a number to reach. Otherwise it follows its milestones alone. */
export const isCounted = (goal: Goal) =>
  isKept(goal) ? (goal.perWeek ?? 0) > 0 : goal.aim !== undefined || goal.target > 0;
/** The number it aims at. For a goal that is kept up, that is one week. */
export const aimOf = (goal: Goal) =>
  isKept(goal) ? (goal.perWeek ?? 0) : (goal.aim ?? goal.target);
export const fromOf = (goal: Goal) => goal.from ?? 0;
export const currencyOf = (goal: Goal) => goal.money ?? goal.currency;
export const scaleOf = (goal: Goal): Scale => goal.scale ?? 0;
/** 1 where more is nearer, -1 where less is. */
export const wayOf = (goal: Goal) => (goal.direction === 'down' ? -1 : 1);

const resized = (value: number, had: number, wants: number) =>
  Math.round(value * 10 ** (wants - had));
const locale = () => (typeof navigator === 'undefined' ? 'en-US' : navigator.language || 'en-US');
/** A whole number whose last digits may be decimals, in the reader's own way of writing. */
export function count(value: number, scale: number) {
  return (Math.round(value) / 10 ** scale).toLocaleString(locale(), {
    maximumFractionDigits: scale,
  });
}
/** A number of this goal in words, such as "€50.00", "71.4 kg" or "11 books". */
export function amount(goal: Goal, value: number) {
  const currency = currencyOf(goal);
  if (currency) return formatMoney(createMoney(Math.round(value), currency), locale());
  return `${count(value, scaleOf(goal))} ${goal.unit}`.trim();
}
/** The same without the unit, where another number beside it carries it. */
export function bare(goal: Goal, value: number) {
  return currencyOf(goal) ? amount(goal, value) : count(value, scaleOf(goal));
}
export const signed = (goal: Goal, value: number) =>
  `${value < 0 ? '−' : '+'}${amount(goal, Math.abs(value))}`;

export interface Typed {
  value: number;
  scale: Scale;
}
/**
 * Reads a typed number exactly, without ever making a fraction of it. At most two decimals, and
 * null for anything that is not a number.
 */
export function readNumber(text: string, currency = ''): Typed | null {
  const trimmed = text.trim().replace(/[−–]/, '-');
  if (!trimmed) return null;
  if (currency) {
    try {
      const minus = trimmed.startsWith('-');
      const { minorUnits } = parseAmountInput(minus ? trimmed.slice(1) : trimmed, currency);
      return { value: minus ? -minorUnits : minorUnits, scale: 0 };
    } catch {
      return null;
    }
  }
  // "1,250" and "1 250" group thousands. "72,5" and "72.5" are decimals.
  const plain = trimmed.replace(/[\s,’'](?=\d{3}(?!\d))/g, '').replace(',', '.');
  const found = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(plain);
  if (!found) return null;
  const [, sign = '', whole = '', part = ''] = found;
  const digits = part.replace(/0+$/, '');
  const value = Number(`${sign === '-' ? '-' : ''}${whole}${digits}`);
  if (!Number.isSafeInteger(value * 100)) return null;
  return { value: value || 0, scale: digits.length as Scale };
}
/** A typed number in the decimals of this goal, or null where it has more of them. */
export function inScale(goal: Pick<Goal, 'scale'>, typed: Typed | null) {
  const scale = goal.scale ?? 0;
  return typed && typed.scale <= scale ? resized(typed.value, typed.scale, scale) : null;
}
export const atScale = (typed: Typed, scale: Scale) => resized(typed.value, typed.scale, scale);
/** A stored number as it would be typed. */
export function toText(value: number, currency: string, scale: number) {
  if (currency) return formatMinorToPlainDecimal(createMoney(value, currency));
  const digits = String(Math.abs(value)).padStart(scale + 1, '0');
  const whole = scale ? digits.slice(0, -scale) : digits;
  const part = scale ? digits.slice(-scale).replace(/0+$/, '') : '';
  return `${value < 0 ? '-' : ''}${whole}${part && `.${part}`}`;
}
/** The same goal with every number it holds written with more decimals. */
export function rescaled(goal: Goal, scale: Scale): Goal {
  const had = scaleOf(goal);
  if (scale === had) return goal;
  const to = (value: number) => resized(value, had, scale);
  const { from, aim, step, perWeek, finish, progress } = goal;
  return {
    ...goal,
    scale,
    target: 0,
    ...(isKept(goal) ? {} : { aim: to(aim ?? goal.target) }),
    ...(from === undefined ? {} : { from: to(from) }),
    ...(step === undefined ? {} : { step: to(step) }),
    ...(perWeek === undefined ? {} : { perWeek: to(perWeek) }),
    ...(finish ? { finish: { ...finish, value: to(finish.value) } } : {}),
    progress: {
      ...progress,
      value: to(progress.value),
      ...(progress.base === undefined ? {} : { base: to(progress.base) }),
    },
  };
}

/* Where it stands -------------------------------------------------------------------------------- */

const dayOf = (asOf: string, zone?: string) =>
  getTodayLocalDate(zone, new Date(Date.parse(asOf) || 0));
export const stampedOn = (goal: Goal, zone?: string) =>
  goal.progress.asOf ? dayOf(goal.progress.asOf, zone) : undefined;

export interface Level extends Entry {
  /** What the entry changed, and where the number stood after it. */
  moved: number;
  value: number;
}
/**
 * Every entry with the level after it. An `add` moves the level, a `reading` sets it. Additions made
 * by two people at once therefore both count, in whatever order they arrive.
 */
export function levels(goal: Goal, entries: readonly Entry[], zone?: string): Level[] {
  const scale = scaleOf(goal);
  const { base, value, asOf } = goal.progress;
  const list = entries.filter((e) => e.kind !== 'review');
  // An earlier version writes the total alone. It stands for everything noted up to that moment.
  if (base === undefined && asOf) {
    const old: Entry = {
      kind: 'reading',
      at: value,
      ...(scale ? { s: scale } : {}),
      t: Math.floor((Date.parse(asOf) || 0) / 1000),
      by: '',
      key: '',
      day: dayOf(asOf, zone),
    };
    const place = list.findIndex((e) => e.day > old.day || (e.day === old.day && e.t > old.t));
    list.splice(place < 0 ? list.length : place, 0, old);
  }
  let level = base ?? fromOf(goal);
  return list.map((e) => {
    const before = level;
    if (e.at !== undefined && !e.first) level = resized(e.at, e.s ?? 0, scale);
    else if (e.add !== undefined) level += resized(e.add, e.s ?? 0, scale);
    return { ...e, moved: level - before, value: level };
  });
}
/** The total of a goal that is kept by hand. */
export function tally(goal: Goal, entries: readonly Entry[], zone?: string) {
  return (
    levels(goal, entries, zone).at(-1)?.value ??
    goal.progress.base ??
    (goal.progress.asOf ? goal.progress.value : fromOf(goal))
  );
}
/** The number to begin a log with, so that it ends where the goal stands now. */
export function baseFor(goal: Goal, entries: readonly Entry[], value: number) {
  const { progress } = goal;
  if (progress.base !== undefined) return progress.base;
  const kept = entries.filter((e) => e.kind !== 'review');
  const last = kept.findLastIndex((e) => e.at !== undefined && !e.first);
  const later = kept
    .slice(last + 1)
    .reduce((sum, e) => sum + resized(e.add ?? 0, e.s ?? 0, scaleOf(goal)), 0);
  return value - later;
}
/**
 * How a goal keeps its number: in `target` where an earlier version reads it right, and in `aim`
 * where it would not. That version shows a goal without a number then, and never a wrong one.
 */
export function aimed({
  direction,
  aim,
  from = 0,
  scale,
  currency,
  linked,
}: {
  /** Missing for a goal that follows its milestones. */
  direction?: Direction;
  aim: number;
  from?: number;
  scale: Scale;
  currency: string;
  linked: boolean;
}) {
  const keeps = direction === 'keep';
  const simple = direction === 'up' && !scale && (linked || !currency);
  const byHand = !linked && !!currency;
  return {
    target: simple ? aim : 0,
    aim: !direction || keeps || simple ? undefined : aim,
    perWeek: keeps ? aim : undefined,
    from: direction && !keeps && from ? from : undefined,
    scale: scale || undefined,
    currency: byHand ? '' : currency,
    money: byHand ? currency : undefined,
    direction: direction === 'up' ? undefined : direction,
  } satisfies Partial<Goal>;
}
/** The same goal, coming down from where it stands to the number it had. */
export const turnedDown = (goal: Goal, value: number): Partial<Goal> =>
  aimed({
    direction: 'down',
    aim: aimOf(goal),
    from: value,
    scale: scaleOf(goal),
    currency: currencyOf(goal),
    linked: !!goal.metric,
  });
/** One addition or one new total, and the goal it fits into: with more decimals if it needs them. */
export function measuredIn(goal: Goal, typed: Typed, kind: 'add' | 'at') {
  const scale = Math.max(scaleOf(goal), typed.scale) as Scale;
  return {
    goal: rescaled(goal, scale),
    mark: { [kind]: atScale(typed, scale), ...(scale ? { s: scale } : {}) } as Pick<
      Step,
      'add' | 'at' | 's'
    >,
  };
}
/** The number of a goal kept by hand after its history changed, as it is stored on the goal. */
export function progressAfter(
  goal: Goal,
  before: readonly Entry[],
  after: readonly Entry[],
  { today, zone, weekStart }: { today: Day; zone?: string; weekStart: 'monday' | 'sunday' },
): Progress {
  const asOf = new Date().toISOString();
  if (isKept(goal))
    return {
      value: sumIn(goal, after, { from: getWeekStartLocalDate(today, weekStart), to: today }),
      asOf,
      base: 0,
    };
  const base = baseFor(goal, before, tally(goal, before, zone));
  const next = { ...goal, progress: { ...goal.progress, base } };
  return { value: tally(next, after, zone), asOf, base };
}
/**
 * The same while the history is not on this device yet. The number kept on the goal stands for all of
 * it, and the new lines go on from there. The rest is worked out again when the history is here.
 */
export function progressOnward(
  goal: Goal,
  added: readonly Entry[],
  at: { today: Day; zone?: string; weekStart: 'monday' | 'sunday' },
): Progress {
  const { progress } = goal;
  const week = getWeekStartLocalDate(at.today, at.weekStart);
  const on = stampedOn(goal, at.zone);
  const { value, asOf } = progressAfter(
    { ...goal, progress: { ...progress, base: progress.value } },
    [],
    added,
    at,
  );
  const before = isKept(goal) && on && on >= week ? progress.value : 0;
  return { ...progress, value: value + before, asOf };
}
export function ratio(goal: Goal, value = goal.progress.value) {
  if (isCounted(goal)) {
    const from = isKept(goal) ? 0 : fromOf(goal);
    const way = aimOf(goal) - from;
    return way ? Math.max(0, (value - from) / way) : 1;
  }
  const { milestones } = goal;
  return milestones.length ? milestones.filter((m) => m.done).length / milestones.length : 0;
}
/** Whole percent, and never 100 before it is there. */
export const percent = (goal: Goal, value?: number) =>
  Math.min(100, Math.floor(ratio(goal, value) * 100 + 1e-9));
export function isReached(goal: Goal, value: number, today: Day) {
  // Something kept up is never done early. When its time is over, it can be looked back on.
  if (isKept(goal)) return !!goal.due && today > goal.due;
  if (isCounted(goal)) return wayOf(goal) * (value - aimOf(goal)) >= 0;
  return goal.milestones.length > 0 && goal.milestones.every((m) => m.done);
}
/** Where an even pace would be today. A quiet marker, not a grade. */
export function pace(goal: Goal, today: Day) {
  if (!goal.due || goal.due <= goal.start) return undefined;
  return Math.min(1, Math.max(0, diff(goal.start, today) / diff(goal.start, goal.due)));
}
/** The number an even pace would have reached by a day. */
export function evenly(goal: Goal, day: Day) {
  const share = pace(goal, day);
  if (share === undefined || !isCounted(goal) || isKept(goal)) return undefined;
  return fromOf(goal) + share * (aimOf(goal) - fromOf(goal));
}
/** "2 ahead of an even pace" or "3 to go to an even pace". */
export function besidePace(goal: Goal, value: number, day: Day) {
  const even = evenly(goal, day);
  if (even === undefined) return undefined;
  // An even pace has no cents of its own. With them it would claim more than it knows.
  const currency = currencyOf(goal);
  const whole = currency ? 10 ** getCurrencyExponent(currency) : 1;
  const apart = wayOf(goal) * (value - Math.round(even / whole) * whole);
  if (!apart) return 'at an even pace';
  return apart > 0
    ? `${bare(goal, apart)} ahead of an even pace`
    : `${bare(goal, -apart)} to go to an even pace`;
}
/** Where a number stands against the goal, in words. */
export function standing(goal: Goal, value: number): string {
  if (isKept(goal)) return `${bare(goal, value)} of ${amount(goal, aimOf(goal))} this week`;
  if (isCounted(goal))
    return goal.direction === 'down'
      ? `${amount(goal, value)}, from ${bare(goal, fromOf(goal))} down to ${amount(goal, aimOf(goal))}`
      : `${bare(goal, value)} of ${amount(goal, aimOf(goal))}`;
  const { milestones } = goal;
  return milestones.length
    ? `${milestones.filter((m) => m.done).length} of ${milestones.length} milestones`
    : 'Add a milestone to begin';
}
export function remaining(goal: Goal, today: Day) {
  if (!goal.due) return 'No date set';
  const days = diff(today, goal.due);
  if (days < 0) return 'Past its date. Move it whenever you like.';
  if (days === 0) return 'Ends today';
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'} left`;
  return days < 70
    ? `${Math.round(days / 7)} weeks left`
    : `${Math.round(days / 30.4)} months left`;
}
export function quarterEnd(today: Day): Day {
  const year = today.slice(0, 4);
  const month = Number(today.slice(5, 7));
  const end = ['03-31', '06-30', '09-30', '12-31'][Math.ceil(month / 3) - 1] ?? '12-31';
  return `${year}-${end}` as Day;
}
export function yearEnd(today: Day): Day {
  return `${today.slice(0, 4)}-12-31` as Day;
}

/** The last day a goal moved on: today, the day it was reached, or the one it was set down on. */
export function endOf(goal: Goal, today: Day) {
  const end =
    goal.state === 'Reached'
      ? reachedOn(goal)
      : goal.state === 'Resting'
        ? goal.restedOn
        : undefined;
  return laterDay(goal.start, end && end < today ? end : today);
}
/**
 * A goal without a number, seen as one that counts its milestones. So it has a path like the others,
 * made of the days on which each was done.
 */
export function drawn(goal: Goal, entries: readonly Entry[]) {
  if (isCounted(goal)) return { goal, entries };
  const done = goal.milestones.filter((m) => m.done);
  const steps = done.flatMap((m, i): Entry[] =>
    m.doneOn
      ? [
          {
            kind: 'add',
            add: 1,
            t: i,
            by: '',
            key: m.id ?? `m${i}`,
            day: laterDay(m.doneOn, goal.start),
          },
        ]
      : [],
  );
  const base = done.length - steps.length;
  return {
    goal: {
      ...goal,
      target: goal.milestones.length,
      unit: 'milestones',
      currency: '',
      metric: null,
      direction: undefined,
      // Some were done before their days were kept. The path begins with these.
      from: base || undefined,
      scale: undefined,
      progress: { value: done.length, asOf: '', base },
    } satisfies Goal,
    entries: [
      ...steps.sort((a, b) => a.day.localeCompare(b.day)),
      ...entries.filter((e) => e.kind === 'review'),
    ],
  };
}

/* The path --------------------------------------------------------------------------------------- */

export interface Point {
  day: Day;
  value: number;
}
/** The last known value on a day. Between two entries nothing is made up. */
export const levelOn = (points: readonly Point[], day: Day) =>
  points.findLast((p) => p.day <= day)?.value;

/** The days to read or draw: whole weeks back from today, and closer together for a short goal. */
export function daysAlong(start: Day, end: Day, today: Day, most = 54): Day[] {
  const span = Math.max(0, diff(start, end));
  const step = span <= 42 ? 1 : 7 * Math.max(1, Math.ceil(span / 7 / most));
  const here = today < start ? start : today > end ? end : today;
  const back = Array.from({ length: Math.ceil(diff(start, here) / step) }, (_, i) =>
    add(here, -step * (i + 1)),
  ).filter((d) => d > start);
  const ahead = Array.from({ length: Math.ceil(diff(here, end) / step) }, (_, i) =>
    add(here, step * (i + 1)),
  ).filter((d) => d < end);
  return [...new Set([start, ...back.reverse(), here, ...ahead, end])];
}
/**
 * The points a goal has passed. Linked goals use what was saved on the days someone looked, or
 * `read`, the numbers their module can still tell for earlier days.
 */
export function pathOf(
  goal: Goal,
  entries: readonly Entry[],
  { read, now, zone }: { read?: readonly Point[]; now?: Point; zone?: string } = {},
): Point[] {
  const points = new Map<Day, number>();
  const start = () => {
    if (!isKept(goal)) points.set(goal.start, fromOf(goal));
  };
  if (goal.metric) {
    if (goal.from !== undefined) start();
    // The number kept on the goal is one more thing someone saw, on the day it was written.
    const seen = read?.length ? undefined : stampedOn(goal, zone);
    if (seen) points.set(seen, goal.progress.value);
    if (read?.length) for (const p of read) points.set(p.day, p.value);
    else
      for (const e of entries)
        if (e.at !== undefined) points.set(e.day, resized(e.at, e.s ?? 0, scaleOf(goal)));
  } else {
    start();
    const all = levels(goal, entries, zone);
    // Before a log began nobody knows how the number grew, so the line goes straight there.
    const first = all.find((e) => e.first)?.day;
    for (const e of all) if (!first || e.day >= first) points.set(e.day, e.value);
  }
  if (now) points.set(now.day, now.value);
  return [...points]
    .map(([day, value]) => ({ day, value }))
    .filter((p) => p.day >= goal.start)
    .sort((a, b) => a.day.localeCompare(b.day));
}
/**
 * How long nobody knows how the number grew: from the beginning to the first thing that was noted.
 * Nothing is drawn there, because a level line would say that nothing happened.
 */
export function unknownUntil(
  goal: Goal,
  entries: readonly Entry[],
  points: readonly Point[],
): Day | undefined {
  const [begin, next] = points;
  if (!next || begin?.day !== goal.start || next.value === begin.value) return undefined;
  const [first] = entries.filter((e) => e.kind !== 'review');
  if (goal.metric) return next.day;
  if (!first) return next.day;
  return first.first ? first.day : undefined;
}
/**
 * Whether a measure can tell about earlier days. A balance only knows today, and then all days
 * read the same.
 */
export const remembers = (read: readonly Point[]) =>
  read.some((p) => p.value !== read[0]?.value) || (read.length < 2 && !!read.length);

/** What the last seven days changed, or undefined when the path is too short to say. */
export function lastSeven(points: readonly Point[], today: Day) {
  const now = levelOn(points, today);
  const then = levelOn(points, add(today, -7));
  return now === undefined || then === undefined ? undefined : now - then;
}

/* Looking ahead ---------------------------------------------------------------------------------- */

export type Forecast =
  | {
      /** The nearest and the farthest day, and the one in between. */
      from: Day;
      mid?: Day;
      to?: Day;
      pace: Usual;
      weeks: number;
    }
  | { none: 'few' | 'still' | 'far' };
const farthest = 3 * 366;
/**
 * When the goal is reached if the coming weeks are like the middle half of the last eight. It takes
 * six points over at least three weeks, or it says nothing.
 */
export function forecast(goal: Goal, points: readonly Point[], today: Day): Forecast {
  const known = points.filter((p) => p.day <= today);
  const first = known[0]?.day;
  const value = levelOn(known, today);
  if (known.length < 6 || !first || value === undefined || diff(first, today) < 21)
    return { none: 'few' };
  const way = wayOf(goal);
  const steps = Array.from({ length: 8 }, (_, i) => i)
    .filter((i) => add(today, -7 * (i + 1)) >= first)
    .map((i) => {
      const [then, later] = [
        levelOn(known, add(today, -7 * (i + 1))),
        levelOn(known, add(today, -7 * i)),
      ];
      return way * ((later ?? 0) - (then ?? 0));
    });
  const middle = usual(steps);
  const left = way * (aimOf(goal) - value);
  if (!middle || left <= 0) return { none: 'few' };
  if (middle.high <= 0) return { none: 'still' };
  const after = (step: number) => (step > 0 ? Math.ceil((left / step) * 7) : Infinity);
  const day = (step: number) => {
    const days = after(step);
    return days <= farthest ? add(today, days) : undefined;
  };
  const from = day(middle.high);
  if (!from) return { none: 'far' };
  return { from, mid: day(middle.mid), to: day(middle.low), pace: middle, weeks: steps.length };
}
const numbers = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
/** Two dates as someone would say them: "between 3 and 24 March". */
export function between(from: Day, to: Day, today: Day, language?: string) {
  const year = to.slice(0, 4) !== today.slice(0, 4) || from.slice(0, 4) !== today.slice(0, 4);
  const long = (day: Day, named = true) =>
    format(day, language, {
      day: 'numeric',
      month: 'long',
      ...(year && named ? { year: 'numeric' } : {}),
    });
  if (from === to) return `around ${long(from)}`;
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  if (from.slice(0, 7) !== to.slice(0, 7))
    return `between ${long(from, !sameYear)} and ${long(to)}`;
  // The month is said once, and it comes first or last depending on the language.
  return /^\d/.test(long(to))
    ? `between ${Number(from.slice(8))} and ${long(to)}`
    : `between ${long(from, false)} and ${long(to).replace(/^\D+/, '')}`;
}
export function forecastWords(f: Forecast, today: Day, language?: string) {
  if ('none' in f)
    return {
      few: 'A date can be worked out once there are six entries over at least three weeks.',
      still: 'The last weeks do not point to a date. That can change any day.',
      far: 'At the pace of the last weeks it takes more than three years.',
    }[f.none];
  const pace = `At the pace of the last ${numbers[f.weeks] ?? f.weeks} weeks`;
  if (f.to) return `${pace}, ${between(f.from, f.to, today, language)}.`;
  const year = f.from.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' as const };
  return `${pace}, ${format(f.from, language, { day: 'numeric', month: 'long', ...year })} at the earliest.`;
}
/** The same as points to draw, never past the target. */
export function runwayOf(
  goal: Goal,
  f: Exclude<Forecast, { none: string }>,
  value: number,
  today: Day,
) {
  const way = wayOf(goal);
  const aim = aimOf(goal);
  const at = (day: Day, step: number) => {
    const reached = value + (way * Math.max(0, step) * diff(today, day)) / 7;
    return Math.round(way * reached > way * aim ? aim : reached);
  };
  const last = f.to ?? f.mid ?? add(f.from, Math.max(7, diff(today, f.from)));
  const days = [...new Set([today, f.from, ...(f.mid ? [f.mid] : []), last])].sort();
  return days.map((day) => {
    const ends = [at(day, f.pace.low), at(day, f.pace.high)];
    return {
      day,
      value: at(day, f.pace.mid),
      low: Math.min(...ends),
      high: Math.max(...ends),
    };
  });
}

/* Weeks of something kept up ---------------------------------------------------------------------- */

export interface Week {
  from: Day;
  to: Day;
  /** Seven days that all lie inside the goal and are over. */
  whole: boolean;
  running: boolean;
}
export interface KeptWeek extends Week {
  value: number | null;
}
export function weeksOf(goal: Goal, today: Day, weekStart: 'monday' | 'sunday'): Week[] {
  const last = goal.due && goal.due < today ? goal.due : today;
  const weeks: Week[] = [];
  for (let from = getWeekStartLocalDate(goal.start, weekStart); from <= last; from = add(from, 7)) {
    const end = add(from, 6);
    const inside = from >= goal.start && (!goal.due || end <= goal.due);
    weeks.push({
      from: laterDay(goal.start, from),
      to: goal.due && end > goal.due ? goal.due : end,
      whole: inside && end < today,
      running: end >= today && (!goal.due || goal.due >= today),
    });
  }
  // A year and a half is as much as one row can show.
  return weeks.slice(-78);
}
/** What was added within one week, for a goal kept by hand. */
export function sumIn(
  goal: Goal,
  entries: readonly Entry[],
  { from, to }: Pick<Week, 'from' | 'to'>,
) {
  return entries
    .filter((e) => e.kind === 'add' && e.day >= from && e.day <= to)
    .reduce((sum, e) => sum + resized(e.add ?? 0, e.s ?? 0, scaleOf(goal)), 0);
}
/** Weeks that count: whole ones, and any other that reached its number all the same. */
export function weeksKept(goal: Goal, weeks: readonly KeptWeek[]) {
  const aim = aimOf(goal);
  const inside = (w: KeptWeek) => w.value !== null && w.value >= aim;
  const counted = weeks.filter((w) => w.value !== null && !w.running && (w.whole || inside(w)));
  return { inside: counted.filter(inside).length, of: counted.length };
}
export function weeksWords(goal: Goal, weeks: readonly KeptWeek[]) {
  const { inside, of } = weeksKept(goal, weeks);
  const now = weeks.find((w) => w.running);
  const running =
    now && now.value !== null
      ? `This week: ${bare(goal, now.value)} of ${amount(goal, aimOf(goal))} so far.`
      : '';
  const past = of ? `${inside} of ${of} ${of === 1 ? 'week' : 'weeks'} inside.` : '';
  return [past, running].filter(Boolean).join(' ') || 'The first week is still ahead.';
}

/* Who and when ----------------------------------------------------------------------------------- */

/** What each month added, oldest first. */
export function byMonth(all: readonly Level[]) {
  const months = new Map<string, number>();
  for (const e of all)
    if (e.moved && !e.first && e.key)
      months.set(e.day.slice(0, 7), (months.get(e.day.slice(0, 7)) ?? 0) + e.moved);
  return [...months].map(([month, value]) => ({ month, value }));
}
/** Each person's part. In the order of the people given, never by size. */
export function byPerson(all: readonly Level[], order: readonly string[]) {
  const parts = new Map<string, { value: number; days: Set<Day> }>();
  for (const e of all) {
    if (!e.moved || e.first || !e.key) continue;
    const part = parts.get(e.by) ?? { value: 0, days: new Set<Day>() };
    part.value += e.moved;
    part.days.add(e.day);
    parts.set(e.by, part);
  }
  const place = (uid: string) => (order.includes(uid) ? order.indexOf(uid) : order.length);
  return [...parts]
    .map(([uid, { value, days }]) => ({ uid, value, days: days.size }))
    .sort((a, b) => place(a.uid) - place(b.uid) || a.uid.localeCompare(b.uid));
}

/* Looking back and looking after ------------------------------------------------------------------ */

export const reviewed = (goal: Pick<Goal, 'review'>, today: Day): Day | undefined =>
  goal.review === 'None'
    ? undefined
    : addMonthsLocalDate(today, goal.review === 'Quarterly' ? 3 : 1);
/** Goals worth asking about. Only the ones someone did not take out of it. */
export const isReviewed = (goal: Goal) => goal.state === 'Active' && goal.review !== 'None';

/** The days it took, both ends included. */
export const daysTaken = (goal: Goal) =>
  goal.finish ? Math.max(1, diff(goal.start, goal.finish.day) + 1) : undefined;
export const reachedOn = (goal: Goal) =>
  goal.finish?.day ?? Object.keys(goal.activity).filter(isValidLocalDate).sort().at(-1);

/** Entries of a list need names of their own, or two people ticking at once would undo each other. */
export function named(milestones: readonly Milestone[]): Milestone[] {
  const taken = new Set(milestones.map((m) => m.id));
  return milestones.map((m, i) => {
    if (m.id) return m;
    let n = i + 1;
    while (taken.has(`m${n}`)) n += 1;
    taken.add(`m${n}`);
    return { ...m, id: `m${n}` };
  });
}
/** What an older version left out, or undefined when nothing is missing. */
export function settled(goal: Goal, entries: readonly Entry[], zone?: string) {
  const { progress, milestones } = goal;
  const patch: Partial<Goal> = {};
  if (milestones.some((m) => !m.id)) patch.milestones = named(milestones);
  const opens =
    !goal.metric &&
    isCounted(goal) &&
    !isKept(goal) &&
    progress.base === undefined &&
    !!progress.asOf;
  if (opens)
    patch.progress = { ...progress, base: baseFor(goal, entries, tally(goal, entries, zone)) };
  return Object.keys(patch).length ? { patch, opens } : undefined;
}
/** A goal that was over its number on the first day was probably meant to come down to it. */
export function seemsDown(goal: Goal, points: readonly Point[]) {
  if (goal.direction || goal.state !== 'Active' || goal.target <= 0) return false;
  if (goal.metric) return (levelOn(points, goal.start) ?? 0) > goal.target;
  return (
    goal.progress.value > goal.target &&
    Object.keys(goal.activity).every((day) => day <= goal.start)
  );
}

const order = ['Quarter', 'Year', 'Life'] as const;
/** Goals by their horizon, nearest first, each group by its date. */
export function grouped<T extends { payload: Goal }>(rows: readonly T[]) {
  const nearest = (a: T, b: T) =>
    (a.payload.due ?? '9999').localeCompare(b.payload.due ?? '9999') ||
    a.payload.title.localeCompare(b.payload.title);
  return [...order, undefined]
    .map((horizon) => ({
      horizon,
      rows: rows.filter((r) => r.payload.horizon === horizon).sort(nearest),
    }))
    .filter((g) => g.rows.length);
}
export function horizonFor(due: Day | null, today: Day) {
  if (!due) return 'Life' as const;
  if (due <= quarterEnd(today)) return 'Quarter' as const;
  return due <= yearEnd(today) ? ('Year' as const) : ('Life' as const);
}
