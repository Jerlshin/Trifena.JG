import { daysInMonth, type LocalDateString } from '../dates/localDate.js';
import { type Repeat, weekdayOf } from '../repeat.js';
import { weekdayCodes } from './zones.js';

/** Why a rule cannot be kept, in words for the person who imports it. */
export class Unsupported extends Error {}
const refuse = (why: string): never => {
  throw new Unsupported(why);
};
const twoADay = 'It repeats several times a day';
const manyDays = 'It repeats on several days of the month';
const offStart = 'Its first date does not follow its own rule';
const special = 'Its repeat uses a rule that Trifena does not have';

const list = (text?: string) => (text ? text.split(',').map((v) => v.trim()) : []);
const inOrder = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const longest = (month: number) => daysInMonth(`2024-${String(month).padStart(2, '0')}`);
const isWeek = (n: number): n is NonNullable<Repeat['nth']>['week'] =>
  n === -1 || (n >= 1 && n <= 5);

/**
 * An RRULE as a Repeat. Throws `Unsupported` for rules that would fall on other days here. UNTIL is
 * left to the caller, who knows the time zone.
 */
export function readRule(value: string, start: LocalDateString): Repeat {
  const parts = new Map(
    value.split(';').map((part) => {
      const [key = '', ...rest] = part.split('=');
      return [key.trim().toUpperCase(), rest.join('=').trim().toUpperCase()] as const;
    }),
  );
  const known = /^(?:FREQ|INTERVAL|COUNT|UNTIL|BYDAY|BYMONTHDAY|BYMONTH|BYSETPOS|WKST|)$/;
  const freq = parts.get('FREQ') ?? '';
  if (/^(?:SECOND|MINUTE|HOUR)LY$/.test(freq) || parts.has('BYHOUR')) refuse(twoADay);
  if ([...parts.keys()].some((key) => !known.test(key))) refuse(special);

  const n = Number(parts.get('INTERVAL') || 1);
  const count = Number(parts.get('COUNT') || 0);
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(count) || count < 0) refuse(special);
  const ends = count ? { count } : {};
  const startDay = Number(start.slice(8));
  const startMonth = Number(start.slice(5, 7));
  const months = inOrder(list(parts.get('BYMONTH')).map(Number));
  if (months.some((m) => !(m >= 1 && m <= 12))) refuse(special);
  const dates = inOrder(list(parts.get('BYMONTHDAY')).map(Number));
  const position = parts.has('BYSETPOS') ? Number(parts.get('BYSETPOS')) : undefined;
  const byday = list(parts.get('BYDAY')).map((text) => {
    const [, week, code = ''] = /^([+-]?\d+)?([A-Z]{2})$/.exec(text) ?? [];
    const day = weekdayCodes.indexOf(code);
    return day < 0 ? refuse(special) : { week: week ? Number(week) : undefined, day };
  });
  const days = inOrder(byday.map(({ day }) => day));
  const ordinal = byday.some(({ week }) => week !== undefined);
  const weekday = days.length ? { days } : {};

  if (freq === 'DAILY' || freq === 'WEEKLY') {
    if (months.length || dates.length || ordinal || position !== undefined) refuse(special);
    if (freq === 'DAILY') {
      if (days.length && n > 1) refuse(special);
      return { n, unit: days.length ? 'week' : 'day', ...weekday, ...ends };
    }
    // Weeks begin on Monday here. That only matters when it moves a day into another week.
    const first = weekdayCodes.indexOf(parts.get('WKST') ?? 'MO');
    const from = weekdayOf(start);
    const place = (day: number) => (day - first + 7) % 7;
    if (n > 1 && first > 0 && days.some((day) => place(day) - place(from) !== day - from))
      refuse('Its weeks begin on another day than Monday');
    return { n, unit: 'week', ...weekday, ...ends };
  }

  if (freq !== 'MONTHLY' && freq !== 'YEARLY') refuse(special);
  const yearly = freq === 'YEARLY';
  const rule: Repeat = { n, unit: yearly ? 'year' : 'month' };
  // A yearly rule in the month it starts in needs no list of months.
  const own = yearly && (!months.length || months.join() === String(startMonth));
  const only = months.length && !own ? { months } : {};
  // Without a month these would mean every month, and a position would count through the whole year.
  if (yearly && (months.length ? position !== undefined && months.length > 1 : dates.length > 0))
    refuse(special);
  if (byday.length) {
    if (dates.length) refuse(special);
    if (days.length === 7 && position === -1 && !ordinal)
      return { ...rule, last: true, ...only, ...ends };
    if (!yearly && !ordinal && position === undefined && n === 1 && !months.length)
      return { n: 1, unit: 'week', days, ...ends };
    if (yearly && !months.length) refuse(special);
    const [one, ...others] = byday;
    if (!one || others.length || (ordinal && position !== undefined)) return refuse(manyDays);
    const week = one.week ?? position;
    if (week === undefined || !isWeek(week)) return refuse(special);
    return { ...rule, nth: { week, day: one.day }, ...only, ...ends };
  }
  if (dates.length > 1 || position !== undefined) {
    // "The last of 28, 29, 30, 31" is how the 31st is written that also comes in shorter months.
    const top = dates.at(-1) ?? 0;
    const clipped = position === -1 && dates.join() === range(28, top).join();
    if (!clipped) refuse(manyDays);
    if (top === startDay) return { ...rule, ...only, ...ends };
    return top === 31 ? { ...rule, last: true, ...only, ...ends } : refuse(offStart);
  }
  const [date = startDay] = dates;
  if (date === -1) return { ...rule, last: true, ...only, ...ends };
  if (date !== startDay) refuse(offStart);
  if (own || date <= 29) return { ...rule, ...only, ...ends };
  // Other calendars leave out months without a 30th or 31st, where Trifena takes their last day.
  const fits = (months.length ? months : range(1, 12)).filter((m) => longest(m) >= date);
  return { ...rule, months: fits, ...ends };
}

/** A Repeat as an RRULE, without its end. Null for "after it is done", which no calendar knows. */
export function writeRule(given: Repeat, start: LocalDateString): string | null {
  if (given.after) return null;
  // Several months of every year are the same as those months, which can also say "or the last day".
  const plain = given.unit === 'year' && given.n === 1 && !given.nth && !given.last;
  const moves = plain && (given.months?.length ?? 0) > 1 && Number(start.slice(8)) > 28;
  const rule: Repeat = moves ? { ...given, unit: 'month' } : given;
  const months = inOrder(rule.months ?? []);
  const month = Number(start.slice(5, 7));
  const day = Number(start.slice(8));
  const parts = [
    `FREQ=${{ day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[rule.unit]}`,
    ...(rule.n > 1 ? [`INTERVAL=${rule.n}`] : []),
  ];
  if (rule.unit === 'week' && rule.days?.length)
    parts.push(
      `BYDAY=${inOrder(rule.days)
        .map((d) => weekdayCodes[d])
        .join()}`,
    );
  if (rule.unit === 'month' || rule.unit === 'year') {
    const yearly = rule.unit === 'year';
    const inMonths = months.length ? months : [month];
    // The 31st, or the last day where there is none. Not needed where every month is long enough.
    const short = (yearly ? inMonths : months.length ? months : range(1, 12)).some(
      (m) => day > (m === 2 ? 28 : longest(m)),
    );
    const clip = !rule.nth && !rule.last && day > 28 && short && !(yearly && months.length > 1);
    if (months.length || (yearly && (rule.nth || rule.last || clip)))
      parts.push(`BYMONTH=${inMonths.join()}`);
    if (rule.nth) parts.push(`BYDAY=${rule.nth.week}${weekdayCodes[rule.nth.day]}`);
    else if (rule.last) parts.push('BYMONTHDAY=-1');
    else if (clip) parts.push(`BYMONTHDAY=${range(28, day).join()}`, 'BYSETPOS=-1');
    else if (months.length) parts.push(`BYMONTHDAY=${day}`);
  }
  if (rule.count) parts.push(`COUNT=${rule.count}`);
  return parts.join(';');
}
