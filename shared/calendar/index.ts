import { addDaysLocalDate as add, type LocalDateString } from '../dates/localDate.js';
import { occurrences, type Repeat } from '../repeat.js';
import { escapeText, type Line, readLines, unescapeText, writeLines } from './lines.js';
import { readRule, Unsupported, writeRule } from './rules.js';
import {
  addMinutes,
  instantOf,
  minutesBetween,
  realDay,
  stampOf,
  toZone,
  zoneLines,
  zoneNamed,
} from './zones.js';

export { toZone, type WallTime } from './zones.js';

/**
 * One entry of a calendar file (RFC 5545), with plain days and clock times.
 *
 * Fields that say nothing new are left out: `endDay` when it ends on the day it starts, `endTime`
 * when it has no length, `skip` when nothing is skipped.
 */
export interface CalendarEvent {
  /** Stays the same when the entry is exported again, so other calendars update it. */
  uid: string;
  title: string;
  day: LocalDateString;
  /** 'HH:MM'. Missing when it lasts all day. */
  time?: string;
  /** The zone of the times, 'UTC' included. Missing when they mean the same clock time anywhere. */
  tz?: string;
  /** The last day it touches, unlike DTEND, which names the day after. */
  endDay?: LocalDateString;
  endTime?: string;
  repeat?: Repeat;
  /** Days of the series that do not happen, or that an entry with `recurrenceId` replaces. */
  skip?: LocalDateString[];
  /** The day of the series that this entry replaces. It shares the `uid` of the series. */
  recurrenceId?: LocalDateString;
  place?: string;
  url?: string;
  note?: string;
  /** Minutes before the start. */
  alarm?: number;
}

export interface UnsupportedEvent {
  title: string;
  why: string;
  /** Its first date without the repeat, where there is one to offer. */
  event?: CalendarEvent;
}

const limit = 2000;

/**
 * A stable id for a record: the same `uid` and `recurrenceId` always give the same one, so a second
 * import finds the first. FNV-1a with 64 bits, which no two of 2,000 entries will share by chance.
 */
export function recordId(uid: string, recurrenceId?: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(`${uid}\n${recurrenceId ?? ''}`))
    hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn;
  return `c_${hash.toString(36).padStart(13, '0')}`;
}

type Zones = (line: Line) => string | null | undefined;
interface Moment {
  day: LocalDateString;
  time?: string;
  tz?: string;
}
/** Null when it is no date. Throws when it names a zone nobody knows. */
function readMoment(line: Line | undefined, zones: Zones, value = line?.value): Moment | null {
  const parts = /^(\d{4})(\d{2})(\d{2})(?:T([01]\d|2[0-3])([0-5]\d)\d{0,2}(Z)?)?$/i.exec(
    value?.trim() ?? '',
  );
  const day = parts && realDay(parts[1], parts[2], parts[3]);
  if (!line || !day) return null;
  if (!parts[4]) return { day };
  const time = `${parts[4]}:${parts[5]}`;
  if (parts[6]) return { day, time, tz: 'UTC' };
  const tz = zones(line);
  if (tz === null) throw new Unsupported(`Unknown time zone "${line.params.get('TZID')}"`);
  return tz ? { day, time, tz } : { day, time };
}
/** The same moment in the zone of the event. A time without a zone is taken as it stands. */
const inZone = ({ day, time, tz }: Moment, to?: string): Moment =>
  time && tz && to ? toZone(day, time, tz, to) : { day, time };

/** Days and minutes of a DURATION or TRIGGER. Days are calendar days, hours are real ones. */
function readDuration(value = '') {
  const parts = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(
    value.trim(),
  );
  if (!parts || !/\d/.test(value)) return null;
  const [w = 0, d = 0, h = 0, m = 0] = parts.slice(2, 6).map((n) => Number(n ?? 0));
  return { before: parts[1] === '-', days: w * 7 + d, minutes: h * 60 + m };
}

interface Block {
  kind: string;
  lines: Line[];
  alarms: Line[][];
}
function readBlocks(lines: Line[]): Block[] {
  const blocks: Block[] = [];
  const open: Block[] = [];
  for (const line of lines) {
    const block = open.at(-1);
    if (line.name === 'BEGIN')
      open.push({ kind: line.value.trim().toUpperCase(), lines: [], alarms: [] });
    else if (line.name !== 'END') block?.lines.push(line);
    else if (block) {
      open.pop();
      if (block.kind === 'VALARM') open.at(-1)?.alarms.push(block.lines);
      else blocks.push(block);
    }
  }
  return blocks;
}

function readAlarm(alarms: Line[][], start: Moment): number | undefined {
  for (const lines of alarms) {
    const of = (name: string) => lines.find((line) => line.name === name);
    const trigger = of('TRIGGER');
    // Apple writes ACTION:NONE where a default alarm was switched off.
    if (!trigger || /none/i.test(of('ACTION')?.value ?? '')) continue;
    if (/end/i.test(trigger.params.get('RELATED') ?? '')) continue;
    const length = readDuration(trigger.value);
    if (length) {
      const minutes = length.days * 1440 + length.minutes;
      if (length.before || minutes === 0) return minutes;
      continue;
    }
    const at = readMoment(trigger, () => undefined);
    if (!at?.time || !at.tz || !start.time || !start.tz) continue;
    const minutes = minutesBetween(
      instantOf(at.day, at.time, at.tz),
      instantOf(start.day, start.time, start.tz),
    );
    if (minutes >= 0) return minutes;
  }
  return undefined;
}

function readEnd(
  block: Block,
  start: Moment,
  zones: Zones,
): Pick<CalendarEvent, 'endDay' | 'endTime'> {
  const of = (name: string) => block.lines.find((line) => line.name === name);
  const { day, time, tz } = start;
  const end = readMoment(of('DTEND'), zones);
  const length = readDuration(of('DURATION')?.value);
  let last: Moment = start;
  if (end && !time) last = { day: end.time ? end.day : add(end.day, -1) };
  else if (end?.time) last = inZone(end, tz);
  else if (length && !length.before) {
    const days = add(day, length.days);
    last = time ? addMinutes({ day: days, time }, length.minutes, tz) : { day: add(days, -1) };
  }
  if (last.day < day || (last.day === day && (last.time ?? '') <= (time ?? ''))) return {};
  return {
    ...(last.day > day ? { endDay: last.day } : {}),
    ...(last.time ? { endTime: last.time } : {}),
  };
}

/** What can be read of an entry, and why its repeat had to be dropped, if it was. */
function readEvent(block: Block, zones: Zones) {
  const all = (name: string) => block.lines.filter((line) => line.name === name);
  const of = (name: string) => all(name)[0];
  const text = (name: string) => unescapeText(of(name)?.value ?? '');
  const started = readMoment(of('DTSTART'), zones);
  if (!started) throw new Unsupported('It has no date that can be read');
  let start = started;
  let ends = readEnd(block, start, zones);
  // Older Outlook files write a whole day as midnight to midnight.
  const whole = /true/i.test(of('X-MICROSOFT-CDO-ALLDAYEVENT')?.value ?? '');
  if (whole && start.time === '00:00' && (ends.endTime ?? '00:00') === '00:00') {
    const last = ends.endDay && add(ends.endDay, -1);
    start = { day: start.day };
    ends = last && last > start.day ? { endDay: last } : {};
  }

  let why = '';
  let repeat: Repeat | undefined;
  const rules = all('RRULE');
  const [rule] = rules;
  if (rule) {
    try {
      if (rules.length > 1 || of('EXRULE')) throw new Unsupported('It has more than one rule');
      if (of('RDATE')) throw new Unsupported('It has extra dates besides its rule');
      repeat = readRule(rule.value, start.day);
      const limitText = /UNTIL=([\dTZ]+)/i.exec(rule.value)?.[1];
      const until = readMoment(rule, () => undefined, limitText);
      if (limitText && !until) throw new Unsupported('The end of its repeat cannot be read');
      if (until) {
        const last = inZone(until, start.tz);
        // An end earlier in the day than the event leaves that day out.
        const early = last.time && start.time && last.time < start.time;
        repeat.until = early ? add(last.day, -1) : last.day;
      }
    } catch (error) {
      if (!(error instanceof Unsupported)) throw error;
      why = error.message;
      repeat = undefined;
    }
  } else if (of('RDATE')) why = 'It has a list of dates instead of a rule';

  const skip = all('EXDATE').flatMap((line) =>
    line.value.split(',').flatMap((value) => {
      const moment = readMoment(line, zones, value);
      return moment ? [inZone(moment, start.tz).day] : [];
    }),
  );
  const url = of('URL')?.value.trim() ?? '';
  const place = text('LOCATION');
  const note = text('DESCRIPTION');
  const alarm = readAlarm(block.alarms, start);
  const title = text('SUMMARY').trim() ? text('SUMMARY') : 'Untitled';
  const event: CalendarEvent = {
    uid: text('UID').trim() || `${recordId(title, stampOf({ time: '', ...start }))}@import`,
    title,
    ...start,
    ...ends,
    ...(repeat ? { repeat } : {}),
    ...(repeat && skip.length ? { skip: [...new Set(skip)].sort() } : {}),
    ...(place.trim() ? { place } : {}),
    // Only web addresses, because a file may carry something that runs when it is opened.
    ...(/^https?:\/\/\S+$/i.test(url) ? { url } : {}),
    ...(note.trim() ? { note } : {}),
    ...(alarm === undefined ? {} : { alarm }),
  };
  return {
    event,
    why,
    replaces: readMoment(of('RECURRENCE-ID'), zones),
    following: /future/i.test(of('RECURRENCE-ID')?.params.get('RANGE') ?? ''),
    cancelled: /cancelled/i.test(of('STATUS')?.value ?? ''),
  };
}

/**
 * Reads a calendar file. Up to 2,000 events are taken. What cannot be kept as it is comes back in
 * `unsupported` with a reason, so an import never claims more than it did.
 */
export function parseCalendar(text: string): {
  events: CalendarEvent[];
  unsupported: UnsupportedEvent[];
} {
  const blocks = readBlocks(readLines(text));
  const value = (block: Block, name: string) =>
    block.lines.find((line) => line.name === name)?.value.trim() ?? '';
  const locations = new Map(
    blocks
      .filter((block) => block.kind === 'VTIMEZONE')
      .map((block) => [value(block, 'TZID'), value(block, 'X-LIC-LOCATION')]),
  );
  const seen = new Map<string, string | null>();
  const zones: Zones = (line) => {
    const tzid = line.params.get('TZID');
    if (!tzid) return undefined;
    if (!seen.has(tzid)) seen.set(tzid, zoneNamed(tzid) ?? zoneNamed(locations.get(tzid) ?? ''));
    return seen.get(tzid);
  };

  const unsupported: UnsupportedEvent[] = [];
  const read: ReturnType<typeof readEvent>[] = [];
  for (const block of blocks) {
    const title = unescapeText(value(block, 'SUMMARY')) || 'Untitled';
    if (block.kind === 'VTODO') unsupported.push({ title, why: 'It is a task and not an event' });
    if (block.kind !== 'VEVENT') continue;
    try {
      read.push(readEvent(block, zones));
    } catch (error) {
      const why = error instanceof Unsupported ? error.message : 'It cannot be read';
      unsupported.push({ title, why });
    }
  }

  const series = new Map(
    read.filter((r) => r.event.repeat && !r.replaces).map((r) => [r.event.uid, r.event]),
  );
  const used = new Set<string>();
  const events: CalendarEvent[] = [];
  for (const { event, why, replaces, following, cancelled } of read) {
    const { title } = event;
    const master = replaces ? series.get(event.uid) : undefined;
    if (replaces) event.recurrenceId = inZone(replaces, master ? master.tz : event.tz).day;
    if (master && event.recurrenceId && !following) {
      // The series must not show that day a second time.
      master.skip = [...new Set([...(master.skip ?? []), event.recurrenceId])].sort();
    }
    if (cancelled) {
      if (!replaces) unsupported.push({ title, why: 'It was cancelled' });
    } else if (following) {
      unsupported.push({ title, why: 'It changes all following dates of a series', event });
    } else if (why) unsupported.push({ title, why, event });
    else {
      // Some programs give every event the same id. They stay apart by their start.
      if (used.has(recordId(event.uid, event.recurrenceId)))
        event.uid += `#${stampOf({ time: '', ...event })}`;
      used.add(recordId(event.uid, event.recurrenceId));
      events.push(event);
    }
  }
  const more = events.length - limit;
  if (more > 0)
    unsupported.push({
      title: more === 1 ? '1 more event' : `${more} more events`,
      why: 'A file can bring 2,000 events at most',
    });
  return { events: events.slice(0, limit), unsupported };
}

/**
 * Writes a calendar file that other programs accept. `stamp` is the moment of the export. Reading it
 * again gives the same events, except that "after it is done" has no form in a calendar: such an
 * entry is written once, on its day. One more has none: every second year or rarer, in several months,
 * from the 29th to the 31st. Other programs then leave out the months that are too short.
 */
export function buildCalendar(
  events: readonly CalendarEvent[],
  { name, stamp }: { name: string; stamp: Date },
): string {
  const series = new Map(events.filter((e) => !e.recurrenceId).map((e) => [e.uid, e]));
  const replaced = new Set(
    events.flatMap((e) => (e.recurrenceId ? [`${e.uid}\n${e.recurrenceId}`] : [])),
  );
  const now = `${stamp.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  const years = new Map<string, [number, number]>();
  for (const { tz, time, day, repeat } of events) {
    if (!tz || !time || tz === 'UTC') continue;
    const year = Number(day.slice(0, 4));
    const until = Math.max(year, Number(repeat?.until?.slice(0, 4) ?? year));
    const [from, to] = years.get(tz) ?? [year, year];
    years.set(tz, [Math.min(from, year), Math.max(to, until)]);
  }

  const body = events.flatMap((event) => {
    const { uid, title, day, time, tz, repeat, recurrenceId, place, url, note, alarm } = event;
    /** A property with one or more moments, in the form that the zone asks for. */
    const at = (
      property: string,
      days: LocalDateString[],
      { time: clock, tz: zone }: Pick<CalendarEvent, 'time' | 'tz'> = event,
    ) => {
      if (!clock) return `${property};VALUE=DATE:${days.map((d) => d.replaceAll('-', '')).join()}`;
      const stamps = days.map((d) => stampOf({ day: d, time: clock }));
      if (zone === 'UTC') return `${property}:${stamps.map((s) => `${s}Z`).join()}`;
      return `${property}${zone ? `;TZID=${zone}` : ''}:${stamps.join()}`;
    };
    // A file may give a number or a last day, not both, so the earlier end is written.
    const last =
      repeat?.until && repeat.count
        ? occurrences(repeat, day, { from: day, to: repeat.until }, { cap: repeat.count }).at(-1)
        : repeat?.until;
    const rule = repeat && writeRule(last ? { ...repeat, count: undefined } : repeat, day);
    const until = () => {
      if (!last) return '';
      if (!time) return `;UNTIL=${last.replaceAll('-', '')}`;
      if (!tz) return `;UNTIL=${stampOf({ day: last, time })}`;
      return `;UNTIL=${stampOf(toZone(last, time, tz, 'UTC'))}Z`;
    };
    const skip = (event.skip ?? []).filter((d) => !replaced.has(`${uid}\n${d}`));
    const origin = series.get(uid) ?? event;
    const end = () => {
      if (!time) return [at('DTEND', [add(event.endDay ?? day, 1)])];
      if (!event.endTime) return [];
      // An end before the start belongs to the next morning.
      const next = !event.endDay && event.endTime <= time ? add(day, 1) : day;
      return [at('DTEND', [event.endDay ?? next], { time: event.endTime, tz })];
    };
    return [
      'BEGIN:VEVENT',
      `UID:${escapeText(uid)}`,
      `DTSTAMP:${now}`,
      ...(recurrenceId ? [at('RECURRENCE-ID', [recurrenceId], origin)] : []),
      at('DTSTART', [day]),
      ...end(),
      ...(rule ? [`RRULE:${rule}${until()}`] : []),
      ...(rule && skip.length ? [at('EXDATE', skip)] : []),
      `SUMMARY:${escapeText(title)}`,
      ...(place ? [`LOCATION:${escapeText(place)}`] : []),
      ...(note ? [`DESCRIPTION:${escapeText(note)}`] : []),
      ...(url && /^https?:\/\/\S+$/i.test(url) ? [`URL:${url}`] : []),
      ...(alarm === undefined
        ? []
        : [
            'BEGIN:VALARM',
            'ACTION:DISPLAY',
            `DESCRIPTION:${escapeText(title)}`,
            `TRIGGER:-PT${alarm}M`,
            'END:VALARM',
          ]),
      'END:VEVENT',
    ];
  });

  return writeLines([
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Trifena//Calendar//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeText(name)}`,
    ...[...years].flatMap(([tz, [from, to]]) => zoneLines(tz, from, to)),
    ...body,
    'END:VCALENDAR',
  ]);
}
