import { makeItem } from '@core/data/item';
import {
  ageWords,
  byNeed,
  careOf,
  careWords,
  countOnce,
  donePatch,
  freshnessScore,
  type HomeEntry,
  type Marks,
  mayShare,
  movePatch,
  type Paid,
  paidFor,
  pastOf,
  type Row,
  removePatch,
  rhythmFields,
  rhythmWords,
  roomState,
  roomsOf,
  sharesOf,
  tagOf,
  totals,
  turnAfter,
  unproven,
  warrantyEnds,
  warrantyWords,
  whose,
  workKey,
  yearOf,
} from '@plugins/home/engine';
import { dueOf, nextAfter, skipTo, soonOf, usualDays } from '@plugins/home/rhythm';
import { starters } from '@plugins/home/starters';
import { describe, expect, it } from 'vitest';

const today = '2026-06-10';
const entry = (payload: Partial<HomeEntry>): HomeEntry => ({
  kind: 'chore',
  title: 'Descale the kettle',
  room: 'Kitchen',
  body: '',
  tags: [],
  links: [],
  activity: {},
  ...payload,
});
const row = (payload: Partial<HomeEntry>, id?: string): Row => {
  const item = makeItem('me', entry(payload));
  return id ? { ...item, id } : item;
};

describe('a rhythm', () => {
  it('counts from the last time, in days, weeks, months and years', () => {
    // 1 May has 30 days after it: 45 days later is 15 June.
    expect(nextAfter({ every: { n: 45, unit: 'day' } }, '2026-05-01')).toBe('2026-06-15');
    expect(nextAfter({ every: { n: 2, unit: 'week' } }, '2026-05-01')).toBe('2026-05-15');
    expect(nextAfter({ every: { n: 1, unit: 'month' } }, '2026-01-31')).toBe('2026-02-28');
    expect(nextAfter({ every: { n: 5, unit: 'year' } }, '2024-02-29')).toBe('2029-02-28');
  });
  it('reads the days that earlier versions wrote', () => {
    expect(nextAfter({ cadenceDays: 60 }, '2026-04-01')).toBe('2026-05-31');
    expect(usualDays({ cadenceDays: 60 })).toBe(60);
    expect(usualDays({})).toBe(14);
    expect(rhythmWords({ cadenceDays: 60 })).toBe('Every 60 days');
  });
  it('lets an October job done in September count for October', () => {
    const october = { fixed: { m: 10, d: 1 } };
    expect(nextAfter(october, '2026-09-20')).toBe('2027-10-01');
    expect(nextAfter(october, '2026-11-15')).toBe('2027-10-01');
    expect(nextAfter(october, '2026-10-01')).toBe('2027-10-01');
    // Too early to be this year's service.
    expect(nextAfter(october, '2026-05-02')).toBe('2026-10-01');
  });
  it('knows chosen months, and any day in them is on time', () => {
    const gutters = { months: [11, 4] };
    expect(nextAfter(gutters, '2026-04-20')).toBe('2026-11-01');
    expect(nextAfter(gutters, '2026-11-28')).toBe('2027-04-01');
    expect(nextAfter(gutters, '2026-03-25')).toBe('2026-11-01');
    expect(usualDays(gutters)).toBe(183);
    expect(rhythmWords(gutters)).toBe('In April and November');
    expect(rhythmWords({ months: [10] })).toBe('Each October');
    expect(rhythmWords({ fixed: { m: 10, d: 1 } })).toBe('Each year on 1 October');
  });
  it('keeps 29 February in years without one', () => {
    expect(nextAfter({ fixed: { m: 2, d: 29 } }, '2026-06-01')).toBe('2027-02-28');
  });
  it('waits for a first date and for a later one', () => {
    expect(dueOf({ every: { n: 1, unit: 'week' } })).toBeUndefined();
    expect(dueOf({ snoozeUntil: '2026-07-01' })).toBe('2026-07-01');
    const put = { cadenceDays: 30, lastDone: '2026-05-01', snoozeUntil: '2026-06-20' };
    expect(dueOf(put)).toBe('2026-06-20');
    // An older app marked it done meanwhile and knows nothing of the later date.
    expect(dueOf({ ...put, lastDone: '2026-06-05' })).toBe('2026-07-05');
  });
  it('skips one time without losing the rhythm', () => {
    expect(skipTo({ cadenceDays: 7, lastDone: '2026-06-01' }, today)).toBe('2026-06-15');
    expect(skipTo({ cadenceDays: 60, lastDone: '2026-03-01' }, today)).toBe('2026-06-29');
    expect(skipTo({ months: [6], lastDone: '2025-06-04' }, today)).toBe('2027-06-01');
    expect(skipTo({ every: { n: 1, unit: 'month' } }, today)).toBe('2026-07-10');
  });
  it('stores what earlier versions can read next to it', () => {
    expect(rhythmFields({ every: { n: 3, unit: 'month' } })).toEqual({
      cadenceDays: 91,
      every: { n: 3, unit: 'month' },
      months: undefined,
      fixed: undefined,
    });
    expect(rhythmFields({ every: { n: 9, unit: 'year' } }).cadenceDays).toBe(1825);
    expect(rhythmFields({ months: [10, 4], every: { n: 1, unit: 'day' } })).toMatchObject({
      cadenceDays: 183,
      months: [4, 10],
      every: undefined,
    });
  });
});

describe('the day a record wants to be seen', () => {
  it('is the due day of a chore', () => {
    expect(soonOf(entry({ cadenceDays: 45, lastDone: '2026-05-01' }), today)).toBe('2026-06-15');
    expect(soonOf(entry({ cadenceDays: 7, lastDone: '2026-05-01' }), today)).toBe('2026-05-08');
    expect(soonOf(entry({ notYet: true }), today)).toBeUndefined();
  });
  it('is two months before a warranty ends, until it has ended', () => {
    const thing = entry({ kind: 'asset', warrantyUntil: '2026-08-01' });
    expect(soonOf(thing, today)).toBe('2026-06-02');
    expect(soonOf(thing, '2026-08-01')).toBe('2026-06-02');
    expect(soonOf(thing, '2026-08-02')).toBeUndefined();
    expect(soonOf(entry({ kind: 'asset', warrantyUntil: 'two years' }), today)).toBeUndefined();
    expect(soonOf(entry({ kind: 'asset' }), today)).toBeUndefined();
  });
});

describe('one chore on one day', () => {
  const care = (p: Partial<HomeEntry>) => careOf(row(p), today);
  const words = (p: Partial<HomeEntry>) => careWords(care(p), today);
  it('says how it stands, without blame', () => {
    expect(words({ cadenceDays: 60, lastDone: '2026-03-30' })).toBe(
      'Ready for care, due 12 days ago',
    );
    expect(words({ cadenceDays: 10, lastDone: '2026-05-31' })).toBe('Ready for care today');
    expect(words({ cadenceDays: 10, lastDone: '2026-06-01' })).toBe('Next in 1 day');
    expect(words({ cadenceDays: 14, lastDone: today })).toBe('Done today, again in 14 days');
    expect(words({ every: { n: 1, unit: 'year' }, lastDone: '2026-03-02' })).toBe(
      'Next on 2 March 2027',
    );
    expect(words({ months: [10], lastDone: '2025-10-04' })).toBe('Next in October 2026');
    expect(words({ months: [6], lastDone: '2025-06-04' })).toBe('Ready for care this month');
    expect(words({ months: [5], lastDone: '2025-05-04' })).toBe('Ready for care, due 40 days ago');
  });
  it('tells never done apart from late', () => {
    expect(words({ notYet: true })).toBe('Not yet done');
    expect(words({ notYet: true, snoozeUntil: '2026-06-22' })).toBe('First time in 12 days');
    expect(words({ notYet: true, snoozeUntil: '2026-06-01' })).toBe('Ready for care, not yet done');
    expect(care({ notYet: true }).since).toBeNull();
  });
  it('names a later date that someone chose', () => {
    const p = { cadenceDays: 30, lastDone: '2026-05-01', snoozeUntil: '2026-06-20' };
    expect(words(p)).toBe('Put off until 20 June');
    expect(care(p).put).toBe(true);
  });
  it('puts what is late in its own rhythm first, then never done, then the next', () => {
    const cares = [
      care({ title: 'later', cadenceDays: 30, lastDone: '2026-06-01' }),
      care({ title: 'never', notYet: true }),
      care({ title: 'yearly, 30 days late', cadenceDays: 365, lastDone: '2025-05-11' }),
      care({ title: 'weekly, 7 days late', cadenceDays: 7, lastDone: '2026-05-27' }),
      care({ title: 'soon', cadenceDays: 10, lastDone: '2026-06-01' }),
    ];
    expect(cares.sort(byNeed).map((c) => c.item.payload.title)).toEqual([
      'weekly, 7 days late',
      'yearly, 30 days late',
      'never',
      'soon',
      'later',
    ]);
  });
  it('keeps the scale of earlier versions', () => {
    expect(freshnessScore('2026-06-03', 14, today)).toEqual({ pct: 50, elapsed: 7, due: false });
    expect(freshnessScore(undefined, 14, today)).toEqual({ pct: 0, elapsed: 14, due: true });
  });
});

describe('done, moved and taken back', () => {
  const sweep = entry({
    every: { n: 5, unit: 'year' },
    cadenceDays: 1825,
    lastDone: '2021-06-01',
    activity: { '2021-06-01': 1 },
  });
  const after = (p: HomeEntry, patch: Partial<HomeEntry>) => ({ ...p, ...patch });
  it('brings a five-year chore back after a slip', () => {
    expect(dueOf(sweep)).toBe('2026-06-01');
    const slipped = after(sweep, donePatch(sweep, { day: today, active: [] }));
    expect(dueOf(slipped)).toBe('2031-06-10');
    const back = after(slipped, removePatch(slipped, today, '2021-06-01'));
    expect(back.lastDone).toBe('2021-06-01');
    expect(back.activity).toEqual({ '2021-06-01': 1 });
    expect(dueOf(back)).toBe('2026-06-01');
  });
  it('remembers a last time that was only written into the form', () => {
    const p = entry({ cadenceDays: 30, lastDone: '2026-05-01' });
    const done = after(p, donePatch(p, { day: today, active: [] }));
    expect(removePatch(done, today, '2026-05-01').lastDone).toBe('2026-05-01');
    expect(removePatch(done, today)).toEqual({
      activity: {},
      lastDone: undefined,
      notYet: true,
    });
  });
  it('adds an earlier day without turning the clock back', () => {
    const p = entry({
      lastDone: '2026-06-08',
      activity: { '2026-06-08': 1 },
      snoozeUntil: '2026-07-01',
    });
    const patch = donePatch(p, { day: '2026-06-02', who: 'bea', active: ['me', 'bea'] });
    expect(patch.lastDone).toBe('2026-06-08');
    expect(patch).not.toHaveProperty('snoozeUntil');
    expect(patch).not.toHaveProperty('lastBy');
    expect(patch.activity).toEqual({ '2026-06-08': 1, '2026-06-02': 1 });
  });
  it('clears a first date and "not yet" with the first time', () => {
    const p = entry({ notYet: true, snoozeUntil: '2026-06-01' });
    const patch = donePatch(p, { day: today, active: [] });
    expect(patch).toMatchObject({ lastDone: today, activity: { [today]: 1 } });
    expect(patch).toHaveProperty('notYet', undefined);
    expect(patch).toHaveProperty('snoozeUntil', undefined);
  });
  it('moves one time to another day and keeps the other of that day', () => {
    const p = entry({ lastDone: today, activity: { [today]: 2 } });
    expect(movePatch(p, today, '2026-06-08')).toMatchObject({
      activity: { [today]: 1, '2026-06-08': 1 },
      lastDone: today,
    });
    const once = entry({ lastDone: today, activity: { [today]: 1 } });
    expect(movePatch(once, today, '2026-06-08').lastDone).toBe('2026-06-08');
  });
  it('touches only what a helper may change', () => {
    const p = entry({ turns: ['me', 'bea'], turn: 'me', snoozeUntil: '2026-06-01', notYet: true });
    const allowed = ['lastDone', 'lastBy', 'activity', 'soon', 'snoozeUntil', 'notYet', 'turn'];
    for (const name of Object.keys(donePatch(p, { day: today, who: 'me', active: ['me', 'bea'] })))
      expect(allowed).toContain(name);
  });
});

describe('turns', () => {
  const p = { turns: ['a', 'b', 'c'], turn: 'b' };
  it('go round, and help does not cost anybody a turn', () => {
    const all = ['a', 'b', 'c'];
    expect(whose(p, all)).toBe('b');
    expect(turnAfter(p, 'b', all)).toBe('c');
    expect(turnAfter({ ...p, turn: 'c' }, 'c', all)).toBe('a');
    expect(turnAfter(p, 'a', all)).toBe('b');
  });
  it('pass over someone who left', () => {
    expect(whose(p, ['a', 'c'])).toBe('c');
    expect(turnAfter(p, 'c', ['a', 'c'])).toBe('a');
    expect(whose(p, [])).toBeUndefined();
    expect(turnAfter(p, 'x', ['a'])).toBe('a');
    expect(whose({ turns: ['a', 'b'], turn: 'gone' }, ['b'])).toBe('b');
  });
  it('belong to one person, or to anyone', () => {
    expect(whose({ assignee: 'a' }, ['a'])).toBe('a');
    expect(whose({ assignee: 'a' }, ['b'])).toBeUndefined();
    expect(whose({}, ['a'])).toBeUndefined();
    expect(turnAfter({ assignee: 'a' }, 'a', ['a'])).toBeUndefined();
  });
});

describe('history', () => {
  const kettle = row({ activity: { '2026-04-01': 1, '2026-06-01': 2 } }, 'kettle');
  const boiler = row({ kind: 'asset', title: 'Boiler' }, 'boiler-1');
  const marks: Marks = {
    [workKey('kettle', '2026-06-01', 'x1')]: { by: 'me', kind: 'done', mins: 20 },
    [workKey('kettle', '2026-05-01', 'x2')]: { by: 'me', kind: 'skip' },
    [workKey('boiler-1', '2026-05-20', 'x3')]: {
      by: 'me',
      kind: 'repair',
      minor: 18_000,
      currency: 'EUR',
      line: 'New pump',
    },
    [workKey('gone', '2026-05-20', 'x4')]: { by: 'me', kind: 'done' },
    share_me: { by: 'me', kind: 'share', on: true },
  };
  it('puts what is only a count next to what is known better', () => {
    const past = pastOf([kettle, boiler], marks);
    expect(past.map((x) => [x.of.id, x.day, x.work.kind, x.times])).toEqual([
      ['kettle', '2026-06-01', 'done', undefined],
      ['kettle', '2026-06-01', 'done', 1],
      ['boiler-1', '2026-05-20', 'repair', undefined],
      ['kettle', '2026-05-01', 'skip', undefined],
      ['kettle', '2026-04-01', 'done', 1],
    ]);
  });
  it('asks only about chores that were never touched after the day they were added', () => {
    const made = { createdAt: '2026-05-04T22:30:00.000Z' };
    const added = { lastDone: '2026-05-05', activity: { '2026-05-05': 1 } };
    const old = { ...row(added, 'old'), ...made };
    const rows = [
      old,
      { ...row({ ...added, activity: { '2026-05-05': 2 } }, 'twice'), ...made },
      { ...row({ ...added, kind: 'asset' }, 'thing'), ...made },
      { ...row({ lastDone: '2026-05-05' }, 'form'), ...made },
      { ...row(added, 'marked'), ...made },
      { ...row({ lastDone: today, activity: { '2026-05-05': 1, [today]: 1 } }, 'used'), ...made },
    ];
    const known: Marks = { [workKey('marked', '2026-05-05', 'a')]: { by: 'me', kind: 'done' } };
    // Half past midnight in Berlin, still the day before in London.
    expect(unproven(rows, known, 'Europe/Berlin').map((r) => r.id)).toEqual(['old']);
    expect(unproven(rows, known, 'UTC')).toEqual([]);
    expect(unproven(rows, known, 'Europe/Berlin', '2026-05-06')).toEqual([]);
  });
  it('shares are counted for whoever did it, not whoever wrote it down', () => {
    const past = pastOf([kettle], {
      [workKey('kettle', '2026-06-01', 'a')]: { by: 'me', kind: 'done', mins: 20 },
      [workKey('kettle', '2026-06-02', 'b')]: { by: 'me', who: 'bea', kind: 'done', mins: 5 },
      [workKey('kettle', '2026-01-01', 'c')]: { by: 'me', kind: 'done', mins: 90 },
      [workKey('kettle', '2026-06-03', 'd')]: { by: 'me', kind: 'skip' },
    });
    expect(sharesOf(past, '2026-03-12', ['bea', 'me', 'cleo'])).toEqual([
      { uid: 'bea', times: 1, mins: 5 },
      { uid: 'me', times: 1, mins: 20 },
      { uid: 'cleo', times: 0, mins: 0 },
    ]);
  });
  it('shows shares only when the owner said so', () => {
    expect(mayShare(marks, 'me')).toBe(true);
    expect(mayShare(marks, 'bea')).toBe(false);
    expect(mayShare({ share_bea: { by: 'me', kind: 'share', on: true } }, 'bea')).toBe(false);
    expect(mayShare({ share_me: { by: 'me', kind: 'share', on: false } }, 'me')).toBe(false);
    expect(mayShare(marks, undefined)).toBe(false);
  });
});

describe('the year', () => {
  it('holds what was done and what is due, and leaves out weekly work', () => {
    const cares = [
      row({
        title: 'Oven',
        cadenceDays: 90,
        lastDone: '2026-05-01',
        activity: { '2026-05-01': 1 },
      }),
      row({ title: 'Gutters', months: [4, 11], lastDone: '2025-11-03' }),
      row({ title: 'Plants', cadenceDays: 7, lastDone: '2026-06-01' }),
    ].map((r) => careOf(r, today));
    const jobs = yearOf(cares, '2026-03-01', '2027-02-28', today);
    expect(jobs.map((j) => [j.title, j.day, j.done])).toEqual([
      ['Oven', '2026-05-01', true],
      // April has passed, so it is work of this month. Done in June it is next due in November.
      ['Gutters', '2026-06-10', false],
      ['Oven', '2026-07-30', false],
      ['Oven', '2026-10-28', false],
      ['Gutters', '2026-11-01', false],
      ['Oven', '2027-01-26', false],
    ]);
  });
});

describe('rooms', () => {
  const rows = [
    row({ room: 'Kitchen', title: 'a' }),
    row({ room: 'kitchen ', title: 'b' }),
    row({ room: 'Kitchen', title: 'c' }),
    row({ room: 'Bad', title: 'd' }),
    row({ room: 'Attic', title: 'e' }),
  ];
  it('are the same however they are written', () => {
    expect(roomsOf(rows).map((r) => [r.name, r.items.length, r.spellings])).toEqual([
      ['Attic', 1, ['Attic']],
      ['Bad', 1, ['Bad']],
      ['Kitchen', 3, ['Kitchen', 'kitchen ']],
    ]);
  });
  it('stand in the order someone chose, also when empty', () => {
    expect(roomsOf(rows, ['KITCHEN', 'Cellar']).map((r) => [r.name, r.items.length])).toEqual([
      ['KITCHEN', 3],
      ['Cellar', 0],
      ['Attic', 1],
      ['Bad', 1],
    ]);
  });
  it('are as fresh as what is in them', () => {
    const cares = [
      row({ cadenceDays: 10, lastDone: '2026-06-05' }),
      row({ cadenceDays: 10, lastDone: today }),
      row({ cadenceDays: 10, lastDone: '2026-05-01' }),
      row({ notYet: true }),
    ].map((r) => careOf(r, today));
    // Half, full, empty and never: 1.5 of 4.
    expect(roomState(cares)).toEqual({ ready: 1, fresh: 0.375 });
    expect(roomState([])).toEqual({ ready: 0, fresh: 1 });
  });
});

describe('things', () => {
  it('have an age, a warranty and a tag', () => {
    expect(ageWords('2019-06-11', today)).toBe('6 years');
    expect(ageWords('2026-03-10', today)).toBe('3 months');
    expect(ageWords('2026-05-20', today)).toBe('less than a month');
    expect(ageWords('2027-01-01', today)).toBeUndefined();
    expect(warrantyWords('2026-06-09', today)).toMatch(/^Ended /);
    expect(warrantyWords('2026-06-22', today)).toMatch(/12 days left$/);
    expect(warrantyWords('about 2030', today)).toBe('about 2030');
    expect(tagOf('Washing machine (Bosch)')).toBe('washing-machine-bosch');
    expect(tagOf('சலவை இயந்திரம்')).toBe('சலவை-இயந்திரம்');
    expect(warrantyEnds(entry({ kind: 'asset', warrantyUntil: '2026-08-09' }), today)).toBe(true);
    expect(warrantyEnds(entry({ kind: 'asset', warrantyUntil: '2026-08-10' }), today)).toBe(false);
  });
  const boiler = row(
    { kind: 'asset', title: 'Boiler', minor: 120_000, currency: 'EUR', purchaseDate: '2019-05-02' },
    'boiler',
  );
  const past = pastOf([boiler], {
    [workKey('boiler', '2026-05-20', 'a')]: {
      by: 'me',
      kind: 'repair',
      minor: 18_000,
      currency: 'EUR',
      line: 'New pump',
    },
    [workKey('boiler', '2025-05-20', 'b')]: {
      by: 'me',
      kind: 'done',
      minor: 8_900,
      currency: 'EUR',
    },
    [workKey('boiler', '2024-05-20', 'c')]: {
      by: 'me',
      kind: 'done',
      minor: 8_900,
      currency: 'EUR',
    },
  });
  const entryOf = (id: string, minor: number, day: string, currency = 'EUR'): Paid => ({
    id,
    title: id,
    minor,
    currency,
    day,
  });
  const total = (paid: Paid[]) => totals(paid);
  it('cost what was noted, by hand 1,200 + 180 + 89 + 89', () => {
    expect(total(paidFor(boiler, past))).toEqual([{ minor: 155_800, currency: 'EUR' }]);
  });
  it('count a cost once when it went to Money', () => {
    const noted = paidFor(boiler, past);
    const { all } = countOnce(noted, [
      entryOf('pump', 18_000, '2026-05-22'),
      entryOf('service', 8_900, '2025-05-20'),
    ]);
    expect(total(all)).toEqual([{ minor: 155_800, currency: 'EUR' }]);
    expect(all.filter((p) => p.ledger).map((p) => p.day)).toEqual(['2026-05-20', '2025-05-20']);
  });
  it('follow Money when the amount was corrected there, and add what only Money knows', () => {
    const { all } = countOnce(paidFor(boiler, past), [
      entryOf('pump', 18_450, '2026-05-20'),
      entryOf('valve', 2_000, '2026-01-10'),
      entryOf('abroad', 500, '2026-05-20', 'CHF'),
    ]);
    // 155,800 with 450 more for the pump, and the valve.
    expect(total(all)).toEqual([
      { minor: 158_250, currency: 'EUR' },
      { minor: 500, currency: 'CHF' },
    ]);
  });
  it('pair two equal costs with two entries', () => {
    const twice = [entryOf('a', 500, '2026-05-01'), entryOf('b', 500, '2026-05-01')];
    const { all } = countOnce(twice, [entryOf('x', 500, '2026-05-01')]);
    expect(total(all)).toEqual([{ minor: 1000, currency: 'EUR' }]);
    expect(all.filter((p) => p.ledger)).toHaveLength(1);
  });
});

it('suggestions have a readable rhythm each', () => {
  const all = Object.values(starters).flat();
  expect(all.length).toBeGreaterThan(30);
  for (const idea of all) {
    expect(idea.title && idea.room).toBeTruthy();
    expect(rhythmWords(idea)).toMatch(/^(Every|Each|In) \S/);
    expect(usualDays(idea)).toBeGreaterThan(0);
  }
  expect(starters['A house'].find((i) => i.room === 'Roof')?.months).toEqual([4, 11]);
});
