import { monthsIn } from '@core/plugins/live';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
  listDaysLocalDate as list,
} from '@shared/dates/localDate';
import { counts, effectiveGoal, type Habit, type Point, pattern, ruleWords } from './engine';

export const percent = (n: number) => `${Math.round(n * 100)}%`;
export const shortDay = (d: Day) => format(d, undefined, { day: 'numeric', month: 'short' });
export const weekdayNames = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
/** Days of a year that a habit could have been kept on, up to today. */
export function daysOfYear(year: number, start: Day, today: Day): Day[] {
  const first = assertLocalDate(`${year}-01-01`);
  const last = assertLocalDate(`${year}-12-31`);
  return list(start > first ? start : first, today < last ? today : last);
}
/** Months to read for a year and for the last ninety days. In this year most of them are the same. */
export function monthsFor(year: number, start: Day, today: Day) {
  const days = [...daysOfYear(year, start, today), ...lastDays(90, start, today)];
  return [...new Set(days.map((d) => d.slice(0, 7)))].sort();
}
export function lastDays(n: number, start: Day, today: Day): Day[] {
  const first = add(today, 1 - n);
  return list(start > first ? start : first, today);
}
/** Stretches of days that did not count, from and to an index, for the ground of a chart. */
export function pauses(points: Point[]) {
  const found: { from: number; to: number; label: string }[] = [];
  points.forEach(({ state }, i) => {
    if (state !== 'break') return;
    const last = found.at(-1);
    if (last?.to === i - 1) last.to = i;
    else found.push({ from: i, to: i, label: 'On a break' });
  });
  return found;
}
/** Where another rule began, in words, for a chart that starts at the first of these days. */
export function changes(h: Habit, days: Day[]) {
  return (h.periods ?? []).slice(1).flatMap((p) => {
    const index = days.indexOf(p.from);
    if (index < 0) return [];
    const goal = counts(h) ? `${p.goal} ${h.unit}`.trim() : '';
    return [{ index, label: goal || ruleWords(p), kind: 'mark' as const }];
  });
}
export function strengthWords(values: number[]) {
  const now = Math.round(values.at(-1) ?? 0);
  const before = values.at(-29);
  if (before === undefined) return `Strength ${now}.`;
  const by = now - Math.round(before);
  return `Strength ${now}, ${by ? `${by > 0 ? 'up' : 'down'} ${Math.abs(by)}` : 'the same as'} ${
    by ? 'in four weeks' : 'four weeks ago'
  }.`;
}
export function patternWords(points: Point[]) {
  const shares = pattern(points);
  const known = shares.flatMap((v, i) => (v === null ? [] : [{ v, name: weekdayNames[i] ?? '' }]));
  const best = Math.max(...known.map((k) => k.v));
  const names = known.filter((k) => k.v === best).map((k) => k.name);
  if (!known.length || best === 0) return 'No weekday stands out yet.';
  if (names.length === known.length) return `Every weekday alike, ${percent(best)} of the time.`;
  if (names.length > 2)
    return `Most often on ${names.length} weekdays, ${percent(best)} of the time.`;
  return `Most often on ${names.join(' and ')}, ${percent(best)} of the time.`;
}
/** Everything kept in a year of one habit, in its own unit. */
export function yearWords(h: Habit, points: Point[], total: number, year: number) {
  const kept = points.filter((p) => p.state === 'kept').length;
  const days = `Kept on ${kept} ${kept === 1 ? 'day' : 'days'} in ${year}`;
  const amount = Math.round(total * 10) / 10;
  return counts(h) && total ? `${days}, ${amount} ${h.unit}`.trim().concat(' in all.') : `${days}.`;
}
export const goalWords = (h: Habit) =>
  counts(h) ? `${h.mode === 'Limit' ? 'At most ' : ''}${effectiveGoal(h)} ${h.unit}`.trim() : '';
export const monthsOf = (from: Day, to: Day) => monthsIn({ startDate: from, endDate: to });
