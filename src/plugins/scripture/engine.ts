import type { Item } from '@core/data/item';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { shelf } from './canon';
import type { Canon, Entry, Passage, Plan, Prayer, Verse } from './timing';

export type {
  Canon,
  Entry,
  MemoryState,
  Passage,
  Plan,
  Prayer,
  Recall,
  Thought,
  Verse,
} from './timing';

export interface Book {
  id: string;
  name: string;
  section: string;
  /** Verses per chapter. */
  chapters: number[];
}
const counts = (row: string) => row.split(' ').map(Number);
const made = new Map<Canon, Book[]>();
export function canonOf(size: Canon): Book[] {
  const known = made.get(size);
  if (known) return known;
  const books = shelf
    .filter((b) => size === 73 || !b.deutero)
    .map((b) => ({
      id: b.id,
      name: b.name,
      section: b.section,
      chapters: counts(size === 73 ? (b.catholic ?? b.verses) : b.verses),
    }));
  made.set(size, books);
  return books;
}
const names = new Map(shelf.map((b) => [b.id, b.name]));
export const bookName = (id: string) => names.get(id) ?? id;
export const bookOrder = (id: string) => shelf.findIndex((b) => b.id === id);
/** Obadiah, Philemon, 2 and 3 John, Jude. "Jude 5" is a verse there, not a chapter. */
const short = new Set(shelf.filter((b) => !b.verses.includes(' ')).map((b) => b.id));
export const oneChapter = (book: string) => short.has(book);

export const isVerse = (i: Item<Entry>): i is Item<Verse> => i.payload.kind === 'verse';
export const isPlan = (i: Item<Entry>): i is Item<Plan> =>
  i.payload.kind === 'plan' || i.payload.kind === 'path';
export const isPrayer = (i: Item<Entry>): i is Item<Prayer> => i.payload.kind === 'prayer';

/** Records from before one-chapter books were known hold "Jude 5" as a fifth chapter. */
export function placed<P extends Passage>(p: P): P {
  if (!short.has(p.book) || p.chapter < 2 || p.verse) return p;
  return { ...p, chapter: 1, verse: p.chapter, toChapter: 1, toVerse: p.toChapter };
}
export function label(passage: Passage) {
  const p = placed(passage);
  const name = bookName(p.book);
  if (short.has(p.book)) {
    if (!p.verse) return name;
    if (p.toVerse > p.verse) return `${name} ${p.verse}–${p.toVerse}`;
    return p.verse === 1 ? `${name} 1:1` : `${name} ${p.verse}`;
  }
  const start = `${name} ${p.chapter}`;
  if (!p.verse) return p.toChapter > p.chapter ? `${start}–${p.toChapter}` : start;
  if (p.toChapter > p.chapter) return `${start}:${p.verse}–${p.toChapter}:${p.toVerse}`;
  return p.toVerse > p.verse ? `${start}:${p.verse}–${p.toVerse}` : `${start}:${p.verse}`;
}
const key = (text: string) => text.toLowerCase().replace(/[\s.]/g, '');
const lookup = new Map(
  shelf.flatMap((b) => [
    [key(b.name), b.id] as const,
    ...b.aliases.split(' ').map((a) => [a, b.id] as const),
  ]),
);
/** A real name or a known short form, without guessing from its beginning. */
export const bookNamed = (typed: string) => lookup.get(key(typed));

const shape =
  /^([1-3]?\s*[a-z][a-z. ]*?)\.?\s*(\d+)(?:[:,](\d+)(?:[a-c]\b)?)?(?:-(\d+)(?:[:,](\d+))?(?:[a-c]\b)?)?$/i;
/** Reads references the way people write them: "1 Cor 13:4-7", "Ps 23", "Gen 1:1-2:3". */
export function parsePassage(source: string, strict = false): Passage | null {
  const text = source
    .trim()
    .replace(/[–—]/g, '-')
    .replace(/\s*([:,-])\s*/g, '$1');
  const alone = bookNamed(text);
  if (alone && short.has(alone))
    return { book: alone, chapter: 1, verse: 0, toChapter: 1, toVerse: 0 };
  const match = shape.exec(text);
  if (!match) return null;
  const typed = key(match[1] ?? '');
  const starts = shelf.filter((b) => !strict && typed.length > 2 && key(b.name).startsWith(typed));
  const book = lookup.get(typed) ?? (starts.length === 1 ? starts[0]?.id : undefined);
  if (!book) return null;
  const chapter = Number(match[2]);
  const verse = Number(match[3] ?? 0);
  const [a, b] = [match[4], match[5]].map((n) => (n ? Number(n) : 0));
  if (!chapter || (match[3] && !verse)) return null;
  if (short.has(book) && !match[3] && !b && (chapter > 1 || a)) {
    const last = a || chapter;
    return last < chapter
      ? null
      : { book, chapter: 1, verse: chapter, toChapter: 1, toVerse: last };
  }
  const passage: Passage = !a
    ? { book, chapter, verse, toChapter: chapter, toVerse: verse }
    : b
      ? { book, chapter, verse: verse || 1, toChapter: a, toVerse: b }
      : verse
        ? { book, chapter, verse, toChapter: chapter, toVerse: a }
        : { book, chapter, verse: 0, toChapter: a, toVerse: 0 };
  return position(passage.toChapter, passage.toVerse || 999) >= position(chapter, verse)
    ? passage
    : null;
}
const position = (chapter: number, verse: number) => chapter * 1000 + verse;
/** A gentle note when a number is outside the usual counts. Never a reason to refuse it. */
export function unusual(passage: Passage, canon: Canon) {
  const p = placed(passage);
  const book = canonOf(canon).find((b) => b.id === p.book);
  if (!book) return `${bookName(p.book)} is in the 73-book canon.`;
  if (p.toChapter > book.chapters.length)
    return `${book.name} usually has ${book.chapters.length} ${book.chapters.length === 1 ? 'chapter' : 'chapters'}.`;
  const last = book.chapters[p.toChapter - 1] ?? 0;
  return p.toVerse > last ? `${book.name} ${p.toChapter} usually has ${last} verses.` : '';
}
/** Inside the counts of either canon, for text where a number may mean something else. */
export const exists = (p: Passage) => !unusual(p, 73) || !unusual(p, 66);
export function overlaps(one: Passage, other: Passage) {
  const [a, b] = [placed(one), placed(other)];
  const end = (p: Passage) => position(p.toChapter, p.toVerse || 999);
  return (
    a.book === b.book &&
    position(a.chapter, a.verse) <= end(b) &&
    position(b.chapter, b.verse) <= end(a)
  );
}
/** Runs of words that look like a reference, inside a longer text. */
const inText =
  /(?<![\p{L}\p{N}])((?:[1-3]\s?)?\p{L}+(?:\s+of\s+\p{L}+)?)\.?\s+(\d{1,3}(?:\s?[:,]\s?\d{1,3})?(?:\s?[-–—]\s?\d{1,3}(?::\d{1,3})?)?)(?!\.?[\p{L}\p{N}]|:\d)/gu;
/**
 * The passages a text speaks of. Short forms count only with a verse, because "am 5" and "is 4" are
 * usually ordinary words.
 */
export function passagesIn(text: string): Passage[] {
  const found: Passage[] = [];
  const look = new RegExp(inText);
  for (let hit = look.exec(text); hit; hit = look.exec(text)) {
    const [, name = '', numbers = ''] = hit;
    const book = bookNamed(name);
    const plain =
      book &&
      (key(name) === key(bookName(book)) || /^psalms?$/i.test(name) || numbers.includes(':'));
    const passage = plain && parsePassage(`${name} ${numbers}`, true);
    if (passage && exists(passage)) found.push(passage);
    // "then 1 Cor 13" and "book of Luke 9": the name may begin one word further on.
    else look.lastIndex = hit.index + (/^\S+/.exec(hit[0])?.[0].length ?? 1);
  }
  return found;
}
export const byCanon = (a: Item<Verse>, b: Item<Verse>) => {
  const [x, y] = [placed(a.payload), placed(b.payload)];
  return bookOrder(x.book) - bookOrder(y.book) || x.chapter - y.chapter || x.verse - y.verse || 0;
};

export interface Chapter {
  book: string;
  chapter: number;
  verses: number;
}
type Route = Pick<Plan, 'books' | 'days' | 'canon'> & { kind?: Plan['kind'] };
/** Every chapter of a plan, in the order it is read. */
export function chaptersOf(plan: Route): Chapter[] {
  const books = canonOf(plan.canon);
  const chosen =
    plan.kind === 'path'
      ? plan.books.flatMap((id) => books.find((b) => b.id === id) ?? [])
      : books.filter((b) => plan.books.includes(b.id));
  return chosen.flatMap((b) =>
    b.chapters.map((verses, i) => ({ book: b.id, chapter: i + 1, verses })),
  );
}
/** Spreads whole chapters over the days so that each day is about the same amount of reading. */
export function portions(plan: Route): Chapter[][] {
  const chapters = chaptersOf(plan);
  const days = Math.min(plan.days, chapters.length);
  const result: Chapter[][] = [];
  let at = 0;
  let left = chapters.reduce((sum, c) => sum + c.verses, 0);
  for (let day = 0; day < days; day++) {
    const target = left / (days - day);
    const today: Chapter[] = [];
    let size = 0;
    for (;;) {
      const next = chapters[at];
      const spare = chapters.length - at > days - day - 1;
      if (!next || !spare) break;
      const last = day === days - 1;
      if (!last && today.length && Math.abs(size + next.verses - target) > Math.abs(size - target))
        break;
      today.push(next);
      size += next.verses;
      at++;
    }
    left -= size;
    result.push(today);
  }
  return result;
}
export interface Run {
  book: string;
  from: number;
  to: number;
}
/** Chapters that follow each other in one book, as one piece each. */
export function runsOf(chapters: readonly Pick<Chapter, 'book' | 'chapter'>[]): Run[] {
  const runs: Run[] = [];
  for (const c of chapters) {
    const last = runs.at(-1);
    if (last?.book === c.book && last.to === c.chapter - 1) last.to = c.chapter;
    else runs.push({ book: c.book, from: c.chapter, to: c.chapter });
  }
  return runs;
}
export function portionLabel(chapters: readonly Pick<Chapter, 'book' | 'chapter'>[]) {
  return runsOf(chapters)
    .map((r) => label({ book: r.book, chapter: r.from, verse: 0, toChapter: r.to, toVerse: 0 }))
    .join(', ');
}
export const translations = [
  'RSV-2CE',
  'NABRE',
  'ESV',
  'ESV-CE',
  'NRSV-CE',
  'NIV',
  'NKJV',
  'KJV',
  'Douay-Rheims',
  'CSB',
  'NLT',
];

/** The same person sees the same verse all day, on every device, without storing a choice. */
export function dailyCursor(uid: string, day: Day) {
  let hash = 2166136261;
  for (const char of `${day}${uid}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  // A final mix, so neighbouring dates land far apart.
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13;
  return (hash >>> 0).toString(16).padStart(8, '0');
}
/** With the whole collection here every verse has its turn before the first one comes back. */
export function dailyVerse<T extends { id: string }>(verses: readonly T[], day: Day) {
  const inOrder = [...verses].sort((a, b) => (a.id < b.id ? -1 : 1));
  const days = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return inOrder[days % Math.max(1, inOrder.length)];
}

/** What a page of one passage may open: the address pattern filled in, or nothing if it is unsafe. */
export function appAddress(pattern: string | undefined, passage: Passage): string | undefined {
  const p = placed(passage);
  const filled = pattern
    ?.trim()
    .replaceAll('{book}', encodeURIComponent(bookName(p.book)))
    .replaceAll('{code}', p.book)
    .replaceAll('{chapter}', String(p.chapter))
    .replaceAll('{verse}', String(p.verse || 1));
  return filled && safeAddress(filled) ? filled : undefined;
}
const refused = /^(?:javascript|data|vbscript|file|blob|about|http|view-source|filesystem):/i;
/** A web address or the scheme of an app. Nothing that could run inside this page. */
export function safeAddress(address: string) {
  if (/[\s"'<>`\\]/.test(address) || refused.test(address)) return false;
  return /^https:/i.test(address)
    ? /^https:\/\/[^/]+/i.test(address)
    : /^[a-z][a-z0-9+.-]{2,}:.+/i.test(address);
}
