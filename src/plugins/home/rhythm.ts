import {
  addDaysLocalDate as add,
  addMonthsLocalDate,
  type LocalDateString as Day,
  daysInMonth,
  diffDaysLocalDate as diff,
  isValidLocalDate,
} from '@shared/dates/localDate';

/** Small on purpose: the manifest needs this in the first download to fill in `soon`. */
export type Unit = 'day' | 'week' | 'month' | 'year';
export interface Rhythm {
  /** What earlier versions read. Always filled, and close to the truth for the other forms. */
  cadenceDays?: number;
  /** Counted from the last time. */
  every?: { n: number; unit: Unit };
  /** The months it belongs to, from 1. Done in any of their days. */
  months?: number[];
  /** One date a year. */
  fixed?: { m: number; d: number };
}
export interface Timed extends Rhythm {
  lastDone?: string;
  /** How often it was done on each day. */
  activity?: Record<string, number>;
  /** The first date of something never done, or a later one than its rhythm would give. */
  snoozeUntil?: string;
}
const length: Record<Unit, number> = { day: 1, week: 7, month: 30.4375, year: 365.25 };
export const dayOr = (day: string | undefined): Day | undefined =>
  day && isValidLocalDate(day) ? day : undefined;
/**
 * The last time, which is the latest day that counts. A phone that comes back online late may have
 * written an earlier day over a later one, and both days are still in the counts.
 */
export function lastTime({ lastDone, activity = {} }: Pick<Timed, 'lastDone' | 'activity'>) {
  const days = Object.keys(activity).filter((day) => activity[day]);
  return [lastDone, ...days]
    .flatMap((day) => dayOr(day) ?? [])
    .sort()
    .at(-1);
}
const two = (n: number) => String(n).padStart(2, '0');

/** The usual number of days between two times. */
export function usualDays({ cadenceDays, every, months, fixed }: Rhythm): number {
  if (fixed) return 365;
  if (months?.length) return Math.round(365 / new Set(months).size);
  if (every) return Math.max(1, Math.round(every.n * length[every.unit]));
  return Math.max(1, cadenceDays ?? 14);
}
/** The dates of one year that a calendar rhythm names. None when it counts from the last time. */
function named({ months, fixed }: Rhythm, year: number): Day[] {
  if (year < 1 || year > 9999) return [];
  const at = `${String(year).padStart(4, '0')}`;
  if (fixed) {
    const month = `${at}-${two(fixed.m)}`;
    return [`${month}-${two(Math.min(fixed.d, daysInMonth(month)))}` as Day];
  }
  return [...new Set(months)].sort((a, b) => a - b).map((m) => `${at}-${two(m)}-01` as Day);
}
/** The first day a calendar rhythm names after this one. */
export function namedAfter(p: Rhythm, day: Day): Day | undefined {
  const year = Number(day.slice(0, 4));
  return [...named(p, year), ...named(p, year + 1)].find((d) => d > day);
}
/**
 * When it is due after being done on a day.
 *
 * Work done shortly before its date counts for that date: an October job finished in September is
 * next due a year later. "Shortly" is the last quarter of the time between two dates. The same job
 * finished late, in November, is due again next October.
 */
export function nextAfter(p: Rhythm, done: Day): Day {
  const next = namedAfter(p, done);
  if (!next) {
    const { n, unit } = p.every ?? { n: usualDays(p), unit: 'day' };
    if (unit === 'day' || unit === 'week') return add(done, unit === 'week' ? n * 7 : n);
    return addMonthsLocalDate(done, unit === 'year' ? n * 12 : n);
  }
  const year = Number(next.slice(0, 4));
  const before = [...named(p, year - 1), ...named(p, year)].filter((d) => d < next).at(-1);
  const gap = before ? diff(before, next) : 365;
  return diff(done, next) <= gap / 4 ? (namedAfter(p, next) ?? next) : next;
}
/** The day it wants attention. Undefined for something never done and without a first date. */
export function dueOf(p: Timed): Day | undefined {
  const put = dayOr(p.snoozeUntil);
  const done = lastTime(p);
  if (!done) return put;
  const due = nextAfter(p, done);
  return put && put > due ? put : due;
}
/** Leaves this time out: the next date of its own rhythm that is still ahead. */
export function skipTo(p: Timed, today: Day): Day {
  let day = dueOf(p) ?? today;
  do day = nextAfter(p, day);
  while (day <= today);
  return day;
}

/** A warranty is worth a look two months before it ends. */
export const warrantyDays = 60;
export function soonOf(
  p: Timed & { kind: string; warrantyUntil?: string },
  today: string,
): string | undefined {
  if (p.kind === 'chore') return dueOf(p);
  const until = dayOr(p.warrantyUntil);
  return until && until >= today ? add(until, -warrantyDays) : undefined;
}
