import {
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { about, cash } from './figures';
import type { Left, RunwayView, usualPace } from './plan';

/** What the figures say, as sentences. Kept apart from the drawing, so each can be checked. */
export const monthName = (month: string, options: Intl.DateTimeFormatOptions = { month: 'long' }) =>
  format(assertLocalDate(`${month}-01`), undefined, options);
export function ordinal(n: number) {
  const tail = n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${tail}`;
}
const long = (day: Day) => format(day, undefined, { day: 'numeric', month: 'long' });
/** "the 28th" while it is close, and the whole date when that could mean another month. */
export const theDay = (day: Day, today: Day) =>
  diff(today, day) < 28 ? `the ${ordinal(Number(day.slice(8)))}` : long(day);

export function leftWords({ left, until, days, perDay, payday }: Left, home: string, today: Day) {
  const when = payday ? `before ${theDay(until, today)}` : 'before the month ends';
  if (left < 0) return `${cash(-left, home)} short ${when}`;
  const arrival = until === today && payday ? `${payday} is due today` : '';
  const each = days > 1 && left > 0 ? `about ${cash(perDay, home)} a day` : '';
  return [arrival || `${days} ${days === 1 ? 'day' : 'days'} to go`, each]
    .filter(Boolean)
    .join(', ');
}
/** Where the figure comes from, so nobody has to take it on trust. */
export function leftSource({ liquid, bills, due, keep, missing }: Left, home: string) {
  return [
    `${cash(liquid, home)} in bank and cash`,
    due > 0 && `${cash(due, home)} for ${bills.length} ${bills.length === 1 ? 'bill' : 'bills'}`,
    keep > 0 && `${cash(keep, home)} you keep`,
  ]
    .filter(Boolean)
    .join(', minus ')
    .concat(missing.length ? `. No exchange rate for ${missing.join(', ')}` : '', '.');
}
export function runwayWords({ lowest, weekly }: RunwayView, home: string, today: Day) {
  const { day, low, mid, high } = lowest;
  const when = day === today ? 'today' : `on ${long(day)}`;
  if (!weekly) return `Lowest ${when}: ${cash(mid, home)}, from known dates alone.`;
  if (low === high) return `Lowest ${when}: about ${about(mid, home)}.`;
  return `Lowest ${when}: about ${about(mid, home)}, between ${about(low, home)} and ${about(high, home)}.`;
}
export function paceWords(
  { now, band, until, months }: ReturnType<typeof usualPace>,
  month: string,
  today: Day,
  home: string,
) {
  const spent = now[until - 1] ?? 0;
  const by = today.startsWith(month) ? `by the ${ordinal(until)}` : `in ${monthName(month)}`;
  const usual = band?.[until - 1];
  const range = usual
    ? usual.low === usual.high
      ? ` Usually ${about(usual.mid, home)}.`
      : ` Usually ${about(usual.low, home)} to ${about(usual.high, home)}.`
    : months
      ? ' What is usual shows after three whole months.'
      : '';
  return `${cash(spent, home)} ${by}.${range}`;
}
export const monthsOf = (tenths: number) =>
  `${(tenths / 10).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${tenths === 10 ? 'month' : 'months'}`;
