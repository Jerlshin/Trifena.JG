import type { Item } from '@core/data/item';
import { logKey, type Mark } from '@core/data/logs';
import {
  addDaysLocalDate as add,
  addMonthsLocalDate as addMonths,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
} from '@shared/dates/localDate';
import {
  type Book,
  type Chapter,
  chaptersOf,
  type Passage,
  type Plan,
  placed,
  portions,
  runsOf,
} from './engine';
import type { Recall } from './timing';

/**
 * One reading: `luk.9` to `luk.10`, always within one book. Chapters of further books of the same
 * portion are in `more`. A part of a chapter is `1co.13.4` to `1co.13.7`.
 */
export interface Reading {
  day: Day;
  from: string;
  to: string;
  more?: { from: string; to: string }[];
  plan?: string;
}
/** Where one person stands in a plan of a circle, and when they said so. */
export interface Spot {
  done: number;
  read: number;
  at: string;
}
/** Everything the log of this module holds. The first letter of its key says which it is. */
export type Note = Partial<Reading> &
  Partial<Spot> &
  Partial<Recall> & {
    /** Taken out of practice. */
    off?: true;
  };
export type Marks = Record<string, Mark<Note>>;

const code = (book: string, chapter: number, verse = 0) =>
  `${book.toLowerCase()}.${chapter}${verse ? `.${verse}` : ''}`;
function decode(text = '') {
  const [book = '', chapter, verse] = text.split('.');
  return { book: book.toUpperCase(), chapter: Number(chapter), verse: Number(verse ?? 0) };
}
export function readingOf(day: Day, chapters: readonly Chapter[], plan?: string): Reading | null {
  const [first, ...more] = runsOf(chapters).map((r) => ({
    from: code(r.book, r.from),
    to: code(r.book, r.to),
  }));
  if (!first) return null;
  return { day, ...first, ...(more.length ? { more } : {}), ...(plan ? { plan } : {}) };
}
export function readingAt(day: Day, passage: Passage): Reading {
  const p = placed(passage);
  return {
    day,
    from: code(p.book, p.chapter, p.verse),
    to: code(p.book, p.toChapter, p.verse ? p.toVerse : 0),
  };
}
/** The passages of a reading, for words. */
export function passagesOf(r: Pick<Reading, 'from' | 'to' | 'more'>): Passage[] {
  return [r, ...(r.more ?? [])].map(({ from, to }) => {
    const [a, b] = [decode(from), decode(to)];
    return {
      book: a.book,
      chapter: a.chapter,
      verse: a.verse,
      toChapter: b.chapter,
      toVerse: b.verse,
    };
  });
}
export interface Kept extends Reading {
  key: string;
  by: string;
}
export function readingsIn(marks: Marks, uid?: string): Kept[] {
  return Object.entries(marks)
    .flatMap(([key, m]) =>
      key.startsWith('r_') && m.day && m.from && m.to && (!uid || m.by === uid)
        ? [{ ...(m as Mark<Reading>), key }]
        : [],
    )
    .sort((a, b) => a.day.localeCompare(b.day) || a.key.localeCompare(b.key));
}

/** What someone has read: whole chapters, by book. */
export type Coverage = Map<string, Set<number>>;
export function coverage(
  readings: readonly Reading[],
  places: readonly { plan: Plan; read: number }[] = [],
): Coverage {
  const all: Coverage = new Map();
  const mark = (book: string, chapter: number) =>
    all.set(book, (all.get(book) ?? new Set()).add(chapter));
  for (const reading of readings)
    for (const p of passagesOf(reading)) {
      // A few verses are a reading, but not a chapter read.
      if (p.verse || !(p.chapter > 0) || p.toChapter - p.chapter > 200) continue;
      for (let c = p.chapter; c <= p.toChapter; c++) mark(p.book, c);
    }
  // Readings from before the log existed are known only as a place in a plan.
  for (const { plan, read } of places)
    for (const c of chaptersOf(plan).slice(plan.from ?? 0, read)) mark(c.book, c.chapter);
  return all;
}
/** Chapters read of one book. Numbers outside the canon do not count. */
export const readOf = (all: Coverage, book: Book) =>
  [...(all.get(book.id) ?? [])].filter((c) => c <= book.chapters.length).length;

/** A plan with one person's place in it. */
export interface Place {
  parts: Chapter[][];
  chapters: Chapter[];
  done: number;
  /** Chapters finished. */
  read: number;
  /** What comes next. Shorter than the portion when a part of it was read before a new pace. */
  next: Chapter[];
  over: boolean;
}
const ends = (parts: readonly Chapter[][]) => {
  let sum = 0;
  return parts.map((p) => {
    sum += p.length;
    return sum;
  });
};
/** Whole portions within so many chapters. */
export const wholePortions = (parts: readonly Chapter[][], read: number) =>
  ends(parts).filter((end) => end <= read).length;
export function placeIn(plan: Plan, at: { done: number; read?: number }): Place {
  const parts = portions(plan);
  const chapters = parts.flat();
  const until = ends(parts);
  const done = Math.min(Math.max(0, at.done), parts.length);
  // An older app moves only `done`. Where the two do not belong together, that one is newer.
  const exact = at.read !== undefined && wholePortions(parts, at.read) === done;
  const read = exact ? Math.min(at.read ?? 0, chapters.length) : (until[done - 1] ?? 0);
  return {
    parts,
    chapters,
    done,
    read,
    next: chapters.slice(read, until[done] ?? read),
    over: read >= chapters.length,
  };
}
/** The latest place someone gave in the log, or what older apps wrote on the plan. */
export function spotOf(
  item: Item<Plan>,
  marks: Marks,
  uid: string,
  circle: boolean,
): { done: number; read?: number } {
  const { payload } = item;
  if (!circle) return { done: payload.done, read: payload.read };
  let latest: Spot | undefined;
  for (const [key, m] of Object.entries(marks)) {
    if (m.by !== uid || m.done === undefined || !m.at) continue;
    if (m.plan !== item.id && !key.startsWith(`p_${logKey(item.id)}_`)) continue;
    if (!latest || m.at > latest.at) latest = { done: m.done, read: m.read ?? 0, at: m.at };
  }
  // Only chapters are sure, because the speed of the plan may have changed since.
  if (latest) return { done: doneAfter(payload, latest.read), read: latest.read };
  const older = payload.membersDone?.[uid];
  if (older !== undefined) return { done: older };
  const from = payload.from ?? 0;
  return { done: doneAfter(payload, from), read: from };
}
/** The chapter a new speed or a new start leaves someone at, in terms of that plan. */
export const doneAfter = (plan: Plan, read: number) => wholePortions(portions(plan), read);

const window = 28;
/**
 * The last day at the pace of the last four weeks, or nothing without a reading in them. Someone who
 * began last week is measured by that week.
 */
export function lastDay(days: readonly string[], left: number, today: Day): Day | undefined {
  const recent = days.filter((d) => d <= today && d > add(today, -window)).sort();
  const [first] = recent;
  if (!first || left <= 0) return undefined;
  // Today still has room for a reading, so it counts only once there was one.
  const read = days.includes(today);
  const end = read ? today : add(today, -1);
  const earlier = days.some((d) => d <= add(today, -window));
  const span = earlier ? window : diff(first as Day, end) + 1;
  return add(end, Math.ceil((left * span) / recent.length));
}
/** The days of a plan's readings, one entry for each portion. */
export const daysOf = (activity: Record<string, number>) =>
  Object.entries(activity).flatMap(([day, n]) =>
    Array.from({ length: Math.min(n, 20) }, () => day),
  );

/** Days with reading in the last three months. A count, never a streak. */
export function recentDays(days: ReadonlySet<string>, today: Day) {
  const start = addMonths(today, -3);
  return [...days].filter((d) => d > start && d <= today).length;
}
