import type { Item } from '@core/data/item';
import { logKey } from '@core/data/logs';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  isValidLocalDate,
} from '@shared/dates/localDate';
import type { Marks } from './readings';
import { learning, type Recall, type Verse } from './timing';

const top = 9;
/** The pause after each step: 1, 2, 4, 8 … and never more than 180 days. */
export const pauseOf = (level: number) => (level < 1 ? 1 : Math.min(180, 2 ** (level - 1)));

export const fresh = (today: Day): Recall => ({ level: 0, next: today, reviews: 0 });
export const isDue = (r: Recall, today: Day) => r.next <= today;

/**
 * What a review changes, or nothing when the verse was not due: extra practice leaves the schedule
 * alone. A verse remembered late counts for the longer pause it survived.
 */
export function reviewed(before: Recall, knew: boolean, today: Day): Recall | null {
  if (!isDue(before, today)) return null;
  const reviews = before.reviews + 1;
  if (!knew) return { level: 0, next: add(today, 1), last: today, reviews };
  const survived = before.last ? diff(before.last, today) : 0;
  const held = survived > 0 ? Math.floor(Math.log2(survived)) + 1 : 0;
  const level = Math.min(top, Math.max(before.level, held) + 1);
  return { level, next: add(today, pauseOf(level)), last: today, reviews };
}

/** Where someone stands with a verse, or nothing when they did not choose to learn it. */
export function recallOf(item: Item<Verse>, uid: string, circle: boolean, marks: Marks) {
  const { payload, author } = item;
  if (circle) {
    const mark = marks[logKey('m', item.id, uid)];
    return mark?.next && !mark.off ? (mark as Recall) : undefined;
  }
  if (!learning(payload)) return undefined;
  const own = payload.memoryBy?.[uid];
  const { memory } = payload;
  if (memory && memory.reviews > (own?.reviews ?? 0) && author === uid)
    // One step was counted from zero then: its pause was twice as long at the same level.
    return {
      level: memory.reviews && memory.level ? memory.level + 1 : 0,
      next: (isValidLocalDate(memory.nextReview) ? memory.nextReview : '1970-01-01') as Day,
      reviews: memory.reviews,
    };
  return own;
}
/** The fields to store, with those an older app reads. */
export function remembered(v: Verse, uid: string, recall: Recall): Partial<Verse> {
  return {
    memoryBy: { ...v.memoryBy, [uid]: recall },
    memory: {
      level: Math.max(0, recall.level - 1),
      nextReview: recall.next,
      reviews: recall.reviews,
    },
  };
}

export const rungs = ['New', 'Days', 'Weeks', 'Months'] as const;
/** The four steps of the ladder a pause belongs to. */
export function rungOf({ level }: Recall): (typeof rungs)[number] {
  const pause = pauseOf(level);
  return level < 1 ? 'New' : pause < 7 ? 'Days' : pause < 30 ? 'Weeks' : 'Months';
}

// ---- Practice ----

const locale = undefined;
type Piece = { text: string; word: boolean };
const letter = /[\p{L}\p{N}]/u;
/** Words and what stands between them, in every script the browser knows. */
export function pieces(text: string): Piece[] {
  if (typeof Intl.Segmenter === 'function')
    return Array.from(
      new Intl.Segmenter(locale, { granularity: 'word' }).segment(text),
      ({ segment, isWordLike }) => ({ text: segment, word: isWordLike ?? letter.test(segment) }),
    );
  return (text.match(/[\p{L}\p{M}\p{N}'’]+|[^\p{L}\p{M}\p{N}'’]+/gu) ?? []).map((part) => ({
    text: part,
    word: letter.test(part),
  }));
}
/** Letters as a reader counts them: a vowel sign belongs to its letter. */
export function letters(word: string): string[] {
  if (typeof Intl.Segmenter === 'function')
    return Array.from(
      new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(word),
      (s) => s.segment,
    );
  return word.match(/\P{M}\p{M}*/gu) ?? [];
}
export interface Masked {
  /** The whole word or what stands between two words. */
  text: string;
  /** What is shown of a hidden word. Undefined when the word is not hidden. */
  shown?: string;
}
/** Hides words. The place each word takes stays, so nothing moves when it is revealed. */
export function mask(text: string, way: 'letters' | 'words'): Masked[] {
  let at = 0;
  return pieces(text).map(({ text: part, word }) => {
    if (!word) return { text: part };
    const own = letters(part);
    const turn = at++;
    if (way === 'letters') return own.length > 1 ? { text: part, shown: own[0] } : { text: part };
    // Every third word, and of those only words that carry something.
    return turn % 3 === 2 && own.length > 1 ? { text: part, shown: '' } : { text: part };
  });
}
const plain = (word: string) => word.normalize('NFC').toLocaleLowerCase();
/** The verse with the words someone wrote marked, in their order. */
export function compareWords(text: string, typed: string) {
  const all = pieces(text);
  const wanted = all.filter((p) => p.word).map((p) => plain(p.text));
  const given = pieces(typed)
    .filter((p) => p.word)
    .map((p) => plain(p.text));
  const best = Array.from({ length: wanted.length + 1 }, () =>
    new Array<number>(given.length + 1).fill(0),
  );
  const at = (i: number, j: number) => best[i]?.[j] ?? 0;
  for (let i = wanted.length - 1; i >= 0; i--)
    for (let j = given.length - 1; j >= 0; j--)
      (best[i] as number[])[j] =
        wanted[i] === given[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  const hit = new Set<number>();
  for (let i = 0, j = 0; i < wanted.length && j < given.length; )
    if (wanted[i] === given[j]) {
      hit.add(i++);
      j++;
    } else if (at(i + 1, j) >= at(i, j + 1)) i++;
    else j++;
  let word = 0;
  return {
    right: hit.size,
    of: wanted.length,
    pieces: all.map((p) => ({ text: p.text, missed: p.word ? !hit.has(word++) : false })),
  };
}
