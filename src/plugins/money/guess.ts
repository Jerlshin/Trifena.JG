import type { LocalDateString as Day } from '@shared/dates/localDate';
import { weekdayOf } from '@shared/repeat';
import { type Entry, expenseCategories, incomeCategories, type Posted } from './engine';

const clocks = new Map<string, Intl.DateTimeFormat>();
/** The day and hour an entry was written down, where the person was then. */
export function momentOf(at: string, tz: string): { day: string; hour: number } | null {
  try {
    const clock =
      clocks.get(tz) ??
      new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23',
      });
    clocks.set(tz, clock);
    const parts = new Map(clock.formatToParts(new Date(at)).map((p) => [p.type, p.value]));
    return {
      day: `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`,
      hour: Number(parts.get('hour')),
    };
  } catch {
    return null;
  }
}
const words = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Words that say what something was, for someone whose ledger knows nothing yet. */
const usualWords: [RegExp, string][] = [
  [
    /\b(?:lunch|dinner|breakfast|brunch|coffee|cafe|café|restaurant|pizza|takeaway|drinks)\b/i,
    'Eating out',
  ],
  [/\b(?:groceries|supermarket|market|bakery|bread)\b/i, 'Groceries'],
  [/\b(?:train|bus|tram|metro|subway|taxi|uber|petrol|fuel|parking)\b/i, 'Transport'],
  [/\b(?:pharmacy|doctor|dentist|medicine)\b/i, 'Health'],
  [/\b(?:rent|electricity|heating|furniture)\b/i, 'Home'],
  [/\b(?:hotel|hostel|flight)\b/i, 'Travel'],
  [/\b(?:cinema|concert|museum|theatre)\b/i, 'Fun'],
];
export function filedAs(title: string, kind: string): string | undefined {
  const names: readonly string[] = kind === 'income' ? incomeCategories : expenseCategories;
  const said = words(title);
  return (
    names.find((n) => said === words(n) || said.startsWith(`${words(n)} `)) ??
    (kind === 'income' ? undefined : usualWords.find(([word]) => word.test(title))?.[1])
  );
}

export interface Guess {
  wallet?: string;
  category?: string;
  /** What it rests on, so the form can stay quiet about a mere habit. */
  by?: 'title' | 'hour' | 'last';
}
/**
 * Which wallet and category an entry most likely has: those of the last one with a similar title,
 * else of the last one written at about this hour on this weekday. Entries are newest first.
 */
export function guess(
  entries: Posted[],
  open: string[],
  { title, kind = 'expense', at, tz }: Pick<Entry, 'at' | 'tz'> & { title: string; kind?: string },
): Guess {
  const usable = entries.filter((e) => e.kind === kind && !e.bill && !e.reverses);
  const from = (e: Posted, by: Guess['by']): Guess => ({
    ...(open.includes(e.wallet) ? { wallet: e.wallet } : last()),
    ...(e.category ? { category: e.category } : {}),
    by,
  });
  const last = () => {
    const wallet = usable.find((e) => open.includes(e.wallet))?.wallet;
    return wallet ? { wallet } : {};
  };
  const asked = words(title);
  if (asked) {
    const exact = usable.find((e) => words(e.title) === asked);
    const near =
      exact ??
      usable.slice(0, 500).find((e) => {
        const known = words(e.title);
        // One whole word in common at the start, such as "coffee" and "coffee with Sam".
        return (
          known && (`${known} `.startsWith(`${asked} `) || `${asked} `.startsWith(`${known} `))
        );
      });
    if (near) return from(near, 'title');
    const category = filedAs(title, kind);
    return { ...last(), ...(category ? { category } : {}), by: category ? 'title' : 'last' };
  }
  const now = momentOf(at, tz);
  if (now) {
    const weekday = weekdayOf(now.day as Day);
    const same = usable.slice(0, 300).find((e) => {
      const then = momentOf(e.at, e.tz);
      return (
        then?.day === e.day && // Written down later says nothing about when it happened.
        weekdayOf(e.day) === weekday &&
        Math.abs(then.hour - now.hour) <= 1
      );
    });
    if (same) return from(same, 'hour');
  }
  return { ...last(), by: 'last' };
}
