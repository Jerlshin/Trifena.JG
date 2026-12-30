import { daysInMonth, isValidLocalDate, type LocalDateString } from './localDate.js';

/** The same day in another year. A leap day falls back to the 28th. */
export function inYear(day: LocalDateString, year: number): LocalDateString {
  const month = `${year}-${day.slice(5, 7)}`;
  const last = Math.min(Number(day.slice(8)), daysInMonth(month));
  return `${month}-${String(last).padStart(2, '0')}` as LocalDateString;
}
/** The next time a yearly day comes round, today included. */
export function nextYearly(day: string | undefined, today: LocalDateString) {
  if (!day || !isValidLocalDate(day)) return undefined;
  const year = Number(today.slice(0, 4));
  const next = inYear(day, year);
  return next >= today ? next : inYear(day, year + 1);
}
