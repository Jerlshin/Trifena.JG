import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getWeekStartLocalDate as monday,
} from '@shared/dates/localDate';

const two = (n: number) => String(n).padStart(2, '0');
/** The Sunday of Easter in the Western churches (the method of Meeus, Jones and Butcher). */
export function easter(year: number): Day {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const sum = h + l - 7 * m + 114;
  return `${year}-${two(Math.floor(sum / 31))}-${two((sum % 31) + 1)}` as Day;
}
const sunday = (day: Day) => add(monday(day), 6);
/** The fourth Sunday before Christmas: the first one from 27 November on. */
export const advent = (year: number) => sunday(`${year}-11-27` as Day);

/**
 * The season of the church year, by the calendar most Western churches share. Only its name, without
 * readings or texts.
 */
export function season(day: Day): string {
  const year = Number(day.slice(0, 4));
  const since = diff(easter(year), day);
  if (day >= advent(year)) return day >= `${year}-12-25` ? 'Christmas' : 'Advent';
  // Christmas lasts until the Sunday after 6 January.
  const baptism = sunday(`${year}-01-07` as Day);
  if (day <= baptism) return 'Christmas';
  if (since < -46) return 'Ordinary Time';
  if (since < -3) return since >= -7 ? 'Holy Week' : 'Lent';
  if (since < 0) return 'The Three Days';
  if (since <= 49) return since === 49 ? 'Pentecost' : 'Easter';
  return 'Ordinary Time';
}
