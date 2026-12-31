import { MemoryDocuments } from '@adapters/memory/documents';
import { type CoreEventPayload, subscribeCoreEvents } from '@core/automations/engine';
import { rebase } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { keepItem } from '@core/data/save';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { CaptureContext, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/tasks/capture';
import * as engine from '@plugins/tasks/engine';
import * as insights from '@plugins/tasks/insights';
import { chips, parse } from '@plugins/tasks/parse';
import type { Row, Task } from '@plugins/tasks/task';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  listDaysLocalDate,
} from '@shared/dates/localDate';
import { describe, expect, it, vi } from 'vitest';

/** A Thursday, the last day of a year. */
const today = assertLocalDate('2026-12-31');
const known = {
  projects: ['Kitchen', 'Spring trip'],
  people: [
    { uid: 'S', label: 'Sam' },
    { uid: 'M1', label: 'Mia Berg' },
    { uid: 'M2', label: 'Mia Roth' },
  ],
  areas: [
    { id: 'health', label: 'Health & Body' },
    { id: 'home', label: 'Home & Logistics' },
  ],
};
/** What is worth saying about a task: everything that is not empty or usual. */
function said(t: Task) {
  const { rank: _, activity: __, subtasks: ___, links: ____, stage: _____, ...rest } = t;
  return Object.fromEntries(
    Object.entries(rest).filter(
      ([name, v]) =>
        !(v === null || v === '' || (Array.isArray(v) && !v.length)) &&
        !(name === 'priority' && v === 'normal') &&
        !(name === 'repeat' && v === 'Never'),
    ),
  );
}
const phrases: [line: string, title: string, rest?: object][] = [
  // The ones that went wrong before.
  ['Swim 800m tomorrow', 'Swim 800m', { due: '2027-01-01' }],
  ['constructor', 'constructor'],
  ['toString tomorrow', 'toString', { due: '2027-01-01' }],
  ['Buy sun cream', 'Buy sun cream'],
  ['Read John 3:16 tomorrow', 'Read John 3:16', { due: '2027-01-01' }],
  ['Weekly report', 'Weekly report'],
  // Days.
  ['Buy tea today', 'Buy tea', { due: '2026-12-31' }],
  ['Buy tea tomorrow', 'Buy tea', { due: '2027-01-01' }],
  ['Buy tea fri', 'Buy tea', { due: '2027-01-01' }],
  ['Buy tea on sunday', 'Buy tea', { due: '2027-01-03' }],
  ['Buy tea next fri', 'Buy tea', { due: '2027-01-08' }],
  ['Buy tea in 3d', 'Buy tea', { due: '2027-01-03' }],
  ['Buy tea in 2 weeks', 'Buy tea', { due: '2027-01-14' }],
  ['Pay rent by fri', 'Pay rent', { due: '2027-01-01' }],
  ['Submit report by 12 Jan', 'Submit report', { due: '2027-01-12' }],
  ['Renew passport 2027-05-04', 'Renew passport', { due: '2027-05-04' }],
  ['Sort the photos 2026-05-04', 'Sort the photos', { due: '2026-05-04' }],
  ['fri call the bank', 'call the bank', { due: '2027-01-01' }],
  ['Call Tom on monday morning', 'Call Tom morning', { due: '2027-01-04' }],
  // The past is a story and no plan.
  ['What we said yesterday', 'What we said yesterday'],
  ['The Monday blues playlist', 'The Monday blues playlist'],
  ['March past the bakery', 'March past the bakery'],
  // Times.
  ['Dentist at 9:30 tomorrow', 'Dentist', { due: '2027-01-01', at: '09:30' }],
  ['Call mum at 5pm', 'Call mum', { due: '2026-12-31', at: '17:00' }],
  ['Collect parcel 18:15 sat', 'Collect parcel', { due: '2027-01-02', at: '18:15' }],
  ['Interview 14:00-15:30 fri', 'Interview', { due: '2027-01-01', at: '14:00', estimateMins: 90 }],
  ['Fix aspect ratio 16:9', 'Fix aspect ratio 16:9'],
  // How long.
  ['Water plants 15m', 'Water plants', { estimateMins: 15 }],
  ['Tidy the shed 2h', 'Tidy the shed', { estimateMins: 120 }],
  ['Edit video 1h30', 'Edit video', { estimateMins: 90 }],
  ['Drive 12h', 'Drive 12h'],
  ['Run 5km tomorrow', 'Run 5km', { due: '2027-01-01' }],
  // Weight, tags, areas.
  ['Pay tax !high', 'Pay tax', { priority: 'high' }],
  ['Pay tax !1', 'Pay tax', { priority: 'high' }],
  ['Pay tax !low', 'Pay tax', { priority: 'low' }],
  ['Pay tax !!', 'Pay tax !!'],
  ['Buy paint #home #diy', 'Buy paint', { tags: ['home', 'diy'] }],
  ['Order part #3', 'Order part #3'],
  ['See physio ~health', 'See physio', { areaId: 'health' }],
  ['Wait ~5 days', 'Wait ~5 days'],
  ['Read ~unknown', 'Read ~unknown'],
  // Projects and people.
  ['Order tiles /kitchen', 'Order tiles', { project: 'Kitchen' }],
  ['Order tiles /kitchen/floor', 'Order tiles', { project: 'Kitchen', section: 'floor' }],
  ['Book hut /spring-trip', 'Book hut', { project: 'Spring trip' }],
  ['Choose a lamp /attic', 'Choose a lamp', { project: 'attic' }],
  ['Yes and/or no', 'Yes and/or no'],
  ['Look at https://example.org/kitchen', 'Look at https://example.org/kitchen'],
  ['Buy cake @sam', 'Buy cake', { assignee: 'S' }],
  ['Buy cake @mia', 'Buy cake @mia'],
  ['Mail me@example.org fri', 'Mail me@example.org', { due: '2027-01-01' }],
  // Not before.
  ['Book flight not before 12 jan', 'Book flight', { from: '2027-01-12' }],
  ['Book flight fri not before tomorrow', 'Book flight', { from: '2027-01-01', due: '2027-01-01' }],
  // Repeats.
  ['Water plants every day', 'Water plants', { due: '2026-12-31', repeat: 'Daily' }],
  [
    'Water plants every 3 days',
    'Water plants',
    { due: '2026-12-31', repeat: 'Daily', every: { n: 3, unit: 'day' } },
  ],
  [
    'Bins every tue',
    'Bins',
    { due: '2027-01-05', repeat: 'Weekly', every: { n: 1, unit: 'week', days: [1] } },
  ],
  [
    'Gym every mon, wed and fri at 7am 1h',
    'Gym',
    {
      due: '2027-01-01',
      at: '07:00',
      estimateMins: 60,
      repeat: 'Weekly',
      every: { n: 1, unit: 'week', days: [0, 2, 4] },
    },
  ],
  [
    'Rent every month on the last day',
    'Rent',
    { due: '2026-12-31', repeat: 'Monthly', every: { n: 1, unit: 'month', last: true } },
  ],
  ['Rent monthly on the 1st', 'Rent', { due: '2027-01-01', repeat: 'Monthly', anchor: 1 }],
  [
    'Tax return every year on 31 May',
    'Tax return',
    { due: '2027-05-31', repeat: 'Monthly', every: { n: 1, unit: 'year' }, anchor: 31 },
  ],
  [
    'Clean filter 3 weeks after finishing',
    'Clean filter',
    { due: '2026-12-31', repeat: 'Monthly', every: { n: 3, unit: 'week', after: true } },
  ],
  [
    'Backup every 2 weeks until 1 June',
    'Backup',
    {
      due: '2026-12-31',
      repeat: 'Weekly',
      every: { n: 2, unit: 'week', until: '2027-06-01' },
    },
  ],
  [
    'Take drops every day 5 times',
    'Take drops',
    { due: '2026-12-31', repeat: 'Daily', every: { n: 1, unit: 'day', until: '2027-01-04' } },
  ],
  // Everything at once.
  [
    'call bank fri 10:00 #admin !high 15m every month',
    'call bank',
    {
      due: '2027-01-01',
      at: '10:00',
      tags: ['admin'],
      priority: 'high',
      estimateMins: 15,
      repeat: 'Monthly',
      anchor: 1,
    },
  ],
];

describe('one line of text', () => {
  it('covers sixty phrases', () => expect(phrases.length).toBeGreaterThanOrEqual(60));
  for (const [line, title, rest = {}] of phrases)
    it(line, () => {
      const task = parse(line, today, [], known);
      expect(said(task)).toEqual({ title, ...rest });
    });
  it('says on its chips what is stored, and nothing else', () => {
    const line = 'call bank fri 10:00 #admin !high 15m every month /kitchen @sam';
    const task = parse(line, today, [], known);
    expect(chips(task, today, () => 'Sam').map((c) => c.label)).toEqual([
      'Tomorrow 10:00',
      'Every month on the 1st',
      'High priority',
      '15 min',
      'Kitchen',
      'Sam',
      '#admin',
    ]);
    expect(chips(parse('Swim 800m', today), today)).toEqual([]);
  });
});

const { transition, reschedule, ruleOf } = engine;
const manifest = defaultPluginRegistry.getById('tasks');
const blank: Task = {
  title: 'Water the figs',
  tags: [],
  due: null,
  priority: 'normal',
  stage: 'Inbox',
  repeat: 'Never',
  assignee: '',
  links: [],
  subtasks: [],
  activity: {},
  rank: 1,
};
const task = (patch: Partial<Task> = {}): Task => ({ ...blank, ...patch });
const row = (patch: Partial<Task> = {}, id = patch.title ?? 'one'): Row => ({
  ...makeItem('me', task(patch)),
  id,
});
/** Finishes a task on each of these days, one after another. */
const finish = (t: Task, ...days: string[]) =>
  days.reduce((now, day) => transition(now, 'Done', assertLocalDate(day)), t);
const read = (line: string, day = '2026-12-31') => parse(line, assertLocalDate(day));

describe('finishing', () => {
  it('logs a task once and remembers the day and the person', () => {
    const done = transition(task({ due: '2026-12-30' }), 'Done', today, 'S');
    expect(done).toMatchObject({
      stage: 'Done',
      activity: { [today]: 1 },
      doneOn: today,
      doneBy: 'S',
    });
    expect(transition(done, 'Done', today)).toBe(done);
  });
  it('counts tick, untick, tick as one', () => {
    const once = finish(task(), today);
    const back = transition(once, 'Inbox', today);
    expect(back.activity).toEqual({});
    expect(back.doneOn).toBeUndefined();
    expect(finish(back, today).activity).toEqual({ [today]: 1 });
  });
  it('takes a finish back from the day it was logged on', () => {
    const done = finish(task({ activity: { '2026-12-01': 2 } }), '2026-12-29');
    expect(transition(done, 'Inbox', today).activity).toEqual({ '2026-12-01': 2 });
    // Finished in an older app, which kept no day. What was logged long ago stays.
    const old = task({ stage: 'Done', activity: { '2026-11-02': 1 } });
    expect(transition(old, 'Inbox', today).activity).toEqual({ '2026-11-02': 1 });
  });
  it('moves a late repeating task once, from today, and logs one finish', () => {
    const daily = finish(task({ due: '2026-12-21', repeat: 'Daily' }), today);
    expect(daily).toMatchObject({ due: '2027-01-01', stage: 'Inbox', activity: { [today]: 1 } });
    // Mondays stay Mondays: 14 December was one, 31 December is a Thursday.
    const weekly = finish(task({ due: '2026-12-14', repeat: 'Weekly' }), today);
    expect(weekly.due).toBe('2027-01-04');
  });
  it('keeps the 31st through short months and leap years', () => {
    const rent = task({ due: '2027-01-31', repeat: 'Monthly', anchor: 31 });
    const days: (Day | null)[] = [];
    let now = rent;
    for (let i = 0; i < 4; i++) {
      now = finish(now, now.due ?? '');
      days.push(now.due);
    }
    expect(days).toEqual(['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
    expect(finish(task({ ...rent, due: '2028-01-31' }), '2028-01-31').due).toBe('2028-02-29');
    // A task from an older app has no anchor yet. The first finish gives it one.
    const { anchor: _, ...older } = rent;
    expect(finish(older, '2027-01-31')).toMatchObject({ due: '2027-02-28', anchor: 31 });
  });
  it('does not skip January when the 31st was moved to New Year’s Day', () => {
    const rent = task({ due: '2026-12-31', repeat: 'Monthly', anchor: 31 });
    const moved = { ...rent, ...reschedule(rent, '2027-01-01') };
    expect(moved).toMatchObject({
      due: '2027-01-01',
      moved: { from: '2026-12-31', to: '2027-01-01' },
    });
    const next = finish(moved, '2027-01-01');
    expect(next.due).toBe('2027-01-31');
    expect(next.moved).toBeUndefined();
  });
  it('knows a moved day only while the task is still there', () => {
    // An older app gave it another day afterwards, so the note about the move is out of date.
    const t = task({
      due: '2027-01-11',
      repeat: 'Weekly',
      moved: { from: '2027-01-04', to: '2027-01-05' },
    });
    expect(finish(t, '2027-01-11').due).toBe('2027-01-18');
  });
  it('counts "after I finish it" from the day it was finished', () => {
    const t = read('Clean the filter 3 weeks after finishing');
    expect(finish({ ...t, due: '2026-12-01' }, '2026-12-31').due).toBe('2027-01-21');
  });
  it('follows weekdays, the last day of a month and an end', () => {
    expect(finish(read('Gym every mon, wed and fri'), '2027-01-01', '2027-01-04').due).toBe(
      '2027-01-06',
    );
    expect(finish(read('Rent every month on the last day'), '2026-12-31', '2027-01-31').due).toBe(
      '2027-02-28',
    );
    const last = finish(read('Drops every day 2 times'), '2026-12-31', '2027-01-01');
    expect(last).toMatchObject({ stage: 'Done', activity: { [today]: 1, '2027-01-01': 1 } });
  });
  it('lets an older app decide about a repeat it changed', () => {
    const t = read('Water plants every 3 days');
    expect(ruleOf(t)).toEqual({ n: 3, unit: 'day' });
    expect(ruleOf({ ...t, repeat: 'Never' })).toBeUndefined();
    expect(ruleOf({ ...t, repeat: 'Weekly' })).toEqual({ n: 1, unit: 'week' });
  });
  it('starts the next round with open steps and nobody to wait for', () => {
    const t = finish(
      task({
        due: today,
        repeat: 'Daily',
        waiting: 'Sam',
        from: today,
        subtasks: [{ id: 'a', title: 'Fill the can', done: true }],
      }),
      today,
    );
    expect(t.subtasks).toEqual([{ id: 'a', title: 'Fill the can', done: false }]);
    expect([t.waiting, t.from]).toEqual([undefined, undefined]);
  });
  it('takes one finish of a repeating task out of the logbook', () => {
    const t = finish(task({ due: '2026-12-30', repeat: 'Daily' }), '2026-12-30', '2026-12-31');
    expect({ ...t, ...engine.unlogged(t, today) }.activity).toEqual({ '2026-12-30': 1 });
  });
});

describe('what the manifest promises', () => {
  const says = manifest as unknown as {
    soon(t: Task, day: string): string | undefined;
    finished(a: Task | undefined, b: Task): boolean;
    happened(a: Task | undefined, b: Task): string[];
    helps(t: Task, uid: string): string[];
  };
  it('soon: not before, then due, and nothing once it is done', () => {
    expect(says.soon(task({ due: '2027-01-09' }), today)).toBe('2027-01-09');
    expect(says.soon(task({ due: '2027-01-09', from: '2027-01-05' }), today)).toBe('2027-01-05');
    expect(says.soon(task(), today)).toBeUndefined();
    expect(says.soon(task({ due: '2027-01-09', stage: 'Done' }), today)).toBeUndefined();
    // "Not before" was meant for the time before. Whoever finished it could not clear it.
    const t = task({ due: '2027-01-09', from: '2027-01-02', doneOn: '2027-01-02' });
    expect(says.soon(t, today)).toBe('2027-01-09');
  });
  it('finished: once for every finish, also of a repeating task, and never for anything else', () => {
    const t = task({ due: today, repeat: 'Daily' });
    const once = finish(t, today);
    expect(says.finished(t, once)).toBe(true);
    expect(says.happened(t, once)).toEqual(['task.completed']);
    expect(says.finished(undefined, once)).toBe(false);
    expect(says.finished(once, { ...once, title: 'Water the figs well' })).toBe(false);
    expect(says.finished(once, t)).toBe(false);
    expect(says.happened(once, t)).toEqual([]);
  });
  it('tells about one finish once when it is saved', () => {
    const events: CoreEventPayload[] = [];
    const stop = subscribeCoreEvents((e) => events.push(e));
    const repo = new LocalDocuments('me', Promise.resolve(new MemoryDocuments()), {
      status() {},
      refused: vi.fn(),
    });
    const desk = {
      repo,
      root: 'users/me',
      plugin: 'tasks',
      uid: 'me',
      timezone: 'Europe/Berlin',
      owner: true,
      personal: true,
      manifest,
    };
    const first = keepItem(desk, row({ due: today })).item;
    const next = { ...first, payload: finish(first.payload, today) };
    const done = keepItem(desk, { ...next, revision: 2 }, first).item;
    keepItem(desk, { ...done, revision: 3 }, done);
    stop();
    expect(events.map((e) => e.on ?? e.event)).toEqual([
      'record.created',
      'record.completed',
      'task.completed',
    ]);
    expect(done.payload.soon).toBeUndefined();
  });
  it('helps: the assignee may finish and nobody else may', () => {
    const t = task({ assignee: 'S', due: '2026-12-31', repeat: 'Monthly', from: today });
    expect(says.helps(t, 'S')).toContain('doneBy');
    expect(says.helps(t, 'M')).toEqual([]);
    const all = engine.changes(t, transition(t, 'Done', today, 'S'));
    expect(Object.keys(all).sort()).toContain('anchor');
    const patch = engine.changes(t, transition(t, 'Done', today, 'S'), says.helps(t, 'S'));
    expect(engine.allowed(patch)).toBe(true);
    expect({ ...t, ...patch }).toMatchObject({ due: '2027-01-31', doneBy: 'S' });
    expect(says.soon({ ...t, ...patch }, today)).toBe('2027-01-31');
  });
  it('reads old records unchanged, and new ones with every field', () => {
    const schema = manifest?.payloadSchema;
    const old = { ...blank, priority: 'medium', subtasks: [{ title: 'One', done: true }] };
    expect(schema?.parse(old)).toEqual(old);
    const full: Task = {
      ...task({ due: '2027-01-01', repeat: 'Weekly' }),
      at: '09:30',
      from: '2026-12-31',
      project: 'Kitchen',
      section: 'Floor',
      every: { n: 1, unit: 'week', days: [0, 4], until: '2027-06-01' },
      moved: { from: '2026-12-31', to: '2027-01-01' },
      waiting: 'Sam',
      doneOn: '2026-12-25',
      doneBy: 'S',
      spent: { '2026-12-25': 25 },
      subtasks: [{ id: 'a', title: 'Measure', done: false }],
      soon: '2026-12-31',
    };
    expect(schema?.parse(full)).toEqual(full);
    for (const wrong of [{ at: '25:00' }, { from: '2027-02-30' }, { estimateMins: 800 }])
      expect(schema?.safeParse({ ...full, ...wrong }).success).toBe(false);
  });
});

describe('moving', () => {
  it('gives one-off tasks another day and keeps the rhythm of the others', () => {
    expect(reschedule(task({ due: today, from: today }), '2027-01-02')).toEqual({
      due: '2027-01-02',
      from: undefined,
      moved: undefined,
    });
    const gym = read('Gym every mon');
    const once = { ...gym, ...reschedule(gym, '2027-01-05') };
    const twice = { ...once, ...reschedule(once, '2027-01-06') };
    expect(twice.moved).toEqual({ from: '2027-01-04', to: '2027-01-06' });
    expect({ ...twice, ...reschedule(twice, '2027-01-04') }.moved).toBeUndefined();
    expect(finish(twice, '2027-01-06').due).toBe('2027-01-11');
    expect(reschedule(gym, null)).toMatchObject({ due: null, at: undefined });
  });
  it('can move the whole rhythm instead', () => {
    const rent = task({ due: '2027-01-31', repeat: 'Monthly', anchor: 31 });
    const early = { ...rent, ...engine.rebased(rent, '2027-01-15') };
    expect(finish(early, '2027-01-15').due).toBe('2027-02-15');
  });
  it('offers each day once', () => {
    const names = (day: Day, start?: 'sunday') => engine.choices(day, start).map(([n]) => n);
    expect(engine.choices(today)).toEqual([
      ['Today', '2026-12-31'],
      ['Tomorrow', '2027-01-01'],
      ['This weekend', '2027-01-02'],
      ['Next week', '2027-01-04'],
    ]);
    expect(names('2027-01-01')).toEqual(['Today', 'Tomorrow', 'Next week']);
    expect(names('2027-01-02')).toEqual(['Today', 'Tomorrow', 'Next week']);
    expect(names('2027-01-03')).toEqual(['Today', 'Tomorrow']);
    expect(engine.choices('2027-01-02', 'sunday').at(-1)).toEqual(['Tomorrow', '2027-01-03']);
  });
  it('plans for today without losing the day something is due', () => {
    const t = task({ due: '2027-01-08' });
    expect({ ...t, ...engine.planned(t, today) }).toMatchObject({ due: '2027-01-08', from: today });
    expect(engine.planned(task(), today)).toMatchObject({ due: today });
    expect(engine.planned(task({ due: '2026-12-20' }), today)).toMatchObject({ due: today });
  });
});

describe('lists', () => {
  const rows = [
    row({ title: 'late', due: '2026-12-28' }),
    row({ title: 'plain', due: today, rank: 5 }),
    row({ title: 'heavy', due: today, priority: 'high', rank: 9 }),
    row({ title: 'older app', due: today, priority: 'medium', rank: 1 }),
    row({ title: 'timed', due: today, at: '09:00', priority: 'low' }),
    row({ title: 'begins', due: '2027-01-20', from: '2026-12-30' }),
    row({ title: 'hidden', due: '2027-01-20', from: '2027-01-10' }),
    row({ title: 'asked', waiting: 'Sam' }),
    row({ title: 'asked until today', waiting: 'Mia', from: today }),
    row({ title: 'asked until later', waiting: 'Mia', due: '2027-01-02' }),
    row({ title: 'in hand', stage: 'Doing' }),
    row({ title: 'someday' }),
    row({ title: 'done', stage: 'Done', due: today, activity: { [today]: 1 } }),
  ];
  const titles = (list: Row[]) => list.map((r) => r.payload.title);
  it('puts on the sheet of a day what is wanted that day, by time and then by weight', () => {
    const { now, carried, doing } = engine.sheet(rows, today);
    expect(titles(now)).toEqual([
      'timed',
      'heavy',
      'older app',
      'begins',
      'asked until today',
      'plain',
    ]);
    expect(titles(carried)).toEqual(['late']);
    expect(titles(doing)).toEqual(['in hand']);
    expect(titles(engine.upcoming(rows, today))).toEqual(['hidden']);
  });
  it('gathers what a day can be made of', () => {
    const c = engine.candidates(rows, today);
    expect(titles(c.waiting).sort()).toEqual(['asked', 'asked until later']);
    expect(titles(c.undated).sort()).toEqual(['in hand', 'someday']);
    expect(titles(c.carried)).toEqual(['late']);
    expect(titles(c.due)).toEqual([]);
  });
  it('filters by one thing or several, and searches every word', () => {
    const f = (patch: Partial<engine.Filters>, uid = 'me') =>
      titles(
        [
          row({ title: 'Tiles', project: 'Kitchen', assignee: 'me', estimateMins: 15 }),
          row({ title: 'Lamp', project: 'kitchen', notes: 'Ask Sam about tiles', tags: ['home'] }),
          row({ title: 'Trip', areaId: 'us', priority: 'high', estimateMins: 16 }),
        ].filter((r) => engine.fits(r.payload, { ...engine.noFilters, ...patch }, uid, today)),
      );
    expect(f({})).toHaveLength(3);
    expect(f({ who: 'mine' })).toEqual(['Tiles']);
    expect(f({ only: 'quick' })).toEqual(['Tiles']);
    expect(f({ project: 'Kitchen' })).toEqual(['Tiles', 'Lamp']);
    expect(f({ project: 'Kitchen', tag: 'home' })).toEqual(['Lamp']);
    expect(f({ q: 'TILES sam' })).toEqual(['Lamp']);
    expect(f({ q: '#home' })).toEqual(['Lamp']);
    expect(f({ priority: 'normal' })).toEqual(['Tiles', 'Lamp']);
    expect(f({ area: 'us' })).toEqual(['Trip']);
  });
  it('makes projects from the names on tasks', () => {
    const older = { ...row({ title: 'a', project: 'kitchen' }), updatedAt: '2026-01-01' };
    const newer = {
      ...row({ title: 'b', project: 'Kitchen', section: 'Floor', stage: 'Done' }),
      updatedAt: '2026-02-01',
    };
    expect(engine.projects([older, newer, row({ title: 'c' })])).toEqual([
      { name: 'Kitchen', sections: ['Floor'], open: 1, done: 1 },
    ]);
  });
});

describe('the logbook', () => {
  it('holds repeating tasks, undated ones and those from older apps', () => {
    const at = (updatedAt: string, patch: Partial<Task>) => ({ ...row(patch), updatedAt });
    const rows = [
      at('2026-12-29T23:30:00.000Z', { title: 'old', stage: 'Done' }),
      at('2026-12-31T08:00:00.000Z', {
        title: 'daily',
        repeat: 'Daily',
        activity: { [today]: 1, '2026-12-30': 2 },
      }),
      at('2026-12-30T08:00:00.000Z', {
        title: 'undated',
        stage: 'Done',
        activity: { '2026-12-30': 1 },
        doneOn: '2026-12-30',
      }),
    ];
    const log = engine.logbook(rows, 'Europe/Berlin');
    expect(log.map((f) => [f.row.payload.title, f.day, f.times])).toEqual([
      ['daily', today, 1],
      ['daily', '2026-12-30', 2],
      ['undated', '2026-12-30', 1],
      // Half past eleven at night in UTC is already the next day in Berlin.
      ['old', '2026-12-30', 1],
    ]);
    // By hand: 1 today, 2 + 1 + 1 the day before.
    expect(engine.perDay(log, ['2026-12-29', '2026-12-30', today])).toEqual([0, 4, 1]);
    expect(engine.perDay(log, ['2026-12-21', '2026-12-28'], 7)).toEqual([0, 5]);
  });
  it('offers to tidy only what was finished over a year ago', () => {
    const rows = [
      row({ title: 'a', stage: 'Done', activity: { '2025-12-30': 1 } }),
      row({ title: 'b', stage: 'Done', activity: { '2025-12-31': 1 } }),
      row({ title: 'c', repeat: 'Daily', due: today, activity: { '2025-01-01': 1 } }),
    ];
    expect(engine.longDone(rows, today).map((r) => r.id)).toEqual(['a']);
  });
});

describe('the day and the week', () => {
  it('adds up what a day holds', () => {
    const tasks = [
      task({ estimateMins: 160 }),
      task({ estimateMins: 60 }),
      ...Array.from({ length: 4 }, () => task()),
    ];
    const events = [{ at: '10:00', minutes: 90 }, { at: '15:00', minutes: 30 }, { minutes: 600 }];
    // By hand: 160 + 60 = 220 planned, 90 + 30 = 120 in the calendar, 360 - 340 = 20 left.
    const c = engine.capacity(tasks, events, 360);
    expect(c).toEqual({ planned: 220, calendar: 120, free: 360, unknown: 4 });
    expect(engine.capacityWords(c)).toBe(
      '3 h 40 planned, 2 h in the calendar, about 20 min free, 4 have no estimate',
    );
    expect(engine.capacityWords({ ...c, free: 280, unknown: 0 })).toBe(
      '3 h 40 planned, 2 h in the calendar, about 1 h more than today holds',
    );
  });
  it('reads the free hours of each weekday, six when nothing is set', () => {
    expect(engine.freeTime(undefined)).toEqual(Array(7).fill(360));
    expect(engine.freeTime({ free: [120, 'x', 0] })).toEqual([120, 360, 0, 360, 360, 360, 360]);
    expect(engine.weekday(today)).toBe(3);
  });
  it('spreads repeats over the week and counts one-off tasks apart', () => {
    const days = engine.week(
      [
        row({ title: 'daily', due: '2026-12-29', repeat: 'Daily', estimateMins: 10 }),
        row({ title: 'mondays', due: '2027-01-04', repeat: 'Weekly' }),
        row({ title: 'once', due: '2027-01-02', estimateMins: 45 }),
        row({ title: 'done', due: '2027-01-02', stage: 'Done' }),
      ],
      today,
    );
    expect(days.map((d) => [d.repeating, d.once, d.minutes])).toEqual([
      [1, 0, 10],
      [1, 0, 10],
      [1, 1, 55],
      [1, 0, 10],
      [2, 0, 10],
      [1, 0, 10],
      [1, 0, 10],
    ]);
  });
  it('shows a moved occurrence once', () => {
    const gym = read('Gym every mon');
    const moved = { ...gym, ...reschedule(gym, '2027-01-02') };
    expect(engine.daysOf(moved, today, '2027-01-12').map((d) => d.day)).toEqual([
      '2027-01-02',
      '2027-01-11',
    ]);
  });
});

describe('focus', () => {
  it('goes by the clock, however long the screen was locked', () => {
    const start = Date.UTC(2026, 11, 31, 9);
    const session = { at: start, before: 0 };
    expect(engine.elapsed(session, start + 25 * 60_000)).toBe(1_500_000);
    // Paused after ten minutes, started again an hour later, looked at five minutes after that.
    const again = { at: start + 70 * 60_000, before: 600_000 };
    expect(engine.elapsed(again, start + 75 * 60_000)).toBe(900_000);
    expect(engine.elapsed({ before: 600_000 }, start * 2)).toBe(600_000);
    expect([engine.clock(1_500_000), engine.clock(3_661_000), engine.clock(-5)]).toEqual([
      '25:00',
      '1:01:01',
      '00:00',
    ]);
  });
  it('adds minutes to a day and folds what is older than two years into months', () => {
    const spent = { '2024-11-05': 10, '2024-11-20': 15, '2024-12-31': 5, '2026-12-31': 20 };
    const next = engine.spend(spent, today, 25);
    expect(next).toEqual({ '2024-11-01': 25, '2024-12-31': 5, '2026-12-31': 45 });
    expect(engine.spend(undefined, today, 5)).toEqual({ [today]: 5 });
  });
  it('sorts the minutes by project', () => {
    const rows = [
      row({ title: 'a', project: 'Kitchen', spent: { [today]: 30, '2026-12-30': 20 } }),
      row({ title: 'b', spent: { [today]: 60, '2026-01-01': 500 } }),
    ];
    const range = { startDate: '2026-12-01', endDate: today };
    expect(engine.timeSpent(rows, range, (t) => t.project ?? 'No project')).toEqual({
      sessions: 3,
      rows: [
        { label: 'No project', minutes: 60 },
        { label: 'Kitchen', minutes: 50 },
      ],
    });
  });
});

describe('steps', () => {
  it('gives old steps the same names on every device, so two people can tick different ones', () => {
    const old = row({
      subtasks: [
        { title: 'A', done: false },
        { title: 'B', done: false },
      ],
    });
    const named = { ...old, payload: { ...old.payload, subtasks: engine.steps(old.payload) } };
    const tick = (at: number) => ({
      ...named,
      payload: {
        ...named.payload,
        subtasks: engine.steps(old.payload).map((s, i) => (i === at ? { ...s, done: true } : s)),
      },
    });
    const { next, clashes } = rebase(named, tick(0), { ...tick(1), revision: 2 });
    expect(clashes).toEqual([]);
    expect(next.payload.subtasks.map((s) => s.done)).toEqual([true, true]);
    expect(engine.moveStep(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });
});

describe('the capture line', () => {
  const ctx: CaptureContext = {
    today,
    timezone: 'Europe/Berlin',
    currency: 'EUR',
    spaceType: 'personal',
    weekStart: 'monday',
    index: [],
  };
  it('claims lines with a day, a repeat, a priority or a project', () => {
    for (const line of [
      'Pay rent fri',
      'Water plants every 3 days',
      'Tidy desk !high',
      'Order tiles /kitchen',
      'task anything at all',
    ])
      expect(match(line, ctx)?.pluginId, line).toBe('tasks');
  });
  it('leaves everything else alone', () => {
    for (const line of [
      'constructor',
      'slept 7.5h',
      'spent 12 on lunch today',
      'run 5km 30m',
      'Buy sun cream',
      'An idea for the garden #home',
      'met Sam yesterday',
      'read 20 pages today',
      'weight 72.4',
      'fri',
      'task ',
      'task tomorrow',
    ])
      expect(match(line, ctx), line).toBeNull();
  });
  it('shows on its chips and in the notice what is stored', async () => {
    const line = 'call bank fri 10:00 #admin !high 15m every month';
    const found = match(line, ctx);
    const words = ['Tomorrow 10:00', 'Every month on the 1st', 'High priority', '15 min', '#admin'];
    expect(found?.previewChips.map((c) => c.label)).toEqual(words);
    const server = new MemoryDocuments();
    const repo = new LocalDocuments('me', Promise.resolve(server), {
      status() {},
      refused: vi.fn(),
    });
    vi.useFakeTimers({ now: new Date('2026-12-31T10:00:00Z'), toFake: ['Date'] });
    const kept = await commit(
      {
        repo,
        spaceType: 'personal',
        spaceId: 'me',
        viewerUid: 'me',
        effectiveScope: 'full_edit',
        readOnly: false,
        timezone: 'Europe/Berlin',
        manifest,
      } as SpaceContext,
      found?.parsedPayload ?? {},
    );
    vi.useRealTimers();
    expect(kept).toMatchObject({ ok: true, label: ['call bank', ...words].join(' · ') });
    await new Promise((resolve) => setTimeout(resolve, 15));
    const [stored] = await server.page<Row>('users/me/modules/tasks/items');
    expect(stored?.payload).toMatchObject({
      due: '2027-01-01',
      at: '10:00',
      soon: '2027-01-01',
      repeat: 'Monthly',
      estimateMins: 15,
    });
  });
  it('leaves words of a part that is off in the title', () => {
    const off = { off: ['projects', 'estimates'] };
    expect(parse('Order tiles /kitchen 15m', today, [], off).title).toBe(
      'Order tiles /kitchen 15m',
    );
  });
});

describe('what other rooms ask', () => {
  const rows = [
    row({ title: 'Tiles', project: 'Kitchen', tags: ['home'], due: today, at: '10:00' }),
    row({
      title: 'Bins',
      due: '2027-01-05',
      repeat: 'Weekly',
      tags: ['home'],
      activity: { '2026-12-22': 1, '2026-12-29': 1 },
      spent: { '2026-12-29': 25 },
    }),
    row({
      title: 'Lamp',
      project: 'kitchen',
      stage: 'Done',
      activity: { '2026-12-29': 1 },
      links: [
        {
          targetPlugin: 'travel',
          targetId: 'trip',
          label: 'Trip',
          uri: 'trifena://users/me/travel/items/trip',
        },
      ],
    }),
  ];
  const ctx = {
    spaceType: 'personal',
    spaceId: 'me',
    viewerUid: 'me',
    effectiveScope: 'full_edit',
    readOnly: false,
    timezone: 'Europe/Berlin',
    records: { tasks: rows },
    complete: { tasks: true },
  } as unknown as SpaceContext;
  const december = { startDate: '2026-12-01', endDate: '2026-12-31' };
  it('measures all, a tag and a project', async () => {
    const value = async (id: string) =>
      (await insights.readMetric?.(ctx, id, december))?.value ?? null;
    expect((await insights.metrics?.(ctx))?.map((m) => m.id)).toEqual([
      'done',
      'tag:home',
      'project:kitchen',
    ]);
    // By hand: two weeks of bins and one lamp.
    expect(await value('done')).toBe(3);
    expect(await value('tag:home')).toBe(2);
    expect(await value('project:kitchen')).toBe(1);
    expect(await value('nothing')).toBeNull();
  });
  it('still finds what a goal follows when there are more tags than the list shows', async () => {
    const tags = Array.from({ length: 40 }, (_, i) => `t${i + 10}`);
    const first = rows[0] as Row;
    const many = { ...first, payload: { ...first.payload, tags } };
    const c = { ...ctx, records: { tasks: [many] } } as unknown as SpaceContext;
    const ids = async (only?: string) => (await insights.metrics?.(c, only))?.map((m) => m.id);
    expect(await ids()).not.toContain('tag:t49');
    expect(await ids('tag:t49')).toContain('tag:t49');
  });
  it('draws finished tasks and minutes of focus', async () => {
    const [done, focus] = await insights.series(ctx, december);
    expect(done?.points).toEqual([
      { date: '2026-12-22', value: 1 },
      { date: '2026-12-29', value: 2 },
    ]);
    expect(done?.usual).toBe(0);
    expect([focus?.seriesId, focus?.points]).toEqual([
      'tasks.focus',
      [{ date: '2026-12-29', value: 25 }],
    ]);
  });
  it('shows due days and finished days on The River', async () => {
    const events = await insights.timeline?.(ctx, { ...december, endDate: '2027-01-31' });
    expect(events?.map((e) => [e.title, e.date, e.kind, e.at])).toEqual([
      ['Tiles', today, 'schedule', '10:00'],
      ['Bins', '2027-01-05', 'schedule', undefined],
      ['Bins', '2026-12-22', 'log', undefined],
      ['Bins', '2026-12-29', 'log', undefined],
      ['Lamp', '2026-12-29', 'log', undefined],
    ]);
  });
  it('answers about a tag, a record and a day, and stays quiet otherwise', async () => {
    const say = async (about: Parameters<NonNullable<typeof insights.facts>>[1]['about']) =>
      (await insights.facts?.(ctx, { about }))?.map((f) => `${f.label}: ${f.formatted}`);
    expect(await say({ tag: 'home' })).toEqual(['Tasks: 2 open, 2 finished']);
    expect(await say({ uri: 'trifena://users/me/travel/items/trip' })).toEqual([
      'Tasks: 1 finished',
    ]);
    expect(await say({ day: '2026-12-29' })).toEqual(['2 tasks finished: Bins, Lamp']);
    expect(await say({ tag: 'none' })).toEqual([]);
  });
  it('writes one line for each task into a spreadsheet', async () => {
    const [file] = (await insights.exportCsv?.(ctx)) ?? [];
    expect(file?.filename).toBe('trifena-tasks.csv');
    expect(file?.csvContent.split(/\r?\n/).filter(Boolean)).toHaveLength(4);
    expect(file?.csvContent).toMatch(/Bins,Inbox.*Every week/);
  });
  it('finds every task of a day among four hundred', () => {
    const many = Array.from({ length: 400 }, (_, i) =>
      row({ title: `t${i}`, due: add(today, (i % 40) - 20), stage: i % 4 ? 'Inbox' : 'Done' }),
    );
    // By hand: 400 / 40 = 10 due on each day, and every fourth of them is finished.
    const wanted = many.filter((r) => (r.payload.due ?? '') === today);
    expect(wanted).toHaveLength(10);
    const open = wanted.filter((r) => r.payload.stage !== 'Done').length;
    const { now, carried } = engine.sheet(many, today);
    expect([now.length, carried.length]).toEqual([open, 150]);
    expect(listDaysLocalDate(add(today, -20), today)).toHaveLength(21);
  });
});
