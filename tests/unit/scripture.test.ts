import type { Item } from '@core/data/item';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { TrifenaPluginManifest } from '@core/plugins/types';
import { shelf } from '@plugins/scripture/canon';
import {
  appAddress,
  canonOf,
  chaptersOf,
  dailyVerse,
  type Entry,
  label,
  type Passage,
  type Plan,
  type Prayer,
  parsePassage,
  passagesIn,
  placed,
  portions,
  type Recall,
  safeAddress,
  type Verse,
} from '@plugins/scripture/engine';
import {
  coverage,
  lastDay,
  type Marks,
  passagesOf,
  placeIn,
  readingAt,
  readingOf,
  readingsIn,
  readOf,
  recentDays,
  spotOf,
} from '@plugins/scripture/readings';
import {
  compareWords,
  fresh,
  letters,
  mask,
  pauseOf,
  recallOf,
  remembered,
  reviewed,
  rungOf,
} from '@plugins/scripture/recall';
import { advent, easter, season } from '@plugins/scripture/season';
import { finished, happened, prayerDay, soon } from '@plugins/scripture/timing';
import { allTopics, inTopic, placesAfter, searchable } from '@plugins/scripture/topics';
import { addDaysLocalDate as add, type LocalDateString as Day } from '@shared/dates/localDate';
import { expect, it } from 'vitest';

const today = '2026-05-20' as Day;
const day = (text: string) => text as Day;
const at = (text: string): Passage => {
  const passage = parsePassage(text);
  if (!passage) throw Error(text);
  return passage;
};
const blank = { tags: [], links: [], activity: {} };
const verse = (ref: string, more: Partial<Verse> = {}): Verse => ({
  ...blank,
  ...at(ref),
  kind: 'verse',
  title: label(at(ref)),
  translation: '',
  text: '',
  body: '',
  codes: [],
  ...more,
});
const plan = (more: Partial<Plan> = {}): Plan => ({
  ...blank,
  kind: 'plan',
  title: 'Luke',
  body: '',
  canon: 73,
  books: ['LUK'],
  days: 12,
  start: day('2026-05-01'),
  done: 0,
  ...more,
});
const prayer = (more: Partial<Prayer> = {}): Prayer => ({
  ...blank,
  kind: 'prayer',
  title: 'For Anna',
  body: '',
  status: 'Active',
  ...more,
});
const row = <T extends Entry>(payload: T, id = 'x', author = 'me') =>
  ({ id, author, payload, createdAt: '2026-05-01T10:00:00.000Z' }) as Item<T>;

// ---- One-chapter books ----

it.each([
  ['Jude 5', 'Jude 5', 1, 5, 5],
  ['Jude 3-5', 'Jude 3–5', 1, 3, 5],
  ['Jude 1:5', 'Jude 5', 1, 5, 5],
  ['Philemon 6', 'Philemon 6', 1, 6, 6],
  ['Obad 12', 'Obadiah 12', 1, 12, 12],
  ['2 John 4', '2 John 4', 1, 4, 4],
  ['3 Jn 2-4', '3 John 2–4', 1, 2, 4],
  ['Jude', 'Jude', 1, 0, 0],
  ['Jude 1', 'Jude', 1, 0, 0],
  ['Jude 1:1', 'Jude 1:1', 1, 1, 1],
])('reads %s in a book of one chapter', (typed, name, chapter, from, to) => {
  const passage = at(typed);
  expect(label(passage)).toBe(name);
  expect(passage).toMatchObject({ chapter, verse: from, toVerse: to });
  // What a label says is read back as the same passage.
  expect(label(at(name))).toBe(name);
});
it('puts a fifth chapter that an older app stored into its place, and leaves the record alone', () => {
  const old: Passage = { book: 'JUD', chapter: 5, verse: 0, toChapter: 5, toVerse: 0 };
  expect(label(old)).toBe('Jude 5');
  expect(placed(old)).toEqual(at('Jude 5'));
  expect(placed(at('John 5'))).toBe;
  const john = at('John 5');
  expect(placed(john)).toBe(john);
});
it('finds passages inside a text, and not in ordinary sentences', () => {
  const found = (text: string) => passagesIn(text).map(label);
  expect(found('Read Rom 8:28 and Psalm 23 today, then 1 Cor 13:4-7.')).toEqual([
    'Romans 8:28',
    'Psalms 23',
    '1 Corinthians 13:4–7',
  ]);
  expect(found('We looked at Mark 4 and the Song of Songs 2:4.')).toEqual([
    'Mark 4',
    'Song of Songs 2:4',
  ]);
  expect(found('It is in the book of Luke 9, near chapter 3 John 2')).toEqual([
    'Luke 9',
    '3 John 2',
  ]);
  for (const text of [
    'I am 5 minutes late',
    'This is 4 times bigger',
    'Meet at 14:30, room 3:16',
    'Dentist 14:30',
    'Psalm 200',
    'John 44:3',
    'version 1.2 is 9:30',
  ])
    expect(found(text), text).toEqual([]);
});

// ---- Plans ----

it('knows the place in a plan of an older app, and what comes next', () => {
  const p = plan({ done: 3 });
  const parts = portions(p);
  const place = placeIn(p, { done: 3 });
  expect(place.read).toBe(parts.slice(0, 3).flat().length);
  expect(place.next).toEqual(parts[3]);
  expect(place.over).toBe(false);
  expect(placeIn(p, { done: 12 })).toMatchObject({ over: true, read: 24, next: [] });
});
it('keeps the chapter when the speed changes, and never repeats what was read', () => {
  // Luke has 24 chapters. After 7 of them the plan is spread over 6 days instead of 12.
  const slower = plan({ days: 6 });
  const parts = portions(slower);
  const ends = parts.map((_, i) => parts.slice(0, i + 1).flat().length);
  const whole = ends.filter((e) => e <= 7).length;
  const place = placeIn(slower, { done: whole, read: 7 });
  expect(place.read).toBe(7);
  expect(place.next[0]?.chapter).toBe(8);
  expect(place.next.at(-1)?.chapter).toBe(ends[whole]);
});
it('believes an older app that moved the plan on by itself', () => {
  const p = plan({ done: 5, read: 4 });
  const parts = portions(p);
  expect(placeIn(p, { done: 5, read: 4 }).read).toBe(parts.slice(0, 5).flat().length);
});
it('reads books in their own order as a kind of its own, so older apps never show a wrong page', () => {
  const books = ['JHN', 'MRK'];
  expect(chaptersOf(plan({ books }))[0]?.book).toBe('MRK');
  expect(chaptersOf(plan({ books, kind: 'path' }))[0]?.book).toBe('JHN');
});
it('names the last day at the pace of the last four weeks', () => {
  const on = (...back: number[]) => back.map((n) => add(today, -n));
  // Every day for a week, today included, and ten portions left: ten more days.
  expect(lastDay(on(0, 1, 2, 3, 4, 5, 6), 10, today)).toBe('2026-05-30');
  // Not read yet today: today still counts, so it ends a day earlier.
  expect(lastDay(on(1, 2, 3, 4, 5, 6), 10, today)).toBe('2026-05-29');
  // Four readings in four weeks, with older ones before: 28 days for four portions.
  expect(lastDay(on(0, 7, 14, 21, 60), 4, today)).toBe(add(today, 28));
  expect(lastDay(on(60), 4, today)).toBeUndefined();
  expect(lastDay([], 4, today)).toBeUndefined();
  expect(lastDay(on(0), 0, today)).toBeUndefined();
});

// ---- The record of what was read ----

it('writes a portion as chapters, one stretch for each book', () => {
  const chapters = chaptersOf(plan({ books: ['MAT', 'LUK'] }));
  const last = chapters.slice(26, 30);
  const reading = readingOf(today, last, 'p');
  expect(reading).toEqual({
    day: today,
    from: 'mat.27',
    to: 'mat.28',
    more: [{ from: 'luk.1', to: 'luk.2' }],
    plan: 'p',
  });
  expect(reading && passagesOf(reading).map(label)).toEqual(['Matthew 27–28', 'Luke 1–2']);
  expect(readingAt(today, at('1 Cor 13:4-7'))).toMatchObject({ from: '1co.13.4', to: '1co.13.7' });
  expect(passagesOf(readingAt(today, at('Jude 5'))).map(label)).toEqual(['Jude 5']);
});
it('counts a chapter once, however it was read, and a few verses not at all', () => {
  const luke = canonOf(73).find((b) => b.id === 'LUK');
  if (!luke) throw Error('Luke');
  const all = coverage(
    [
      readingAt(today, at('Luke 3-5')),
      readingAt(today, at('Luke 5')),
      readingAt(today, at('Luke 9:1-4')),
      readingAt(today, at('Luke 40')),
    ],
    // Two chapters of an older plan, begun with the third chapter: 3 and 4.
    [{ plan: plan({ from: 2 }), read: 4 }],
  );
  expect(readOf(all, luke)).toBe(3);
  expect(readOf(coverage([], [{ plan: plan(), read: 7 }]), luke)).toBe(7);
});
it('counts days with reading, without a streak', () => {
  const days = new Set(['2026-02-20', '2026-02-21', '2026-03-01', '2026-05-20', '2026-05-21']);
  expect(recentDays(days, today)).toBe(3);
});
it('gives each person in a circle a place of their own', () => {
  const item = row(plan({ membersDone: { bea: 2, cleo: 4 }, done: 4 }), 'p');
  const marks = {
    r_me_1: { by: 'me', day: today, from: 'luk.1', to: 'luk.2', plan: 'p', read: 2, at: '1' },
    r_me_2: { by: 'me', day: today, from: 'luk.3', to: 'luk.4', plan: 'p', read: 4, at: '2' },
    r_me_3: { by: 'me', day: today, from: 'luk.3', to: 'luk.4', plan: 'q', read: 9, at: '9' },
    p_p_dan: { by: 'dan', plan: 'p', read: 7, at: '5' },
  } as unknown as Marks;
  for (const m of Object.values(marks)) m.done = 0;
  const read = (uid: string) => placeIn(item.payload, spotOf(item, marks, uid, true)).read;
  expect(read('me')).toBe(4);
  expect(read('dan')).toBe(7);
  expect(read('cleo')).toBe(portions(plan()).slice(0, 4).flat().length);
  expect(read('eve')).toBe(0);
  expect(readingsIn(marks, 'me')).toHaveLength(3);
  // In Mine the plan itself knows.
  expect(spotOf(row(plan({ done: 3 })), marks, 'me', false).done).toBe(3);
});

// ---- Memory ----

const state = (level: number, last: string, reviews = level): Recall => ({
  level,
  last: day(last),
  next: add(day(last), pauseOf(level)),
  reviews,
});
it('grows the pauses 1, 2, 4, 8 … up to 180 days when a verse is known in time', () => {
  let now = fresh(today);
  let on = today;
  const pauses: number[] = [];
  for (let i = 0; i < 11; i++) {
    const next = reviewed(now, true, on);
    if (!next) throw Error('not due');
    pauses.push(pauseOf(next.level));
    now = next;
    on = next.next;
  }
  expect(pauses).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 180, 180, 180]);
  expect(now.reviews).toBe(11);
});
it('counts the longer pause a verse survived when it is remembered late', () => {
  // Due after 4 days, remembered after 20: that proves a pause of 16, so 32 comes next.
  const late = reviewed(state(3, '2026-04-30'), true, today);
  expect(late).toMatchObject({ next: add(today, 32), last: today });
  // On its day, 4 becomes 8.
  expect(reviewed(state(3, '2026-05-16'), true, today)?.next).toBe(add(today, 8));
});
it('comes back tomorrow when it was not remembered, and starts to grow again', () => {
  const missed = reviewed(state(6, '2026-04-01'), false, today);
  expect(missed).toMatchObject({ level: 0, next: add(today, 1) });
  const known = missed && reviewed(missed, true, add(today, 1));
  expect(known?.next).toBe(add(today, 3));
});
it('leaves the schedule alone when someone practises between two days', () => {
  expect(reviewed(state(4, '2026-05-18'), true, today)).toBeNull();
  expect(reviewed(state(4, '2026-05-18'), false, today)).toBeNull();
});
it('takes an old schedule only from its author, and only after a real review', () => {
  const memory = { level: 3, nextReview: '2026-05-25', reviews: 4 };
  const own = row(verse('Rom 8:28', { memory }));
  expect(recallOf(own, 'me', false, {})).toEqual({ level: 4, next: '2026-05-25', reviews: 4 });
  expect(pauseOf(4)).toBe(2 ** 3);
  const untouched = row(verse('Rom 8:28', { memory: { ...memory, reviews: 0 } }));
  expect(recallOf(untouched, 'me', false, {})).toBeUndefined();
  expect(recallOf(row(verse('Rom 8:28')), 'me', false, {})).toBeUndefined();
  expect(
    recallOf(row(verse('Rom 8:28', { memory, learn: false })), 'me', false, {}),
  ).toBeUndefined();
});
it('keeps what an older app reads in step, and takes over a review made there', () => {
  const next = state(4, '2026-05-20', 5);
  const patch = remembered(verse('Rom 8:28'), 'me', next);
  expect(patch.memory).toEqual({ level: 3, nextReview: next.next, reviews: 5 });
  const item = row(verse('Rom 8:28', { ...patch, learn: true }));
  expect(recallOf(item, 'me', false, {})).toEqual(next);
  const later = { level: 4, nextReview: '2026-07-01', reviews: 6 };
  item.payload = { ...item.payload, memory: later };
  expect(recallOf(item, 'me', false, {})).toMatchObject({ next: '2026-07-01', reviews: 6 });
});
it('keeps each person’s practice in a circle in the log', () => {
  const item = row(verse('Rom 8:28', { learn: true, memoryBy: { me: fresh(today) } }), 'v');
  const marks = { m_v_bea: { by: 'bea', ...state(2, '2026-05-19') } } as unknown as Marks;
  expect(recallOf(item, 'me', true, marks)).toBeUndefined();
  expect(recallOf(item, 'bea', true, marks)?.level).toBe(2);
  const off = { m_v_bea: { ...marks.m_v_bea, off: true } } as unknown as Marks;
  expect(recallOf(item, 'bea', true, off)).toBeUndefined();
});
it('sorts verses into the four steps of the ladder', () => {
  expect([0, 1, 3, 4, 5, 6, 9].map((level) => rungOf({ ...fresh(today), level }))).toEqual([
    'New',
    'Days',
    'Days',
    'Weeks',
    'Weeks',
    'Months',
    'Months',
  ]);
});

const shown = (text: string, way: 'letters' | 'words') =>
  mask(text, way)
    .map((p) => (p.shown === undefined ? p.text : `${p.shown}_`))
    .join('');
it('hides words in every script and keeps the text whole', () => {
  expect(shown('Kind words, a quiet voice.', 'letters')).toBe('K_ w_, a q_ v_.');
  expect(shown('one two three four five six', 'words')).toBe('one two _ four five _');
  // "வணக்கம் நண்பரே": a letter with its vowel sign stays one letter.
  expect(shown('வணக்கம் நண்பரே', 'letters')).toBe('வ_ ந_');
  expect(letters('கொடி')[0]).toBe('கொ');
  expect(shown('καλημέρα κόσμε', 'letters')).toBe('κ_ κ_');
  expect(shown('שלום לכם', 'letters')).toBe('ש_ ל_');
  for (const text of ['Kind words, a quiet voice.', 'வணக்கம் நண்பரே', '你好，世界']) {
    const whole = mask(text, 'words')
      .map((p) => p.text)
      .join('');
    expect(whole).toBe(text);
  }
});
it('compares what was typed word by word, without minding case or commas', () => {
  const all = compareWords('Kind words, a quiet voice.', 'kind words a quiet voice');
  expect(all).toMatchObject({ right: 5, of: 5 });
  const some = compareWords('Kind words, a quiet voice.', 'kind a loud voice');
  expect(some).toMatchObject({ right: 3, of: 5 });
  expect(some.pieces.filter((p) => p.missed).map((p) => p.text)).toEqual(['words', 'quiet']);
  expect(compareWords('Kind words', '')).toMatchObject({ right: 0, of: 2 });
});

// ---- When something is wanted ----

it('says when a verse, a plan and a prayer want to be seen', () => {
  const memoryBy = { me: state(3, '2026-05-18'), bea: state(1, '2026-05-18') };
  expect(soon(verse('Rom 8:28'), today)).toBeUndefined();
  expect(soon(verse('Rom 8:28', { learn: true, memoryBy }), today)).toBe('2026-05-19');
  expect(soon(verse('Rom 8:28', { learn: false, memoryBy }), today)).toBeUndefined();
  const memory = { level: 1, nextReview: '2026-06-01', reviews: 2 };
  expect(soon(verse('Rom 8:28', { memory }), today)).toBe('2026-06-01');
  expect(soon(verse('Rom 8:28', { memory: { ...memory, reviews: 0 } }), today)).toBeUndefined();
  // A plan stands before every date, so the few records of a dashboard always hold it.
  expect(String(soon(plan(), today)) < '2000').toBe(true);
  expect(soon(plan({ paused: true }), today)).toBeUndefined();
  expect(soon(plan({ done: 12 }), today)).toBeUndefined();
  expect(soon(prayer(), today)).toBeUndefined();
});
it('follows the rhythm of a prayer, and waits after it was prayed', () => {
  // 20 May 2026 is a Wednesday.
  const every = { n: 1, unit: 'week' as const, days: [4] };
  const friday = prayer({ every, since: day('2026-05-01') });
  expect(prayerDay(friday, today)).toBe('2026-05-22');
  expect(prayerDay(friday, day('2026-05-22'))).toBe('2026-05-22');
  expect(prayerDay({ ...friday, prayed: day('2026-05-22') }, day('2026-05-22'))).toBe('2026-05-29');
  // A Friday that went by is not kept against anybody.
  expect(prayerDay(friday, day('2026-05-23'))).toBe('2026-05-29');
  expect(prayerDay({ ...friday, status: 'Answered' }, today)).toBeUndefined();
  const second = prayer({ every: { ...every, n: 2 }, since: day('2026-05-01') });
  expect(prayerDay(second, today)).toBe('2026-05-29');
});
it('says what was finished, once', () => {
  const done = prayer({ status: 'Answered', answeredOn: today });
  expect(finished(prayer(), done)).toBe(true);
  expect(happened(prayer(), done)).toEqual(['prayer.answered']);
  expect(finished(done, done)).toBe(false);
  expect(happened(undefined, done)).toEqual([]);
  expect(happened(done, prayer())).toEqual([]);
  expect(finished(plan({ done: 11 }), plan({ done: 12 }))).toBe(true);
  expect(happened(plan({ done: 11 }), plan({ done: 12 }))).toEqual([]);
  expect(finished(plan({ done: 12 }), plan({ done: 12 }))).toBe(false);
  expect(finished(plan({ done: 3 }), plan({ done: 4 }))).toBe(false);
  expect(finished(verse('Rom 8'), verse('Rom 8'))).toBe(false);
});

// ---- Topics, the verse of the day, and the Bible app ----

it('orders a topic by hand and moves one verse with one change', () => {
  const list = ['Gen 1:1', 'Ps 23', 'Mt 5:3', 'Rom 8:28'].map((ref, i) =>
    row(verse(ref, { tags: ['hope'], ...(i === 3 ? { tags: [], chain: 'hope' } : {}) }), `v${i}`),
  );
  const ids = (rows: Item<Verse>[]) => inTopic(rows, 'hope').map((v) => v.id);
  expect(allTopics(list)).toEqual(['hope']);
  expect(ids(list)).toEqual(['v0', 'v1', 'v2', 'v3']);
  const apply = (rows: Item<Verse>[], places: Map<string, number>) =>
    rows.map((v) =>
      places.has(v.id)
        ? { ...v, payload: { ...v.payload, places: { hope: places.get(v.id) ?? 0 } } }
        : v,
    );
  const first = placesAfter(inTopic(list, 'hope'), 'hope', 3, 0);
  expect(first.size).toBe(4);
  const once = apply(list, first);
  expect(ids(once)).toEqual(['v3', 'v0', 'v1', 'v2']);
  for (const [from, to, order] of [
    [0, 2, ['v0', 'v1', 'v3', 'v2']],
    [3, 0, ['v2', 'v3', 'v0', 'v1']],
    [0, 3, ['v0', 'v1', 'v2', 'v3']],
  ] as const) {
    const moved = placesAfter(inTopic(once, 'hope'), 'hope', from, to);
    expect(moved.size).toBe(1);
    expect(ids(apply(once, moved))).toEqual(order);
  }
});
it('searches everything written about a verse', () => {
  const v = verse('Rom 8:28', {
    codes: ['CCC 227'],
    why: { 'CCC 227': 'about trust' },
    reflections: [{ id: 'a', day: today, text: 'A slow Morning', by: 'me' }],
  });
  for (const word of ['romans', 'trust', 'ccc 227', 'slow morning'])
    expect(searchable(v)).toContain(word);
});
it('shows every verse once before the first one comes back', () => {
  const all = Array.from({ length: 20 }, (_, i) => ({ id: `v${i}` }));
  const seen = Array.from({ length: 20 }, (_, i) => dailyVerse(all, add(today, i))?.id);
  expect(new Set(seen).size).toBe(20);
  expect(dailyVerse(all, add(today, 20))?.id).toBe(seen[0]);
  expect(dailyVerse([], today)).toBeUndefined();
});
it('opens a Bible app at the passage, and nothing that could run here', () => {
  const pattern = 'https://example.org/{book}/{chapter}.{verse}';
  expect(appAddress(pattern, at('1 Cor 13:4-7'))).toBe('https://example.org/1%20Corinthians/13.4');
  expect(appAddress('mybible://open?ref={code}.{chapter}.{verse}', at('Ps 23'))).toBe(
    'mybible://open?ref=PSA.23.1',
  );
  expect(appAddress('', at('Ps 23'))).toBeUndefined();
  expect(appAddress(undefined, at('Ps 23'))).toBeUndefined();
  for (const bad of [
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'data:text/html,hi',
    'http://example.org',
    'https://',
    'file:///etc/hosts',
    'java\nscript:alert(1)',
    'blob:https://example.org/1',
    'example.org/1',
  ])
    expect(safeAddress(bad), bad).toBe(false);
});

// ---- The church year ----

it('calculates Easter and the seasons around it', () => {
  // Well-known dates of the Western churches.
  expect([1999, 2000, 2008, 2019, 2024, 2025, 2026, 2038].map(easter)).toEqual([
    '1999-04-04',
    '2000-04-23',
    '2008-03-23',
    '2019-04-21',
    '2024-03-31',
    '2025-04-20',
    '2026-04-05',
    '2038-04-25',
  ]);
  expect([2023, 2024, 2025, 2026].map(advent)).toEqual([
    '2023-12-03',
    '2024-12-01',
    '2025-11-30',
    '2026-11-29',
  ]);
  const named = (d: string) => season(day(d));
  expect(named('2026-01-06')).toBe('Christmas');
  expect(named('2026-01-11')).toBe('Christmas');
  expect(named('2026-01-12')).toBe('Ordinary Time');
  expect(named('2026-02-17')).toBe('Ordinary Time');
  expect(named('2026-02-18')).toBe('Lent');
  expect(named('2026-03-28')).toBe('Lent');
  expect(named('2026-03-29')).toBe('Holy Week');
  expect(named('2026-04-02')).toBe('The Three Days');
  expect(named('2026-04-05')).toBe('Easter');
  expect(named('2026-05-24')).toBe('Pentecost');
  expect(named('2026-05-25')).toBe('Ordinary Time');
  expect(named('2026-11-29')).toBe('Advent');
  expect(named('2026-12-25')).toBe('Christmas');
});

// ---- Old records ----

it('reads every record older apps wrote, and saves them back as they were', () => {
  const { payloadSchema } = defaultPluginRegistry.getById('scripture') as TrifenaPluginManifest;
  const old = [
    {
      ...verse('Sir 2:1-6', { chain: 'Peace', codes: ['CCC 227'] }),
      memory: { level: 2, nextReview: '2026-05-01', reviews: 3 },
    },
    { ...plan({ done: 4, membersDone: { me: 4 } }), activity: { '2026-05-02': 1 } },
    prayer({ status: 'Answered', answeredOn: today }),
  ];
  for (const payload of old) expect(payloadSchema?.parse(payload)).toEqual(payload);
  // A path is a kind older apps do not know, so they name it as unreadable instead of misreading it.
  expect(payloadSchema?.safeParse(plan({ kind: 'path' })).success).toBe(true);
});

// ---- Nothing of any Bible is shipped ----

it('carries names and numbers of the books, and not one sentence', () => {
  const files = import.meta.glob<string>('/src/plugins/scripture/*.{ts,tsx}', {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  expect(Object.keys(files).length).toBeGreaterThan(15);
  for (const { name, section, aliases, verses } of shelf) {
    expect(name.split(' ').length, name).toBeLessThanOrEqual(3);
    expect(section).toMatch(/^[A-Z][a-z]+$/);
    expect(aliases).toMatch(/^[a-z0-9 ]+$/);
    expect(verses).toMatch(/^\d+( \d+)*$/);
  }
  const all = Object.values(files).join('\n');
  // No address to fetch from, and nobody else's words beside a reference.
  expect(all).not.toMatch(/\bfetch\(|XMLHttpRequest|import\(['"]http/);
  expect(all).not.toMatch(/\d:\d+[^\n'"`]{0,6}['"`“][^'"`”\n]{60,}/);
});
