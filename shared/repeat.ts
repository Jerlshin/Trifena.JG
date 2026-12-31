import {
  addDaysLocalDate as add,
  daysInMonth,
  diffDaysLocalDate as diff,
  formatLocalDate,
  type LocalDateString,
  getWeekStartLocalDate as monday,
  shiftMonth,
} from './dates/localDate.js';

/**
 * How something comes back. Weekdays count from 0 = Monday and months from 1 = January.
 *
 * A rule never stores the day it started on. That is the start of the series, or the `anchor` (a day
 * of the month) where a series can be moved. So "monthly on the 31st" is `{ n: 1, unit: 'month' }`
 * with anchor 31: it lands on 28 February and returns to 31 March.
 */
export interface Repeat {
  n: number;
  unit: 'day' | 'week' | 'month' | 'year';
  /** Weekdays, for weeks only. */
  days?: number[];
  /** The last day of the month. */
  last?: true;
  /** Counted from the day it was finished, not from the day it was due. */
  after?: true;
  /** The second Tuesday, or with -1 the last one. For months and years. */
  nth?: { week: 1 | 2 | 3 | 4 | 5 | -1; day: number };
  /** Only in these months. */
  months?: number[];
  /** The last day it may fall on. */
  until?: LocalDateString;
  /** How often in total, the start included. */
  count?: number;
}

/** 0 = Monday, 6 = Sunday. */
export const weekdayOf = (day: LocalDateString) => diff(monday(day), day);

/** Undefined past the year 9999, where plain dates end. */
function plus(day: LocalDateString, by: number): LocalDateString | undefined {
  const next = add(day, by);
  return next.length === 10 ? next : undefined;
}
const dayOf = (month: string, day: number) =>
  `${month}-${String(day).padStart(2, '0')}` as LocalDateString;
const inOrder = (values: number[] | undefined, low: number, high: number) =>
  [...new Set(values)].filter((v) => v >= low && v <= high).sort((a, b) => a - b);

/** The day a rule names within one month. The fifth Friday is missing from most. */
function dayIn(month: string, rule: Repeat, anchor: number): LocalDateString | undefined {
  const length = daysInMonth(month);
  if (!rule.nth) return dayOf(month, rule.last ? length : Math.min(anchor, length));
  const { week, day } = rule.nth;
  const first = 1 + ((day - weekdayOf(dayOf(month, 1)) + 7) % 7);
  const date = week === -1 ? first + 7 * Math.floor((length - first) / 7) : first + 7 * (week - 1);
  return date <= length ? dayOf(month, date) : undefined;
}

/** Every day the rule names from the start on, in order. Whole periods before `since` are skipped. */
function* named(
  rule: Repeat,
  start: LocalDateString,
  since: LocalDateString,
  anchor: number,
): Generator<LocalDateString> {
  const n = Number.isSafeInteger(rule.n) && rule.n > 0 ? rule.n : 1;
  const periods = (length: number) => Math.max(0, Math.floor(length / n)) * n;
  if (rule.unit === 'day') {
    let day = plus(start, periods(diff(start, since)));
    for (; day; day = plus(day, n)) yield day;
    return;
  }
  if (rule.unit === 'week') {
    const first = monday(start);
    const chosen = inOrder(rule.days, 0, 6);
    const days = chosen.length ? chosen : [weekdayOf(start)];
    let week = plus(first, periods(Math.floor(diff(first, since) / 7)) * 7);
    for (; week; week = plus(week, 7 * n))
      for (const index of days) {
        const day = plus(week, index);
        if (day && day >= start) yield day;
      }
    return;
  }
  const chosen = inOrder(rule.months, 1, 12);
  const [year = 0, month = 1] = start.split('-').map(Number);
  const [toYear = 0, toMonth = 1] = since.split('-').map(Number);
  const yearly = rule.unit === 'year';
  // A rule that names no day at all, such as a fifth Monday in an odd choice of months, has to end.
  let empty = 0;
  for (
    let k = periods(yearly ? toYear - year : (toYear - year) * 12 + toMonth - month);
    empty < 400;
    k += n
  ) {
    const months = yearly
      ? (chosen.length ? chosen : [month]).map((m) => shiftMonth(dayOf(`${year}`, m), k * 12))
      : [shiftMonth(start.slice(0, 7), k)];
    empty += 1;
    for (const at of months) {
      if (at.length !== 7) return;
      if (!yearly && chosen.length && !chosen.includes(Number(at.slice(5)))) continue;
      const day = dayIn(at, rule, anchor);
      if (!day) continue;
      empty = 0;
      if (day >= start) yield day;
    }
  }
}

/** The start, which always counts as in a calendar file, then the days named after it. */
function* series(
  rule: Repeat,
  start: LocalDateString,
  since: LocalDateString,
  anchor = Number(start.slice(8)),
): Generator<LocalDateString> {
  let left = rule.count ?? Number.POSITIVE_INFINITY;
  const open = (day: LocalDateString) => left-- > 0 && !(rule.until && day > rule.until);
  if (!open(start)) return;
  yield start;
  if (rule.after) return;
  // A limited number can only be counted from the beginning.
  for (const day of named(rule, start, rule.count === undefined ? since : start, anchor)) {
    if (day === start) continue;
    if (!open(day)) return;
    yield day;
  }
}

/** The first day the rule names, that day included. For a rule that was just typed. */
export function firstOf(
  rule: Repeat,
  from: LocalDateString,
  anchor = Number(from.slice(8)),
): LocalDateString {
  if (rule.after) return from;
  for (const day of named(rule, from, from, anchor)) return day;
  return from;
}

/**
 * The first date after `from`, or null when the series has ended.
 *
 * `start` is the first day of the series. It decides which weeks "every 2 weeks" means and where a
 * `count` begins. Without it `from` is taken as a day of the series and `count` is ignored. With
 * `after`, `from` is the day it was finished.
 */
export function nextOf(
  rule: Repeat,
  from: LocalDateString,
  { anchor, start }: { anchor?: number; start?: LocalDateString } = {},
): LocalDateString | null {
  if (rule.after) {
    // From the day it was done, so no weekday or day of the month is kept.
    const plain: Repeat = { n: rule.n, unit: rule.unit };
    for (const day of named(plain, from, from, Number(from.slice(8))))
      if (day > from) return rule.until && day > rule.until ? null : day;
    return null;
  }
  const known = start ? rule : { ...rule, count: undefined };
  for (const day of series(known, start ?? from, from, anchor)) if (day > from) return day;
  return null;
}

/**
 * Where a task goes when it is ticked today.
 *
 * It moves once, to the first date of its own rhythm after today. So a daily task ten days late goes
 * to tomorrow, a Monday task goes to the coming Monday, and "every 2 weeks" keeps its weeks. Ticked
 * early, it goes to the date after the one that was due. With `after` it counts from today.
 *
 * `due` must be a day of the rhythm. If one date was moved by hand, pass the day it was moved from.
 * `count` is ignored, because a single due day does not say how many came before.
 */
export function lateNext(
  rule: Repeat,
  due: LocalDateString,
  today: LocalDateString,
  anchor?: number,
): LocalDateString | null {
  if (rule.after) return nextOf(rule, today);
  return nextOf({ ...rule, count: undefined }, due > today ? due : today, { start: due, anchor });
}

/**
 * Every date in a range, both ends included. Skipped days are left out but still use up `count`, as
 * in a calendar file. A rule with `after` has only its start, since the rest is not known yet.
 */
export function occurrences(
  rule: Repeat,
  start: LocalDateString,
  range: { from: LocalDateString; to: LocalDateString },
  {
    skip = [],
    cap = 750,
    anchor,
  }: { skip?: readonly string[]; cap?: number; anchor?: number } = {},
): LocalDateString[] {
  const left = new Set(skip);
  const days: LocalDateString[] = [];
  const since = range.from > start ? range.from : start;
  for (const day of series(rule, start, since, anchor)) {
    if (day > range.to || days.length >= cap) break;
    if (day >= range.from && !left.has(day)) days.push(day);
  }
  return days;
}

const ordinals = new Map([
  [1, 'first'],
  [2, 'second'],
  [3, 'third'],
  [4, 'fourth'],
  [5, 'fifth'],
  [-1, 'last'],
]);
function ordinal(n: number) {
  const teen = n % 100 > 10 && n % 100 < 14;
  return `${n}${(!teen && ['', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
}

/**
 * The rule in plain words: "Every 2 weeks on Monday and Thursday". The sentence is English, so names
 * stay English too, and `locale` only chooses between its kinds. With `anchor` a monthly rule names
 * its day.
 */
export function describe(rule: Repeat, locale = 'en-GB', anchor?: number): string {
  const words = /^en\b/i.test(locale) ? locale : 'en-GB';
  const list = (names: string[]) => new Intl.ListFormat(words).format(names);
  // 1 January 2024 was a Monday.
  const weekday = (i: number) => formatLocalDate(add('2024-01-01', i), words, { weekday: 'long' });
  const month = (m: number) =>
    formatLocalDate(dayOf('2024', m).concat('-01') as LocalDateString, words, { month: 'long' });
  const several = rule.n > 1 ? `${rule.n} ${rule.unit}s` : '';
  const every = `Every ${several || rule.unit}`;
  const days = inOrder(rule.days, 0, 6);
  const months = inOrder(rule.months, 1, 12).map(month);
  const which = rule.nth
    ? `the ${ordinals.get(rule.nth.week)} ${weekday(rule.nth.day)}`
    : rule.last
      ? 'the last day'
      : '';

  let text = every;
  if (rule.after) text = `${several || `1 ${rule.unit}`} after it is done`;
  else if (rule.unit === 'week' && days.length) {
    const workdays = days.join() === '0,1,2,3,4';
    const names = days.length === 7 ? 'day' : workdays ? 'weekday' : list(days.map(weekday));
    if (!several) text = `Every ${names}`;
    else if (days.length < 7) text = `${every} on ${workdays ? 'weekdays' : names}`;
    else text = `${every} on every day`;
  } else if (rule.unit === 'month') {
    if (which) text = `${every} on ${which}`;
    else if (anchor) text = `${every} on the ${ordinal(anchor)}`;
    if (months.length) text += ` in ${list(months)}`;
  } else if (rule.unit === 'year') {
    if (which) text = `${every} on ${which}${months.length ? ` of ${list(months)}` : ''}`;
    else if (months.length) text = `${every} in ${list(months)}`;
  }
  if (rule.until)
    text += `, until ${formatLocalDate(rule.until, words, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  if (rule.count) text += `, ${rule.count === 1 ? 'once' : `${rule.count} times`}`;
  return text;
}
