import { base, change, entryId } from '@core/data/documents';
import type { Item } from '@core/data/items';
import type { Reference } from '@core/links/types';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';

export const moods = ['Rough', 'Low', 'Steady', 'Good', 'Bright'] as const;
export const energies = ['Empty', 'Low', 'Enough', 'Good', 'Full'] as const;
export const groups = ['bright', 'calm', 'tense', 'low'] as const;
export type Group = (typeof groups)[number];
export const groupNames: Record<Group, string> = {
  bright: 'Bright',
  calm: 'Calm',
  tense: 'Tense',
  low: 'Low',
};
export const feelingWords: Record<Group, readonly string[]> = {
  bright: [
    ...['hopeful', 'proud', 'curious', 'inspired', 'playful'],
    ...['joyful', 'excited', 'confident', 'amused', 'brave'],
  ],
  calm: [
    ...['grateful', 'calm', 'loved', 'content', 'peaceful'],
    ...['rested', 'safe', 'patient', 'relieved', 'settled'],
  ],
  tense: [
    ...['stressed', 'anxious', 'restless', 'overwhelmed', 'frustrated'],
    ...['angry', 'rushed', 'worried', 'jealous', 'uneasy'],
  ],
  low: [
    ...['tired', 'lonely', 'sad', 'drained', 'reflective'],
    ...['homesick', 'bored', 'hurt', 'numb', 'discouraged'],
  ],
};
export const times = ['morning', 'evening', 'sunday'] as const;
export type Time = (typeof times)[number];
/** What someone set up for their own journal. It lives with the module's other settings. */
export interface Choices {
  words: Record<Group, readonly string[]>;
  questions: Record<Time, readonly string[]>;
  /** Where to find help on a heavy day, in this person's own words. */
  help: string;
  /** Pages may be found from the command palette. */
  palette: boolean;
}
const wordList = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((w): w is string => typeof w === 'string' && !!w.trim())
    : undefined;
export function choicesOf(settings: Record<string, unknown> | undefined): Choices {
  const part = (name: string) => (settings?.[name] ?? {}) as Record<string, unknown>;
  const own = <K extends string>(
    keys: readonly K[],
    name: string,
    usual: (k: K) => readonly string[],
  ) =>
    Object.fromEntries(keys.map((k) => [k, wordList(part(name)[k]) ?? usual(k)])) as Record<
      K,
      readonly string[]
    >;
  return {
    words: own(groups, 'feelings', (g) => feelingWords[g]),
    questions: own(times, 'questions', () => []),
    help: typeof settings?.help === 'string' ? settings.help : '',
    palette: settings?.palette === true,
  };
}

interface Page {
  title: string;
  body: string;
  /** YYYY-MM, so a month can be read with one query. */
  month: string;
  day: Day;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  conflictOf?: string;
}
/** One look at oneself, with its time. A day can hold several. */
export interface Moment {
  id: string;
  /** Local time, such as "14:05". Empty when nobody knows it. */
  at: string;
  mood?: number;
  energy?: number;
  feelings?: string[];
  text?: string;
}
export interface Reply {
  id: string;
  question: string;
  text: string;
}
export interface DayPage extends Page {
  kind: 'day';
  /** 1 to 5, or 0 before anything is chosen. The rounded average where the day has moments. */
  mood: number;
  energy: number;
  /** The first line written that day. */
  line: string;
  gratitude: string[];
  moments?: Moment[];
  answers?: Reply[];
}
export interface WeekPage extends Page {
  kind: 'week';
  answers: string[];
}
export type Entry = DayPage | WeekPage;
/** What a month remembers of a day. Numbers and at most four feelings, never a text. */
export interface Mark {
  mood?: number;
  energy?: number;
  /** How many moments, where the rest does not tell that there is one. */
  n?: number | null;
  /** The lowest and highest mood, where they differ. */
  lo?: number | null;
  hi?: number | null;
  /** Something is written. False says for certain that nothing is, neither words nor numbers. */
  w?: boolean | null;
  f?: string[] | null;
  /** `copy_` and an identifier: a second version of this page is kept. */
  [copy: `copy_${string}`]: true | null | undefined;
}
export interface Moods extends BaseDocument {
  marks: Record<string, Mark>;
}
export const mostMoments = 24;
export const momentSize = 500;
export const pageSize = 20_000;
export const weekQuestions = [
  'What gave you life this week?',
  'What felt heavy, and what did you learn from it?',
  'What matters most in the week ahead?',
];
/** Revision 0 marks a page nobody has written yet, so the first save creates it safely. */
function blank<T extends Entry>(uid: string, id: string, payload: T): Item<T> {
  return { ...base(id), revision: 0, author: uid, shared: false, cap: 'full_edit', payload };
}
export function blankDay(uid: string, day: Day): Item<DayPage> {
  return blank(uid, day, {
    kind: 'day',
    title: `Journal ${day}`,
    body: '',
    month: day.slice(0, 7),
    day,
    tags: [],
    links: [],
    activity: { [day]: 1 },
    mood: 0,
    energy: 0,
    line: '',
    gratitude: ['', '', ''],
  });
}
export function blankWeek(uid: string, monday: Day): Item<WeekPage> {
  return blank(uid, `w_${monday}`, {
    kind: 'week',
    title: `Week of ${monday}`,
    body: '',
    month: monday.slice(0, 7),
    day: monday,
    tags: [],
    links: [],
    activity: {},
    answers: ['', '', ''],
  });
}

// ---- Moments ----

const said = (m: Omit<Moment, 'id' | 'at'>) =>
  !!(m.mood || m.energy || m.feelings?.length || m.text?.trim());
export const isSaid = said;
/** Without fields that say nothing, so a record stays small. */
const lean = ({ id, at, mood, energy, feelings, text }: Moment): Moment => ({
  id,
  at,
  ...(mood ? { mood } : {}),
  ...(energy ? { energy } : {}),
  ...(feelings?.length ? { feelings } : {}),
  ...(text ? { text } : {}),
});
/** By time. One without a time comes first, because it stands for the day. */
const ordered = (list: Moment[]) => [...list].sort((a, b) => a.at.localeCompare(b.at));
const mean = (values: number[]) =>
  values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0;
/** What a day says as a whole. The range stays beside the average, which would hide it. */
export function summary(moments: readonly Moment[]) {
  const values = (key: 'mood' | 'energy') => moments.flatMap((m) => m[key] || []);
  const mood = values('mood');
  const counts = new Map<string, number>();
  for (const m of moments)
    for (const f of m.feelings ?? []) counts.set(f, (counts.get(f) ?? 0) + 1);
  const text = moments.find((m) => m.text?.trim())?.text ?? '';
  return {
    mood: mean(mood),
    energy: mean(values('energy')),
    lo: mood.length ? Math.min(...mood) : 0,
    hi: mood.length ? Math.max(...mood) : 0,
    feelings: [...counts].sort((a, b) => b[1] - a[1]).map(([word]) => word),
    line: (text.split('\n').find((l) => l.trim()) ?? '').slice(0, 280),
  };
}
/** The moment that stands for a page from before there were moments. */
const whole = 'day';
/** What an older app wrote on a page that has moments. */
const older = 'older';
/**
 * The moments of a day in order. A page of an earlier version is one moment without a time. An
 * earlier app that opens a newer page only changes the fields of the day, and those show here too.
 */
export function momentsOf(p: DayPage): Moment[] {
  const stored = p.moments ?? [];
  if (!stored.length) {
    const day = { mood: p.mood, energy: p.energy, feelings: p.tags, text: p.line };
    return said(day) ? [lean({ id: whole, at: '', ...day })] : [];
  }
  const all = summary(stored);
  const extra = {
    mood: p.mood === all.mood ? 0 : p.mood,
    energy: p.energy === all.energy ? 0 : p.energy,
    feelings: p.tags.filter((t) => !all.feelings.includes(t)),
    text: p.line === all.line ? '' : p.line,
  };
  if (!said(extra)) return ordered(stored);
  const known = stored.find((m) => m.id === older);
  const added = lean({
    ...known,
    ...lean({ ...extra, id: older, at: known?.at ?? '' }),
    feelings: [...new Set([...(known?.feelings ?? []), ...extra.feelings])],
  });
  return ordered([...stored.filter((m) => m.id !== older), added]);
}
/** A page with these moments. The fields every version of the app reads follow from them. */
export function withMoments(p: DayPage, moments: readonly Moment[]): DayPage {
  const kept = ordered(moments.filter(said).map(lean));
  const { mood, energy, line, feelings } = summary(kept);
  // A page from before moments stays as it was written, as long as it can hold everything.
  const plain = !p.moments && kept.every((m) => m.id === whole && !m.at && (m.text ?? '') === line);
  const { moments: _, ...rest } = p;
  return { ...rest, mood, energy, line, tags: feelings, ...(plain ? {} : { moments: kept }) };
}
/** Changes one moment, or adds it when it is new. Undefined when the day is full. */
export function setMoment(p: DayPage, moment: Moment): DayPage | undefined {
  const list = momentsOf(p);
  const known = list.some((m) => m.id === moment.id);
  if (!known && list.length >= mostMoments) return;
  return withMoments(
    p,
    known ? list.map((m) => (m.id === moment.id ? moment : m)) : [...list, moment],
  );
}
export const withoutMoment = (p: DayPage, id: string) =>
  withMoments(
    p,
    momentsOf(p).filter((m) => m.id !== id),
  );
/** How long a moment stays open for one more word before the next look begins a new one. */
const stillNow = 30;
const minutes = (at: string) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));
/** The moment someone is still in. */
export const current = (moments: readonly Moment[], now: string) =>
  moments.findLast((m) => m.at && m.at <= now && minutes(now) - minutes(m.at) < stillNow);
/** "14:05" on the clock of a time zone. */
export function clockIn(timeZone: string | undefined, when = new Date()) {
  const options = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone } as const;
  return new Intl.DateTimeFormat('en-GB', options).format(when);
}
/** A time as this person's language writes it. */
export const clockWords = (at: string) =>
  at
    ? new Intl.DateTimeFormat(undefined, { timeStyle: 'short', timeZone: 'UTC' }).format(
        new Date(`2000-01-01T${at}:00Z`),
      )
    : '';

// ---- What a page says ----

/** All words of a page, in the order they are read. */
export function wordsOf(p: Entry) {
  const parts =
    p.kind === 'week'
      ? p.answers
      : [
          ...momentsOf(p).map((m) => m.text ?? ''),
          ...(p.answers ?? []).flatMap((a) => (a.text.trim() ? [a.question, a.text] : [])),
          ...p.gratitude,
        ];
  return [...parts, p.body].filter((part) => part.trim()).join('\n');
}
export const momentsIn = (m: Mark) => m.n ?? (m.mood || m.energy || m.f?.length ? 1 : 0);
export const isWritten = (p: Entry) => !!wordsOf(p);
export const isBlank = (p: DayPage) => !momentsOf(p).length && !isWritten(p);
/**
 * Whether a day holds words. The first version noted two zeros for a page with words and no mood, and
 * nothing else. Where this version finds neither, it writes `w: false`.
 */
export const hasWords = (m: Partial<Mark> | undefined) =>
  !!(m?.w ?? (m?.mood === 0 && m.energy === 0 && !m.n && !m.f?.length));
/** A day with a mood, with energy or with words. Words alone are enough. */
export const hasPage = (m: Mark | undefined) =>
  !!(m?.mood || m?.energy || m?.n || m?.f?.length) || hasWords(m);
export const copiesOf = (m: Mark | undefined) =>
  Object.entries(m ?? {}).flatMap(([key, on]) =>
    on && key.startsWith('copy_') ? [key.slice(5)] : [],
  );

/**
 * A month of days in one small document: the calendar, the year and every trend read this, never the
 * pages. Only named fields are sent, so what another device noted about the same day stays.
 */
export function moodIndex(path: string, item: Item<{ title: string; body: string }>) {
  const p = item.payload as unknown as Entry;
  if (p.kind !== 'day' || !path.startsWith('users/')) return [];
  if (p.conflictOf) return [copyMark(path, p.day, item.id, !item.deletedAt)];
  const moments = momentsOf(p);
  const { lo, hi, feelings } = summary(moments);
  const mark: Mark = {
    mood: p.mood,
    energy: p.energy,
    n: moments.length > (p.mood || p.energy || feelings.length ? 1 : 0) ? moments.length : null,
    lo: lo < hi ? lo : null,
    hi: lo < hi ? hi : null,
    w: isWritten(p) || (p.mood || p.energy ? null : false),
    f: feelings.length ? feelings.slice(0, 4) : null,
  };
  return [markChange(path, p.day, mark)];
}
/** Remembers that a second version of a day is kept, or that it no longer is. */
export const copyMark = (path: string, day: Day, id: string, here: boolean) =>
  markChange(path, day, { [`copy_${id}`]: here || null } as Mark);
export function markChange(path: string, day: Day, mark: Mark) {
  const month: Moods = { ...base(day.slice(0, 7)), marks: { [day]: mark } };
  const root = path.split('/').slice(0, 2).join('/');
  return { ...change(`${root}/journalRollups`, month), mergeKey: day, patch: true };
}

// ---- Two devices ----

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** One text out of two, where that needs no decision. Undefined where both wrote something else. */
function oneText(mine = '', theirs = '', before?: string) {
  if (mine === theirs || theirs === before) return mine;
  if (mine === before || !mine.trim() || theirs.startsWith(mine)) return theirs;
  return !theirs.trim() || mine.startsWith(theirs) ? mine : undefined;
}
/** A number or a list. Where both changed it, the person at this device decided last. */
function lastSaid<T>(mine: T, theirs: T, before: T | undefined, empty: (v: T) => boolean) {
  if (before !== undefined) return same(mine, before) ? theirs : mine;
  return empty(mine) ? theirs : mine;
}

const filled = (v: unknown) =>
  typeof v === 'string' ? !!v.trim() : Array.isArray(v) ? !!v.length : !!v;
/** Two devices each wrote a page without a time. If they say different things, those are two moments. */
const differ = (a: Moment, b: Moment) =>
  (['mood', 'energy', 'feelings'] as const).some(
    (key) => filled(a[key]) && filled(b[key]) && !same(a[key], b[key]),
  ) || oneText(a.text, b.text) === undefined;

interface Joined {
  page: Entry;
  /** What the page could not take, for a second version. */
  copy?: Entry;
}
function joinDays(mine: DayPage, theirs: DayPage, before?: DayPage): Joined {
  const [a, b, was] = [momentsOf(mine), momentsOf(theirs), before && momentsOf(before)];
  const by = (list: Moment[] | undefined, id: string) => list?.find((m) => m.id === id);
  const left: Moment[] = [];
  const list = b.flatMap((t) => {
    const m = by(a, t.id);
    const old = by(was, t.id);
    // Taken away here, and not touched there meanwhile.
    if (!m) return old && same(old, t) ? [] : [t];
    if (!old && t.id === whole && differ(m, t)) return [t, { ...m, id: entryId() }];
    const text = oneText(m.text, t.text, old?.text);
    if (text === undefined) left.push(t);
    const none = (n?: number) => !n;
    return [
      lean({
        id: t.id,
        at: lastSaid(m.at, t.at, old?.at, (at) => !at),
        mood: lastSaid(m.mood, t.mood, old?.mood, none),
        energy: lastSaid(m.energy, t.energy, old?.energy, none),
        feelings: lastSaid(m.feelings, t.feelings, old?.feelings, (f) => !f?.length),
        text: text ?? m.text,
      }),
    ];
  });
  for (const m of a) {
    if (by(b, m.id)) continue;
    const old = by(was, m.id);
    if (!old || !same(old, m)) list.push(m);
  }
  const over = ordered(list).slice(mostMoments);

  const body = oneText(mine.body, theirs.body, before?.body);
  const replies = [...(theirs.answers ?? [])];
  const lost: Reply[] = [];
  for (const m of mine.answers ?? []) {
    const at = replies.findIndex((r) => r.id === m.id);
    const t = replies[at];
    if (!t) {
      replies.push(m);
      continue;
    }
    const text = oneText(m.text, t.text, before?.answers?.find((r) => r.id === m.id)?.text);
    if (text === undefined) lost.push(t);
    replies[at] = { ...m, text: text ?? m.text };
  }

  const thanks: string[] = [];
  const spare: string[] = [];
  for (let i = 0; i < Math.max(mine.gratitude.length, theirs.gratitude.length); i++) {
    const [m, t] = [mine.gratitude[i] ?? '', theirs.gratitude[i] ?? ''];
    const text = oneText(m, t, before?.gratitude[i]);
    if (text === undefined) spare.push(t);
    thanks.push(text ?? m);
  }
  // There are three lines, and often one is still free.
  while (spare.length) {
    const free = thanks.findIndex((line) => !line.trim());
    if (free < 0) break;
    thanks[free] = spare.shift() ?? '';
  }

  const links = [...theirs.links];
  for (const l of mine.links)
    if (!links.some((x) => x.targetId === l.targetId && x.label === l.label)) links.push(l);
  const { moments: _a, answers: _b, ...rest } = theirs;
  const joined: DayPage = {
    ...rest,
    ...(mine.moments || theirs.moments || list.length > 1 ? { moments: [] } : {}),
    ...(replies.length ? { answers: replies } : {}),
    body: body ?? mine.body,
    gratitude: thanks,
    links,
  };
  const page = withMoments(joined, ordered(list).slice(0, mostMoments));
  const extra = [...left, ...over];
  if (body !== undefined && !extra.length && !lost.length && !spare.length) return { page };
  const empty: DayPage = {
    ...rest,
    mood: 0,
    energy: 0,
    line: '',
    tags: [],
    links: theirs.links,
    moments: [],
    body: '',
    gratitude: spare,
  };
  return {
    page,
    copy: withMoments(
      {
        ...empty,
        body: body === undefined ? theirs.body : '',
        ...(lost.length ? { answers: lost } : {}),
      },
      extra,
    ),
  };
}
function joinWeeks(mine: WeekPage, theirs: WeekPage, before?: WeekPage): Joined {
  const size = Math.max(mine.answers.length, theirs.answers.length);
  const lost: string[] = Array.from({ length: size }, () => '');
  const answers = lost.map((_, i) => {
    const text = oneText(mine.answers[i], theirs.answers[i], before?.answers[i]);
    if (text === undefined) lost[i] = theirs.answers[i] ?? '';
    return text ?? mine.answers[i] ?? '';
  });
  const body = oneText(mine.body, theirs.body, before?.body);
  const page = { ...theirs, answers, body: body ?? mine.body };
  if (body !== undefined && !lost.some(Boolean)) return { page };
  return { page, copy: { ...theirs, answers: lost, body: body === undefined ? theirs.body : '' } };
}
/**
 * Two versions of a page that did not know of each other. Everything that does not clash becomes one
 * page. This person goes on writing in their own words, and the other ones are kept in a copy.
 */
export function joinPages(mine: Entry, theirs: Entry, before?: Entry): Joined | undefined {
  if (mine.conflictOf || theirs.conflictOf) return;
  if (mine.kind === 'day' && theirs.kind === 'day')
    return joinDays(mine, theirs, before?.kind === 'day' ? before : undefined);
  if (mine.kind === 'week' && theirs.kind === 'week')
    return joinWeeks(mine, theirs, before?.kind === 'week' ? before : undefined);
}

// ---- Questions of one's own ----

/** Morning until noon, evening from five, and those for Sunday all day on Sunday. */
export function askedAt(day: Day, at: string): Time | undefined {
  if (new Date(`${day}T12:00:00Z`).getUTCDay() === 0) return 'sunday';
  if (at < '12:00') return 'morning';
  return at >= '17:00' ? 'evening' : undefined;
}
/** The questions for now, the next one in turn first. A Sunday without its own has the usual ones. */
export function questionsNow(choices: Choices, day: Day, at: string): readonly string[] {
  const time = askedAt(day, at);
  if (!time) return [];
  const usual = at < '12:00' ? 'morning' : at >= '17:00' ? 'evening' : undefined;
  const own = choices.questions[time];
  const list = own.length || !usual ? own : choices.questions[usual];
  const turn = list.length
    ? Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % list.length
    : 0;
  return [...list.slice(turn), ...list.slice(0, turn)];
}

// ---- Search ----

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
export interface Hit {
  item: Item<Entry>;
  /** A little of the text around the first word found. */
  snippet: string;
}
/** Pages that hold every word, newest first. */
export function find(items: readonly Item<Entry>[], query: string): Hit[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return items
    .flatMap((item) => {
      const { payload } = item;
      const text = [wordsOf(payload), ...payload.tags].join('\n');
      const plain = fold(text);
      if (!terms.every((t) => plain.includes(t))) return [];
      // Folding may shorten a text, so the place is looked up in the text as it was written.
      const line = text.split('\n').find((l) => fold(l).includes(terms[0] ?? '')) ?? '';
      const at = Math.max(0, fold(line).indexOf(terms[0] ?? '') - 40);
      return [{ item, snippet: `${at ? '…' : ''}${line.slice(at, at + 160)}` }];
    })
    .sort((a, b) => b.item.payload.day.localeCompare(a.item.payload.day));
}
export interface Thanks {
  day: Day;
  lines: string[];
}
export const thankful = (items: readonly Item<Entry>[]): Thanks[] =>
  items
    .flatMap(({ payload: p }) => {
      const lines = p.kind === 'day' && !p.conflictOf ? p.gratitude.filter((g) => g.trim()) : [];
      return lines.length ? [{ day: p.day, lines }] : [];
    })
    .sort((a, b) => b.day.localeCompare(a.day));

// ---- Looking back ----

export type Marks = Record<string, Mark>;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
export const writtenDays = (marks: Marks, from: string, to: string) =>
  Object.entries(marks).filter(([day, m]) => day >= from && day <= to && hasPage(m)).length;
/** "You wrote on 14 days in May." A count, and nothing about how good it is. */
export const wroteWords = (n: number, when: string) =>
  n ? `You wrote on ${days(n)} in ${when}.` : `No pages in ${when}.`;

const middle = 3;
/** Which quarter of the plane a day lies in. On a line between two it belongs to the middle. */
export function quarter({ mood = 0, energy = 0 }: Mark): Group | undefined {
  if (!mood || !energy || mood === middle || energy === middle) return;
  if (mood > middle) return energy > middle ? 'bright' : 'calm';
  return energy > middle ? 'tense' : 'low';
}
/** The most frequent pair of mood and energy, and how many days lie in each corner. */
export function plane(marks: Marks) {
  const rated = Object.entries(marks).filter(([, m]) => m.mood && m.energy);
  const pairs = new Map<string, number>();
  const corners: Record<Group, Day[]> = { bright: [], calm: [], tense: [], low: [] };
  for (const [day, m] of rated) {
    const pair = `${m.mood} ${m.energy}`;
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
    const place = quarter(m);
    if (place) corners[place].push(day as Day);
  }
  const [most] = [...pairs].sort((a, b) => b[1] - a[1]);
  const [mood = 0, energy = 0] = most?.[0].split(' ').map(Number) ?? [];
  const usual = `${lower(moods[mood - 1])} mood and ${lower(energies[energy - 1])} energy`;
  const counts = groups.flatMap((g) =>
    corners[g].length ? [`${corners[g].length} ${groupNames[g].toLowerCase()}`] : [],
  );
  const finding = most
    ? `Most often: ${usual}, on ${days(most[1])}.${counts.length ? ` In the corners: ${counts.join(', ')}.` : ''}`
    : '';
  return { rated: rated.length, corners, finding };
}
const lower = (text = '') => text.toLowerCase();
export interface WeekOf {
  start: Day;
  days: number;
  average: number | null;
  low: number;
  high: number;
}
/** Average mood of each week with its lowest and highest moment, so a restless week looks wide. */
export function weeksOf(
  marks: Marks,
  startOf: (day: Day) => Day,
  next: (week: Day) => Day,
): WeekOf[] {
  const rated = Object.entries(marks)
    .filter(([, m]) => m.mood)
    .sort(([a], [b]) => a.localeCompare(b)) as [Day, Mark][];
  const found = new Map<Day, Mark[]>();
  for (const [day, m] of rated) found.set(startOf(day), [...(found.get(startOf(day)) ?? []), m]);
  const [first, last] = [rated[0]?.[0], rated.at(-1)?.[0]];
  const out: WeekOf[] = [];
  if (!first || !last) return out;
  for (let start = startOf(first); start <= last; start = next(start)) {
    const all = found.get(start) ?? [];
    const values = all.map((m) => m.mood ?? 0);
    out.push({
      start,
      days: all.length,
      average: all.length
        ? Math.round((values.reduce((a, b) => a + b, 0) / all.length) * 10) / 10
        : null,
      low: Math.min(...all.map((m) => m.lo ?? m.mood ?? 0)),
      high: Math.max(...all.map((m) => m.hi ?? m.mood ?? 0)),
    });
  }
  return out;
}
/** Feelings by the number of days they were chosen on, most used first. */
export function feelingDays(marks: Marks) {
  const found = new Map<string, Day[]>();
  for (const [day, m] of Object.entries(marks).sort(([a], [b]) => b.localeCompare(a)))
    for (const word of m.f ?? []) found.set(word, [...(found.get(word) ?? []), day as Day]);
  return [...found]
    .map(([word, on]) => ({ word, days: on }))
    .sort((a, b) => b.days.length - a.days.length || a.word.localeCompare(b.word));
}
/** What stands in the place of a pattern while there are too few days for one. */
export function patience(have: number, needed: number) {
  const missing = needed - have;
  if (missing <= 0) return;
  if (missing === 1) return 'One more day and this page fills.';
  if (missing < 7) return `${missing} more days and this page fills.`;
  const weeks = Math.ceil(missing / 7);
  return `${weeks === 1 ? 'One more week' : weeks === 2 ? 'Two more weeks' : `${weeks} more weeks`} and this page fills.`;
}

const deck = [
  'What small thing today made you feel cared for?',
  'What did you notice about me this week that I may have missed?',
  'What are you looking forward to, however small?',
  'What is one ordinary moment of ours you want to remember?',
  'When did you feel most like yourself lately?',
  'What has been taking up more space in your head than it deserves?',
  'What would make this weekend feel restful?',
  'Which song, film or book has stayed with you lately, and why?',
  'What is something you would like us to learn together?',
  'What did someone do for you this month that you have not thanked them for yet?',
  'If tomorrow had one free hour in it, how would you spend it?',
  'What are you proud of that you have not said out loud?',
  'What place would you take us back to?',
  'What is a small habit of mine that makes your day better?',
  'What would you like more of in the next month?',
  'What would you like less of in the next month?',
  'What were you worried about a year ago that turned out fine?',
  'What made you laugh recently?',
  'Which meal of ours deserves to become a tradition?',
  'What is something you have changed your mind about?',
  'When do you find it easiest to talk to me?',
  'What is one thing I could take off your plate this week?',
  'What did you need today that you did not ask for?',
  'What are you grateful for that money cannot buy?',
  'Which part of the day do you guard most carefully?',
  'What childhood memory came back to you lately?',
  'What does a good ending to the day look like for you?',
  'What is a risk you are glad you took?',
  'What advice would you give yourself from last winter?',
  'What is something beautiful you saw this week?',
  'Where do you feel most at peace?',
  'What is a question you wish people asked you more often?',
  'What are we doing well at the moment?',
  'What tradition would you like us to begin?',
  'What do you admire in someone you met recently?',
  'What helps you most when you are overwhelmed?',
  'What was the best conversation you had this month?',
  'What would you do differently if nobody were watching?',
  'What is one hope you have for us this year?',
  'What have you forgiven, or would you like to?',
  'Which of your plans excites you most right now?',
  'What did you enjoy as a child that you could enjoy again?',
  'What does being supported look like for you this week?',
  'What made today different from yesterday?',
  'What is something you would like to finish, and what is in the way?',
  'Which person do you want to call, and what would you say?',
  'What have you learned about yourself this season?',
  'What do you want to be remembered for by the people closest to you?',
  'What is the kindest thing you did this week?',
  'What would you put in a time capsule from this month?',
];
/** The same question for everyone in a circle on a given day, without storing or fetching one. */
export function questionFor(circle: string, day: Day) {
  let hash = 0;
  for (const char of circle) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const number = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  // Steps through the whole deck before repeating. 21 shares no factor with the deck's length of 50.
  return deck[(hash + number * 21) % deck.length] ?? '';
}
export interface Prompt extends BaseDocument {
  author: string;
  question: string;
}
export interface Answer extends BaseDocument {
  prompt: string;
  author: string;
  question: string;
  body: string;
}
/** Says that someone has answered, and nothing about what they wrote. */
export interface Receipt extends BaseDocument {
  prompt: string;
  author: string;
  question: string;
}
export const answerId = (prompt: string, uid: string) => `${prompt}_${uid}`;
export function answering(
  root: string,
  uid: string,
  prompt: string,
  question: string,
  text: string,
) {
  const id = answerId(prompt, uid);
  const answer: Answer = { ...base(id), prompt, author: uid, question, body: text };
  const receipt: Receipt = { ...base(id), prompt, author: uid, question };
  return [change(`${root}/answers`, answer), change(`${root}/receipts`, receipt)];
}
