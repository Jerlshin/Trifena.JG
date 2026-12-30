import type { Item } from '@core/data/items';
import type { Reference } from '@core/links/types';
import { addDaysLocalDate, type LocalDateString as Day } from '@shared/dates/localDate';
import { shelf } from './canon';

export type Canon = 73 | 66;
export interface Book {
  id: string;
  name: string;
  section: string;
  /** Verses per chapter. */
  chapters: number[];
}
const counts = (row: string) => row.split(' ').map(Number);
export function canonOf(size: Canon): Book[] {
  return shelf
    .filter((b) => size === 73 || !b.deutero)
    .map((b) => ({
      id: b.id,
      name: b.name,
      section: b.section,
      chapters: counts(size === 73 ? (b.catholic ?? b.verses) : b.verses),
    }));
}
const names = new Map(shelf.map((b) => [b.id, b.name]));
export const bookName = (id: string) => names.get(id) ?? id;
export const bookOrder = (id: string) => shelf.findIndex((b) => b.id === id);

/** A verse of 0 means the whole chapter. */
export interface Passage {
  book: string;
  chapter: number;
  verse: number;
  toChapter: number;
  toVerse: number;
}
export interface MemoryState {
  level: number;
  nextReview: Day;
  reviews: number;
}
export interface Verse extends Passage {
  kind: 'verse';
  /** The reference in words, so links and search can use it. */
  title: string;
  translation: string;
  text: string;
  /** A personal reflection in Markdown. */
  body: string;
  codes: string[];
  chain?: string;
  memory?: MemoryState;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  conflictOf?: string;
}
export interface Plan {
  kind: 'plan';
  title: string;
  body: string;
  canon: Canon;
  books: string[];
  days: number;
  start: Day;
  /** Portions finished, in order. A plan waits for its reader, so there is nothing to miss. */
  done: number;
  membersDone?: Record<string, number>;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}
export interface Prayer {
  kind: 'prayer';
  title: string;
  body: string;
  status: 'Active' | 'Answered';
  answeredOn?: Day;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}
export type Entry = Verse | Plan | Prayer;
export const isVerse = (i: Item<Entry>): i is Item<Verse> => i.payload.kind === 'verse';
export const isPlan = (i: Item<Entry>): i is Item<Plan> => i.payload.kind === 'plan';
export const isPrayer = (i: Item<Entry>): i is Item<Prayer> => i.payload.kind === 'prayer';

/** Progressive memory cloze: stage 0 = full text, stage 1 = half masked, stage 2 = first-letter hints. */
export function maskVerseText(text: string, stage: 0 | 1 | 2): string {
  if (stage === 0) return text;
  const words = text.split(/(\s+)/);
  let idx = 0;
  return words
    .map((tok) => {
      if (!tok.trim()) return tok;
      idx += 1;
      if (stage === 1 && idx % 2 === 1) return tok;
      return tok.replace(/[A-Za-zÀ-ÿ]+/g, (w) =>
        w.length <= 1 ? w : `${w[0]}${'_'.repeat(Math.min(w.length - 1, 7))}`,
      );
    })
    .join('');
}

/** Deterministic Leitner/FSRS-style spaced-repetition scheduler (100% client-side). */
export function scheduleMemory(
  today: Day,
  prior: MemoryState | undefined,
  rating: 'again' | 'good' | 'easy',
): MemoryState {
  const prevLevel = prior?.level ?? 0;
  const level =
    rating === 'again'
      ? 0
      : rating === 'easy'
        ? Math.min(8, prevLevel + 2)
        : Math.min(8, prevLevel + 1);
  const gapDays =
    rating === 'again' ? 1 : Math.min(180, rating === 'easy' ? 2 ** level * 2 : 2 ** level);
  return {
    level,
    nextReview: addDaysLocalDate(today, gapDays),
    reviews: (prior?.reviews ?? 0) + 1,
  };
}

export function label(p: Passage) {
  const start = `${bookName(p.book)} ${p.chapter}`;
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
/** Reads references the way people write them: "1 Cor 13:4-7", "Ps 23", "Gen 1:1-2:3". */
export function parsePassage(source: string): Passage | null {
  const text = source
    .trim()
    .replace(/[–—]/g, '-')
    .replace(/\s*([:,-])\s*/g, '$1');
  const match =
    /^([1-3]?\s*[a-z][a-z. ]*?)\.?\s*(\d+)(?:[:,](\d+))?(?:-(\d+)(?:[:,](\d+))?)?$/i.exec(text);
  if (!match) return null;
  const typed = key(match[1] ?? '');
  const starts = shelf.filter((b) => typed.length > 2 && key(b.name).startsWith(typed));
  const book = lookup.get(typed) ?? (starts.length === 1 ? starts[0]?.id : undefined);
  if (!book) return null;
  const chapter = Number(match[2]);
  const verse = Number(match[3] ?? 0);
  const [a, b] = [match[4], match[5]].map((n) => (n ? Number(n) : 0));
  if (!chapter || (match[3] && !verse)) return null;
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
export function unusual(p: Passage, canon: Canon) {
  const book = canonOf(canon).find((b) => b.id === p.book);
  if (!book) return `${bookName(p.book)} is in the 73-book canon.`;
  if (p.toChapter > book.chapters.length)
    return `${book.name} usually has ${book.chapters.length} chapters.`;
  const last = book.chapters[p.toChapter - 1] ?? 0;
  return p.toVerse > last ? `${book.name} ${p.toChapter} usually has ${last} verses.` : '';
}
export function overlaps(a: Passage, b: Passage) {
  const end = (p: Passage) => position(p.toChapter, p.toVerse || 999);
  return (
    a.book === b.book &&
    position(a.chapter, a.verse) <= end(b) &&
    position(b.chapter, b.verse) <= end(a)
  );
}
export function inOrder(a: Passage, b: Passage) {
  return (
    bookOrder(a.book) - bookOrder(b.book) ||
    position(a.chapter, a.verse) - position(b.chapter, b.verse)
  );
}

interface Chapter {
  book: string;
  chapter: number;
  verses: number;
}
/** Spreads whole chapters over the days so that each day is about the same amount of reading. */
export function portions(plan: Pick<Plan, 'books' | 'days' | 'canon'>): Chapter[][] {
  const chapters = canonOf(plan.canon)
    .filter((b) => plan.books.includes(b.id))
    .flatMap((b) => b.chapters.map((verses, i) => ({ book: b.id, chapter: i + 1, verses })));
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
export function portionLabel(chapters: Chapter[]) {
  const runs: { book: string; from: number; to: number }[] = [];
  for (const c of chapters) {
    const last = runs.at(-1);
    if (last?.book === c.book && last.to === c.chapter - 1) last.to = c.chapter;
    else runs.push({ book: c.book, from: c.chapter, to: c.chapter });
  }
  return runs
    .map((r) => `${bookName(r.book)} ${r.from === r.to ? r.from : `${r.from}–${r.to}`}`)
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
