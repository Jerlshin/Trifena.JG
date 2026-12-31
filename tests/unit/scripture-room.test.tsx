import { MemoryDocuments } from '@adapters/memory/documents';
import { change } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { entriesOfLog, type Log, logChange } from '@core/data/logs';
import type { SpaceContext, TimelineEvent } from '@core/plugins/types';
import type { Entry, Plan, Prayer, Verse } from '@plugins/scripture/engine';
import * as insights from '@plugins/scripture/insights';
import Scripture from '@plugins/scripture/Scripture';
import { Daily, Reading } from '@plugins/scripture/Widgets';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { device, settle } from './mount';

const today = getTodayLocalDate('Europe/Berlin');
const items = 'users/me/modules/scripture/items';
const blank = { body: '', tags: [], links: [], activity: {} };
const plan = (more: Partial<Plan> = {}): Plan => ({
  ...blank,
  kind: 'plan',
  title: 'Slowly through Luke',
  canon: 73,
  books: ['LUK'],
  days: 24,
  start: today,
  done: 0,
  ...more,
});
const verse = (chapter: number, more: Partial<Verse> = {}): Verse => ({
  ...blank,
  kind: 'verse',
  title: `Romans ${chapter}:1`,
  book: 'ROM',
  chapter,
  verse: 1,
  toChapter: chapter,
  toVerse: 1,
  translation: '',
  text: 'Some words a person typed.',
  codes: [],
  ...more,
});
const prayer = (more: Partial<Prayer> = {}): Prayer => ({
  ...blank,
  kind: 'prayer',
  title: 'For Anna',
  status: 'Active',
  ...more,
});
let server: MemoryDocuments;
let here: Awaited<ReturnType<typeof device>> | undefined;
const seed = (id: string, payload: Entry) =>
  server.write([change(items, { ...makeItem<Entry>('me', payload), id })]);
const open = async (settings?: Record<string, unknown>, route = '/p/scripture') => {
  here = await device(server, {
    route,
    ...(settings ? { settings: { scripture: settings } } : {}),
  });
  const shown = await here.show(<Scripture />);
  await settle(80);
  return shown;
};
const payloadOf = async <T extends Entry>(id: string) =>
  (await here?.repo.read<Item<T>>(`${items}/${id}`))?.payload;
const marks = async () =>
  Object.values(
    entriesOfLog((await here?.repo.page<Log<object>>('users/me/modules/scripture/logs')) ?? []),
  );
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  window.scrollTo = () => {};
  server = new MemoryDocuments();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  cleanup();
  await here?.close();
  here = undefined;
});

it('opens with the portion, finishes it in one press, and takes it back', async () => {
  await seed('luke', plan());
  await open();
  const next = screen.getByRole('region', { name: 'Your next reading' });
  expect(next).toHaveTextContent('Luke 1Slowly');
  fireEvent.click(within(next).getByRole('button', { name: 'Done' }));
  await settle();
  expect(next).toHaveTextContent('Luke 2Slowly');
  expect(await payloadOf<Plan>('luke')).toMatchObject({
    done: 1,
    read: 1,
    activity: { [today]: 1 },
  });
  expect(await marks()).toEqual([
    expect.objectContaining({ from: 'luk.1', to: 'luk.1', plan: 'luke' }),
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Step back in Slowly through Luke' }));
  await settle();
  expect(next).toHaveTextContent('Luke 1Slowly');
  expect(await payloadOf<Plan>('luke')).toMatchObject({ done: 0, read: 0, activity: {} });
  expect(await marks()).toEqual([]);
});
it('keeps the chapter when a plan gets a new speed', async () => {
  await seed('luke', plan({ done: 5, read: 5 }));
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Slowly through Luke' }));
  await settle();
  fireEvent.change(screen.getByLabelText('Spread over how many days'), { target: { value: '12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
  await settle();
  expect(await payloadOf<Plan>('luke')).toMatchObject({ days: 12, read: 5 });
  expect(screen.getByRole('region', { name: 'Your next reading' })).toHaveTextContent(
    /^TodayLuke 6/,
  );
});
it('practises what was chosen, and leaves nothing behind when it was not due', async () => {
  const due = { level: 3, next: today, last: add(today, -4), reviews: 3 };
  await seed('a', verse(1, { learn: true, memoryBy: { me: due } }));
  await seed('b', verse(2, { learn: true, memoryBy: { me: { ...due, next: add(today, 2) } } }));
  await seed('c', verse(3));
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Memory' }));
  await settle();
  expect(screen.getByText('One to say today, one resting.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Practise one verse' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show it all' }));
  fireEvent.click(screen.getByRole('button', { name: 'I knew it' }));
  await settle();
  expect(await payloadOf<Verse>('a')).toMatchObject({
    memoryBy: { me: { level: 4, next: add(today, 8), last: today, reviews: 4 } },
    memory: { level: 3, nextReview: add(today, 8), reviews: 4 },
  });
  const before = await payloadOf('b');
  fireEvent.click(screen.getByRole('button', { name: 'Practise anyway' }));
  await settle();
  expect(screen.queryByRole('button', { name: 'I knew it' })).toBeNull();
  expect(await payloadOf('b')).toEqual(before);
});
it('keeps a prayer with what changed and how it was answered', async () => {
  await seed('p', prayer({ activity: { [add(today, -3)]: 1 } }));
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Prayers' }));
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Prayed today: For Anna' }));
  await settle();
  // Praying is not counted as reading.
  expect(await payloadOf<Prayer>('p')).toMatchObject({
    prayed: today,
    activity: { [add(today, -3)]: 1 },
  });
  fireEvent.click(screen.getByRole('button', { name: /^For Anna/ }));
  await settle();
  const page = screen.getByRole('dialog');
  fireEvent.change(within(page).getByLabelText('Add an update'), {
    target: { value: 'She called' },
  });
  fireEvent.submit(within(page).getByLabelText('Add an update'));
  await settle();
  fireEvent.click(within(page).getByRole('button', { name: 'This was answered' }));
  fireEvent.change(within(page).getByLabelText('How was it answered?'), {
    target: { value: 'She is well' },
  });
  fireEvent.click(within(page).getByRole('button', { name: 'Keep as answered' }));
  await settle();
  expect(await payloadOf<Prayer>('p')).toMatchObject({
    status: 'Answered',
    answeredOn: today,
    answer: 'She is well',
    updates: [{ day: today, text: 'She called' }],
  });
});
it('leaves no trace of a part that is switched off', async () => {
  await seed('luke', plan());
  await seed('p', prayer());
  const off = { plans: false, memory: false, prayers: false, record: false };
  await open({ features: off });
  expect(screen.getByRole('button', { name: 'Verses' })).toBeInTheDocument();
  for (const name of ['Reading', 'Memory', 'Prayers'])
    expect(screen.queryByRole('button', { name })).toBeNull();
  expect(screen.queryByText(/Slowly through Luke/)).toBeNull();
  expect(screen.queryByText(/Lent|Advent|Easter|Ordinary/)).toBeNull();
});
it('says so when a link leads to something that is gone', async () => {
  await seed('luke', plan());
  await open(undefined, '/p/scripture/item/nowhere');
  expect(screen.getByText(/is not here any more/)).toBeInTheDocument();
});

const widget = async (size: string, which: 'daily' | 'reading' = 'daily') => {
  here = await device(server, { route: '/' });
  const shown = await here.show(
    which === 'daily' ? <Daily size={size} /> : <Reading size={size} />,
  );
  await settle(80);
  return shown;
};
it('shows the portion where it is small, a verse where it is large', async () => {
  await seed('luke', plan({ done: 6, read: 6 }));
  await seed('v', verse(1));
  await widget('1x1');
  expect(screen.getByText('Luke 7')).toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).toBeNull();
  cleanup();
  await here?.close();
  await widget('2x1');
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  cleanup();
  await here?.close();
  await widget('2x2');
  expect(screen.getByText('Some words a person typed.')).toBeInTheDocument();
});
it('finds an old plan that never had a date to sort by', async () => {
  // Written without `soon`, as every app before this one did, among many dated records.
  for (let i = 0; i < 6; i++)
    await server.write([
      change(items, {
        ...makeItem<Entry>('me', { ...verse(i + 1), soon: add(today, i) } as Verse),
        id: `v${i}`,
      }),
    ]);
  await seed('luke', plan());
  await widget('1x1', 'reading');
  expect(screen.getByText('Luke 1')).toBeInTheDocument();
});
it('offers to keep a first verse, and never shows one of its own', async () => {
  await widget('2x2');
  expect(screen.getByRole('button', { name: 'Keep a verse' })).toBeInTheDocument();
  expect(document.querySelector('blockquote')).toBeNull();
});

// ---- Numbers checked by hand ----

const context = (more: Partial<SpaceContext> = {}): SpaceContext => {
  if (!here) throw Error('no device');
  return {
    repo: here.repo,
    spaceType: 'personal',
    spaceId: 'me',
    viewerUid: 'me',
    effectiveScope: 'full_edit',
    readOnly: false,
    timezone: 'Europe/Berlin',
    currency: 'EUR',
    ...more,
  };
};
const day = (text: string) => text as Day;
it('counts each reading once, for charts, goals and the days', async () => {
  const [mon, tue, wed] = [day('2026-05-18'), day('2026-05-19'), day('2026-05-20')];
  // Monday: two portions, both also in the log. Tuesday: one from before the log. Wednesday: free.
  await seed('luke', plan({ days: 12, done: 3, read: 6, activity: { [mon]: 2, [tue]: 1 } }));
  await seed('v', verse(8, { activity: { [tue]: 1 }, tags: ['hope'] }));
  await seed('p', prayer({ activity: { [mon]: 1 }, status: 'Answered', answeredOn: wed }));
  const log = (key: string, on: Day, from: string, to: string, planId?: string) => ({
    [key]: { day: on, from, to, by: 'me', t: 1, ...(planId ? { plan: planId } : {}) },
  });
  const entries = {
    ...log('r_me_1', mon, 'luk.1', 'luk.2', 'luke'),
    ...log('r_me_2', mon, 'luk.3', 'luk.4', 'luke'),
    ...log('r_me_3', wed, 'mrk.4', 'mrk.4'),
  };
  here = await device(server);
  for (const [key, { by: _, t: __, ...mark }] of Object.entries(entries))
    await server.write([
      logChange({ root: 'users/me', plugin: 'scripture', uid: 'me' }, mark.day, key, mark),
    ]);
  const week = { startDate: mon, endDate: day('2026-05-24') };
  const [series] = await insights.series(context(), week);
  expect(series?.points).toEqual([
    { date: mon, value: 2 },
    { date: tue, value: 2 },
    { date: wed, value: 1 },
  ]);
  const read = (id: string, more?: Partial<SpaceContext>) =>
    insights.readMetric?.(context(more), id, week);
  expect(await read('all')).toMatchObject({ value: 5 });
  // Luke 1–4 and Mark 4.
  expect(await read('scripture.chapters')).toMatchObject({ value: 5 });
  expect(await read('plan:luke')).toMatchObject({ value: 3 });
  const off = { settings: { features: { record: false } } };
  expect(await read('scripture.chapters', off)).toMatchObject({ value: 0 });

  const events = ((await insights.timeline?.(context(), week)) ?? []) as TimelineEvent[];
  expect(events.map((e) => [e.date, e.title]).sort()).toEqual([
    [mon, 'Read Luke 1–2, Luke 3–4'],
    [tue, 'Romans 8:1'],
    [tue, 'Slowly through Luke'],
    [wed, 'Answered: For Anna'],
    [wed, 'Read Mark 4'],
  ]);
  const facts = async (about: Parameters<NonNullable<typeof insights.facts>>[1]['about']) =>
    ((await insights.facts?.(context(), { about })) ?? []).map((f) => [f.label, f.formatted]);
  expect(await facts({ day: wed })).toEqual([
    ['Mark 4', 'Read'],
    ['For Anna', 'Answered'],
  ]);
  expect(await facts({ tag: 'hope' })).toEqual([['A verse on this', 'Romans 8:1']]);
  expect(await facts({ tag: 'garden' })).toEqual([]);
});
it('looks up no plan to answer for another measure', async () => {
  await seed('luke', plan());
  here = await device(server);
  const asked = vi.spyOn(here.repo, 'page');
  const ids = async (only?: string) =>
    ((await insights.metrics?.(context(), only)) ?? []).map((m) => m.id);
  expect(await ids('scripture.chapters')).not.toContain('plan:luke');
  expect(asked).not.toHaveBeenCalled();
  expect(await ids('plan:luke')).toContain('plan:luke');
  expect(await ids()).toEqual(['all', 'scripture.chapters', 'plan:luke']);
});

// ---- Whose words, and how far a verse has come ----

it('names the translation beside a verse, and nothing where none was given', async () => {
  await seed('a', verse(1, { translation: 'RSV-2CE' }));
  await seed('b', verse(2));
  await open(undefined, '/p/scripture/item/a');
  const page = screen.getByRole('article');
  expect(within(page).getByText('RSV-2CE')).toBeInTheDocument();
  expect(document.querySelectorAll('.library .edition')).toHaveLength(1);
});
it('fills in a translation with one press, and takes it away with another', async () => {
  await open();
  fireEvent.click(screen.getAllByRole('button', { name: 'Keep a verse' })[0] as HTMLElement);
  await settle();
  const field = screen.getByLabelText('Translation');
  fireEvent.click(screen.getByRole('button', { name: 'NABRE' }));
  expect(field).toHaveValue('NABRE');
  expect(screen.getByRole('button', { name: 'NABRE' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'NABRE' }));
  expect(field).toHaveValue('');
});
it('says in a word how far apart the days of a verse have grown', async () => {
  const due = { level: 3, next: today, last: add(today, -4), reviews: 3 };
  await seed('a', verse(1, { learn: true, memoryBy: { me: due } }));
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Memory' }));
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Practise one verse' }));
  const steps = document.querySelector('.rungs');
  expect(steps).toHaveTextContent('Days');
  expect(steps?.querySelectorAll('[data-on="true"]')).toHaveLength(1);
});
