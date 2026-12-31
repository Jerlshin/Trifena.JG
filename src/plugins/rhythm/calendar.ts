import { revise } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import {
  buildCalendar,
  type CalendarEvent,
  parseCalendar,
  recordId,
  toZone,
} from '@shared/calendar';
import { occurrences, type Repeat } from '@shared/repeat';
import { firstDay, isPlainYear, type RhythmEntry, retimed, ruleOf, timingOf } from './engine';

// Loads only when someone brings a file in or takes one out.

type Row = Item<RhythmEntry>;
/** The name of an entry in calendar files. The same in every export, so other calendars update it. */
export const uidOf = ({ id, payload }: Row) => payload.uid ?? `${id}@trifena.local`;
const keyOf = (uid: string, day?: string) => `${uid}\n${day ?? ''}`;

/** The rule as it holds for its first date. A file has no other way to say "aims at the 31st". */
function plainRule(e: RhythmEntry): Repeat | undefined {
  const rule = ruleOf(e);
  const start = Number(firstDay(e).slice(8));
  if (rule?.unit !== 'month' || !e.anchor || e.anchor === start) return rule;
  return e.anchor === 31 ? { ...rule, last: true } : rule;
}
function toEvent(row: Row): CalendarEvent[] {
  const e = row.payload;
  const { day, time, endDay, end, tz } = timingOf(e);
  const uid = uidOf(row);
  const event: CalendarEvent = {
    uid,
    title: e.title,
    day,
    ...(time ? { time } : {}),
    ...(time && tz ? { tz } : {}),
    ...(endDay ? { endDay } : {}),
    ...(end ? { endTime: end } : {}),
    ...(e.replaces ? { recurrenceId: e.replaces } : {}),
    ...(e.place ? { place: e.place } : {}),
    ...(e.url ? { url: e.url } : {}),
    ...(e.body ? { note: e.body } : {}),
    ...(e.alarm === undefined ? {} : { alarm: e.alarm }),
  };
  const repeat = plainRule(e);
  if (!repeat || repeat.after) return [event];
  const skip = e.skip?.length ? { skip: e.skip } : {};
  const start = Number(day.slice(8));
  // A series that aims at the 29th or 30th and begins on 28 February. A file cannot say that in one
  // entry, so its first date stands alone and the series begins with the next one.
  if (repeat.unit === 'month' && e.anchor && e.anchor !== start && !repeat.last) {
    const [, next] = occurrences(
      repeat,
      day,
      { from: day, to: '9999-12-31' },
      { cap: 2, anchor: e.anchor },
    );
    if (!next) return [event];
    const moved = timingOf({ ...e, anchor: undefined }, next);
    const { count, ...rule } = repeat;
    return [
      { ...event, uid: `first-${uid}` },
      {
        ...event,
        day: next,
        ...(moved.endDay ? { endDay: moved.endDay } : {}),
        repeat: { ...rule, ...(count ? { count: count - 1 } : {}) },
        ...skip,
      },
    ];
  }
  return [{ ...event, repeat, ...skip }];
}
export function exportEvents(rows: Row[], name: string, stamp = new Date()) {
  return buildCalendar(rows.flatMap(toEvent), { name, stamp });
}
/** A series together with the days of it that were changed one by one. */
export function withChanges(row: Row, all: Row[]) {
  const uid = uidOf(row);
  return [row, ...all.filter((o) => o.id !== row.id && o.payload.replaces && uidOf(o) === uid)];
}

/** A single moment in UTC is meant for the reader's clock. A series in UTC keeps it, for summer. */
function brought(event: CalendarEvent, home: string): CalendarEvent {
  const { tz, time, day, repeat, recurrenceId, endTime, endDay } = event;
  if (tz !== 'UTC' || !time || repeat || recurrenceId) return event;
  const { tz: _, endDay: __, ...rest } = event;
  const start = toZone(day, time, tz, home);
  if (!endTime) return { ...rest, ...start };
  const end = toZone(endDay ?? day, endTime, tz, home);
  return {
    ...rest,
    ...start,
    endTime: end.time,
    ...(end.day > start.day ? { endDay: end.day } : {}),
  };
}
/** What a calendar file says about an entry. Tags, links and the rest are Trifena's own. */
function toEntry(given: CalendarEvent, home: string, circle: boolean): RhythmEntry {
  const event = brought(given, home);
  const { day, time, endDay, endTime, tz, repeat, skip } = event;
  const blank: RhythmEntry = {
    kind: 'event',
    title: event.title,
    date: day,
    body: event.note ?? '',
    tags: [],
    links: [],
    activity: {},
  };
  return {
    ...retimed(blank, { day, time, endDay, end: endTime, tz }, home, circle),
    uid: event.uid,
    every: repeat,
    repeatYearly: isPlainYear(repeat),
    skip,
    replaces: event.recurrenceId,
    place: event.place,
    url: event.url,
    alarm: event.alarm,
  };
}
const spoken = [
  ...['title', 'body', 'date', 'time', 'end', 'endDate', 'tz', 'own', 'durationMins', 'every'],
  ...['repeatYearly', 'skip', 'replaces', 'place', 'url', 'alarm'],
] as (keyof RhythmEntry)[];
/** The same words for the same content, whatever order its fields were written in. */
const plain = (value: unknown): string =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v || undefined,
  ) ?? '';

export interface Incoming {
  title: string;
  payload: RhythmEntry;
  state: 'new' | 'changed' | 'same';
  /** The record it belongs to. One from Trash comes back. */
  row?: Row;
  id: string;
}
export interface Unread {
  title: string;
  why: string;
  /** Its first date as a single event, where there is one to offer. */
  single?: Incoming;
}
/** What a file would bring, before anything is written. */
export function readFile(
  text: string,
  rows: Row[],
  {
    home,
    circle = false,
    root,
    refuse = () => undefined,
  }: {
    home: string;
    circle?: boolean;
    root: string;
    /** Says why a record cannot be kept, before anyone presses Import. */
    refuse?: (payload: RhythmEntry) => string | undefined;
  },
): { incoming: Incoming[]; unread: Unread[] } {
  const { events, unsupported } = parseCalendar(text);
  const byUid = new Map(rows.map((row) => [keyOf(uidOf(row), row.payload.replaces), row]));
  const byId = new Map(rows.map((row) => [row.id, row]));
  // An earlier version kept no UID. Its events are recognised by what they say.
  const words = (e: Pick<RhythmEntry, 'title' | 'date' | 'time'>) =>
    plain([e.title.slice(0, 120), e.date, e.time]);
  const older = new Map(
    rows
      .filter((r) => !r.payload.uid && r.payload.tags.includes('imported'))
      .map((row) => [words(row.payload), row]),
  );
  const weigh = (event: CalendarEvent): Incoming => {
    const payload = toEntry(event, home, circle);
    const id = recordId(event.uid, event.recurrenceId);
    const row =
      byUid.get(keyOf(event.uid, event.recurrenceId)) ?? byId.get(id) ?? older.get(words(payload));
    if (event.recurrenceId) {
      const series = byUid.get(keyOf(event.uid))?.id ?? recordId(event.uid);
      payload.split = `trifena://${root}/rhythm/items/${series}`;
    }
    const { title } = payload;
    if (!row) return { title, payload, state: 'new', id };
    const same = spoken.every((name) => plain(row.payload[name]) === plain(payload[name]));
    const next: RhythmEntry = {
      ...payload,
      kind: row.payload.kind,
      tags: row.payload.tags,
      links: row.payload.links,
      areaId: row.payload.areaId,
      who: row.payload.who,
      since: row.payload.since,
      anchor: plain(row.payload.every) === plain(payload.every) ? row.payload.anchor : undefined,
      split: row.payload.split ?? payload.split,
      uid: uidOf(row) === event.uid ? row.payload.uid : event.uid,
    };
    const known = same && !!(row.payload.uid ?? uidOf(row) === event.uid);
    return {
      title,
      payload: next,
      state: row.deletedAt ? 'new' : known ? 'same' : 'changed',
      row,
      id: row.id,
    };
  };
  const unread: Unread[] = [];
  const kept = (event: CalendarEvent) => {
    const one = weigh(event);
    const why = refuse(one.payload);
    if (!why) return one;
    const { repeat, skip: _, ...plain } = event;
    const single = repeat ? weigh(plain) : undefined;
    unread.push({
      title: event.title,
      why,
      ...(single && !refuse(single.payload) ? { single } : {}),
    });
    return undefined;
  };
  const incoming = events.flatMap((event) => kept(event) ?? []);
  for (const { title, why, event } of unsupported) {
    const single = event && weigh(event);
    unread.push({ title, why, ...(single && !refuse(single.payload) ? { single } : {}) });
  }
  return { incoming, unread };
}
/** The records an import writes. */
export function toRows(incoming: Incoming[], author: string, shared: boolean): Row[] {
  return incoming
    .filter((x) => x.state !== 'same')
    .map(({ row, payload, id }) =>
      row
        ? revise(row, { payload, deletedAt: null, deletedBy: null, purgeAfter: null })
        : { ...makeItem(author, payload, shared), id },
    );
}
