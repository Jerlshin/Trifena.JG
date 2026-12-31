import { isValidLocalDate, isValidTimezone, type LocalDateString } from '../dates/localDate.js';
import { weekdayOf } from '../repeat.js';

/** A clock time on a calendar day. */
export interface WallTime {
  day: LocalDateString;
  /** 'HH:MM' */
  time: string;
}

const hour = 3_600_000;
const formats = new Map<string, Intl.DateTimeFormat>();
const valid = new Map<string, boolean>();
/** Remembered, because asking the browser is slow and a file asks for each of its events. */
function isZone(tz: string): boolean {
  const known = valid.get(tz) ?? isValidTimezone(tz);
  valid.set(tz, known);
  return known;
}
/** How far a zone is ahead of UTC at an instant, in milliseconds. */
function offsetAt(instant: number, tz: string): number {
  let format = formats.get(tz);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formats.set(tz, format);
  }
  const parts = new Map(format.formatToParts(instant).map((p) => [p.type, Number(p.value)]));
  const at = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? 0;
  const wall = Date.UTC(
    at('year'),
    at('month') - 1,
    at('day'),
    at('hour'),
    at('minute'),
    at('second'),
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

const wallMillis = (day: LocalDateString, time: string) => {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  const [h = 0, min = 0] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, min);
};
const fromWall = (wall: number): WallTime => {
  const iso = new Date(wall).toISOString();
  return { day: iso.slice(0, 10) as LocalDateString, time: iso.slice(11, 16) };
};

/**
 * The instant of a clock time. An hour that comes twice in autumn means the first one. A time that
 * spring leaves out counts on from before the change, so 02:30 is 03:30, as RFC 5545 asks.
 */
export function instantOf(day: LocalDateString, time: string, tz: string): number {
  const wall = wallMillis(day, time);
  const before = offsetAt(wall - 24 * hour, tz);
  const after = offsetAt(wall + 24 * hour, tz);
  if (before === after || offsetAt(wall - before, tz) === before) return wall - before;
  return offsetAt(wall - after, tz) === after ? wall - after : wall - before;
}
export const wallAt = (instant: number, tz: string): WallTime =>
  fromWall(instant + offsetAt(instant, tz));

/** The same moment on a clock elsewhere. An unknown zone counts as UTC. */
export function toZone(day: LocalDateString, time: string, fromTz: string, toTz: string): WallTime {
  const [from, to] = [fromTz, toTz].map((tz) => (isZone(tz) ? tz : 'UTC'));
  if (!from || !to || from === to) return { day, time };
  return wallAt(instantOf(day, time, from), to);
}

/** Adds minutes to a clock time. With a zone they are real minutes, also across a clock change. */
export function addMinutes({ day, time }: WallTime, minutes: number, tz?: string): WallTime {
  if (!tz) return fromWall(wallMillis(day, time) + minutes * 60_000);
  return wallAt(instantOf(day, time, tz) + minutes * 60_000, tz);
}
export const minutesBetween = (from: number, to: number) => Math.round((to - from) / 60_000);

interface Change {
  /** Local time before the clocks change. */
  wall: WallTime;
  before: number;
  after: number;
}
function changes(tz: string, from: number, to: number): Change[] {
  const found: Change[] = [];
  const end = Date.UTC(to + 1, 0, 1);
  const step = 7 * 24 * hour;
  let at = Date.UTC(from, 0, 1);
  let before = offsetAt(at, tz);
  for (; at < end; at += step) {
    const after = offsetAt(at + step, tz);
    if (after === before) continue;
    let [low, high] = [at, at + step];
    while (high - low > 1000) {
      const middle = Math.floor((low + high) / 2000) * 1000;
      if (offsetAt(middle, tz) === before) low = middle;
      else high = middle;
    }
    found.push({ wall: fromWall(high + before), before, after });
    before = after;
  }
  return found;
}

const shift = (offset: number) => {
  const minutes = Math.round(Math.abs(offset) / 60_000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${offset < 0 ? '-' : '+'}${two(Math.floor(minutes / 60))}${two(minutes % 60)}`;
};
export const stampOf = ({ day, time }: WallTime) =>
  `${day.replaceAll('-', '')}T${time.replace(':', '')}00`;
export const weekdayCodes = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/** "Last Sunday in March", if the changes of all years follow one such rule. */
function yearlyRule(all: Change[]): string | null {
  const [first] = all;
  if (!first) return null;
  const month = first.wall.day.slice(5, 7);
  const weekday = weekdayOf(first.wall.day);
  const same = all.every(
    ({ wall, before, after }) =>
      wall.day.slice(5, 7) === month &&
      weekdayOf(wall.day) === weekday &&
      wall.time === first.wall.time &&
      before === first.before &&
      after === first.after,
  );
  if (!same) return null;
  const dates = all.map(({ wall }) => Number(wall.day.slice(8)));
  const lengths = all.map(({ wall }) =>
    new Date(Date.UTC(Number(wall.day.slice(0, 4)), Number(month), 0)).getUTCDate(),
  );
  const week = Math.ceil((dates[0] ?? 1) / 7);
  const last = dates.every((date, i) => date + 7 > (lengths[i] ?? 31));
  if (!last && !dates.every((date) => Math.ceil(date / 7) === week)) return null;
  return `RRULE:FREQ=YEARLY;BYMONTH=${Number(month)};BYDAY=${last ? -1 : week}${weekdayCodes[weekday]}`;
}

/**
 * The definition a calendar file must carry for each zone it names. Built from the browser's own
 * data: as a yearly rule where there is one, else as a list of dates up to ten years ahead.
 */
export function zoneLines(tz: string, fromYear: number, toYear: number): string[] {
  const base = fromYear - 1;
  const part = (start: string, before: number, after: number, more: string[] = []) => {
    const kind = after > before ? 'DAYLIGHT' : 'STANDARD';
    return [
      `BEGIN:${kind}`,
      `DTSTART:${start}`,
      `TZOFFSETFROM:${shift(before)}`,
      `TZOFFSETTO:${shift(after)}`,
      ...more,
      `END:${kind}`,
    ];
  };
  const all = changes(tz, base, toYear + 10);
  const years = toYear + 10 - base + 1;
  const spring = all.filter((c) => c.after > c.before);
  const autumn = all.filter((c) => c.after < c.before);
  const rules = [spring, autumn].map((some) => (some.length === years ? yearlyRule(some) : null));
  const start = offsetAt(Date.UTC(base, 0, 1), tz);
  const body = rules.every(Boolean)
    ? [spring, autumn].flatMap(([c], i) =>
        c ? part(stampOf(c.wall), c.before, c.after, [rules[i] ?? '']) : [],
      )
    : [
        ...part('19700101T000000', start, start),
        ...all.flatMap((c) => part(stampOf(c.wall), c.before, c.after)),
      ];
  return ['BEGIN:VTIMEZONE', `TZID:${tz}`, ...body, 'END:VTIMEZONE'];
}

/** The names Windows and Outlook use, by the zone they stand for. */
const windows = `Africa/Cairo=Egypt|Africa/Casablanca=Morocco|Africa/Johannesburg=South Africa
Africa/Lagos=W. Central Africa|Africa/Nairobi=E. Africa|America/Anchorage=Alaskan
America/Argentina/Buenos_Aires=Argentina|America/Bogota=SA Pacific|America/Caracas=Venezuela
America/Chicago=Central|America/Chihuahua=Mountain Standard Time (Mexico)|America/Denver=Mountain
America/Guatemala=Central America|America/Halifax=Atlantic|America/La_Paz=SA Western
America/Los_Angeles=Pacific|America/Mexico_City=Central Standard Time (Mexico)|America/New_York=Eastern
America/Phoenix=US Mountain|America/Regina=Canada Central|America/Santiago=Pacific SA
America/Sao_Paulo=E. South America|America/St_Johns=Newfoundland|America/Indianapolis=US Eastern
Asia/Almaty=Central Asia|Asia/Amman=Jordan|Asia/Baghdad=Arabic|Asia/Baku=Azerbaijan
Asia/Bangkok=SE Asia|Asia/Beirut=Middle East|Asia/Calcutta=India|Asia/Colombo=Sri Lanka
Asia/Dhaka=Bangladesh|Asia/Dubai=Arabian|Asia/Hong_Kong=China|Asia/Jerusalem=Israel
Asia/Kabul=Afghanistan|Asia/Karachi=Pakistan|Asia/Katmandu=Nepal|Asia/Rangoon=Myanmar
Asia/Riyadh=Arab|Asia/Seoul=Korea|Asia/Singapore=Singapore|Asia/Taipei=Taipei|Asia/Tashkent=West Asia
Asia/Tbilisi=Georgian|Asia/Tehran=Iran|Asia/Tokyo=Tokyo|Asia/Vladivostok=Vladivostok
Atlantic/Azores=Azores|Atlantic/Cape_Verde=Cape Verde|Atlantic/Reykjavik=Greenwich
Australia/Adelaide=Cen. Australia|Australia/Brisbane=E. Australia|Australia/Darwin=AUS Central
Australia/Hobart=Tasmania|Australia/Perth=W. Australia|Australia/Sydney=AUS Eastern
Europe/Berlin=W. Europe|Europe/Bucharest=GTB|Europe/Budapest=Central Europe
Europe/Helsinki=FLE|Europe/Istanbul=Turkey|Europe/Kaliningrad=Kaliningrad|Europe/London=GMT
Europe/Minsk=Belarus|Europe/Moscow=Russian|Europe/Paris=Romance|Europe/Warsaw=Central European
Pacific/Auckland=New Zealand|Pacific/Fiji=Fiji|Pacific/Guam=West Pacific|Pacific/Honolulu=Hawaiian`;
const byWindowsName = new Map(
  windows.split(/[|\n]/).map((entry) => {
    const [zone = '', name = ''] = entry.split('=');
    return [(name.includes('Standard') ? name : `${name} Standard Time`).toLowerCase(), zone];
  }),
);
export const windowsZones = () => [...byWindowsName.values()];

/** The IANA zone behind a TZID: a real name, a Windows name, or a path that ends in a real name. */
export function zoneNamed(tzid: string): string | null {
  const name = tzid.trim();
  if (/^(?:utc|z|tzone:\/\/microsoft\/utc)$/i.test(name)) return 'UTC';
  const known = byWindowsName.get(name.toLowerCase());
  if (known) return known;
  const parts = name.split('/').filter(Boolean);
  // "/mozilla.org/20050126_1/Europe/Berlin"
  for (const tail of [name, parts.slice(-3).join('/'), parts.slice(-2).join('/')])
    if (/^[a-z]/i.test(tail) && isValidTimezone(tail)) return tail;
  return null;
}
export const realDay = (y = '', m = '', d = '') => {
  const day = `${y}-${m}-${d}`;
  return isValidLocalDate(day) ? day : null;
};
