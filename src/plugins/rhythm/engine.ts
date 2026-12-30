import type { Item } from '@core/data/items';
import type { Reference } from '@core/links/types';
import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { inYear, nextYearly } from '@shared/dates/yearly';

export const kinds = { countdown: 'Countdown', event: 'Event', timeblock: 'Time block' } as const;
export type Kind = keyof typeof kinds;
export interface RhythmEntry {
  kind: Kind;
  title: string;
  date: Day;
  time?: string;
  durationMins?: number;
  repeatYearly?: boolean;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}
/** When this next happens. A yearly date rolls forward, and anything else keeps its own day. */
export function occurrence(entry: Pick<RhythmEntry, 'date' | 'repeatYearly'>, today: Day): Day {
  if (!entry.repeatYearly || entry.date >= today) return entry.date;
  return nextYearly(entry.date, today) ?? entry.date;
}
/** Every day in a range on which this happens, never before it first did. */
export function occurrencesIn(entry: RhythmEntry, from: Day, to: Day): Day[] {
  if (!entry.repeatYearly) return entry.date >= from && entry.date <= to ? [entry.date] : [];
  const days: Day[] = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
    const day = inYear(entry.date, year);
    if (day >= from && day <= to && day >= entry.date) days.push(day);
  }
  return days;
}
/** A distance in days, split so the number can be set large. */
export function distance(day: Day, today: Day): { figure: string; rest: string } {
  const gap = diff(today, day);
  if (gap === 0) return { figure: 'Today', rest: '' };
  if (gap === 1) return { figure: 'Tomorrow', rest: '' };
  if (gap === -1) return { figure: 'Yesterday', rest: '' };
  return { figure: String(Math.abs(gap)), rest: gap > 0 ? 'days to go' : 'days ago' };
}
export function inWords(day: Day, today: Day) {
  const { figure, rest } = distance(day, today);
  return rest ? `${figure} ${rest}` : figure;
}

type Imported = Pick<RhythmEntry, 'title' | 'date' | 'time' | 'durationMins' | 'body'> & {
  repeatYearly?: boolean;
};
const plain = (value: string) =>
  value
    .replace(/\\n/gi, '\n')
    .replace(/\\([,;\\])/g, '$1')
    .trim();
const escaped = (value: string) => value.replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, '\\n');

/** Reads a standard calendar file on this device. Times marked as UTC move to the reader's zone. */
export function parseIcsEvents(raw: string, timezone = 'UTC'): Imported[] {
  // Long lines are folded onto the next one with a leading space.
  const blocks = raw
    .replace(/\r?\n[ \t]/g, '')
    .split(/BEGIN:VEVENT/i)
    .slice(1);
  const found: Imported[] = [];
  for (const block of blocks) {
    const field = (name: string) =>
      new RegExp(`^${name}(?:;[^:\\r\\n]*)?:([^\\r\\n]*)`, 'im').exec(block)?.[1] ?? '';
    const title = plain(field('SUMMARY'));
    const at = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z)?)?/.exec(field('DTSTART').trim());
    if (!title || !at) continue;
    const [, y, m, d, hour, minute, utc] = at;
    let date = `${y}-${m}-${d}`;
    if (!isValidLocalDate(date)) continue;
    let time = hour && `${hour}:${minute}`;
    if (utc) {
      const instant = new Date(`${date}T${time}:00Z`);
      date = getTodayLocalDate(timezone, instant);
      time = new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
      }).format(instant);
    }
    const length = /^PT(?:(\d+)H)?(?:(\d+)M)?/i.exec(field('DURATION').trim());
    const minutes = Number(length?.[1] ?? 0) * 60 + Number(length?.[2] ?? 0);
    found.push({
      title: title.slice(0, 120),
      date: date as Day,
      body: plain(field('DESCRIPTION')).slice(0, 400),
      ...(time ? { time } : {}),
      ...(minutes > 0 && minutes <= 1440 ? { durationMins: minutes } : {}),
      ...(/FREQ=YEARLY/i.test(field('RRULE')) ? { repeatYearly: true } : {}),
    });
  }
  return found.slice(0, 40);
}
export function exportIcs(items: Item<RhythmEntry>[]): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Trifena//Rhythm//EN',
    ...items.flatMap(({ id, payload: p }) => {
      const day = p.date.replaceAll('-', '');
      return [
        'BEGIN:VEVENT',
        `UID:${id}@trifena.local`,
        // A time without a zone means the same clock time wherever the file is opened.
        p.time
          ? `DTSTART:${day}T${p.time.replace(':', '').slice(0, 4)}00`
          : `DTSTART;VALUE=DATE:${day}`,
        ...(p.time && p.durationMins ? [`DURATION:PT${p.durationMins}M`] : []),
        ...(p.repeatYearly ? ['RRULE:FREQ=YEARLY'] : []),
        `SUMMARY:${escaped(p.title)}`,
        ...(p.body ? [`DESCRIPTION:${escaped(p.body).slice(0, 300)}`] : []),
        'END:VEVENT',
      ];
    }),
    'END:VCALENDAR',
  ].join('\r\n');
}
