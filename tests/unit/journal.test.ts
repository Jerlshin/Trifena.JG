import { MemoryDocuments } from '@adapters/memory/documents';
import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import { subscribeCoreEvents } from '@core/automations/engine';
import {
  commitImportPersonalBackup,
  computeSha256Hex,
  dryRunImportPersonalBackup,
  exportPersonalBackupJson,
} from '@core/backup/backupService';
import { base, type Change, change, type Documents } from '@core/data/documents';
import { draftKey, flushDraft, keepDraft, recover } from '@core/data/drafts';
import type { Item } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/journal/capture';
import {
  askedAt,
  blankDay,
  blankWeek,
  choicesOf,
  clockIn,
  copiesOf,
  current,
  type DayPage,
  type Entry,
  feelingDays,
  feelingWords,
  find,
  groups,
  hasPage,
  joinPages,
  type Mark,
  type Marks,
  type Moment,
  type Moods,
  momentsOf,
  moodIndex,
  mostMoments,
  patience,
  plane,
  questionsNow,
  setMoment,
  summary,
  thankful,
  weeksOf,
  withMoments,
  withoutMoment,
  wordsOf,
  writtenDays,
  wroteWords,
} from '@plugins/journal/engine';
import { digest, facts, kpis, readMetric, series, timeline } from '@plugins/journal/insights';
import { changeDay } from '@plugins/journal/page';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
  getWeekStartLocalDate as weekStart,
} from '@shared/dates/localDate';
import { beforeEach, describe, expect, it } from 'vitest';

const day: Day = '2026-05-03';
const path = 'users/me/modules/journal/items';
const month = 'users/me/journalRollups/2026-05';
const page = (more: Partial<DayPage> = {}): DayPage => ({
  ...blankDay('me', day).payload,
  ...more,
});
const saved = (more: Partial<DayPage> = {}, revision = 1): Item<DayPage> => {
  const p = page(more);
  return { ...blankDay('me', p.day), revision, payload: p };
};
const moment = (id: string, at: string, more: Partial<Moment> = {}): Moment => ({
  id,
  at,
  ...more,
});
/** Exactly what the app wrote before moments: no new field anywhere. */
const old = page({
  mood: 4,
  energy: 2,
  line: 'Rain on the roof',
  tags: ['calm', 'my own word'],
  gratitude: ['tea', '', ''],
  body: 'Long text',
});
beforeEach(() => localStorage.clear());

describe('moments of a day', () => {
  it('show an old page as one moment without a time, and do not rewrite it', () => {
    expect(momentsOf(old)).toEqual([
      {
        id: 'day',
        at: '',
        mood: 4,
        energy: 2,
        feelings: ['calm', 'my own word'],
        text: 'Rain on the roof',
      },
    ]);
    expect(withMoments(old, momentsOf(old))).toEqual(old);
    const [first] = momentsOf(old);
    const edited = setMoment(old, { ...(first as Moment), mood: 5 });
    expect(edited).toEqual({ ...old, mood: 5 });
    expect(edited).not.toHaveProperty('moments');
  });
  it('keep the first when a second is added, and the day holds the rounded average', () => {
    const next = setMoment(old, moment('b', '21:00', { mood: 1, energy: 3, text: 'Tired now' }));
    expect(next?.moments?.map((m) => m.id)).toEqual(['day', 'b']);
    // By hand: (4 + 1) / 2 = 2.5, rounded up to 3. (2 + 3) / 2 = 2.5, also 3.
    expect([next?.mood, next?.energy, next?.line]).toEqual([3, 3, 'Rain on the roof']);
    expect(next?.body).toBe('Long text');
    expect(summary(momentsOf(next as DayPage))).toMatchObject({ lo: 1, hi: 4 });
    // Taken away again, the page says what it said before.
    const back = withoutMoment(next as DayPage, 'b');
    expect([back.mood, back.energy, back.line, back.tags]).toEqual([4, 2, old.line, old.tags]);
  });
  it('come by time, and one without a mood changes no average', () => {
    const p = withMoments(page(), [
      moment('b', '20:15', { text: 'Late' }),
      moment('a', '07:30', { mood: 2, text: 'Early\nand cold' }),
    ]);
    expect(momentsOf(p).map((m) => m.id)).toEqual(['a', 'b']);
    expect([p.mood, p.energy, p.line]).toEqual([2, 0, 'Early']);
  });
  it('drop what says nothing, and stop at twenty-four', () => {
    expect(withMoments(page(), [moment('a', '10:00', { text: '  ' })]).moments ?? []).toEqual([]);
    let full: DayPage | undefined = page();
    for (let i = 0; i < mostMoments; i++)
      full = full && setMoment(full, moment(`m${i}`, `${10 + (i % 10)}:00`, { mood: 3 }));
    expect(full?.moments).toHaveLength(24);
    expect(setMoment(full as DayPage, moment('one-more', '23:00', { mood: 3 }))).toBeUndefined();
    expect(setMoment(full as DayPage, moment('m3', '13:00', { mood: 5 }))?.moments).toHaveLength(
      24,
    );
  });
  it('show what an older app wrote on a newer page', () => {
    const newer = withMoments(page(), [moment('a', '08:00', { mood: 5, text: 'Sun' })]);
    // That app changes the fields of the day and leaves a list it does not know alone.
    const touched = { ...newer, mood: 2, line: 'Clouds came' };
    expect(momentsOf(touched)).toEqual([
      { id: 'older', at: '', mood: 2, text: 'Clouds came' },
      { id: 'a', at: '08:00', mood: 5, text: 'Sun' },
    ]);
    const kept = withMoments(touched, momentsOf(touched));
    expect([kept.mood, kept.moments?.length]).toEqual([4, 2]);
    expect(momentsOf(kept)).toHaveLength(2);
  });
  it('keep a long text whole, although the day only shows its first line', () => {
    const text = `${'x'.repeat(300)}\nand more`;
    const [first] = momentsOf(old);
    const p = setMoment(old, { ...(first as Moment), text });
    expect(p?.line).toHaveLength(280);
    expect(momentsOf(p as DayPage)[0]?.text).toBe(text);
  });
  it('stay open for half an hour', () => {
    const list = [moment('day', ''), moment('a', '08:00'), moment('b', '14:00')];
    expect(current(list, '14:29')?.id).toBe('b');
    expect(current(list, '14:30')).toBeUndefined();
    expect(current(list, '08:10')?.id).toBe('a');
    expect(current([moment('day', '')], '00:05')).toBeUndefined();
  });
  it('take the clock of the person, not of the server', () => {
    const noon = new Date('2026-05-03T22:05:00Z');
    expect(clockIn('Europe/Berlin', noon)).toBe('00:05');
    expect(clockIn('Asia/Kolkata', noon)).toBe('03:35');
  });
});

describe('the month of numbers', () => {
  const markOf = (p: DayPage) => {
    const [first] = moodIndex(path, { ...saved(), payload: p } as never);
    return ((first as Change).data as Moods).marks[day] as Mark;
  };
  it('counts a day with words alone, and holds no words', async () => {
    const store = new MemoryDocuments();
    const p = page({ body: 'A secret text' });
    await store.write(moodIndex(path, { ...saved(), payload: p } as never));
    const doc = await store.read<Moods>(month);
    expect(doc?.marks[day]).toEqual({ mood: 0, energy: 0, w: true });
    expect(hasPage(doc?.marks[day])).toBe(true);
    expect(writtenDays(doc?.marks ?? {}, '2026-05-01', '2026-05-31')).toBe(1);
  });
  it('keeps the range beside the average, and at most four feelings', () => {
    const p = withMoments(page({ gratitude: ['a secret reason', '', ''] }), [
      moment('a', '08:00', { mood: 1, feelings: ['tired', 'calm'], text: 'a secret line' }),
      moment('b', '12:00', { mood: 5, feelings: ['calm', 'proud', 'safe'] }),
      moment('c', '20:00', { mood: 3, feelings: ['brave', 'calm'] }),
    ]);
    const mark = markOf(p);
    expect(mark).toEqual({
      mood: 3,
      energy: 0,
      n: 3,
      lo: 1,
      hi: 5,
      w: true,
      f: ['calm', 'tired', 'proud', 'safe'],
    });
    expect(JSON.stringify(mark)).not.toContain('secret');
  });
  it('lets go of what is no longer true, and leaves the note about a second version', async () => {
    const store = new MemoryDocuments();
    const two = withMoments(page(), [
      moment('a', '08:00', { mood: 1 }),
      moment('b', '09:00', { mood: 5, text: 'words' }),
    ]);
    await store.write(moodIndex(path, { ...saved(), payload: two } as never));
    await store.write(
      moodIndex(path, { ...saved(), id: 'copy1', payload: page({ conflictOf: day }) } as never),
    );
    const one = withoutMoment(two, 'b');
    await store.write(moodIndex(path, { ...saved(), payload: one } as never));
    const mark = (await store.read<Moods>(month))?.marks[day];
    expect(mark).toEqual({ mood: 1, energy: 0, copy_copy1: true });
    expect(copiesOf(mark)).toEqual(['copy1']);
  });
});

it('counts a page with words of the first version, whose mark held two zeros', async () => {
  expect(hasPage({ mood: 0, energy: 0 })).toBe(true);
  // A page emptied again by this version is not one.
  const store = new MemoryDocuments();
  await store.write(moodIndex(path, saved() as never));
  const mark = (await store.read<Moods>(month))?.marks[day];
  expect(mark).toEqual({ mood: 0, energy: 0, w: false });
  expect(hasPage(mark)).toBe(false);
  // Only a note about a second version: nothing is said about the page itself.
  expect(hasPage({ copy_x: true })).toBe(false);
});
describe('two devices', () => {
  const both = (a: Partial<DayPage>, b: Partial<DayPage>, before?: Partial<DayPage>) =>
    joinPages(page(a), page(b), before && page(before)) as { page: DayPage; copy?: DayPage };
  it('two moments, each added without a connection, both survive', async () => {
    createDefaultPluginRegistry();
    const store = new MemoryDocuments();
    const key = draftKey('me', path, day);
    const phone = setMoment(page(), moment('p', '08:00', { mood: 2, text: 'From the phone' }));
    const laptop = setMoment(page(), moment('l', '21:00', { mood: 5, text: 'From the laptop' }));
    for (const payload of [phone, laptop]) {
      keepDraft(key, { ...blankDay('me', day), payload: payload as DayPage });
      await flushDraft<DayPage>(store, key, 'me');
    }
    expect(await store.page(path)).toHaveLength(1);
    const kept = await store.read<Item<DayPage>>(`${path}/${day}`);
    expect(kept?.payload.moments?.map((m) => m.text)).toEqual([
      'From the phone',
      'From the laptop',
    ]);
    // By hand: (2 + 5) / 2 = 3.5, rounded to 4.
    expect(kept?.payload.mood).toBe(4);
    expect((await store.read<Moods>(month))?.marks[day]).toMatchObject({
      mood: 4,
      n: 2,
      lo: 2,
      hi: 5,
    });
  });
  it('a moment from the phone does not disturb an edit in the middle of the text', () => {
    const { page: one, copy } = both(
      { body: 'One 2 three' },
      { body: 'One two three', moments: [moment('p', '08:00', { mood: 4 })], mood: 4 },
      { body: 'One two three' },
    );
    expect(copy).toBeUndefined();
    expect([one.body, one.moments?.length]).toEqual(['One 2 three', 1]);
  });
  it('two different texts are both kept, and the moments still come together', () => {
    const { page: one, copy } = both(
      { body: 'Mine', moments: [moment('a', '08:00', { mood: 4 })], mood: 4 },
      { body: 'Theirs', moments: [moment('b', '09:00', { mood: 2 })], mood: 2 },
    );
    expect(one.body).toBe('Mine');
    expect(one.moments?.map((m) => m.id)).toEqual(['a', 'b']);
    expect([copy?.body, copy?.mood, copy?.moments]).toEqual(['Theirs', 0, []]);
  });
  it('gratitude fills free lines, and only what has no place goes into a copy', () => {
    const free = both({ gratitude: ['sun', '', ''] }, { gratitude: ['tea', '', ''] });
    expect([free.page.gratitude, free.copy]).toEqual([['sun', 'tea', ''], undefined]);
    const full = both({ gratitude: ['a', 'b', 'c'] }, { gratitude: ['d', 'b', 'c'] });
    expect(full.page.gratitude).toEqual(['a', 'b', 'c']);
    expect(full.copy?.gratitude).toEqual(['d']);
  });
  it('a moment taken away stays away, unless the other device changed it', () => {
    const [a, b] = [moment('a', '08:00', { mood: 4 }), moment('b', '09:00', { mood: 2 })];
    const before = { moments: [a, b], mood: 3 };
    const mine = { moments: [a], mood: 4 };
    expect(both(mine, before, before).page.moments).toEqual([a]);
    const changed = { ...b, text: 'Not so fast' };
    const theirs = { moments: [a, changed], mood: 3, line: 'Not so fast' };
    expect(both(mine, theirs, before).page.moments).toEqual([a, changed]);
  });
  it('two pages of an older app that disagree become two moments, and no mood is lost', () => {
    const { page: one, copy } = both({ mood: 1, line: 'Bad news' }, { mood: 4, line: 'Sun' });
    expect(one.moments?.map((m) => [m.mood, m.text])).toEqual([
      [4, 'Sun'],
      [1, 'Bad news'],
    ]);
    expect(copy).toBeUndefined();
    // One that only says more is the same page.
    expect(both({ mood: 4 }, { mood: 4, energy: 3 }).page).toMatchObject({ mood: 4, energy: 3 });
  });
  it('a page of an older app and a newer one become one', () => {
    const { page: one } = both(
      { moments: [moment('a', '20:00', { mood: 2, text: 'Evening' })], mood: 2, line: 'Evening' },
      { mood: 4, line: 'Morning' },
    );
    expect(one.moments?.map((m) => m.text)).toEqual(['Morning', 'Evening']);
  });
  it('answers of a week join too, and a copy is never joined again', () => {
    const week = (...answers: string[]) => ({ ...blankWeek('me', day).payload, answers });
    expect(joinPages(week('a', '', ''), week('', 'b', ''))).toEqual({ page: week('a', 'b', '') });
    expect(joinPages(week('a', '', ''), week('x', '', ''))?.copy).toEqual(week('x', '', ''));
    expect(joinPages(page({ conflictOf: day }), page())).toBeUndefined();
    expect(joinPages(week(), page())).toBeUndefined();
  });
});

describe('a line in the palette', () => {
  const personal = { spaceType: 'personal' as const, settings: {} };
  const read = (raw: string, settings = {}) => match(raw, { ...personal, settings })?.parsedPayload;
  it.each([
    ['mood 4 energy 3 long walk', { mood: 4, energy: 3, line: 'long walk' }],
    ['mood 4, energy 3', { mood: 4, energy: 3, line: '' }],
    ['mood 4/5', { mood: 4, energy: 0, line: '' }],
    ['Mood: 2/5 energy: 1/5 — rain', { mood: 2, energy: 1, line: 'rain' }],
    ['mood 4 great call', { mood: 4, energy: 0, line: 'great call' }],
    ['mood 4. Great call', { mood: 4, energy: 0, line: 'Great call' }],
    ['mood good', { mood: 4, energy: 0, line: '' }],
    ['mood low, slept badly', { mood: 2, energy: 0, line: 'slept badly' }],
    ['energy 2', { mood: 0, energy: 2, line: '' }],
    ['grateful for the long evening', { thanks: 'the long evening' }],
  ])('reads "%s"', (raw, expected) => expect(read(raw)).toEqual(expected));
  it.each([
    'mood board ideas',
    'mood',
    'mood 45',
    'mood 4.5',
    'mood 6',
    'mood 4/7',
    'mood low lights for the party',
    'mood good candles',
    'energy bill 40',
    'energy 3 bars to the shop',
    'moody 4',
    'buy a mood lamp',
    'in a good mood 4 now',
    'grateful',
    'ungrateful for that',
  ])('leaves "%s" to others', (raw) => expect(match(raw, personal)).toBeNull());
  it('never answers in a circle, nor for a part that is off', () => {
    expect(match('mood 4', { spaceType: 'circle', settings: {} })).toBeNull();
    expect(read('grateful for tea', { features: { gratitude: false } })).toBeUndefined();
    expect(read('energy 2', { features: { energy: false } })).toBeUndefined();
    expect(read('mood 4 energy 3', { features: { energy: false } })).toEqual({
      mood: 4,
      energy: 0,
      line: 'energy 3',
    });
  });

  const context = (repo: Documents, settings = {}) =>
    ({
      repo,
      spaceType: 'personal',
      spaceId: 'me',
      viewerUid: 'me',
      timezone: 'Europe/Berlin',
      effectiveScope: 'full_edit',
      settings,
      index: [],
    }) as unknown as SpaceContext;
  const today = getTodayLocalDate('Europe/Berlin');
  const device = (store: MemoryDocuments) =>
    new LocalDocuments('me', Promise.resolve(store), { status() {}, refused() {} });
  const wait = () => new Promise((done) => setTimeout(done, 40));

  it('adds a moment and leaves the line of the day alone', async () => {
    const store = new MemoryDocuments();
    const item = { ...blankDay('me', today), revision: 1 };
    await store.write([
      change(path, {
        ...item,
        payload: { ...item.payload, mood: 2, line: 'Written this morning' },
      }),
    ]);
    const result = await commit(context(device(store)), read('mood 4 great call') ?? {});
    await wait();
    const kept = await store.read<Item<DayPage>>(`${path}/${today}`);
    expect(kept?.payload.line).toBe('Written this morning');
    expect(momentsOf(kept?.payload as DayPage).map((m) => m.text)).toEqual([
      'Written this morning',
      'great call',
    ]);
    expect(result).toMatchObject({
      ok: true,
      label: expect.stringMatching(/^Mood good · today at/),
    });
    expect(await store.page(path)).toHaveLength(1);
    if (result.ok) result.undo?.();
    await wait();
    const back = await store.read<Item<DayPage>>(`${path}/${today}`);
    expect(momentsOf(back?.payload as DayPage).map((m) => m.text)).toEqual([
      'Written this morning',
    ]);
  });
  it('waits on the device without a connection', async () => {
    const online = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    const store = new MemoryDocuments();
    expect((await commit(context(device(store)), { mood: 3, energy: 0, line: 'Train' })).ok).toBe(
      true,
    );
    const waiting = recover<DayPage>(draftKey('me', path, today));
    expect(waiting?.payload.line).toBe('Train');
    expect(await store.read(`${path}/${today}`)).toBeNull();
    Object.defineProperty(navigator, 'onLine', online ?? { value: true, configurable: true });
  });
  it('without moments keeps one mood a day and both lines', async () => {
    const store = new MemoryDocuments();
    const here = context(device(store), { features: { moments: false } });
    await commit(here, { mood: 2, energy: 0, line: 'First' });
    await wait();
    await commit(here, { mood: 4, energy: 0, line: 'Second' });
    await wait();
    const kept = await store.read<Item<DayPage>>(`${path}/${today}`);
    expect(kept?.payload).toMatchObject({ mood: 4, line: 'First' });
    expect(wordsOf(kept?.payload as DayPage)).toBe('First\nSecond');
  });
  it('without moments, a line that is full goes on further down the page', async () => {
    const store = new MemoryDocuments();
    const here = context(device(store), { features: { moments: false } });
    const long = 'a'.repeat(490);
    await commit(here, { mood: 2, energy: 0, line: long });
    await wait();
    const second = await commit(here, { mood: 4, energy: 0, line: 'Kept as well' });
    await wait();
    const at = `${path}/${today}`;
    const now = (await store.read<Item<DayPage>>(at))?.payload;
    expect(now).toMatchObject({ mood: 4, body: 'Kept as well' });
    expect(now && momentsOf(now)[0]?.text).toBe(long);
    if (second.ok) second.undo?.();
    await wait();
    expect((await store.read<Item<DayPage>>(at))?.payload).toMatchObject({ mood: 2, body: '' });
  });
  it('fills a free line of gratitude and says when there is none', async () => {
    const store = new MemoryDocuments();
    const here = context(device(store));
    for (const text of ['one', 'two', 'three']) {
      expect((await commit(here, { thanks: text })).ok).toBe(true);
      await wait();
    }
    const kept = await store.read<Item<DayPage>>(`${path}/${today}`);
    expect(kept?.payload.gratitude).toEqual(['one', 'two', 'three']);
    expect(await commit(here, { thanks: 'four' })).toMatchObject({ ok: false });
  });
  it('tells others two numbers and not a word', async () => {
    const heard: unknown[] = [];
    const stop = subscribeCoreEvents((e) => heard.push(e));
    await commit(context(device(new MemoryDocuments())), { mood: 1, energy: 1, line: 'A secret' });
    stop();
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({
      event: 'journal.checkin_saved',
      data: { mood: 1, energy: 1 },
    });
    expect(JSON.stringify(heard)).not.toContain('secret');
  });
  it('refuses another space', async () => {
    const circle = { ...context(new MemoryDocuments()), spaceType: 'circle', spaceId: 'home' };
    expect((await commit(circle as SpaceContext, { mood: 4 })).ok).toBe(false);
  });
});

describe('what other rooms may know', () => {
  let store = new MemoryDocuments();
  const range = { startDate: '2026-05-01', endDate: '2026-05-31' };
  const context = (more = {}) =>
    ({
      repo: store,
      spaceType: 'personal',
      spaceId: 'me',
      viewerUid: 'me',
      timezone: 'UTC',
      ...more,
    }) as unknown as SpaceContext;
  const write = async (id: Day, more: Partial<DayPage>) => {
    const p = { ...blankDay('me', id).payload, ...more };
    const item = { ...saved(), id, payload: p };
    await store.write([change(path, item), ...moodIndex(path, item as never)]);
  };
  beforeEach(async () => {
    store = new MemoryDocuments();
    await write('2026-05-03', { mood: 1, energy: 2, line: 'secret line' });
    await write('2026-05-04', { body: 'secret text' });
    await write('2026-05-05', {
      ...withMoments(blankDay('me', '2026-05-05').payload, [
        moment('a', '08:00', { mood: 2 }),
        moment('b', '09:00', { mood: 4 }),
        moment('c', '10:00', { mood: 5 }),
      ]),
    });
  });
  it('counts days, moments and averages the way one does by hand', async () => {
    const rows = await series(context(), range);
    const numbers = (await kpis?.(context(), range, rows)) ?? [];
    // Mood: day one 1, day three (2 + 4 + 5) / 3 = 3.67, stored as 4. (1 + 4) / 2 = 2.5.
    // Moments: 1 + 0 + 3. The second day has a text and no moment.
    expect(numbers.map((k) => [k.id, k.value])).toEqual([
      ['journal.mood', 2.5],
      ['journal.energy', 2],
      ['journal.moments', 4],
    ]);
    expect((await readMetric?.(context(), 'days', range))?.value).toBe(3);
  });
  it('says a range and no average, because an average hides a restless week', async () => {
    const rows = await series(context(), range);
    expect(await digest?.(context(), range, rows)).toEqual({
      headline: '3 days in your journal',
      highlights: ['Mood from rough to bright'],
    });
  });
  it('tells the River that a page exists, opens that day, and quotes nothing', async () => {
    const events = (await timeline?.(context(), range)) ?? [];
    expect(events.map((e) => [e.date, e.routePath, e.title, e.subtitle])).toEqual([
      ['2026-05-03', '/p/journal/item/2026-05-03', 'A page in your journal', undefined],
      ['2026-05-04', '/p/journal/item/2026-05-04', 'A page in your journal', undefined],
      ['2026-05-05', '/p/journal/item/2026-05-05', 'A page in your journal', '3 moments'],
    ]);
    expect(JSON.stringify(events)).not.toMatch(/secret|rough|mood/i);
  });
  it('answers for a day with one word, and never in a circle or for someone else', async () => {
    const about = { day: '2026-05-03' as Day };
    expect(await facts?.(context(), { about })).toMatchObject([
      { label: 'Mood', formatted: 'Rough' },
    ]);
    for (const other of [
      context({ spaceType: 'circle', spaceId: 'home' }),
      context({ spaceId: 'someone', viewerUid: 'me' }),
    ]) {
      expect(await facts?.(other, { about })).toEqual([]);
      expect(await series(other, range)).toEqual([]);
      expect(await timeline?.(other, range)).toEqual([]);
      expect((await readMetric?.(other, 'days', range))?.value).toBe(0);
      expect((await digest?.(other, range, []))?.headline).toBe('');
    }
  });
  it('knows which pages link to a record only from pages already here', async () => {
    const link = { targetId: 'n1', targetPlugin: 'notes', label: 'Garden' };
    await write('2026-05-06', { body: 'See [[Garden]]', links: [link] });
    const repo = new LocalDocuments('me', Promise.resolve(store), { status() {}, refused() {} });
    const about = { uri: 'trifena://users/me/notes/items/n1' };
    expect(await facts?.(context({ repo }), { about })).toEqual([]);
    await repo.all(path);
    expect(await facts?.(context({ repo }), { about })).toMatchObject([
      { formatted: 'Links here', day: '2026-05-06' },
    ]);
  });
  it('is never part of a circle or of what others may be shown', () => {
    const manifest = createDefaultPluginRegistry().getById('journal');
    expect(manifest?.sharingTier).toBe('personal_only');
    expect(manifest?.fullQuery?.('2026-05-03')?.size).toBe(0);
  });
});

describe('looking back', () => {
  const marks: Marks = {
    '2026-05-04': { mood: 4, energy: 3 },
    '2026-05-05': { mood: 4, energy: 3, f: ['calm'] },
    '2026-05-06': { mood: 2, energy: 5, lo: 1, hi: 5, f: ['tense', 'calm'] },
    '2026-05-12': { mood: 5, energy: 1, f: ['calm'] },
    '2026-05-20': { mood: 0, energy: 0, w: true },
  };
  it('names the most frequent pair, and counts the corners', () => {
    const { rated, corners, finding } = plane(marks);
    expect(rated).toBe(4);
    expect(corners).toEqual({
      bright: [],
      calm: ['2026-05-12'],
      tense: ['2026-05-06'],
      low: [],
    });
    expect(finding).toBe(
      'Most often: good mood and enough energy, on 2 days. In the corners: 1 calm, 1 tense.',
    );
    expect(plane({}).finding).toBe('');
  });
  it('shows a restless week as wide, and a week without a mood as a gap', () => {
    const monday = (d: Day) => weekStart(d, 'monday');
    const next = (d: Day) => add(d, 7);
    const weeks = weeksOf({ ...marks, '2026-05-26': { mood: 3 } }, monday, next);
    // By hand: (4 + 4 + 2) / 3 = 3.33.
    expect(weeks[0]).toEqual({ start: '2026-05-04', days: 3, average: 3.3, low: 1, high: 5 });
    expect(weeks.map((w) => w.average)).toEqual([3.3, 5, null, 3]);
    expect(weeksOf(marks, (d) => weekStart(d, 'sunday'), next)[0]?.start).toBe('2026-05-03');
    expect(weeksOf({}, monday, next)).toEqual([]);
  });
  it('lists feelings by the days they were chosen on', () => {
    expect(feelingDays(marks).map((f) => [f.word, f.days.length])).toEqual([
      ['calm', 3],
      ['tense', 1],
    ]);
  });
  it('says how long until there is something to see, and counts days in plain words', () => {
    expect(patience(21, 21)).toBeUndefined();
    expect(patience(20, 21)).toBe('One more day and this page fills.');
    expect(patience(7, 21)).toBe('Two more weeks and this page fills.');
    expect(patience(3, 7)).toBe('4 more days and this page fills.');
    expect(wroteWords(14, 'May')).toBe('You wrote on 14 days in May.');
    expect(wroteWords(1, 'May')).toBe('You wrote on 1 day in May.');
    expect(writtenDays(marks, '2026-05-01', '2026-05-31')).toBe(5);
  });
  const items = [
    saved({ line: 'Café by the river', gratitude: ['tea', '', ''] }),
    { ...saved({ day: '2026-05-09', body: 'The Cafe was closed.\nWe walked.' }), id: '2026-05-09' },
    { ...saved({ day: '2026-05-10', body: 'நாட்கள் நினைவுகள்' }), id: '2026-05-10' },
  ] as unknown as Item<Entry>[];
  it('finds every word in any order, newest first, with or without accents', () => {
    expect(find(items, 'cafe').map((h) => h.item.id)).toEqual(['2026-05-09', day]);
    expect(find(items, 'walked cafe').map((h) => h.item.id)).toEqual(['2026-05-09']);
    expect(find(items, 'நினைவு')).toHaveLength(1);
    expect(find(items, 'ocean')).toEqual([]);
    expect(find(items, '  ')).toEqual([]);
    expect(thankful(items)).toEqual([{ day, lines: ['tea'] }]);
  });
});

describe('what someone sets up', () => {
  it('has forty words in four groups, each once', () => {
    const words = groups.flatMap((g) => feelingWords[g]);
    expect(groups.map((g) => feelingWords[g].length)).toEqual([10, 10, 10, 10]);
    expect(new Set(words).size).toBe(40);
    // The words of earlier versions are all still there.
    for (const w of [
      'grateful',
      'calm',
      'hopeful',
      'loved',
      'proud',
      'curious',
      'tired',
      'stressed',
    ])
      expect(words).toContain(w);
  });
  it('takes own words and questions, and survives settings of any shape', () => {
    expect(choicesOf(undefined)).toMatchObject({ help: '', palette: false });
    const own = choicesOf({
      feelings: { bright: ['sunny', 3, ''] },
      questions: { evening: ['What stays?'] },
      help: 'Call Anna',
      palette: true,
    });
    expect(own.words.bright).toEqual(['sunny']);
    expect(own.words.calm).toBe(feelingWords.calm);
    expect(own).toMatchObject({ help: 'Call Anna', palette: true });
    expect(choicesOf({ feelings: 'x', questions: null, help: 4, palette: 'yes' })).toMatchObject({
      help: '',
      palette: false,
    });
  });
  it('asks for the hour and the day, and takes turns', () => {
    const own = choicesOf({ questions: { morning: ['A'], evening: ['B', 'C'], sunday: ['S'] } });
    // 4 May 2026 is a Monday, 3 May a Sunday.
    expect(questionsNow(own, '2026-05-04', '08:00')).toEqual(['A']);
    expect(questionsNow(own, '2026-05-04', '14:00')).toEqual([]);
    expect(questionsNow(own, '2026-05-03', '14:00')).toEqual(['S']);
    const [first] = questionsNow(own, '2026-05-04', '20:00');
    const [second] = questionsNow(own, '2026-05-05', '20:00');
    expect(new Set([first, second])).toEqual(new Set(['B', 'C']));
    const plain = choicesOf({ questions: { evening: ['B'] } });
    expect(questionsNow(plain, '2026-05-03', '20:00')).toEqual(['B']);
    expect(askedAt('2026-05-04', '12:00')).toBeUndefined();
  });
});

/** The order in which a backup is written before its checksum is made. The first format had its own. */
const sorted = (value: unknown, first = false): unknown =>
  Array.isArray(value)
    ? value.map((v) => sorted(v, first))
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (first ? a.localeCompare(b) : a < b ? -1 : 1))
            .map(([k, v]) => [k, sorted(v, first)]),
        )
      : value;
describe('records of earlier versions', () => {
  it.each([1, 2, 3, 4, 5])(
    'come back from a backup of version %i as they were',
    async (version) => {
      const registry = createDefaultPluginRegistry();
      const store = new InMemoryDataStore({ persistToBrowserStorage: false });
      const uid = 'someone';
      await loadOrBootstrapWorkspace(store, {
        uid,
        email: null,
        displayName: 'A',
        photoUrl: null,
        provider: 'local-sandbox',
      });
      const at = `users/${uid}/modules/journal/items`;
      const first = { ...blankDay(uid, day), revision: 1, payload: old };
      const words = {
        ...blankDay(uid, '2026-05-04'),
        revision: 1,
        payload: { ...blankDay(uid, '2026-05-04').payload, body: 'வணக்கம், nur Worte' },
      };
      const { at: rollups, numbers } = {
        at: `users/${uid}/journalRollups`,
        numbers: { [day]: { mood: 4, energy: 2 }, '2026-05-04': { mood: 0, energy: 0 } },
      };
      await store.documents.write([
        change(at, first as never),
        change(at, words as never),
        change(rollups, { ...base('2026-05'), marks: numbers } as never),
      ]);
      // The first format kept plain records of a module, not its documents.
      if (version === 1)
        for (const { id, payload } of [first, words])
          await store.savePluginRecord(uid, {
            ...base(id),
            pluginId: 'journal',
            entityType: 'items',
            localDate: payload.day,
            payload: { ...payload },
          });
      const archive = await exportPersonalBackupJson(store, registry, uid);
      const { customPlugins: _, ...rest } = archive.data;
      const { journal } = archive.data.plugins;
      const data = version > 3 ? archive.data : { ...rest, plugins: journal ? { journal } : {} };
      const { profile, preferences, moduleConfigs, legacy } = archive.data;
      const content = version > 1 ? data : { profile, preferences, moduleConfigs, plugins: legacy };
      const file = JSON.stringify({
        ...archive,
        format: `trifena-backup-v${version}`,
        schemaVersion: version,
        data: content,
        sha256Checksum: await computeSha256Hex(JSON.stringify(sorted(content, version === 1))),
      });
      const fresh = new InMemoryDataStore({ persistToBrowserStorage: false });
      const { archive: read } = await dryRunImportPersonalBackup(fresh, uid, file, 'skip_existing');
      await commitImportPersonalBackup(fresh, uid, read, 'skip_existing');
      if (version === 1) {
        // Kept as it was, under the name it had. Nothing in it is guessed.
        const found = await fresh.listPluginRecords(uid, 'journal', { limit: 9 });
        expect(found.map((r) => r.payload)).toEqual(expect.arrayContaining([old, words.payload]));
        return;
      }
      expect((await fresh.documents.read<Item<DayPage>>(`${at}/${day}`))?.payload).toEqual(old);
      const marks = (await fresh.documents.read<Moods>(`${rollups}/2026-05`))?.marks ?? {};
      expect(marks).toEqual(numbers);
      expect(writtenDays(marks, '2026-05-01', '2026-05-31')).toBe(2);
    },
  );
  const schema = createDefaultPluginRegistry().getById('journal')?.payloadSchema;
  it('are read, look the same and stay as they were after an edit', () => {
    expect(schema?.safeParse(old).success).toBe(true);
    const week = { ...blankWeek('me', day).payload, answers: ['a', 'b', 'c'] };
    expect(schema?.safeParse(week).success).toBe(true);
    expect({ ...old, body: 'New text' }).toEqual({
      ...withMoments(old, momentsOf(old)),
      body: 'New text',
    });
  });
  it('a new page passes the schema of the version before, which ignores what it does not know', () => {
    const p = setMoment(old, moment('b', '21:00', { mood: 1 })) as DayPage;
    expect(schema?.safeParse(p).success).toBe(true);
    // The fields that version reads are all there, and true.
    expect(p).toMatchObject({ kind: 'day', line: old.line, gratitude: old.gratitude, mood: 3 });
    expect(p.tags).toEqual(old.tags);
  });
});

it('a change made while a page is open is written on that page', async () => {
  const { opened } = await import('@plugins/journal/page');
  let shown = page();
  const close = opened(path, day, (edit) => {
    const next = edit(shown);
    if (next) shown = next;
    return !!next;
  });
  const desk = { repo: new MemoryDocuments(), uid: 'me', root: 'users/me', index: [] };
  const kept = changeDay(desk, day, (p) => setMoment(p, moment('x', '10:00', { mood: 3 })));
  expect([kept.done, shown.mood]).toEqual([true, 3]);
  expect(recover(draftKey('me', path, day))).toBeUndefined();
  close();
});
