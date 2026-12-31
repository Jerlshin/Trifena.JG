import type { Item } from '@core/data/item';
import type { Mark } from '@core/data/logs';
import { logKey } from '@core/data/logs';
import type { Reference } from '@core/links/types';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import {
  dayOr,
  dueOf,
  lastTime,
  nextAfter,
  type Rhythm,
  type Timed,
  usualDays,
  warrantyDays,
} from './rhythm';

export interface Amount {
  minor: number;
  currency: string;
}
export interface Part {
  id: string;
  name: string;
  code?: string;
}
export interface HomeEntry extends Timed {
  kind: 'chore' | 'asset';
  title: string;
  room: string;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  soon?: string;

  /** Added, and not done since. Nobody has to pretend it was. */
  notYet?: true;
  /** The usual minutes. */
  mins?: number;
  lastBy?: string;
  /** Takes turns, in this order. `turn` is whoever is next. */
  turns?: string[];
  turn?: string;
  assignee?: string;
  /** The thing it cares for. */
  asset?: Reference;
  /** What the last time cost, as a note. An event about it hands these to Money. */
  cost?: Amount & { day: string; tags?: string[] };

  purchaseDate?: string;
  warrantyUntil?: string;
  serial?: string;
  brand?: string;
  model?: string;
  minor?: number;
  currency?: string;
  shop?: string;
  manual?: string;
  parts?: Part[];
}
export type Row = Item<HomeEntry>;
/** What the log keeps about one time. `who` is given when someone else did it. */
export interface Work {
  kind: 'done' | 'skip' | 'repair' | 'share';
  who?: string;
  mins?: number;
  minor?: number;
  currency?: string;
  line?: string;
  /** The last time before this one, so taking it back also brings that back. */
  was?: string;
  /** Only for `share`: whether a circle shows how the work is shared. */
  on?: boolean;
}
export type Marks = Record<string, Mark<Work>>;
/** What someone who may only help changes on a chore. The rules hold the same list (R-3). */
export const helpFields = [
  'lastDone',
  'lastBy',
  'activity',
  'soon',
  'snoozeUntil',
  'notYet',
  'turn',
] as const;

const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
export const days = (n: number) => many(n, 'day');
const sum = (all: Iterable<number>) => [...all].reduce((a, b) => a + b, 0);

/** 100 just after it was done, 0 on the day it is due and later. */
export function freshnessScore(lastDone: Day | undefined, cadenceDays: number, today: Day) {
  if (!lastDone || !isValidLocalDate(lastDone)) return { pct: 0, elapsed: cadenceDays, due: true };
  const elapsed = Math.max(0, diff(lastDone, today));
  const pct = Math.max(
    0,
    Math.min(100, Math.round((1 - elapsed / Math.max(1, cadenceDays)) * 100)),
  );
  return { pct, elapsed, due: elapsed >= cadenceDays };
}

// ---- Words for a rhythm ----

const monthName = (m: number) =>
  format(`2024-${String(m).padStart(2, '0')}-01` as Day, undefined, { month: 'long' });
export const list = (words: string[]) =>
  words.length < 2
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
export function rhythmWords(p: Rhythm): string {
  if (p.fixed) return `Each year on ${p.fixed.d} ${monthName(p.fixed.m)}`;
  const months = [...new Set(p.months)].sort((a, b) => a - b);
  if (months.length === 1) return `Each ${monthName(months[0] ?? 1)}`;
  if (months.length === 12) return 'Every month';
  if (months.length) return `In ${list(months.map(monthName))}`;
  const { n, unit } = p.every ?? { n: usualDays(p), unit: 'day' };
  return n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`;
}
/** The same inside a sentence: "in April and November". */
export const usually = (p: Rhythm) => {
  const words = rhythmWords(p);
  return words.charAt(0).toLowerCase() + words.slice(1);
};
/** What the form and the capture line store. `cadenceDays` keeps earlier versions close to it. */
export function rhythmFields(p: Pick<Rhythm, 'every' | 'months' | 'fixed'>) {
  return {
    cadenceDays: Math.min(1825, usualDays(p)),
    every: p.fixed || p.months?.length ? undefined : p.every,
    months: p.fixed || !p.months?.length ? undefined : [...p.months].sort((a, b) => a - b),
    fixed: p.fixed,
  };
}

// ---- One chore on one day ----

export interface Care {
  item: Row;
  usual: number;
  due?: Day;
  /** Days until it is due, below zero once that has passed. */
  left?: number;
  /** Days since the last time on the scale of the bar, or null when it was never done. */
  since: number | null;
  ready: boolean;
  /** Its month has begun and is not over, so nothing is late. */
  inMonth: boolean;
  /** Someone moved it past its own date. */
  put: boolean;
}
export function careOf(row: Row, today: Day): Care {
  const last = lastTime(row.payload);
  const item =
    last === row.payload.lastDone ? row : { ...row, payload: { ...row.payload, lastDone: last } };
  const p = item.payload;
  const usual = usualDays(p);
  const due = dueOf(p);
  const done = last;
  const left = due && diff(today, due);
  return {
    item,
    usual,
    due,
    left,
    since: done ? Math.max(0, usual - (left ?? 0)) : null,
    ready: left !== undefined && left <= 0,
    inMonth: !!p.months?.length && !p.fixed && !!due && due.slice(0, 7) === today.slice(0, 7),
    put: !!done && !!due && due > nextAfter(p, done),
  };
}
/** What needs care first: long past in its own rhythm, then never done, then what comes next. */
export function byNeed(a: Care, b: Care) {
  const rank = (c: Care) => (c.ready ? 0 : c.left === undefined ? 1 : 2);
  const late = (c: Care) => -(c.left ?? 0) / c.usual;
  return (
    rank(a) - rank(b) ||
    (a.ready ? late(b) - late(a) : (a.left ?? 0) - (b.left ?? 0)) ||
    a.item.payload.title.localeCompare(b.item.payload.title)
  );
}
/** "3 May", with the year when it is another one. */
export const onDay = (day: Day, today: Day) =>
  format(day, undefined, {
    day: 'numeric',
    month: 'long',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
function ahead({ item, due, left = 0 }: Care, today: Day) {
  if (left <= 60) return `in ${days(left)}`;
  if (!due) return '';
  const { months, fixed } = item.payload;
  if (!months?.length || fixed) return `on ${onDay(due, today)}`;
  return `in ${format(due, undefined, { month: 'long', year: 'numeric' })}`;
}
export function careWords(care: Care, today: Day): string {
  const { item, left, due, ready, inMonth, put } = care;
  const never = !dayOr(item.payload.lastDone);
  if (left === undefined || !due) return 'Not yet done';
  if (item.payload.lastDone === today) return `Done today, again ${ahead(care, today)}`;
  if (!ready) {
    if (never) return `First time ${ahead(care, today)}`;
    return put ? `Put off until ${onDay(due, today)}` : `Next ${ahead(care, today)}`;
  }
  if (inMonth) return 'Ready for care this month';
  const when = left === 0 ? 'Ready for care today' : `Ready for care, due ${days(-left)} ago`;
  return never && left < 0 ? 'Ready for care, not yet done' : when;
}

// ---- Whose turn ----

/** Who does it next. Undefined for anyone. Someone who left the circle is passed over. */
export function whose(
  { turns, turn, assignee }: Pick<HomeEntry, 'turns' | 'turn' | 'assignee'>,
  active: readonly string[],
): string | undefined {
  if (turns?.length) {
    const from = Math.max(0, turns.indexOf(turn ?? ''));
    return [...turns.slice(from), ...turns.slice(0, from)].find((uid) => active.includes(uid));
  }
  return assignee && active.includes(assignee) ? assignee : undefined;
}
/** The turn moves on once its holder has done it. Help from someone else leaves it where it was. */
export function turnAfter(
  p: Pick<HomeEntry, 'turns' | 'turn' | 'assignee'>,
  doer: string,
  active: readonly string[],
): string | undefined {
  const { turns } = p;
  if (!turns?.length) return undefined;
  const holder = whose(p, active);
  if (!holder || holder !== doer) return holder ?? p.turn;
  const next = turns[(turns.indexOf(holder) + 1) % turns.length];
  return whose({ turns, turn: next }, active);
}

// ---- Done, moved and taken back ----

const lastOf = (...all: (string | undefined)[]) =>
  all
    .flatMap((d) => dayOr(d) ?? [])
    .sort()
    .at(-1);
/** The counts after one time was added to a day or taken from it, and what they say about the rest. */
function recount(
  p: Pick<HomeEntry, 'activity' | 'lastDone'>,
  { less, more, was }: { less?: string; more?: string; was?: string },
): Pick<HomeEntry, 'activity' | 'lastDone' | 'notYet'> {
  const activity = { ...p.activity };
  if (less) {
    const left = (activity[less] ?? 0) - 1;
    if (left > 0) activity[less] = left;
    else delete activity[less];
  }
  if (more) activity[more] = (activity[more] ?? 0) + 1;
  // A last time that was written into the form has no count. It stays unless it was this one.
  const kept = p.lastDone === less && !activity[less ?? ''] ? undefined : p.lastDone;
  const lastDone = lastOf(kept, was, ...Object.keys(activity).filter((d) => activity[d]));
  return { activity, lastDone, notYet: lastDone ? undefined : true };
}
/** What changes on a chore once it was done. Only fields a helper may change as well. */
export function donePatch(
  p: HomeEntry,
  { day, who, active }: { day: Day; who?: string; active: readonly string[] },
): Partial<HomeEntry> {
  // Something entered later for an earlier day adds to its history and moves nothing.
  const last = lastTime(p);
  const latest = !last || day >= last;
  const turn = who ? turnAfter(p, who, active) : undefined;
  return {
    ...recount(p, { more: day }),
    ...(latest && who ? { lastBy: who } : {}),
    ...(latest ? { snoozeUntil: undefined } : {}),
    ...(latest && turn ? { turn } : {}),
  };
}
export const removePatch = (p: HomeEntry, day: string, was?: string): Partial<HomeEntry> =>
  recount(p, { less: day, was });
export const movePatch = (p: HomeEntry, from: string, to: string, was?: string) =>
  recount(p, { less: from, more: to, was });

// ---- What happened to it ----

export interface Past {
  /** The mark, or nothing when only the day is known, as in records of earlier versions. */
  key?: string;
  of: Row;
  day: Day;
  work: Mark<Work>;
  /** How often on that day, when only a count is known. */
  times?: number;
}
export const workKey = (id: string, day: string, n: string) => logKey(id, day, n);
const readKey = (key: string) => /^(.+)_(\d{4}-\d{2}-\d{2})_[^_]+$/.exec(key);
/** Every time these were done, skipped or repaired, the newest first. */
export function pastOf(rows: readonly Row[], marks: Marks): Past[] {
  const known = new Map(rows.map((r) => [logKey(r.id), r]));
  const all: Past[] = [];
  const told = new Map<string, number>();
  for (const [key, work] of Object.entries(marks)) {
    const [, id = '', on = ''] = readKey(key) ?? [];
    const of = known.get(id);
    const day = dayOr(on);
    if (!of || !day || work.kind === 'share') continue;
    all.push({ key, of, day, work });
    if (work.kind === 'done') told.set(`${of.id} ${day}`, (told.get(`${of.id} ${day}`) ?? 0) + 1);
  }
  // Earlier versions also counted the day a thing was added. Only chores have days of their own.
  for (const of of rows.filter((r) => r.payload.kind === 'chore'))
    for (const [on, n] of Object.entries(of.payload.activity)) {
      const day = dayOr(on);
      const times = n - (told.get(`${of.id} ${on}`) ?? 0);
      if (day && times > 0) all.push({ of, day, work: { by: '', kind: 'done' }, times });
    }
  return all.sort((a, b) => b.day.localeCompare(a.day) || (b.key ?? '').localeCompare(a.key ?? ''));
}
/**
 * Chores that earlier versions counted as done on the day they were added. The person says once
 * whether that is true.
 */
export function unproven(
  rows: readonly Row[],
  marks: Marks,
  timezone: string | undefined,
  after = '',
): Row[] {
  const marked = new Set(Object.keys(marks).flatMap((key) => readKey(key)?.[1] ?? []));
  return rows.filter(({ id, createdAt, payload: p }) => {
    if (p.kind !== 'chore' || p.notYet || createdAt <= after || marked.has(logKey(id)))
      return false;
    const [only, ...more] = Object.entries(p.activity);
    if (!only || more.length || only[1] !== 1 || only[0] !== p.lastDone) return false;
    return only[0] === getTodayLocalDate(timezone, new Date(createdAt));
  });
}

// ---- The year ----

export interface Job {
  id: string;
  of: Row;
  title: string;
  day: Day;
  done: boolean;
}
/** Jobs done and due from a day until another. Weekly ones would fill every month, so they stay out. */
export function yearOf(
  cares: readonly Care[],
  from: Day,
  until: Day,
  today: Day,
  least = 28,
): Job[] {
  const jobs: Job[] = [];
  for (const { item, usual, due } of cares) {
    if (usual < least) continue;
    const { title, activity } = item.payload;
    const job = (day: Day, done: boolean) =>
      jobs.push({ id: `${item.id}/${day}/${done ? 'done' : 'due'}`, of: item, title, day, done });
    for (const on of Object.keys(activity)) {
      const day = dayOr(on);
      if (day && day >= from && day <= until) job(day, true);
    }
    if (!due) continue;
    // What waits already is work of this month.
    let day = due < today ? today : due;
    for (let i = 0; day <= until && i < 60; i++) {
      if (day >= from) job(day, false);
      day = nextAfter(item.payload, day);
    }
  }
  return jobs.sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
}

// ---- Rooms ----

/** "Kitchen" and "kitchen " are one room. */
export const roomKey = (name: string) => name.trim().toLocaleLowerCase();
export interface Room {
  key: string;
  name: string;
  items: Row[];
  /** Every way it is written, the most frequent first. */
  spellings: string[];
}
/** Rooms in the order someone chose, then the others by name. Rooms without anything stay listed. */
export function roomsOf(rows: readonly Row[], order: readonly string[] = []): Room[] {
  const found = new Map<string, { items: Row[]; names: Map<string, number>; name?: string }>();
  const at = (name: string) => {
    const key = roomKey(name);
    const room = found.get(key) ?? { items: [], names: new Map<string, number>() };
    found.set(key, room);
    return room;
  };
  for (const name of order) if (roomKey(name)) at(name).name ??= name.trim();
  for (const row of rows) {
    const name = row.payload.room;
    const room = at(name);
    room.items.push(row);
    room.names.set(name, (room.names.get(name) ?? 0) + 1);
  }
  const place = new Map(order.map((name, i) => [roomKey(name), i]));
  return [...found]
    .map(([key, { items, names, name }]) => {
      const spellings = [...names]
        .sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0], 'en'))
        .map(([written]) => written);
      return { key, items, spellings, name: name ?? spellings[0]?.trim() ?? '' };
    })
    .sort(
      (a, b) =>
        (place.get(a.key) ?? order.length) - (place.get(b.key) ?? order.length) ||
        a.name.localeCompare(b.name),
    );
}
/** How fresh a room is as a whole, from 0 to 1, and how much in it is ready. */
export function roomState(cares: readonly Care[]) {
  const ready = cares.filter((c) => c.ready).length;
  const fresh = cares.map((c) =>
    c.since === null ? 0 : Math.max(0, Math.min(1, (c.left ?? 0) / c.usual)),
  );
  return { ready, fresh: fresh.length ? sum(fresh) / fresh.length : 1 };
}

// ---- Things ----

/** The tag that joins a thing with what was paid for it in Money. */
export const tagOf = (title: string) =>
  title
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
export function ageWords(since: string | undefined, today: Day): string | undefined {
  const day = dayOr(since);
  if (!day || day > today) return undefined;
  const months =
    (Number(today.slice(0, 4)) - Number(day.slice(0, 4))) * 12 +
    Number(today.slice(5, 7)) -
    Number(day.slice(5, 7)) -
    (today.slice(8) < day.slice(8) ? 1 : 0);
  if (months < 1) return 'less than a month';
  return months < 24 ? many(months, 'month') : many(Math.floor(months / 12), 'year');
}
export function warrantyWords(until: string | undefined, today: Day): string | undefined {
  if (!until) return undefined;
  const day = dayOr(until);
  if (!day) return until;
  const left = diff(today, day);
  const date = format(day, undefined, { dateStyle: 'medium' });
  if (left < 0) return `Ended ${date}`;
  return left <= warrantyDays ? `${date}, ${left ? `${days(left)} left` : 'the last day'}` : date;
}
/** In its last two months. */
export function warrantyEnds(p: HomeEntry, today: Day) {
  const until = dayOr(p.warrantyUntil);
  return p.kind === 'asset' && !!until && until >= today && add(until, -warrantyDays) <= today;
}

// ---- What it cost ----

export interface Paid extends Amount {
  id: string;
  title: string;
  day?: string;
}
/** The costs in a history. */
export const costsIn = (past: readonly Past[]): Paid[] =>
  past.flatMap(({ key = '', of, day, work: { minor, currency, line } }) =>
    minor && currency ? [{ id: key, title: line || of.payload.title, minor, currency, day }] : [],
  );
/** The costs that were noted here for a thing, its price first. */
export function paidFor(asset: Row, past: readonly Past[]): Paid[] {
  const { title, minor, currency, purchaseDate } = asset.payload;
  const price =
    minor && currency ? [{ id: 'price', title, minor, currency, day: purchaseDate }] : [];
  return [...price, ...costsIn(past)];
}
/**
 * What Money holds and what was noted here, each cost once. A note that was handed over is found
 * again by its amount near its day, or by its day when the amount was corrected in Money. From then
 * on Money is right.
 */
export function countOnce(noted: readonly Paid[], ledger: readonly Paid[]) {
  const free = new Set(ledger);
  const taken = new Map<Paid, Paid>();
  const near = (a: Paid, b: Paid) =>
    a.day && b.day ? Math.abs(diff(a.day as Day, b.day as Day)) : Number.POSITIVE_INFINITY;
  const pair = (fits: (note: Paid, entry: Paid) => boolean) => {
    for (const note of noted) {
      if (taken.has(note)) continue;
      const [best] = [...free]
        .filter((entry) => entry.currency === note.currency && fits(note, entry))
        .sort((a, b) => near(note, a) - near(note, b));
      if (!best) continue;
      free.delete(best);
      taken.set(note, best);
    }
  };
  pair((note, entry) => entry.minor === note.minor && (near(note, entry) <= 31 || !note.day));
  pair((note, entry) => near(note, entry) === 0);
  return {
    all: [
      ...noted.map((note) => {
        const entry = taken.get(note);
        return { ...note, minor: entry?.minor ?? note.minor, ledger: !!entry };
      }),
      ...[...free].map((entry) => ({ ...entry, ledger: true })),
    ],
  };
}
/** One total for each currency. Amounts in different ones are never added. */
export function totals(paid: readonly Amount[]): Amount[] {
  const all = new Map<string, number>();
  for (const { minor, currency } of paid) all.set(currency, (all.get(currency) ?? 0) + minor);
  return [...all].map(([currency, minor]) => ({ currency, minor }));
}

// ---- Who did how much ----

export interface Share {
  uid: string;
  times: number;
  mins: number;
}
/** Times and minutes for each person since a day, in the order given. Never a ranking. */
export function sharesOf(past: readonly Past[], since: Day, people: readonly string[]): Share[] {
  return people.map((uid) => {
    const own = past.filter(
      ({ day, work }) =>
        day >= since && work.kind === 'done' && !!work.by && (work.who ?? work.by) === uid,
    );
    return { uid, times: own.length, mins: sum(own.map((x) => x.work.mins ?? 0)) };
  });
}
/** The owner of a circle decides, and nobody else can say it for them. */
export function mayShare(marks: Marks, owner: string | undefined) {
  if (!owner) return false;
  const mark = marks[logKey('share', owner)];
  return mark?.kind === 'share' && mark.by === owner && !!mark.on;
}
