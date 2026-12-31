import { entryId } from '@core/data/documents';
import type { Item } from '@core/data/item';
import { logKey, type Mark } from '@core/data/logs';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import {
  type Format,
  formatOf,
  type Kept,
  kept,
  type Newer,
  nearest,
  type Quote,
  type Status,
  type Work,
} from './work';

export * from './work';
export type Row = Item<Work>;

export const formats: readonly Format[] = [...kept, ...(Object.keys(nearest) as Newer[])];
export const formatFields = (format: Format): Pick<Work, 'mediaType' | 'kindOf'> =>
  format in nearest
    ? { mediaType: nearest[format as Newer], kindOf: format as Newer }
    : { mediaType: format as Kept, kindOf: undefined };
/** What people call the shelves. The stored names stay as every app knows them. */
export const shelfNames: Record<Status, string> = {
  'In Progress': 'In progress',
  Want: 'Want',
  Finished: 'Finished',
  Shelved: 'Put aside',
};

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
export const list = (names: readonly string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
export const plainText = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
export const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

// ---- Measures ----

const measures: Record<Format, readonly string[]> = {
  Book: ['pages', 'percent', 'minutes', 'chapters'],
  Article: ['percent', 'pages'],
  Podcast: ['percent', 'minutes', 'episodes'],
  Film: ['percent', 'minutes'],
  Course: ['lessons', 'percent', 'minutes'],
  Series: ['episodes', 'percent'],
  Game: ['percent', 'hours'],
  Talk: ['percent', 'minutes'],
  Paper: ['pages', 'percent'],
};
/** The usual measure first, and always the one a work already has. */
export const unitsOf = (format: Format, own?: string) => [
  ...new Set([...measures[format], ...(own ? [own] : [])]),
];
export const isPercent = ({ unit, total }: Pick<Work, 'unit' | 'total'>) =>
  unit === 'percent' && (total === 100 || !total);
export const unitWords = (n: number, unit: string) =>
  unit === 'percent' ? `${n}%` : plural(n, unit.replace(/s$/, ''));
/** The length in words, or nothing when it is not known. */
export function lengthWords(p: Pick<Work, 'unit' | 'total'>): string | undefined {
  return p.total && p.unit !== 'percent' ? unitWords(p.total, p.unit) : undefined;
}
/** A place in the words of its format: "Page 212 of 412", "45%", "Season 2, episode 4". */
export function placeWords(
  p: Pick<Work, 'unit' | 'total' | 'season' | 'episode'>,
  progress: number,
): string {
  if (p.season && p.episode) return `Season ${p.season}, episode ${p.episode}`;
  if (isPercent(p)) return `${progress}%`;
  const of = p.total ? ` of ${p.total.toLocaleString()}` : '';
  if (p.unit === 'pages') return `Page ${progress.toLocaleString()}${of}`;
  return of ? `${progress}${of} ${p.unit}` : unitWords(progress, p.unit);
}
/** How far, from 0 to 1. Undefined when the length is not known. */
export const ratioOf = ({ total }: Pick<Work, 'total'>, progress: number) =>
  total > 0 ? Math.min(1, progress / total) : undefined;
export const atEnd = (p: Pick<Work, 'total'>, progress: number) =>
  p.total > 0 && progress >= p.total;
/** What a tap on plus adds: one lesson or episode, or ten pages. */
export const usualStep = (unit: string) => (/^(?:pages|percent|minutes)$/.test(unit) ? 10 : 1);
export const clampTo = ({ total }: Pick<Work, 'total'>, to: number) =>
  Math.max(0, Math.min(total || 100_000, Math.round(to) || 0));
/**
 * Episodes seen so far, when someone says only which one was the last. The length of a season is not
 * known, so a later season counts from its first episode on.
 */
export function episodesSeen(
  before: Pick<Work, 'progress' | 'season' | 'episode'>,
  season: number,
  episode: number,
): number {
  const { progress, season: s = 0, episode: e = 0 } = before;
  const earlier = Math.max(0, progress - (s ? e : 0));
  if (season === 1) return episode;
  if (!s) return Math.max(progress, episode);
  if (season === s) return earlier + episode;
  return season > s ? progress + episode : Math.max(episode, earlier);
}

export function newWork(title: string, more: Partial<Work> = {}): Work {
  const format = formatOf({ mediaType: more.mediaType ?? 'Book', kindOf: more.kindOf });
  const unit = more.unit ?? unitsOf(format)[0] ?? 'pages';
  return {
    title,
    mediaType: 'Book',
    creator: '',
    status: 'Want',
    progress: 0,
    total: unit === 'percent' ? 100 : 0,
    rating: 0,
    mood: '',
    quotes: [],
    body: '',
    tags: [],
    links: [],
    activity: {},
    since: '',
    ...more,
    unit,
  };
}

// ---- The log ----

/** One day of reading. */
export interface Sitting {
  from: number;
  to: number;
  mins?: number;
  /** What was counted, when it was not pages. */
  unit?: string;
  /** Where that was in a series, because a count alone does not say it. */
  season?: number;
  episode?: number;
}
/** One time a work was read. Without `end` it goes on, and an empty one means nobody knows when. */
export interface Ending {
  start?: string;
  /** A day, or only a year. */
  end?: string;
  rating?: number;
  line?: string;
  /** What was still left when it was finished, so nothing read is missing from the sums. */
  rest?: number;
}
export type Entry = Sitting | Ending;
export interface Read extends Omit<Sitting, 'unit'> {
  key: string;
  by: string;
  day: Day;
  unit: string;
}
export interface Time extends Ending {
  /** Without one it is known only from the record itself. */
  key?: string;
  by?: string;
}
export interface Past {
  reads: Read[];
  times: Time[];
}
export const nothing: Past = { reads: [], times: [] };

/** Sorts by the moment it was written and never repeats, also when two people write at once. */
let latest = 0;
function stamp() {
  // Two entries of one moment, a last page and the end, still have an order.
  latest = Math.max(Date.now(), latest + 1);
  return latest.toString(36) + entryId().slice(0, 3);
}
export const readKey = (work: string, uid: string, day: string) => logKey(work, uid, day, stamp());
export const timeKey = (work: string, uid: string) => logKey(work, uid, `f${stamp()}`);
const parts = /^(.+)_([^_]+)_(?:(\d{4}-\d{2}-\d{2})_([^_]+)|f([^_]+))$/;
const madeAt = (key = '') => parts.exec(key)?.slice(4, 6).find(Boolean) ?? '';
/** The day an entry was written, for one that does not say when it happened. */
function madeOn(key = '') {
  const at = Number.parseInt(madeAt(key).slice(0, -3), 36);
  return Number.isFinite(at) && at > 1e12 && at < 1e14 ? new Date(at).toISOString() : '';
}
/** The year whose document holds an entry about this end or start. */
export const yearFor = ({ end, start }: Pick<Ending, 'end' | 'start'>, today: Day) =>
  (/^\d{4}/.exec(end || start || '') ?? [today.slice(0, 4)])[0];

/** The whole log by work, oldest first. */
export function byWork(marks: Record<string, Mark<Entry>>): Map<string, Past> {
  const all = new Map<string, Past>();
  for (const [key, mark] of Object.entries(marks)) {
    const [, work, , day] = parts.exec(key) ?? [];
    if (!work) continue;
    const past = all.get(work) ?? { reads: [], times: [] };
    all.set(work, past);
    if ('to' in mark && day && isValidLocalDate(day))
      past.reads.push({ ...mark, key, day, unit: mark.unit ?? 'pages' });
    else if (!('to' in mark) && !day) past.times.push({ ...mark, key });
  }
  for (const { reads, times } of all.values()) {
    reads.sort((a, b) => (orderOf(a) < orderOf(b) ? -1 : 1));
    times.sort((a, b) => (orderOfTime(a) < orderOfTime(b) ? -1 : 1));
  }
  return all;
}
const orderOf = ({ day, key }: Read) => `${day} ${madeAt(key)}`;
function orderOfTime({ start, end, key }: Time) {
  const made = madeOn(key).slice(0, 10);
  if (end === undefined) return `${start || made} ${madeAt(key)}`;
  if (end.length === 10) return `${end} ${madeAt(key)}`;
  // Only a year, or nothing at all, was said. It is never later than the day it was written.
  return `${end && end < made.slice(0, 4) ? `${end}-12-31` : made} ${madeAt(key)}`;
}
export const pastOf = (item: Row, log?: ReadonlyMap<string, Past>) =>
  log?.get(logKey(item.id)) ?? nothing;

/** How far one person is with a work. */
export interface Standing {
  status: Status;
  progress: number;
  rating: number;
  startedOn?: string;
  finishedOn?: string;
  finishedYear?: number;
  season?: number;
  episode?: number;
  /** This person has read in it or finished it. In a circle others may have, and this one not. */
  mine: boolean;
}
export const standingOf = ({ payload: p }: Row): Standing => ({
  status: p.status,
  progress: p.progress,
  rating: p.rating,
  startedOn: p.startedOn,
  finishedOn: p.finishedOn,
  finishedYear: p.finishedYear,
  season: p.season,
  episode: p.episode,
  mine: true,
});
/** What one person did, from the log of a circle. Undefined when there is nothing of theirs. */
export function standingIn({ payload: p }: Row, past: Past, uid: string): Standing | undefined {
  const reads = past.reads.filter((r) => r.by === uid);
  const times = past.times.filter((t) => t.by === uid);
  if (!reads.length && !times.length) return undefined;
  const last = times.findLast((t) => t.end !== undefined);
  const after = last ? orderOfTime(last) : '';
  const open = times.findLast((t) => t.end === undefined && orderOfTime(t) > after);
  const since = open ? orderOfTime(open) : after;
  const now = reads.filter((r) => orderOf(r) > since);
  if (last && !open && !now.length) {
    const { end = '', rating = 0, start } = last;
    return {
      status: 'Finished',
      progress: p.total,
      season: undefined,
      episode: undefined,
      rating,
      startedOn: start,
      ...(end.length === 10 ? { finishedOn: end } : end ? { finishedYear: Number(end) } : {}),
      mine: true,
    };
  }
  return {
    // Putting a work aside or back on the list is said for everyone.
    status: p.status === 'Want' || p.status === 'Shelved' ? p.status : 'In Progress',
    progress: now.at(-1)?.to ?? 0,
    season: now.at(-1)?.season,
    episode: now.at(-1)?.episode,
    rating: 0,
    startedOn: open?.start ?? now[0]?.day,
    mine: true,
  };
}
/** How a work stands for whoever is looking. In a circle everyone has a place of their own. */
export function standingFor(item: Row, past: Past, uid: string, circle: boolean): Standing {
  const all = standingOf(item);
  if (!circle) return all;
  const own = standingIn(item, past, uid);
  if (own) return own;
  // Records from before there was a log hold one place for everybody.
  if (!past.reads.length && !past.times.length) return all;
  return {
    status: item.payload.status,
    progress: 0,
    season: undefined,
    episode: undefined,
    rating: 0,
    mine: false,
  };
}

/** The day, year or nothing known about the end, as the log writes it. */
export const endOf = ({ finishedOn, finishedYear }: Pick<Work, 'finishedOn' | 'finishedYear'>) =>
  finishedOn && isValidLocalDate(finishedOn)
    ? finishedOn
    : finishedYear
      ? String(finishedYear)
      : '';
/** Each time a work was finished, oldest first, also one that only the record itself knows. */
export function timesOf(item: Row, past: Past): Time[] {
  const p = item.payload;
  const done = past.times.filter((t) => t.end !== undefined);
  if (p.status !== 'Finished') return done;
  const end = endOf(p);
  if (done.some((t) => t.end === end)) return done;
  // The log says there is one, only its year has not been read yet or its day was changed elsewhere.
  const { startedOn: start, rating } = p;
  return [...done, { start, end, rating }];
}

// ---- Pace ----

export interface Pace {
  /** Days with reading. */
  days: number;
  sum: number;
  /** How much on a day with reading. */
  perDay: number;
  /** Days with reading in a week. */
  week: number;
  /** Everything read, shared over all days. This says when a work will be done. */
  even: number;
  perHour?: number;
}
export const paceDays = 90;
/**
 * What was read on each day. Someone who corrects a page upwards and down again read only the rest,
 * and a correction in one work takes nothing from another.
 */
export function dailyOf(reads: readonly Pick<Read, 'day' | 'from' | 'to' | 'key'>[]) {
  const each = new Map<string, { day: Day; n: number }>();
  for (const { key, day, from, to } of reads) {
    const of = `${parts.exec(key)?.[1]} ${day}`;
    each.set(of, { day, n: (each.get(of)?.n ?? 0) + to - from });
  }
  const days = new Map<Day, number>();
  for (const { day, n } of each.values()) if (n > 0) days.set(day, (days.get(day) ?? 0) + n);
  return days;
}
/** The usual pace of the last weeks. Undefined with fewer than three days of reading. */
export function paceOf(reads: readonly Read[], unit: string, today: Day): Pace | undefined {
  const first = add(today, 1 - paceDays);
  const recent = reads.filter((r) => r.unit === unit && r.day >= first && r.day <= today);
  const daily = dailyOf(recent);
  const days = daily.size;
  if (days < 3) return undefined;
  const sum = [...daily.values()].reduce((n, v) => n + v, 0);
  const begun = [...daily.keys()].sort()[0] ?? today;
  // Three evenings in a row are no proof of seven days a week.
  const span = Math.max(7, diff(begun, today) + 1);
  const timed = recent.filter((r) => r.mins && r.to > r.from);
  const mins = timed.reduce((n, r) => n + (r.mins ?? 0), 0);
  const done = timed.reduce((n, r) => n + r.to - r.from, 0);
  return {
    days,
    sum,
    perDay: sum / days,
    week: Math.min(7, (days / span) * 7),
    even: sum / span,
    ...(unit === 'minutes'
      ? { perHour: 60 }
      : new Set(timed.map((r) => r.day)).size >= 3
        ? { perHour: (done / mins) * 60 }
        : {}),
  };
}
export interface Left {
  amount: number;
  hours?: number;
  /** Undefined when it is more than a year away. */
  day?: Day;
}
export function leftOf(
  p: Pick<Work, 'total'>,
  progress: number,
  pace: Pace,
  today: Day,
): Left | undefined {
  const amount = p.total - progress;
  if (!p.total || amount <= 0) return undefined;
  const days = Math.ceil(amount / pace.even);
  return {
    amount,
    ...(pace.perHour ? { hours: amount / pace.perHour } : {}),
    ...(days <= 366 ? { day: add(today, days) } : {}),
  };
}
const round = (n: number) => Math.max(1, Math.round(n));
export function hourWords(hours: number) {
  if (hours < 0.95) return `${Math.max(5, Math.round(hours * 12) * 5)} min`;
  return `${hours < 3 ? Math.round(hours * 2) / 2 : Math.round(hours)} h`;
}
/** A day near by its weekday, and one further away by its date. */
export function dayWords(day: Day, today: Day) {
  const n = diff(today, day);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 1 && n < 7) return `on ${formatLocalDate(day, undefined, { weekday: 'long' })}`;
  return `on ${dateWords(day, today)}`;
}
export const dateWords = (day: Day, today: Day) =>
  formatLocalDate(day, undefined, {
    day: 'numeric',
    month: 'short',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
/** "Goes back on Friday", from two weeks before. */
export function loanWords({ borrowed }: Pick<Work, 'borrowed'>, today: Day): string | undefined {
  const until = borrowed?.until;
  if (!until || !isValidLocalDate(until)) return undefined;
  const n = diff(today, until);
  if (n > 14) return undefined;
  return n < 0 ? `Was to go back ${dayWords(until, today)}` : `Goes back ${dayWords(until, today)}`;
}
export function leftWords(p: Pick<Work, 'unit'>, left: Left, today: Day) {
  const much = left.hours
    ? `About ${hourWords(left.hours)} left.`
    : p.unit === 'percent'
      ? `${left.amount}% left.`
      : `${unitWords(left.amount, p.unit)} left.`;
  if (!left.day) return `${much} At your usual pace that is more than a year.`;
  const n = diff(today, left.day);
  const when = n === 1 ? 'tomorrow' : dayWords(left.day, today).replace(/^on /, '');
  return `${much} At your usual pace, done around ${when}.`;
}
/** "24 pages on days you read, 4 days a week". */
export function paceWords(pace: Pace, unit: string) {
  const week = round(pace.week);
  const often = pace.week < 1 ? 'less than one day a week' : `${plural(week, 'day')} a week`;
  return `${unitWords(round(pace.perDay), unit)} on days you read, ${often}`;
}
/** What was read in each unit, the most used first. */
export function unitsRead(reads: readonly Read[]) {
  const days = new Map<string, Set<string>>();
  for (const { unit, day, from, to } of reads)
    if (to > from) days.set(unit, (days.get(unit) ?? new Set()).add(day));
  return [...days].sort((a, b) => b[1].size - a[1].size).map(([unit]) => unit);
}

// ---- Shelves ----

const lastRead = (p: Work) => Object.keys(p.activity).sort().at(-1) ?? p.startedOn ?? '';
/** What was read last lies on top. */
export const byLastRead = (a: Row, b: Row) =>
  lastRead(b.payload).localeCompare(lastRead(a.payload)) || b.updatedAt.localeCompare(a.updatedAt);
/** The list of what comes next, in the reader's own order. What nobody placed comes at the end. */
export const byRank = (a: Row, b: Row) =>
  (a.payload.rank ?? Number.POSITIVE_INFINITY) - (b.payload.rank ?? Number.POSITIVE_INFINITY) ||
  (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1);
/**
 * The places to write when one work moves on the list. Usually that is one. Works nobody placed yet
 * and that now stand before it get one as well.
 */
export function placed(rows: readonly Row[], from: number, to: number): Map<string, number> {
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  const changes = new Map<string, number>();
  if (!moved || from === to) return changes;
  next.splice(to, 0, moved);
  const rank = (i: number) => {
    const row = next[i];
    return row && (changes.get(row.id) ?? row.payload.rank);
  };
  for (let i = 0; i < to; i++) {
    const row = next[i];
    const before = rank(i - 1) ?? 0;
    const own = rank(i);
    if (row && (own === undefined || own <= before)) changes.set(row.id, before + 1024);
  }
  const before = rank(to - 1) ?? 0;
  const after = rank(to + 1);
  if (after === undefined) changes.set(moved.id, before + 1024);
  else if (after - before > 1e-6) changes.set(moved.id, (before + after) / 2);
  else {
    // No number fits between the two any more, so everything after it moves on.
    for (const [i, row] of next.slice(to).entries()) changes.set(row.id, before + (i + 1) * 1024);
  }
  return changes;
}
/** The year a work was finished in, or an empty text. */
export const yearOf = (s: Pick<Standing, 'finishedOn' | 'finishedYear'>) => endOf(s).slice(0, 4);

/** Every quote. Those an older app added are only in `quotes`, and only when there are more there. */
export function quotesOf(p: Pick<Work, 'quotes' | 'quoteList'>): Quote[] {
  const own = p.quoteList ?? [];
  if (p.quotes.length <= own.length) return own;
  const texts = new Set(own.map((q) => q.text));
  const others = p.quotes.filter((text) => !texts.has(text));
  return [...own, ...others.map((text, i) => ({ id: `old-${i}-${text.length}`, text }))];
}
export const withQuotes = (quotes: Quote[]): Pick<Work, 'quotes' | 'quoteList'> => ({
  quoteList: quotes.map((q) => (q.id.startsWith('old-') ? { ...q, id: entryId() } : q)),
  quotes: quotes.map((q) => q.text),
});
/** Something from further on than this reader is. It stays covered until it is asked for. */
export const isAhead = (
  q: Quote,
  p: Pick<Work, 'unit'>,
  standing: Pick<Standing, 'status' | 'progress'>,
  uid: string,
) =>
  !!q.page &&
  p.unit === 'pages' &&
  standing.status !== 'Finished' &&
  q.who !== uid &&
  q.page > standing.progress;
export function quotesFile(p: Pick<Work, 'title' | 'creator' | 'quotes' | 'quoteList'>) {
  const lines = quotesOf(p).map((q) =>
    [
      q.text
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n'),
      q.page ? `Page ${q.page}` : '',
      q.remark ?? '',
    ]
      .filter(Boolean)
      .join('\n\n'),
  );
  return `# ${p.title}\n${p.creator ? `\n${p.creator}\n` : ''}\n${lines.join('\n\n---\n\n')}\n`;
}
export const fileName = (title: string) =>
  title
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'work';

// ---- Finding ----

export type SortBy = 'Newest' | 'Title' | 'Author' | 'Length' | 'Rating';
export interface Search {
  text: string;
  author: string;
  tag: string;
  format: string;
  /** The least number of stars. */
  rating: number;
  sort: SortBy;
}
export const everything: Search = {
  text: '',
  author: '',
  tag: '',
  format: '',
  rating: 0,
  sort: 'Newest',
};
export const isSearch = (s: Search) =>
  Object.entries(everything).some(([key, v]) => s[key as keyof Search] !== v);
/** "Le Guin, Ursula" and "Ursula Le Guin" are one person. */
export const authorKey = (name: string) => plainText(name).split(' ').sort().join(' ');
export interface Shelved {
  item: Row;
  now: Standing;
}
export function found(all: readonly Shelved[], search: Search, quotes = true): Shelved[] {
  const words = plainText(search.text).split(' ').filter(Boolean);
  const fits = ({ item, now }: Shelved) => {
    const p = item.payload;
    if (search.author && authorKey(p.creator) !== authorKey(search.author)) return false;
    if (search.tag && !p.tags.includes(search.tag)) return false;
    if (search.format && formatOf(p) !== search.format) return false;
    if (search.rating && now.rating < search.rating) return false;
    if (!words.length) return true;
    const said = quotes ? quotesOf(p).flatMap((q) => [q.text, q.remark ?? '']) : [];
    const text = plainText([p.title, p.creator, ...p.tags, ...said].join(' '));
    return words.every((w) => text.includes(w));
  };
  const last = ({ item, now }: Shelved) =>
    endOf(now) || lastRead(item.payload) || item.createdAt.slice(0, 10);
  const title = (a: Shelved, b: Shelved) =>
    a.item.payload.title.localeCompare(b.item.payload.title);
  const surname = ({ item }: Shelved) => item.payload.creator.trim().split(/\s+/).at(-1) ?? '';
  // A length in pages says nothing beside one in minutes, so each kind stands together.
  const long = ({ item: { payload: p } }: Shelved) =>
    p.unit === 'percent' || !p.total ? -1 : p.total;
  const orders: Record<SortBy, (a: Shelved, b: Shelved) => number> = {
    Newest: (a, b) => last(b).localeCompare(last(a)),
    Title: title,
    Author: (a, b) =>
      Number(!surname(a)) - Number(!surname(b)) || surname(a).localeCompare(surname(b)),
    Length: (a, b) =>
      (long(a) < 0 || long(b) < 0
        ? long(b) - long(a)
        : a.item.payload.unit.localeCompare(b.item.payload.unit)) || long(b) - long(a),
    Rating: (a, b) => b.now.rating - a.now.rating,
  };
  return all.filter(fits).sort((a, b) => orders[search.sort](a, b) || title(a, b));
}

// ---- Looking back ----

export interface Rated {
  format: Format;
  /** Tenths of a star. */
  average: number;
  count: number;
}
export function ratings(all: readonly Shelved[]): Rated[] {
  const by = new Map<Format, number[]>();
  for (const { item, now } of all)
    if (now.rating && now.status === 'Finished') {
      const format = formatOf(item.payload);
      by.set(format, [...(by.get(format) ?? []), now.rating]);
    }
  return [...by]
    .map(([format, stars]) => ({
      format,
      count: stars.length,
      average: Math.round((stars.reduce((n, v) => n + v, 0) / stars.length) * 10),
    }))
    .sort((a, b) => b.count - a.count || b.average - a.average);
}
export const starWords = (tenths: number) =>
  (tenths / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });
export interface Done {
  end: string;
  book: boolean;
  pages: number;
}
/** Every time this person finished something, also a work they read twice. */
export function donesOf(
  all: readonly Shelved[],
  log: ReadonlyMap<string, Past>,
  uid: string,
): Done[] {
  return all.flatMap(({ item }) => {
    const { unit, total } = item.payload;
    return timesOf(item, pastOf(item, log))
      .filter((t) => !t.by || t.by === uid)
      .map(({ end = '' }) => ({
        end,
        book: formatOf(item.payload) === 'Book',
        pages: unit === 'pages' ? total : 0,
      }));
  });
}
/** One year by month. What has only a year is counted apart. */
export function monthsOf(all: readonly Done[], year: string) {
  const works = Array<number>(12).fill(0);
  const pages = Array<number>(12).fill(0);
  let undated = 0;
  for (const { end, pages: read } of all) {
    if (end.slice(0, 4) !== year) continue;
    const month = Number(end.slice(5, 7)) - 1;
    if (month < 0) undated++;
    else {
      works[month] = (works[month] ?? 0) + 1;
      pages[month] = (pages[month] ?? 0) + read;
    }
  }
  return { works, pages, undated };
}
export const count = plural;

export const webAddress = (value: string) => {
  const text = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const { protocol, href, hostname } = new URL(text);
    return /^https?:$/.test(protocol) && hostname.includes('.') ? href : undefined;
  } catch {
    return undefined;
  }
};
