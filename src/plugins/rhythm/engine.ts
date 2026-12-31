import type { Item } from '@core/data/item';
import { featureEnabled } from '@core/plugins/live';
import type { TimelineEvent } from '@core/plugins/types';
import { toZone } from '@shared/calendar/zones';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate,
  getWeekStartLocalDate,
  listDaysLocalDate,
  shiftMonth,
} from '@shared/dates/localDate';
import { describe, type Repeat } from '@shared/repeat';
import { daysLong, daysOf, firstDay, type RhythmEntry, ruleOf } from './when';

export {
  type Answer,
  daysOf,
  firstDay,
  type Kind,
  type RhythmEntry,
  ruleOf,
  soon,
} from './when';

export const kinds = { event: 'Event', countdown: 'Countdown', timeblock: 'Time block' } as const;

/** Which kinds take part. A part that is switched off leaves no trace. */
export interface Parts {
  countdowns: boolean;
  blocks: boolean;
}
export const partsOf = (settings?: Record<string, unknown>): Parts => ({
  countdowns: featureEnabled(settings, 'countdowns'),
  blocks: featureEnabled(settings, 'blocks'),
});
export const shown = <T extends { payload: RhythmEntry }>(rows: T[], parts: Parts) =>
  rows.filter(
    ({ payload: { kind } }) =>
      kind === 'event' || (kind === 'countdown' ? parts.countdowns : parts.blocks),
  );

/** The later of two days. */
export const laterDay = (a: Day, b: Day): Day => [a, b].sort()[1] ?? a;
/** Minutes since midnight. */
export const minuteOf = (clock: string) => {
  const [h = 0, m = 0] = clock.split(':').map(Number);
  return h * 60 + m;
};
export const clockAt = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
/** Minutes from one clock time to another, days apart included. */
const between = (day: Day, time: string, endDay: Day, end: string) =>
  diff(day, endDay) * 1440 + minuteOf(end) - minuteOf(time);
const later = (day: Day, time: string, minutes: number) => {
  const total = minuteOf(time) + minutes;
  return {
    day: add(day, Math.floor(total / 1440)),
    time: clockAt(((total % 1440) + 1440) % 1440),
  };
};

/** One time that something happens, on the clock of whoever looks. */
export interface Happening {
  id: string;
  entry: RhythmEntry;
  /** Its day within a series, on the event's own clock. This is what an edit or a skip names. */
  of: Day;
  day: Day;
  /** Missing when it lasts all day. */
  time?: string;
  /** The last day it touches. */
  endDay: Day;
  endTime?: string;
  minutes: number;
  /** The start where it takes place, only when clocks there show something else. */
  there?: { tz: string; day: Day; time: string };
}

export function happening(id: string, entry: RhythmEntry, of: Day, zone: string): Happening {
  const { tz } = entry;
  const time = entry.own?.time ?? entry.time;
  const lastDay = add(of, daysLong(entry));
  if (!time) return { id, entry, of, day: of, endDay: lastDay, minutes: 0 };
  const start = { day: of, time };
  let end: { day: Day; time: string } | undefined;
  if (entry.end) {
    end = { day: lastDay, time: entry.end };
    // An end before the start belongs to the next morning.
    if (lastDay === of && entry.end < time) end.day = add(of, 1);
  } else if (lastDay > of) end = { day: add(lastDay, 1), time: '00:00' };
  else if (entry.durationMins) end = later(of, time, entry.durationMins);
  const minutes = end ? Math.max(0, between(of, time, end.day, end.time)) : 0;
  const here = tz ? toZone(of, time, tz, zone) : start;
  const over = end && tz ? toZone(end.day, end.time, tz, zone) : end;
  const elsewhere = tz && (here.day !== of || here.time !== time);
  return {
    id,
    entry,
    of,
    ...here,
    // Something that ends at midnight does not touch the day that begins then.
    endDay:
      over && over.day > here.day && over.time === '00:00' ? add(over.day, -1) : (over ?? here).day,
    ...(over && minutes ? { endTime: over.time } : {}),
    minutes,
    ...(elsewhere ? { there: { tz, day: of, time } } : {}),
  };
}
/** All day, or so long that it belongs above the hours instead of between them. */
export const isWide = (h: Happening) => !h.time || h.minutes >= 1440;
const takesHours = (h: Happening) => h.entry.kind !== 'countdown' && !isWide(h);
const first = (h: Happening) => h.time ?? '';
export const byTime = (a: Happening, b: Happening) =>
  a.day.localeCompare(b.day) ||
  first(a).localeCompare(first(b)) ||
  a.entry.title.localeCompare(b.entry.title);

type Row = Item<RhythmEntry>;
/** Everything that touches a stretch of days, in order. */
export function happeningsIn(items: Row[], from: Day, to: Day, zone: string): Happening[] {
  return items
    .flatMap(({ id, payload }) => {
      const spare = payload.tz ? 1 : 0;
      const long = daysLong(payload) + (payload.time && !payload.endDate ? 1 : 0);
      return daysOf(payload, add(from, -long - spare), add(to, spare))
        .map((day) => happening(id, payload, day, zone))
        .filter((h) => h.day <= to && h.endDay >= from);
    })
    .sort(byTime);
}
/** The time that matters now: what goes on, else what comes next, else the last one there was. */
export function nextOf({ id, payload }: Row, today: Day, zone: string, now = '00:00'): Happening {
  const from = add(today, -daysLong(payload) - 2);
  for (const day of daysOf(payload, from, '9999-12-31', 6)) {
    const h = happening(id, payload, day, zone);
    if (!isOver(h, today, now)) return h;
  }
  const rule = ruleOf(payload);
  const last = rule ? daysOf(payload, firstDay(payload), add(today, 1)).at(-1) : undefined;
  return happening(id, payload, last ?? firstDay(payload), zone);
}
export function isOver(h: Happening, today: Day, now: string) {
  if (h.endDay !== today) return h.endDay < today;
  // All day long lasts until midnight. Without a length something is over an hour after it began.
  if (!h.time) return false;
  const start = h.day < today ? 0 : minuteOf(h.time);
  const end = h.endTime ? (h.endTime === '00:00' ? 1440 : minuteOf(h.endTime)) : start + 60;
  return end <= minuteOf(now);
}
/** The part of it that lies on one day, in minutes since midnight. */
export function partOn(h: Happening, day: Day): { from: number; to: number } | null {
  if (!h.time || day < h.day || day > h.endDay) return null;
  const from = h.day === day ? minuteOf(h.time) : 0;
  const end = !h.endTime
    ? from
    : h.endDay > day || h.endTime === '00:00'
      ? 1440
      : minuteOf(h.endTime);
  return { from, to: Math.max(from, end) };
}

// ---- What stands beside what ----

/** Others that run at the same time. Something without a length crosses nobody. */
export function crossing(h: Happening, all: Happening[]): Happening[] {
  if (!h.minutes || !takesHours(h)) return [];
  const start = (x: Happening) => diff('2000-01-01', x.day) * 1440 + minuteOf(x.time ?? '00:00');
  return all.filter(
    (x) =>
      !(x.id === h.id && x.of === h.of) &&
      takesHours(x) &&
      x.minutes > 0 &&
      start(x) < start(h) + h.minutes &&
      start(h) < start(x) + x.minutes,
  );
}
const hoursOf = (all: Happening[], day: Day) =>
  all.flatMap((h) => (takesHours(h) ? (partOn(h, day) ?? []) : [])).sort((a, b) => a.from - b.from);
/** Stretches of a day nobody has asked for, from events and blocks alone. */
export function freeOn(
  day: Day,
  all: Happening[],
  { from = 480, to = 1200, least = 60 }: { from?: number; to?: number; least?: number } = {},
) {
  const taken = hoursOf(all, day).map((p) => (p.to > p.from ? p : { ...p, to: p.from + 60 }));
  // A day without a single time says nothing about its hours.
  if (!taken.length) return [];
  const free: { from: number; to: number }[] = [];
  let at = from;
  for (const part of [...taken, { from: to, to }]) {
    if (Math.min(part.from, to) - at >= least) free.push({ from: at, to: Math.min(part.from, to) });
    at = Math.max(at, part.to);
  }
  return free;
}

/** The next stretch of these days with room for something, between nine and eight in the evening. */
export function roomFor(
  minutes: number,
  days: readonly Day[],
  all: Happening[],
  { today, now }: { today: Day; now: string },
): { day: Day; time: string } {
  const ahead = days.filter((d) => d >= today);
  for (const day of ahead) {
    let at = day === today ? Math.max(540, Math.ceil(minuteOf(now) / 15) * 15) : 540;
    for (const part of [...hoursOf(all, day), { from: 1200, to: 1200 }]) {
      if (part.from - at >= minutes) return { day, time: clockAt(at) };
      at = Math.max(at, part.to > part.from ? part.to : part.from + 60);
    }
  }
  // Every hour is taken, so it is the morning after.
  return { day: add(ahead.at(-1) ?? today, 1), time: '09:00' };
}

/** Something another room wants done by a day, at no hour of its own. */
export interface ToPlan {
  id: string;
  uri: string;
  pluginId: string;
  title: string;
  due: Day;
  /** Missing when that room does not say how long it takes. */
  minutes?: number;
  tags: string[];
}
/** What could become a block, the most pressing first. */
export const toPlan = (events: readonly TimelineEvent[]): ToPlan[] =>
  events
    .filter(
      (e) =>
        e.kind === 'schedule' &&
        !e.at &&
        !e.endDate &&
        e.pluginId !== 'rhythm' &&
        (e.pluginId === 'tasks' || !!e.minutes),
    )
    .map(({ id, uri, pluginId, title, date, minutes, tags = [] }) => ({
      id,
      uri,
      pluginId,
      title,
      due: date as Day,
      ...(minutes ? { minutes } : {}),
      tags,
    }))
    .sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title));

// ---- Looking back and ahead ----

export function quarterOf(day: Day): { from: Day; to: Day } {
  const first = `${day.slice(0, 4)}-${String(Math.floor((Number(day.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0')}`;
  return {
    from: `${first}-01` as Day,
    to: add(`${shiftMonth(first, 3)}-01` as Day, -1),
  };
}

/** Booked minutes of a day. Two things at once count once. */
export function bookedOn(day: Day, all: Happening[]): number {
  let total = 0;
  let at = 0;
  for (const { from, to } of hoursOf(all, day)) {
    total += Math.max(0, to - Math.max(at, from));
    at = Math.max(at, to);
  }
  return total;
}
/** Booked minutes for each day of a stretch. */
export function fullness(items: Row[], from: Day, to: Day, zone: string) {
  const all = happeningsIn(items, from, to, zone);
  return listDaysLocalDate(from, to).map((day) => ({ day, minutes: bookedOn(day, all) }));
}
/** The week with the fewest booked hours. Weeks cut off at an end are left out. */
export function lightestWeek(
  days: readonly { day: Day; minutes: number }[],
  weekStart: 'monday' | 'sunday',
) {
  const weeks = new Map<Day, number[]>();
  for (const { day, minutes } of days) {
    const start = getWeekStartLocalDate(day, weekStart);
    weeks.set(start, [...(weeks.get(start) ?? []), minutes]);
  }
  let best: { from: Day; to: Day; minutes: number } | undefined;
  for (const [from, list] of weeks) {
    const minutes = list.reduce((a, b) => a + b, 0);
    if (list.length === 7 && (!best || minutes < best.minutes))
      best = { from, to: add(from, 6), minutes };
  }
  return best;
}
/** The minutes of it that lie between two days. */
export function minutesIn(h: Happening, from: Day, to: Day) {
  const start = h.day < from ? from : h.day;
  const end = h.endDay > to ? to : h.endDay;
  if (!h.minutes || start > end) return 0;
  return listDaysLocalDate(start, end).reduce((all, day) => {
    const part = partOn(h, day);
    return all + (part ? part.to - part.from : 0);
  }, 0);
}
/** The length of everything with hours, taken together. Two things at once count twice here. */
export const minutesBetween = (all: Happening[], from: Day, to: Day) =>
  all.filter(takesHours).reduce((sum, h) => sum + minutesIn(h, from, to), 0);
/** Hours by tag. What has several tags counts for each, and what has none is named so. */
export function minutesByTag(all: Happening[], from: Day, to: Day) {
  const totals = new Map<string, { minutes: number; times: number }>();
  for (const h of all) {
    const minutes = takesHours(h) ? minutesIn(h, from, to) : 0;
    if (!minutes) continue;
    for (const tag of h.entry.tags.length ? h.entry.tags : ['']) {
      const old = totals.get(tag) ?? { minutes: 0, times: 0 };
      totals.set(tag, { minutes: old.minutes + minutes, times: old.times + 1 });
    }
  }
  return [...totals]
    .map(([tag, rest]) => ({ tag, ...rest }))
    .sort((a, b) => b.minutes - a.minutes || a.tag.localeCompare(b.tag));
}

// ---- Saying it ----

/** A distance in days, split so the number can be set large. */
export function distance(day: Day, today: Day, since = false): { figure: string; rest: string } {
  const gap = diff(today, day);
  if (gap === 0) return { figure: 'Today', rest: '' };
  if (gap === 1) return { figure: 'Tomorrow', rest: '' };
  if (gap === -1) return { figure: 'Yesterday', rest: '' };
  return {
    figure: Math.abs(gap).toLocaleString(),
    rest: gap > 0 ? 'days to go' : since ? 'days since' : 'days ago',
  };
}
export function inWords(day: Day, today: Day, since = false) {
  const { figure, rest } = distance(day, today, since);
  return rest ? `${figure} ${rest}` : figure;
}
/** "in 132 days, 19 weeks". Weeks help only once there are some. */
export function countWords(day: Day, today: Day) {
  const gap = diff(today, day);
  if (Math.abs(gap) < 2) return distance(day, today).figure.toLowerCase();
  const weeks = Math.round(Math.abs(gap) / 7);
  const far = `${Math.abs(gap).toLocaleString()} days${weeks > 1 ? `, ${weeks} weeks` : ''}`;
  return gap > 0 ? `in ${far}` : `${far} ago`;
}
export function lengthWords(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' ');
}
/** "9–15 March", in the order and with the words of the reader's language. */
export const spanWords = (from: Day, to: Day, today: Day, locale?: string) =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
    ...(from.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  }).formatRange(new Date(`${from}T12:00:00Z`), new Date(`${to}T12:00:00Z`));
/** How long until it begins: "in 40 min", "in 3 h 10 min", "Tomorrow", or that it is on now. */
export function untilWords(h: Happening, today: Day, now: string) {
  if (h.day < today)
    return h.time && h.endDay === today && h.endTime ? `Now, until ${h.endTime}` : 'Going on now';
  if (h.time) {
    const gap = between(today, now, h.day, h.time);
    if (gap <= 0) return h.endTime ? `Now, until ${h.endTime}` : 'Now';
    if (gap < 720) return `in ${lengthWords(gap)}`;
  }
  return h.day === today ? 'Today' : inWords(h.day, today);
}
/** "14:00–15:30", "14:00", "All day", or a later part of something longer. */
export function timeWords(h: Happening, day = h.day) {
  if (!h.time) return 'All day';
  if (day > h.day) {
    if (day < h.endDay || h.endTime === '00:00') return 'All day';
    return h.endTime ? `Until ${h.endTime}` : 'All day';
  }
  if (!h.endTime) return h.time;
  return h.endDay > h.day ? `From ${h.time}` : `${h.time}–${h.endTime}`;
}
/** The last part of a zone's name, which is a city people know. */
export const cityOf = (tz: string) =>
  tz === 'UTC' ? 'UTC' : (tz.split('/').at(-1)?.replaceAll('_', ' ') ?? tz);
/** "09:00 in New York", with the day where it is another one there. */
export function thereWords({ there, day }: Happening, locale?: string) {
  if (!there) return '';
  const on =
    there.day === day ? '' : `${formatLocalDate(there.day, locale, { weekday: 'short' })} `;
  return `${on}${there.time} in ${cityOf(there.tz)}`;
}
export function repeatWords(e: RhythmEntry, locale?: string) {
  const rule = ruleOf(e);
  return rule && describe(rule, locale, e.anchor ?? Number(firstDay(e).slice(8)));
}

// ---- Writing ----

/** What a form knows about time, on the event's own clock. */
export interface Timing {
  day: Day;
  time?: string;
  endDay?: Day;
  end?: string;
  tz?: string;
}
type Timed = Pick<RhythmEntry, 'date' | 'time' | 'end' | 'endDate' | 'tz' | 'own' | 'durationMins'>;
/**
 * The fields that say when. `date` and `time` always follow the clock of whoever saves, so an older
 * app that knows nothing of zones still shows the right moment. In a circle the zone is always kept,
 * because its members may live in different ones.
 */
export function timed({ day, time, endDay, end, tz }: Timing, home: string, circle = false): Timed {
  if (!time) return { date: day, ...(endDay && endDay > day ? { endDate: endDay } : {}) };
  const zone = tz && tz !== home ? tz : circle ? home : undefined;
  const here = zone ? toZone(day, time, zone, home) : { day, time };
  const moved = here.day !== day || here.time !== time;
  let last = endDay && endDay > day ? endDay : day;
  if (end && last === day && end < time) last = add(day, 1);
  const minutes = end ? between(day, time, last, end) : 0;
  return {
    date: here.day,
    time: here.time,
    ...(end && minutes > 0 ? { end } : {}),
    ...(last > day ? { endDate: last } : {}),
    ...(minutes > 0 && minutes <= 1440 ? { durationMins: minutes } : {}),
    ...(zone ? { tz: zone } : {}),
    ...(zone && moved ? { own: { date: day, time } } : {}),
  };
}
/** The other way round: what a form starts from. */
export function timingOf(e: RhythmEntry, of = firstDay(e)): Timing {
  const time = e.own?.time ?? e.time;
  if (!time) return { day: of, ...(daysLong(e) ? { endDay: add(of, daysLong(e)) } : {}) };
  const over = e.end
    ? { day: add(of, daysLong(e) || (e.end < time ? 1 : 0)), time: e.end }
    : e.durationMins
      ? later(of, time, e.durationMins)
      : undefined;
  return {
    day: of,
    time,
    ...(over && over.day > of ? { endDay: over.day } : {}),
    ...(over ? { end: over.time } : {}),
    ...(e.tz ? { tz: e.tz } : {}),
  };
}
const blankTiming = {
  time: undefined,
  end: undefined,
  endDate: undefined,
  tz: undefined,
  own: undefined,
  durationMins: undefined,
} satisfies Partial<Timed>;
/** The same entry at another time. Fields that no longer say anything are taken away. */
export function retimed(e: RhythmEntry, timing: Timing, home: string, circle = false) {
  const next = timed(timing, home, circle);
  return { ...e, ...blankTiming, ...next, activity: { [next.date]: 1 } };
}
/**
 * Whether saving names a zone. In a circle it does, but an old time without one was meant for any
 * clock, and someone who only moves it or mends a word leaves it so.
 */
export const namesZone = (circle: boolean, old?: RhythmEntry) => circle && !(old?.time && !old.tz);
/** A drag on the grid: another start, or another length, on the clock of whoever looks. */
export function dragged(
  h: Happening,
  {
    day = h.day,
    time = h.time,
    minutes = h.minutes,
  }: { day?: Day; time?: string; minutes?: number },
  zone: string,
): Timing {
  const tz = h.entry.tz;
  const own = (at: { day: Day; time: string }) => (tz ? toZone(at.day, at.time, zone, tz) : at);
  if (!time) {
    const long = diff(h.day, h.endDay);
    return { day, ...(long ? { endDay: add(day, long) } : {}) };
  }
  const start = own({ day, time });
  const over = minutes ? own(later(day, time, minutes)) : undefined;
  return {
    ...start,
    ...(over && over.day > start.day ? { endDay: over.day } : {}),
    ...(over ? { end: over.time } : {}),
    ...(tz ? { tz } : {}),
  };
}

export type Reach = 'one' | 'later' | 'all';
/** The day a series aims at each month, once its first date does not show it any more. */
const aim = (e: RhythmEntry) => {
  const rule = ruleOf(e);
  if (rule?.unit !== 'month' || rule.nth || rule.last) return undefined;
  return e.anchor ?? Number(firstDay(e).slice(8));
};
/**
 * Takes one day, or everything from a day on, out of a series. `before` is what stays of the series
 * and `after` the record that carries on by itself, still unchanged. `before` is missing when the
 * series begins on that day.
 */
export function takeOut(
  e: RhythmEntry,
  of: Day,
  reach: Exclude<Reach, 'all'>,
  { uri, uid, home, circle }: { uri: string; uid: string; home: string; circle?: boolean },
): { before?: RhythmEntry; after: RhythmEntry } {
  const rule = ruleOf(e);
  const { every: _, repeatYearly: __, skip = [], anchor: ___, soon: ____, ...rest } = e;
  const at = (one: RhythmEntry) => retimed(one, timingOf(e, of), home, circle);
  if (!rule) return { after: e };
  if (reach === 'one')
    return {
      before: { ...e, skip: [...new Set([...skip, of])].sort() },
      after: { ...at({ ...rest, split: uri, uid, replaces: of }), repeatYearly: false },
    };
  const start = firstDay(e);
  // Skipped days used up their share of the count.
  const gone = daysOf({ ...e, skip: [] }, start, add(of, -1), 5000).length;
  const { count, until: _until, ...plain } = rule;
  const left: Repeat = {
    ...plain,
    ...(rule.until ? { until: rule.until } : {}),
    ...(count ? { count: count - gone } : {}),
  };
  const anchor = aim(e);
  const { uid: _uid, ...own } = rest;
  const after = {
    ...at({ ...own, split: uri }),
    repeatYearly: isPlainYear(left),
    every: left,
    ...(anchor && anchor !== Number(of.slice(8)) ? { anchor } : {}),
    ...(skip.some((d) => d >= of) ? { skip: skip.filter((d) => d >= of) } : {}),
  };
  if (of <= start) return { after };
  const before = ending(e, add(of, -1));
  return { before, after };
}
/** The series with an end. An older app knows no end, so it is told of no repeat at all. */
export function ending(e: RhythmEntry, last: Day): RhythmEntry {
  const { count: _, ...rule } = ruleOf(e) ?? { n: 1, unit: 'day' as const };
  const skip = e.skip?.filter((d) => d <= last);
  return {
    ...e,
    every: { ...rule, until: last },
    repeatYearly: false,
    skip: skip?.length ? skip : undefined,
  };
}
/** What an older app can say truthfully with its one switch: every year, without an end. */
export const isPlainYear = (rule?: Repeat) =>
  rule?.unit === 'year' &&
  rule.n === 1 &&
  !rule.nth &&
  !rule.last &&
  !rule.until &&
  !rule.count &&
  !rule.months?.length;
