import type { Item } from '@core/data/item';
import { linkable, type Reference, references } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import {
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';

export interface Seal {
  unlockDate: LocalDateString;
  unlockAt: number;
  timezone: string;
  opened: boolean;
}

export interface Note {
  title: string;
  body: string;
  /** Levels are divided by a slash. Empty means unsorted. */
  folder: string;
  tags: string[];
  areaId?: string;
  pinned: boolean;
  links: Reference[];
  conflictOf?: string;
  /** Present once a note has been sealed. Its text is kept apart until the day arrives. */
  capsule?: Seal;
  /** One on the day the note was begun. */
  activity: Record<string, number>;
  /** Offered when a new note starts. */
  template?: boolean;
  /** The day a daily note belongs to. */
  day?: LocalDateString;
  /** Other names this note is found by. */
  alias?: string[];
  /** The day a sealed note opens. The manifest works it out. */
  soon?: string;
  /** Who changed a shared note last. True only while `revision` is that of the record. */
  changed?: { by: string; revision: number };
}

export const longest = 40_000;
/** The full year, so a day a year away cannot be mistaken. */
const fullDate = { day: 'numeric', month: 'long', year: 'numeric' } as const;
const titleSize = 140;

export const templates = {
  Blank: '',
  Checklist: '- [ ] ',
  Reflection:
    '## {{date}} — What stayed with me?\n\n> A moment worth remembering\n\n## Tomorrow\n- [ ] ',
  Meeting: '## {{date}} · Decisions\n\n## Next steps\n- [ ] ',
  'Book notes': '## Core thesis\n\n## Favorite quotes\n> \n\n## What changes for me\n- ',
};

export interface Blanks {
  date: string;
  space: string;
  weekday?: string;
  time?: string;
  title?: string;
}
/** Fills in what a template leaves open. A name nobody knows stays as it was written. */
export function expandTemplate(body: string, blanks: Blanks): string {
  return body.replace(/\{\{\s*(date|weekday|time|title|space)\s*\}\}/g, (whole, name) => {
    const value = blanks[name as keyof Blanks];
    return value === undefined ? whole : value;
  });
}
export function blanksFor(
  day: LocalDateString,
  { space, title, timezone, now = new Date() }: BlankOptions,
): Blanks {
  return {
    date: day,
    weekday: format(day, undefined, { weekday: 'long' }),
    time: new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: timezone,
    }).format(now),
    title,
    space,
  };
}
interface BlankOptions {
  space: string;
  title?: string;
  timezone?: string;
  now?: Date;
}

export function note(title: string, body: string, day: string, index: SearchableItem[]): Note {
  return {
    title,
    body,
    folder: '',
    tags: [],
    pinned: false,
    links: references(body, index),
    activity: { [day]: 1 },
  };
}
const marks = /^(?:#{1,6}|>|[-*+](?: \[[ xX]\])?|\d{1,3}[.)])\s+/;
/**
 * A few typed lines as a note. The first line becomes the title. It stays in the text as well when the
 * title cannot hold all of it, so nothing typed is lost.
 */
export function written(text: string): Pick<Note, 'title' | 'body'> {
  const body = text.trim();
  const [first = '', ...rest] = body.split('\n');
  const line = first.trim();
  const plain = linkable(line.replace(marks, ''));
  if (plain === line && line.length <= titleSize)
    return { title: line, body: rest.join('\n').trim() };
  const cut = plain.slice(0, 80);
  const title = plain.length > 80 ? `${cut.replace(/\s+\S*$/, '') || cut}…` : plain;
  return { title: title || 'Note', body };
}
/** A line below what is there already. A list goes on as a list. */
export function added(body: string, line: string) {
  const kept = body.trimEnd();
  if (!kept) return line;
  const last = kept.slice(kept.lastIndexOf('\n') + 1);
  const list = /^(\s*)(?:([-*+]) (\[[ xX]\] )?)/.exec(last);
  if (list && !marks.test(line))
    return `${kept}\n${list[1]}${list[2]} ${list[3] ? '[ ] ' : ''}${line}`;
  return `${kept}\n${list || marks.test(line) ? '' : '\n'}${line}`;
}

export function sealed(n: Pick<Note, 'capsule'>) {
  return !!n.capsule && !n.capsule.opened;
}
/** Said without a promise the app cannot keep. Only a circle has a server between people and the text. */
export function sealedWords(unlock: LocalDateString, circle: boolean) {
  const date = format(unlock, undefined, fullDate);
  return circle ? `Nobody else can open this before ${date}` : `Hidden until ${date}`;
}
export function opensIn(unlock: LocalDateString, today: LocalDateString) {
  const days = diff(today, unlock);
  return days <= 0 ? 'Ready to open' : days === 1 ? 'Opens tomorrow' : `Opens in ${days} days`;
}

// ---- When and where ----

/** The day a note was begun, by the calendar of the person who wrote it. */
export function dayOf(item: Item<Note>, timezone?: string): LocalDateString {
  const [first] = Object.keys(item.payload.activity).sort();
  return first && isValidLocalDate(first)
    ? first
    : getTodayLocalDate(timezone, new Date(item.createdAt));
}
/** "work / clients/" and "work/clients" are one folder. */
export const cleanFolder = (raw: string) =>
  raw
    .split('/')
    .map((level) => level.trim())
    .filter(Boolean)
    .join('/')
    .slice(0, 120);
export const inFolder = (folder: string, path: string) =>
  folder === path || folder.startsWith(`${path}/`);
export interface Folder {
  path: string;
  name: string;
  level: number;
  /** Notes in it, those in its own folders included. */
  count: number;
}
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
/** Every folder that has notes, with the levels above it, as a list that can be drawn in one go. */
export function folders(notes: readonly Item<Note>[]): Folder[] {
  const counts = new Map<string, number>();
  for (const { payload } of notes) {
    const levels = cleanFolder(payload.folder).split('/').filter(Boolean);
    levels.forEach((_, i) => {
      const path = levels.slice(0, i + 1).join('/');
      counts.set(path, (counts.get(path) ?? 0) + 1);
    });
  }
  return [...counts]
    .sort(([a], [b]) => {
      const [one, two] = [a.split('/'), b.split('/')];
      for (let i = 0; i < Math.min(one.length, two.length); i++) {
        const order = collator.compare(one[i] ?? '', two[i] ?? '');
        if (order) return order;
        // Two spellings of one name are two folders. They must not weave into each other.
        if (one[i] !== two[i]) return (one[i] ?? '') < (two[i] ?? '') ? -1 : 1;
      }
      return one.length - two.length;
    })
    .map(([path, count]) => {
      const levels = path.split('/');
      return { path, count, name: levels.at(-1) ?? path, level: levels.length - 1 };
    });
}
/** The notes that move when a folder gets another name, with the folder each one goes to. */
export function moved(notes: readonly Item<Note>[], from: string, to: string) {
  const target = cleanFolder(to);
  return notes.flatMap((item) => {
    const folder = cleanFolder(item.payload.folder);
    return inFolder(folder, from) && target !== from
      ? [{ item, folder: cleanFolder(target + folder.slice(from.length)) }]
      : [];
  });
}

// ---- Finding ----

export type Shelf = 'all' | 'pinned' | 'recent' | 'unsorted' | 'sealed' | 'templates' | 'versions';
export interface Filter {
  shelf?: Shelf;
  folder?: string;
  tag?: string;
  /** Notes begun in this month, "2026-05". */
  month?: string;
  /** Notes that mention the note with this identifier. */
  linked?: string;
}
export const recentDays = 30;
export function fits(
  item: Item<Note>,
  { shelf = 'all', folder, tag, month, linked }: Filter,
  {
    today,
    timezone,
    mentions,
  }: {
    today: LocalDateString;
    timezone?: string;
    /** The identifiers of the notes that mention `linked`. */
    mentions?: ReadonlySet<string>;
  },
) {
  const n = item.payload;
  if (folder && !inFolder(cleanFolder(n.folder), folder)) return false;
  if (tag && !n.tags.includes(tag)) return false;
  if (month && !dayOf(item, timezone).startsWith(month)) return false;
  if (linked && !mentions?.has(item.id)) return false;
  if (shelf === 'pinned') return n.pinned;
  if (shelf === 'unsorted') return !cleanFolder(n.folder);
  if (shelf === 'sealed') return sealed(n);
  if (shelf === 'templates') return !!n.template;
  if (shelf === 'versions') return !!n.conflictOf;
  if (shelf === 'recent')
    return diff(getTodayLocalDate(timezone, new Date(item.updatedAt)), today) < recentDays;
  return true;
}
/** Latest first. A sealed note has not changed for its reader, so its day decides among the sealed. */
export function newestFirst(a: Item<Note>, b: Item<Note>) {
  return b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id);
}

export interface Found {
  item: Item<Note>;
  score: number;
  /** The sentence it was found in, divided at the words that were looked for. */
  snippet?: { before: string; hit: string; after: string };
}
const lowered = new WeakMap<Item<Note>, { names: string; body: string }>();
function wordsOf(item: Item<Note>) {
  let known = lowered.get(item);
  if (!known) {
    const { title, alias = [], tags, folder, body } = item.payload;
    known = {
      names: [title, ...alias, ...tags.map((t) => `#${t}`), folder].join('\n').toLowerCase(),
      body: body.toLowerCase(),
    };
    lowered.set(item, known);
  }
  return known;
}
export const wordsIn = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);
/** The sentence around a hit, at most about 140 characters, without its Markdown marks. */
export function sentence(body: string, at: number, size: number) {
  const ends = /[.!?。।]\s|\n/g;
  let start = 0;
  let end = body.length;
  for (let hit = ends.exec(body); hit; hit = ends.exec(body)) {
    if (hit.index + hit[0].length <= at) start = hit.index + hit[0].length;
    else if (hit.index >= at + size) {
      end = hit.index + (hit[0] === '\n' ? 0 : 1);
      break;
    }
  }
  const clean = (text: string) =>
    text.replace(/\[\[([^\]|]*\|)?|\]\]|\*\*|==|~~|`/g, '').replace(/\s+/g, ' ');
  const from = Math.max(start, at - 60);
  const to = Math.min(end, at + size + 80);
  const before = clean(body.slice(from, at)).trimStart();
  return {
    before: (from > start ? '…' : '') + (from === start ? before.replace(marks, '') : before),
    hit: clean(body.slice(at, at + size)),
    after: clean(body.slice(at + size, to)).trimEnd() + (to < end ? '…' : ''),
  };
}
/** Whether every word is somewhere in this note. The title counts more than the text. */
export function look(item: Item<Note>, query: string): Found | undefined {
  const words = wordsIn(query);
  if (!words.length) return { item, score: 0 };
  const { names, body } = wordsOf(item);
  if (!words.every((w) => names.includes(w) || body.includes(w))) return;
  const whole = words.join(' ');
  const title = item.payload.title.toLowerCase();
  const score =
    title === whole
      ? 5
      : title.startsWith(whole)
        ? 4
        : words.every((w) => title.includes(w))
          ? 3
          : words.every((w) => names.includes(w))
            ? 2
            : body.includes(whole)
              ? 1
              : 0;
  // Lower case can be longer than the original in a few scripts. Then the place would be wrong.
  if (body.length !== item.payload.body.length) return { item, score };
  const phrase = body.indexOf(whole);
  const word = words.find((w) => body.includes(w));
  const at = phrase >= 0 ? phrase : word ? body.indexOf(word) : -1;
  if (at < 0) return { item, score };
  const size = phrase >= 0 ? whole.length : (word?.length ?? 0);
  return { item, score, snippet: sentence(item.payload.body, at, size) };
}
const best = (a: Found, b: Found) => b.score - a.score || newestFirst(a.item, b.item);
export function search(notes: readonly Item<Note>[], query: string) {
  return notes.flatMap((item) => look(item, query) ?? []).sort(best);
}
/**
 * The same, in slices of at most eight milliseconds, so typing never waits for thousands of notes.
 * Returns a way to stop.
 */
export function searchSlowly(
  notes: readonly Item<Note>[],
  query: string,
  done: (found: Found[]) => void,
  { slice = 8, now = () => performance.now(), later = rest }: Pace = {},
) {
  const found: Found[] = [];
  let at = 0;
  let live = true;
  const step = () => {
    if (!live) return;
    const until = now() + slice;
    // Asking for the time costs more than one short note, so it is asked every few notes.
    while (at < notes.length && (at % 8 || now() < until)) {
      const item = notes[at++];
      const hit = item && look(item, query);
      if (hit) found.push(hit);
    }
    if (at < notes.length) later(step);
    else done(found.sort(best));
  };
  step();
  return () => {
    live = false;
  };
}
interface Pace {
  slice?: number;
  now?: () => number;
  later?: (step: () => void) => void;
}
const rest = (step: () => void) => void setTimeout(step, 0);

// ---- Links between notes ----

/** Other names of a note lead to it as well. The list stays the same object while nothing changes. */
export function withAliases(index: SearchableItem[], notes: readonly Item<Note>[]) {
  const named = notes.filter((n) => n.payload.alias?.length);
  if (!named.length) return index;
  const byId = new Map(index.filter((i) => i.pluginId === 'notes').map((i) => [i.id, i]));
  return [
    ...index,
    ...named.flatMap(({ id, payload }) => {
      const entry = byId.get(id);
      return entry ? (payload.alias ?? []).map((title) => ({ ...entry, title })) : [];
    }),
  ];
}
const links = /\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/g;
/**
 * Whether a text names a title that nobody stored an address for. That happens when the title was
 * written before its note existed. With two notes of that name it could mean either, so it counts for
 * neither.
 */
function named(id: string, title: string, notes: readonly Item<Note>[]) {
  const name = linkable(title).toLowerCase();
  if (!name) return () => false;
  const own = ({ payload }: Item<Note>) => linkable(payload.title).toLowerCase() === name;
  if (notes.some((n) => n.id !== id && own(n))) return () => false;
  return ({ payload: n }: Item<Note>) =>
    n.body.includes('[[') &&
    !n.links.some((l) => l.label.toLowerCase() === name) &&
    [...n.body.matchAll(links)].some(([, said = '']) => linkable(said).toLowerCase() === name);
}
/** Every note that mentions this one, latest first. */
export function mentionsOf(id: string, title: string, notes: readonly Item<Note>[]) {
  const inWords = named(id, title, notes);
  return notes
    .filter((n) => n.id !== id && (n.payload.links.some((l) => l.targetId === id) || inWords(n)))
    .sort(newestFirst);
}
/** Notes whose text still says the title this note had before. */
export function saying(notes: readonly Item<Note>[], id: string, oldTitle: string) {
  const was = linkable(oldTitle).toLowerCase();
  if (!was) return [];
  const inWords = named(id, oldTitle, notes);
  return notes.filter(
    (n) =>
      n.id !== id &&
      (n.payload.links.some((l) => l.targetId === id && l.label.toLowerCase() === was) ||
        inWords(n)),
  );
}
export const sideSize = 12;
export interface Side {
  notes: Item<Note>[];
  /** How many more there are than can be drawn. */
  more: number;
}
/** What a note links to and what mentions it, among notes. */
export function neighbours(
  item: Item<Note>,
  notes: readonly Item<Note>[],
  mentions = mentionsOf(item.id, item.payload.title, notes),
) {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const out = [...new Set(item.payload.links.map((l) => l.targetId))].flatMap((id) =>
    id === item.id ? [] : (byId.get(id) ?? []),
  );
  const side = (all: Item<Note>[]): Side => ({
    notes: all.slice(0, sideSize),
    more: Math.max(0, all.length - sideSize),
  });
  return { links: side(out), mentions: side(mentions) };
}

// ---- Overviews ----

export interface TagCount {
  tag: string;
  count: number;
}
/** Tags from A to Z with their counts, like the index of a book. */
export function tagIndex(notes: readonly Item<Note>[]) {
  const counts = new Map<string, number>();
  for (const { payload } of notes)
    for (const tag of new Set(payload.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const letters = new Map<string, TagCount[]>();
  for (const [tag, count] of [...counts].sort(([a], [b]) => collator.compare(a, b))) {
    const [first = '#'] = tag.normalize('NFD');
    const letter = /\p{L}/u.test(first) ? first.toUpperCase() : '#';
    letters.set(letter, [...(letters.get(letter) ?? []), { tag, count }]);
  }
  return [...letters].map(([letter, tags]) => ({ letter, tags }));
}
/** How many notes were begun on each day. */
export function writtenDays(notes: readonly Item<Note>[], timezone?: string) {
  const days = new Map<LocalDateString, number>();
  for (const item of notes) {
    const day = dayOf(item, timezone);
    days.set(day, (days.get(day) ?? 0) + 1);
  }
  return days;
}
export function monthWords(month: string, count: number) {
  const name = format(`${month}-01` as LocalDateString, undefined, {
    month: 'long',
    year: 'numeric',
  });
  return `${count || 'No'} ${count === 1 ? 'note' : 'notes'} in ${name}`;
}
/** A page that was opened and never written on. */
export const unwritten = ({ payload: n }: Item<Note>) =>
  !n.title.trim() &&
  !n.body.trim() &&
  !n.pinned &&
  !n.tags.length &&
  !n.template &&
  !n.capsule &&
  !n.conflictOf;
/** Sealed notes in the order they open. */
export const waiting = (notes: readonly Item<Note>[]) =>
  notes
    .filter((n) => sealed(n.payload))
    .sort((a, b) => (a.payload.capsule?.unlockAt ?? 0) - (b.payload.capsule?.unlockAt ?? 0));

// ---- One note a day ----

export const dayId = (day: LocalDateString) => `day-${day}`;
export const dayTitle = (day: LocalDateString) =>
  format(day, undefined, { weekday: 'long', ...fullDate });

/** Safe as a file name on every system, also for titles in other scripts. */
export const fileName = (title: string) =>
  `${
    title
      .replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 80)
      .trim() || 'note'
  }.md`;
