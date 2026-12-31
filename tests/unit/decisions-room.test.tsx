import { MemoryDocuments } from '@adapters/memory/documents';
import { type CoreEventPayload, subscribeCoreEvents } from '@core/automations/engine';
import { base, change } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { entriesOfLog, type Log, logChange } from '@core/data/logs';
import type { SpaceContext, TimelineEvent } from '@core/plugins/types';
import Decisions from '@plugins/decisions/Decisions';
import { blank, type DecisionEntry } from '@plugins/decisions/engine';
import * as insights from '@plugins/decisions/insights';
import { Widget } from '@plugins/decisions/Widget';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { device, settle } from './mount';

const today = getTodayLocalDate('Europe/Berlin');
const items = 'users/me/modules/decisions/items';
let server: MemoryDocuments;
let here: Awaited<ReturnType<typeof device>> | undefined;
const seed = (id: string, more: Partial<DecisionEntry>, root = 'users/me', author = 'me') =>
  server.write([
    change(`${root}/modules/decisions/items`, {
      ...makeItem(author, blank({ title: id, ...more })),
      id,
    }),
  ]);
const open = async (id = '', features?: Record<string, boolean>) => {
  here = await device(server, {
    route: id ? `/p/decisions/item/${id}` : '/p/decisions',
    ...(features ? { settings: { decisions: { features } } } : {}),
  });
  await here.show(<Decisions />);
  await settle(80);
};
const payloadOf = async (id: string) =>
  (await here?.repo.read<Item<DecisionEntry>>(`${items}/${id}`))?.payload;
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle();
};
const write = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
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
  cleanup();
  await here?.close();
  here = undefined;
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});
const old: Partial<DecisionEntry> = {
  title: 'Drop the evening course',
  context: 'Three nights had become five.',
  options: ['Drop it', 'Finish the term'],
  chosen: 'Drop it',
  assumptions: 'The evenings go to rest.',
  emotionalState: 'Tired',
  reviewDate: add(today, -4),
  activity: { [add(today, -95)]: 1 },
};

it('lets a question from the old capture line be decided after all', async () => {
  // What `decide: …` used to store: a feeling nobody named, a review, and no answer.
  await seed('laptop', { title: 'New laptop', emotionalState: 'Calm', reviewDate: add(today, 90) });
  const heard: CoreEventPayload[] = [];
  const stop = subscribeCoreEvents((e) => void heard.push(e));
  await open('laptop');
  expect(screen.getByText('Open, with no date')).toBeInTheDocument();
  write('Add an option', 'Repair the old one');
  fireEvent.submit(screen.getByLabelText('Add an option'));
  await settle();
  write('For Repair the old one', 'It only needs a battery');
  fireEvent.submit(screen.getByLabelText('For Repair the old one'));
  await settle();
  const decide = screen.getByRole('form', { name: 'Decide' });
  const go = within(decide).getByRole('button', { name: 'Decide and close the page' });
  expect(go).toBeDisabled();
  fireEvent.click(within(decide).getByRole('button', { name: 'Repair the old one' }));
  fireEvent.click(go);
  await settle();
  stop();
  expect(await payloadOf('laptop')).toMatchObject({
    phase: 'decided',
    chosen: 'Repair the old one',
    options: ['Repair the old one'],
    decidedOn: today,
    status: 'Open',
    reviewDate: add(today, 90),
    soon: add(today, 90),
    emotionalState: 'Calm & Clear',
    cases: [{ option: 'Repair the old one', for: ['It only needs a battery'] }],
  });
  expect(heard.filter((e) => e.event === 'record.completed')).toHaveLength(1);
  expect(screen.getByText(/This side stays open until/)).toBeInTheDocument();
});

it('refuses an empty look back, and one before its day unless it is opened on purpose', async () => {
  await seed('flat', { ...old, title: 'The flat', reviewDate: add(today, 30) });
  await open('flat');
  expect(screen.queryByRole('form', { name: 'Look back' })).toBeNull();
  await press('Look back early');
  const keep = screen.getByRole('button', { name: 'Keep this' });
  expect(keep).toBeDisabled();
  write('What did you learn?', 'Ask about the noise first');
  expect(keep).toBeDisabled();
  await press('Partly');
  const heard: (string | undefined)[] = [];
  const stop = subscribeCoreEvents((e) => void heard.push(e.on));
  await press('Keep this');
  stop();
  expect(heard).toEqual(['decision.reviewed', 'decision.lesson']);
  expect(await payloadOf('flat')).toMatchObject({
    status: 'Reviewed',
    outcome: 'It partly went as hoped.',
    lessons: 'Ask about the noise first',
    reviews: [{ day: today, happened: 'partly', by: 'me' }],
  });
  // One tap makes a principle of it, with the way back.
  await press('Keep as a principle');
  const rows = await here?.repo.page<Item<DecisionEntry>>(items);
  const rule = rows?.find((r) => r.payload.kind === 'principle')?.payload;
  expect(rule).toMatchObject({ title: 'Ask about the noise first', links: [{ targetId: 'flat' }] });
  expect(screen.queryByRole('button', { name: 'Keep as a principle' })).toBeNull();
});

it('opens the look back by itself once it is due, and moves the day', async () => {
  await seed('course', old);
  await open('course');
  expect(screen.getByRole('form', { name: 'Look back' })).toBeInTheDocument();
  await press('Not now');
  write('Look back on', add(today, 20));
  await press('Keep this day');
  expect(await payloadOf('course')).toMatchObject({ reviewDate: add(today, 20), status: 'Open' });
  // Everything it had before is still there.
  expect(await payloadOf('course')).toMatchObject({
    assumptions: old.assumptions,
    emotionalState: 'Tired',
    options: old.options,
  });
});

it('keeps the reasoning closed after the next day, and takes dated notes instead', async () => {
  await seed('late', { ...old, phase: 'decided', decidedOn: add(today, -2) });
  await seed('fresh', { ...old, phase: 'decided', decidedOn: add(today, -1) });
  await open('late');
  expect(screen.queryByLabelText('Add an option')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Open the question again' })).toBeNull();
  await press('Edit');
  expect(screen.queryByLabelText('What is this about?')).toBeNull();
  await press(/^Close/);
  write('Add a note with today’s date', 'The course moved to Mondays');
  fireEvent.submit(screen.getByLabelText('Add a note with today’s date'));
  await settle();
  expect(await payloadOf('late')).toMatchObject({
    context: old.context,
    later: [{ day: today, text: 'The course moved to Mondays', by: 'me' }],
  });
  cleanup();
  await here?.close();
  await open('fresh');
  expect(screen.getByLabelText('Add an option')).toBeInTheDocument();
  await press('Open the question again');
  expect(await payloadOf('fresh')).toMatchObject({ phase: 'weighing', chosen: '' });
  expect((await payloadOf('fresh'))?.reviewDate).toBeUndefined();
});

it('says when the reasoning was changed by something else, but not after a correction', async () => {
  const made = { ...old, phase: 'decided' as const, decidedOn: today, closed: 'other' };
  await seed('d', made);
  await open('d');
  expect(screen.getByText('Changed later')).toBeInTheDocument();
  await press('Edit');
  write('What is this about?', 'Four nights, really.');
  await press('Save');
  expect(screen.queryByText('Changed later')).toBeNull();
});

it('hides the long page when everything is easy to undo', async () => {
  const easy = { for: [], against: [], undo: 'easy' as const };
  const cases = ['Red', 'Blue'].map((option, i) => ({ id: `${i}`, option, ...easy }));
  await seed('colour', { phase: 'weighing', cases, options: ['Red', 'Blue'] });
  await open('colour');
  expect(screen.getByText(/You could decide today/)).toBeInTheDocument();
  expect(screen.queryByLabelText('One sentence you can check later')).toBeNull();
  await press('Weigh it up anyway');
  expect(screen.getByLabelText('One sentence you can check later')).toBeInTheDocument();
});

it('asks what is missing when the scores and the leaning differ', async () => {
  const cases = ['Stay', 'Move'].map((option, i) => ({
    id: `${i}`,
    option,
    for: [],
    against: [],
  }));
  const more: Partial<DecisionEntry> = {
    phase: 'weighing',
    cases,
    leaning: 'Stay',
    criteria: [{ id: 'q', name: 'Quiet', weight: 4 }],
    scores: { q: { 0: 2, 1: 5 } },
  };
  await seed('flat', more);
  await open('flat', { criteria: true });
  expect(
    screen.getByText(
      'The scores point to Move, and you lean to Stay. What is missing from the list?',
    ),
  ).toBeInTheDocument();
  cleanup();
  await here?.close();
  await open('flat');
  expect(screen.queryByText('What matters')).toBeNull();
});

it('leaves no trace of what is switched off', async () => {
  await seed('course', { ...old, expect: 'I rest more', sure: 80 });
  await seed('rule', { kind: 'principle', title: 'Sleep on it' });
  await open('course', { reviews: false, principles: false, confidence: false });
  expect(screen.queryByRole('form', { name: 'Look back' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Look back/ })).toBeNull();
  expect(screen.queryByText(/80%/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Principles' })).toBeNull();
  await press('Looking back');
  expect(screen.queryByText('How sure, how often it happened')).toBeNull();
  const off = { settings: { features: { reviews: false, principles: false } } };
  const range = { startDate: add(today, -200), endDate: today };
  expect(await insights.metrics?.(context(off))).toEqual([]);
  const events = (await insights.timeline?.(context(off), range)) as TimelineEvent[];
  expect(events.map((e) => e.title)).toEqual(['Decided: Drop the evening course']);
});

it('says that a link leads nowhere, instead of showing another one', async () => {
  await seed('course', old);
  await open('gone');
  expect(screen.getByRole('status')).toHaveTextContent('not here any more');
  expect(screen.queryByRole('article')).toBeNull();
});

// ---- Widgets ----

const widget = async (size: string, features?: Record<string, boolean>) => {
  here = await device(server, {
    route: '/',
    ...(features ? { settings: { decisions: { features } } } : {}),
  });
  await here.show(<Widget size={size} />);
  await settle(80);
};
/** The questions themselves. The ways each one is choosing between are a list of their own. */
const questions = () =>
  screen.getAllByRole('listitem').filter((li) => !li.closest('[aria-label="Options"]'));
it('shows what comes next in every size', async () => {
  await seed('course', { ...old, soon: add(today, -4) });
  await seed('flat', { phase: 'weighing', decideBy: add(today, 3), soon: add(today, 3) });
  await widget('1x1');
  expect(screen.getByRole('heading')).toHaveTextContent('1 to look back on');
  expect(screen.queryByRole('list')).toBeNull();
  cleanup();
  await here?.close();
  await widget('2x1');
  expect(questions()).toHaveLength(1);
  expect(questions()[0]).toHaveTextContent('Drop the evening course');
  cleanup();
  await here?.close();
  await widget('2x2');
  expect(questions()).toHaveLength(2);
  cleanup();
  await here?.close();
  await widget('2x2', { reviews: false });
  expect(questions()).toHaveLength(1);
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
it('puts decisions on their days, and counts each look back once', async () => {
  const [mon, tue, fri] = [day('2026-05-18'), day('2026-05-19'), day('2026-05-22')];
  const look = (id: string, on: Day) => ({
    ...{ id, day: on, happened: 'yes' as const, view: '', lesson: '', by: 'me' },
  });
  await seed('a', {
    phase: 'decided',
    chosen: 'Stay',
    decidedOn: mon,
    tags: ['home'],
    reviews: [look('r1', tue), look('r2', fri)],
    reviewDate: day('2026-05-24'),
    activity: { [mon]: 1, [tue]: 1, [fri]: 1 },
  });
  await seed('b', { phase: 'weighing', decideBy: tue, tags: ['home'], activity: { [mon]: 1 } });
  await seed('c', { phase: 'let_go', decideBy: tue, tags: ['home'] });
  await seed('p', { kind: 'principle', activity: { [fri]: 1 } });
  here = await device(server);
  const week = { startDate: mon, endDate: day('2026-05-24') };
  const events = ((await insights.timeline?.(context(), week)) ?? []) as TimelineEvent[];
  expect(events.map((e) => [e.date, e.title]).sort()).toEqual([
    [mon, 'Decided: a'],
    [tue, 'Decide: b'],
    [tue, 'Looked back: a'],
    [fri, 'Looked back: a'],
    [fri, 'p'],
    ['2026-05-24', 'Look back: a'],
  ]);
  expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  expect(await insights.readMetric?.(context(), 'reviews', week)).toMatchObject({ value: 2 });
  const [series] = await insights.series(context(), week);
  expect(series?.points).toEqual([
    { date: mon, value: 2 },
    { date: tue, value: 1 },
    { date: fri, value: 2 },
  ]);
  expect(await insights.digest?.(context(), week, [])).toEqual({
    headline: '1 decision made, 2 looked back on',
    highlights: ['1 question still open'],
  });
  const facts = async (about: Parameters<NonNullable<typeof insights.facts>>[1]['about']) =>
    ((await insights.facts?.(context(), { about })) ?? [])
      .map((f) => [f.label, f.formatted])
      .sort();
  expect(await facts({ tag: 'home' })).toEqual([
    ['a', 'Stay'],
    ['b', 'Open question'],
  ]);
  expect(await facts({ day: mon })).toEqual([['a', 'Stay']]);
});

// ---- In a circle ----

const root = 'circles/home';
const join = (uid: string, role: string, decisions: string) =>
  server.write([
    change('memberships', {
      ...base(`home_${uid}`),
      ...{ circle: 'home', uid, label: uid === 'me' ? 'Me' : 'Noa', name: 'Home', role },
      ...{ active: true, scopes: { decisions }, requestId: `r-${uid}`, owner: 'noa' },
    } as never),
  ]);
const enter = async (scope = 'contribute', role = 'editor') => {
  await join('me', role, scope);
  await join('noa', 'owner', 'full_edit');
  window.history.replaceState(null, '', '/p/decisions/item/move?in=home');
  here = await device(server, { route: '/p/decisions/item/move' });
  await here.show(<Decisions />);
  await settle(120);
};
const lean = (uid: string, caseId: string, why: string) => {
  const change = logChange({ root, plugin: 'decisions', uid }, today, `move_${uid}`, {
    caseId,
    why,
  });
  return server.write([change]);
};
const asked: Partial<DecisionEntry> = {
  title: 'Move across the river',
  phase: 'weighing',
  options: ['Stay', 'Move'],
};
const part = () => screen.getByRole('region', { name: 'What each of us leans to' });
const noted = async () =>
  entriesOfLog(await server.page<Log<object>>(`${root}/modules/decisions/logs`));
it('says who will see a leaning before it is given, and keeps it with one mark', async () => {
  await seed('move', asked, root, 'noa');
  await enter();
  expect(part()).toHaveTextContent('Everyone in this circle who can open Decisions will see');
  expect(within(part()).getByRole('button', { name: 'Show it to the circle' })).toBeDisabled();
  await press('Move');
  write('Why?', 'Closer to the choir');
  await press('Show it to the circle');
  expect(await noted()).toEqual({
    move_me: { by: 'me', caseId: 'o1', why: 'Closer to the choir' },
  });
  expect(part()).toHaveTextContent('One person leans to Move.');
  // One's own can be put right while the question is open.
  await press('Change what you wrote');
  write('Why?', 'The street is quiet');
  await press('Show it to the circle');
  expect(await noted()).toMatchObject({ move_me: { caseId: 'o1', why: 'The street is quiet' } });
});
it('shows what others lean to, also after the group has decided', async () => {
  await seed('move', { ...asked, phase: 'decided', chosen: 'Stay' }, root, 'noa');
  await lean('noa', 'o1', 'Closer to the choir');
  await enter();
  expect(part()).toHaveTextContent('Noa: Move');
  expect(part()).toHaveTextContent('Closer to the choir');
  expect(screen.queryByRole('button', { name: 'Show it to the circle' })).toBeNull();
});
it('lets a viewer read, and offers nothing to lean, decide or change', async () => {
  await seed('move', asked, root, 'noa');
  await lean('noa', 'o0', 'No boxes');
  await enter('view_only', 'viewer');
  expect(part()).toHaveTextContent('No boxes');
  for (const name of [
    'Show it to the circle',
    'Change what you wrote',
    'Decide and close the page',
    'Edit',
    'New question',
  ])
    expect(screen.queryByRole('button', { name })).toBeNull();
  expect(screen.queryByLabelText('Add an option')).toBeNull();
});
it('asks nobody to lean in one’s own space', async () => {
  await seed('move', asked);
  await open('move');
  expect(screen.queryByRole('region', { name: 'What each of us leans to' })).toBeNull();
});
it('shows what was going on that day, and in a circle nothing of one’s own', async () => {
  await server.write([
    change('users/me/modules/scripture/items', {
      ...makeItem('me', {
        ...{ kind: 'prayer', title: 'For Anna', status: 'Answered', answeredOn: today },
        ...{ body: '', tags: [], links: [], activity: {} },
      }),
      id: 'anna',
    }),
  ]);
  const made: Partial<DecisionEntry> = { phase: 'decided', chosen: 'Move', decidedOn: today };
  await seed('move', made);
  await seed('move', made, root, 'noa');
  await open('move');
  expect(screen.getByRole('region', { name: 'What was going on' })).toHaveTextContent('For Anna');
  cleanup();
  await here?.close();
  await enter();
  expect(screen.getByRole('article', { name: 'move' })).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('For Anna');
});

// ---- What the marks say in words ----

const flat: Partial<DecisionEntry> = {
  phase: 'weighing',
  cases: [{ id: 'a', option: 'Move', for: ['Trees'], against: [], undo: 'no' }],
  options: ['Move'],
  expect: 'We walk to work',
  sure: 70,
};
it('shows how sure somebody is as steps, and one press moves them', async () => {
  await seed('flat', flat);
  await open('flat');
  const steps = within(screen.getByRole('group', { name: 'How sure are you?' }));
  const pressed = () =>
    steps.getAllByRole('button').map((b) => [b.textContent, b.dataset.on, b.ariaPressed]);
  expect(pressed().filter(([, on]) => on === 'true')).toHaveLength(3);
  fireEvent.click(steps.getByRole('button', { name: '90%' }));
  await settle();
  expect(await payloadOf('flat')).toMatchObject({ sure: 90 });
  expect(pressed().filter(([, , on]) => on === 'true')).toEqual([['90%', 'true', 'true']]);
  // The same step again takes the answer back.
  fireEvent.click(steps.getByRole('button', { name: '90%' }));
  await settle();
  expect((await payloadOf('flat'))?.sure).toBeUndefined();
});
it('says what cannot be undone beside its mark, and leaves the mark out for a screen reader', async () => {
  await seed('flat', flat);
  await open('flat');
  const mark = document.querySelector('.door');
  expect(mark).toHaveAttribute('aria-hidden', 'true');
  expect(mark?.parentElement).toHaveTextContent('Cannot be undone');
});
it('keeps the numbers out of the ledger when they are switched off', async () => {
  await seed('flat', flat);
  await open();
  expect(screen.getByRole('button', { name: /^flat.*70%\s*sure/ })).toBeInTheDocument();
  cleanup();
  await here?.close();
  await open('', { confidence: false });
  expect(screen.queryByText(/70%/)).toBeNull();
});
