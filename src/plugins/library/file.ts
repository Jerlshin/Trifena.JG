import { normalizeTags } from '@core/taxonomy/areas';
import { parseCsv } from '@shared/csv';
import { type LocalDateString as Day, isValidLocalDate } from '@shared/dates/localDate';
import {
  authorKey,
  type Ending,
  type Format,
  formatFields,
  formats,
  newWork,
  plainText,
  type Row,
  type Status,
  unitsOf,
  type Work,
} from './engine';

/** One row of a file from Goodreads or StoryGraph, or of an export from here. */
export interface Brought {
  work: Work;
  /** Each time it was read, the latest one last. Empty for a work nobody has finished. */
  times: Ending[];
}

/** A day, only a year, or nothing. A month without a day is kept as its year. */
export function whenRead(text: string, today: Day): string {
  const [, y = '', m, d] = /^\s*(\d{4})(?:[/.-](\d{1,2})(?:[/.-](\d{1,2}))?)?/.exec(text) ?? [];
  if (!y || y > today.slice(0, 4) || y < '1000') return '';
  const day = m && d ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : '';
  if (!day || !isValidLocalDate(day)) return y;
  return day <= today ? day : '';
}
/** "2023/01/02-2023/01/10, 2019/05/01" has two times. */
function timesIn(text: string, today: Day): Ending[] {
  return text
    .split(',')
    .map((part) => {
      const [first = '', second] = part.trim().split(/\s*-\s*(?=\d{4}\/)/);
      const end = whenRead(second ?? first, today);
      const start = second ? whenRead(first, today) : '';
      return { end, ...(start.length === 10 && start <= end ? { start } : {}) };
    })
    .filter((t) => t.end);
}
const shelves: Record<string, Status> = {
  'to read': 'Want',
  want: 'Want',
  'currently reading': 'In Progress',
  'in progress': 'In Progress',
  read: 'Finished',
  finished: 'Finished',
  'did not finish': 'Shelved',
  dnf: 'Shelved',
  abandoned: 'Shelved',
  paused: 'Shelved',
  shelved: 'Shelved',
};
const whole = (text: string) => {
  const n = Math.round(Number(text.replace(/[\s,]/g, '')));
  return Number.isFinite(n) && n > 0 && n < 1_000_000 ? n : 0;
};

/** Works from a file. Undefined when it has no titles, so it is some other file. */
export function parseWorks(text: string, today: Day): Brought[] | undefined {
  const [head = [], ...rows] = parseCsv(text);
  const at = new Map(head.map((name, i) => [plainText(name), i]));
  if (!at.has('title')) return undefined;
  return rows.flatMap((row) => {
    const get = (...names: string[]) => {
      for (const name of names) {
        const value = row[at.get(name) ?? -1]?.trim();
        if (value) return value;
      }
      return '';
    };
    const title = get('title').slice(0, 140);
    if (!title) return [];
    const named = get('format');
    const format: Format = formats.find((f) => f === named) ?? 'Book';
    const counted = get('counted in');
    const unit = unitsOf(format).includes(counted) ? counted : (unitsOf(format)[0] ?? 'pages');
    const total = unit === 'percent' ? 100 : whole(get('number of pages', 'pages', 'length'));
    const last = whenRead(get('date read', 'last date read'), today);
    const shelf = plainText(get('exclusive shelf', 'read status', 'shelf'));
    // A shelf with a name of its own says nothing here, but a day it was read does.
    const status = shelves[shelf] ?? (last ? 'Finished' : 'Want');
    const stars = Number(get('my rating', 'star rating').replace(',', '.'));
    const rating = stars > 0 ? Math.max(1, Math.min(5, Math.round(stars))) : 0;
    const started = whenRead(get('started'), today);
    const times = timesIn(get('dates read'), today).sort((a, b) =>
      (a.end ?? '') < (b.end ?? '') ? -1 : 1,
    );
    if (!times.some((t) => t.end === last) && (last || !times.length))
      times.push({ end: last, ...(started.length === 10 ? { start: started } : {}) });
    const latest = times.at(-1);
    if (latest && rating) latest.rating = rating;
    const done = status === 'Finished';
    const progress = Math.min(whole(get('progress')), total || Number.MAX_SAFE_INTEGER);
    const tags = get('bookshelves', 'tags')
      .split(',')
      .filter((t) => !(plainText(t) in shelves));
    return [
      {
        work: newWork(title, {
          ...formatFields(format),
          creator: get('author', 'authors').slice(0, 100),
          status,
          unit,
          total,
          progress: status === 'In Progress' || status === 'Shelved' ? progress : 0,
          ...(started.length === 10 && status === 'In Progress' ? { startedOn: started } : {}),
          why: get('why').slice(0, 300) || undefined,
          body: get('my review', 'review', 'notes', 'private notes').slice(0, 4000),
          tags: normalizeTags(tags),
        }),
        times: done ? times : [],
      },
    ];
  });
}

/** A title without what a list adds behind it: "Dune (Dune, #1)". */
const bare = (title: string) => plainText(title.replace(/\s*\([^)]*#[^)]*\)\s*$/, ''));
export const keyOf = ({ title, creator }: Pick<Work, 'title' | 'creator'>) =>
  `${bare(title)} ${authorKey(creator)}`;
/** The same work that is here already. One that was typed in without an author counts too. */
export function twinOf(work: Work, rows: readonly Row[]): Row | undefined {
  return rows.find(
    ({ payload: p }) =>
      bare(p.title) === bare(work.title) &&
      (!p.creator || !work.creator || authorKey(p.creator) === authorKey(work.creator)),
  );
}
