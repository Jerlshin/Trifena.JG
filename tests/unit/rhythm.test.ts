import { type Item, makeItem } from '@core/data/items';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { TimelineEvent } from '@core/plugins/types';
import {
  bookedOn,
  countWords,
  crossing,
  daysOf,
  distance,
  dragged,
  ending,
  freeOn,
  fullness,
  type Happening,
  happeningsIn,
  inWords,
  isOver,
  lengthWords,
  lightestWeek,
  minutesBetween,
  minutesByTag,
  namesZone,
  nextOf,
  quarterOf,
  type RhythmEntry,
  repeatWords,
  retimed,
  roomFor,
  shown,
  soon,
  spanWords,
  takeOut,
  thereWords,
  timed,
  timeWords,
  timingOf,
  toPlan,
  untilWords,
} from '@plugins/rhythm/engine';
import { addDaysLocalDate as add, assertLocalDate as day } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

const home = 'Europe/Berlin';
const entry = (more: Partial<RhythmEntry> = {}): RhythmEntry => ({
  kind: 'event',
  title: 'Choir',
  date: day('2026-06-18'),
  body: '',
  tags: [],
  links: [],
  activity: {},
  ...more,
});
const row = (more: Partial<RhythmEntry> = {}): Item<RhythmEntry> => makeItem('me', entry(more));
const on = (rows: Item<RhythmEntry>[], from: string, to = from, zone = home) =>
  happeningsIn(rows, day(from), day(to), zone);
const brief = (list: Happening[]) =>
  list.map((h) => [h.day, h.time ?? '', h.endDay, h.endTime ?? '', h.minutes]);
const schema = createDefaultPluginRegistry().getById('rhythm')?.payloadSchema;
const valid = (e: RhythmEntry) => schema?.safeParse(e).success;

describe('an entry written by an earlier version', () => {
  const old = {
    ...entry({ time: '16:30', durationMins: 90, repeatYearly: true, areaId: 'growth' }),
    activity: { '2026-06-18': 1 },
  };
  it('still parses and reads the same', () => {
    expect(valid(old)).toBe(true);
    expect(brief(on([makeItem('me', old)], '2027-06-18'))).toEqual([
      ['2027-06-18', '16:30', '2027-06-18', '18:00', 90],
    ]);
  });
  it('comes through the form without a change', () => {
    expect(JSON.parse(JSON.stringify(retimed(old, timingOf(old), home)))).toEqual({
      ...old,
      end: '18:00',
    });
    const plain = entry({ activity: { '2026-06-18': 1 } });
    expect(JSON.parse(JSON.stringify(retimed(plain, timingOf(plain), home)))).toEqual(plain);
  });
  it('keeps a leap day on the 28th in ordinary years', () => {
    const leap = entry({ date: day('2024-02-29'), repeatYearly: true });
    expect(soon(leap, '2025-01-10')).toBe('2025-02-28');
    expect(soon(leap, '2028-01-10')).toBe('2028-02-29');
  });
});

describe('the day an entry wants to be seen', () => {
  it('is the next one, and none once it is over', () => {
    expect(soon(entry(), '2026-06-18')).toBe('2026-06-18');
    expect(soon(entry(), '2026-06-19')).toBeUndefined();
    const wedding = entry({ date: day('2019-11-30'), repeatYearly: true });
    expect(soon(wedding, '2026-11-30')).toBe('2026-11-30');
    expect(soon(wedding, '2026-12-01')).toBe('2027-11-30');
  });
  it('stays on the first day while something longer goes on', () => {
    const trip = entry({ endDate: day('2026-06-21') });
    expect(soon(trip, '2026-06-20')).toBe('2026-06-18');
    expect(soon(trip, '2026-06-22')).toBeUndefined();
  });
  it('ends with the series and passes over left out days', () => {
    const weekly = entry({
      every: { n: 1, unit: 'week', until: day('2026-07-02') },
      skip: [day('2026-06-25')],
    });
    expect(soon(weekly, '2026-06-19')).toBe('2026-07-02');
    expect(soon(weekly, '2026-07-03')).toBeUndefined();
  });
  it('counts in the days of the person who saved it', () => {
    // 20:00 in New York is 02:00 on the next morning in Berlin.
    const late = entry(
      timed({ day: day('2026-06-17'), time: '20:00', tz: 'America/New_York' }, home),
    );
    expect(late).toMatchObject({ date: '2026-06-18', time: '02:00', own: { time: '20:00' } });
    expect(soon({ ...late, every: { n: 1, unit: 'week' } }, '2026-06-18')).toBe('2026-06-18');
    expect(soon({ ...late, every: { n: 1, unit: 'week' } }, '2026-06-19')).toBe('2026-06-25');
  });
});

describe('how something comes back', () => {
  it('knows the second Tuesday', () => {
    const e = entry({
      date: day('2026-06-09'),
      every: { n: 1, unit: 'month', nth: { week: 2, day: 1 } },
    });
    expect(daysOf(e, day('2026-06-01'), day('2026-09-30'))).toEqual([
      '2026-06-09',
      '2026-07-14',
      '2026-08-11',
      '2026-09-08',
    ]);
    expect(repeatWords(e)).toBe('Every month on the second Tuesday');
  });
  it('stops at 750 dates in one stretch', () => {
    const e = entry({ every: { n: 1, unit: 'day' } });
    expect(daysOf(e, day('2026-01-01'), day('2036-01-01'))).toHaveLength(750);
  });
  it('appears in every year of a range, never before the first', () => {
    const e = entry({ date: day('2025-03-02'), repeatYearly: true });
    expect(daysOf(e, day('2024-01-01'), day('2026-12-31'))).toEqual(['2025-03-02', '2026-03-02']);
  });
});

describe('time zones', () => {
  it('shows a New York morning in the afternoon, and 5 hours apart while only one side has summer time', () => {
    const call = row(
      timed({ day: day('2026-03-02'), time: '09:00', end: '10:00', tz: 'America/New_York' }, home),
    );
    call.payload.every = { n: 1, unit: 'week' };
    // The United States change their clocks on 8 March 2026 and Europe on 29 March.
    expect(on([call], '2026-03-02', '2026-04-06').map((h) => [h.day, h.time, h.endTime])).toEqual([
      ['2026-03-02', '15:00', '16:00'],
      ['2026-03-09', '14:00', '15:00'],
      ['2026-03-16', '14:00', '15:00'],
      ['2026-03-23', '14:00', '15:00'],
      ['2026-03-30', '15:00', '16:00'],
      ['2026-04-06', '15:00', '16:00'],
    ]);
    const [first] = on([call], '2026-03-02');
    expect(first && thereWords(first)).toBe('09:00 in New York');
  });
  it('gets the half hours of India right', () => {
    const e = row(
      timed({ day: day('2026-06-18'), time: '18:00', end: '19:15', tz: 'Asia/Kolkata' }, home),
    );
    expect(brief(on([e], '2026-06-18'))).toEqual([
      ['2026-06-18', '14:30', '2026-06-18', '15:45', 75],
    ]);
  });
  it('finds what falls on another day here than there', () => {
    const e = row(
      timed({ day: day('2026-06-17'), time: '22:30', end: '23:30', tz: 'America/New_York' }, home),
    );
    expect(on([e], '2026-06-17')).toEqual([]);
    const [h] = on([e], '2026-06-18');
    expect(h).toMatchObject({ day: '2026-06-18', time: '04:30', of: '2026-06-17' });
    expect(h && thereWords(h, 'en-GB')).toBe('Wed 22:30 in New York');
  });
  it('keeps the writer’s zone in a circle, where someone else may read another clock', () => {
    const shared = timed({ day: day('2026-06-18'), time: '19:00' }, home, true);
    expect(shared).toEqual({ date: '2026-06-18', time: '19:00', tz: home });
    expect(brief(on([row(shared)], '2026-06-18', '2026-06-18', 'Europe/London'))[0]?.[1]).toBe(
      '18:00',
    );
    expect(timed({ day: day('2026-06-18'), time: '19:00' }, home)).toEqual({
      date: '2026-06-18',
      time: '19:00',
    });
  });
  it('says nothing about a zone when both clocks show the same', () => {
    const e = row(timed({ day: day('2026-06-18'), time: '19:00', tz: 'Europe/Paris' }, home));
    const [h] = on([e], '2026-06-18');
    expect(h?.there).toBeUndefined();
  });
});

describe('over midnight and over days', () => {
  it('ends on the next morning', () => {
    const e = timed({ day: day('2026-06-18'), time: '22:00', end: '01:30' }, home);
    expect(e).toEqual({
      date: '2026-06-18',
      time: '22:00',
      end: '01:30',
      endDate: '2026-06-19',
      durationMins: 210,
    });
    const [h] = on([row(e)], '2026-06-18');
    expect(h && [timeWords(h), timeWords(h, day('2026-06-19'))]).toEqual([
      'From 22:00',
      'Until 01:30',
    ]);
  });
  it('does not touch the day that begins when it ends', () => {
    const e = row(timed({ day: day('2026-06-18'), time: '20:00', end: '00:00' }, home));
    expect(brief(on([e], '2026-06-18'))).toEqual([
      ['2026-06-18', '20:00', '2026-06-18', '00:00', 240],
    ]);
    expect(on([e], '2026-06-19')).toEqual([]);
  });
  it('covers every day of a trip', () => {
    const trip = row({ endDate: day('2026-06-21') });
    for (const d of ['2026-06-18', '2026-06-20', '2026-06-21'])
      expect(on([trip], d)).toHaveLength(1);
    expect(on([trip], '2026-06-22')).toEqual([]);
  });
});

describe('beside each other', () => {
  const dentist = row({
    title: 'Dentist',
    ...timed({ day: day('2026-06-18'), time: '10:00', end: '11:00' }, home),
  });
  const call = row({
    title: 'Call',
    ...timed({ day: day('2026-06-18'), time: '10:30', end: '12:00' }, home),
  });
  const lunch = row({
    title: 'Lunch',
    ...timed({ day: day('2026-06-18'), time: '12:00', end: '13:00' }, home),
  });
  const reminder = row({ title: 'Bin', time: '10:15' });
  const all = on([dentist, call, lunch, reminder], '2026-06-18');
  const named = (title: string) => all.find((h) => h.entry.title === title) as Happening;
  it('says what runs at the same time, and not what only follows', () => {
    expect(crossing(named('Dentist'), all).map((h) => h.entry.title)).toEqual(['Call']);
    expect(crossing(named('Lunch'), all)).toEqual([]);
    expect(crossing(named('Bin'), all)).toEqual([]);
  });
  it('counts two things at once only once', () => {
    // 10:00 to 13:00.
    expect(bookedOn(day('2026-06-18'), all)).toBe(180);
  });
  it('finds the free hours between 8 and 20', () => {
    expect(freeOn(day('2026-06-18'), all)).toEqual([
      { from: 480, to: 600 },
      { from: 780, to: 1200 },
    ]);
    expect(freeOn(day('2026-06-18'), all, { from: 840 })).toEqual([{ from: 840, to: 1200 }]);
    expect(freeOn(day('2026-06-19'), all)).toEqual([]);
  });
  it('adds up hours by tag, with those that have none under their own name', () => {
    const rows = [
      row({
        tags: ['work', 'deep'],
        ...timed({ day: day('2026-06-18'), time: '09:00', end: '11:00' }, home),
      }),
      row({
        tags: ['work'],
        ...timed({ day: day('2026-06-19'), time: '09:00', end: '09:45' }, home),
      }),
      row({ ...timed({ day: day('2026-06-19'), time: '12:00', end: '13:00' }, home) }),
      row({ kind: 'countdown', tags: ['work'], time: '08:00', durationMins: 60 }),
    ];
    expect(
      minutesByTag(on(rows, '2026-06-18', '2026-06-19'), day('2026-06-18'), day('2026-06-19')),
    ).toEqual([
      { tag: 'work', minutes: 165, times: 2 },
      { tag: 'deep', minutes: 120, times: 1 },
      { tag: '', minutes: 60, times: 1 },
    ]);
  });
  it('names the lightest full week', () => {
    const start = day('2026-03-02');
    const days = Array.from({ length: 20 }, (_, i) => ({
      day: add(start, i),
      minutes: i === 8 ? 30 : i < 7 ? 60 : i > 13 ? 0 : 0,
    }));
    // The third week has six days only.
    expect(lightestWeek(days, 'monday')).toEqual({
      from: '2026-03-09',
      to: '2026-03-15',
      minutes: 30,
    });
  });
});

describe('now', () => {
  const e = row(timed({ day: day('2026-06-18'), time: '10:00', end: '11:00' }, home));
  const [h] = on([e], '2026-06-18') as [Happening];
  it('is over when its end has passed', () => {
    expect(isOver(h, day('2026-06-18'), '10:59')).toBe(false);
    expect(isOver(h, day('2026-06-18'), '11:00')).toBe(true);
    expect(isOver(h, day('2026-06-17'), '23:00')).toBe(false);
  });
  it('goes to the next date of a series', () => {
    const weekly = { ...e, payload: { ...e.payload, every: { n: 1, unit: 'week' as const } } };
    expect(nextOf(weekly, day('2026-06-18'), home, '09:00').day).toBe('2026-06-18');
    expect(nextOf(weekly, day('2026-06-18'), home, '12:00').day).toBe('2026-06-25');
    expect(nextOf(e, day('2026-07-18'), home).day).toBe('2026-06-18');
  });
});

describe('one, this and later, or all', () => {
  const at = { uri: 'trifena://users/me/rhythm/items/x', uid: 'x@trifena.local', home };
  const weekly = entry({
    ...timed({ day: day('2026-06-04'), time: '19:00', end: '21:00' }, home),
    every: { n: 1, unit: 'week', count: 6 },
    skip: [day('2026-06-11'), day('2026-07-02')],
    uid: 'choir@example.org',
  });
  it('takes one evening out and remembers its place in the series', () => {
    const { before, after } = takeOut(weekly, day('2026-06-18'), 'one', at);
    expect(before?.skip).toEqual(['2026-06-11', '2026-06-18', '2026-07-02']);
    expect(after).toMatchObject({
      date: '2026-06-18',
      time: '19:00',
      end: '21:00',
      replaces: '2026-06-18',
      uid: 'x@trifena.local',
      split: at.uri,
    });
    expect(after.every).toBeUndefined();
    expect(valid(after) && before && valid(before)).toBe(true);
  });
  it('divides a series so that both halves together are what it was', () => {
    const { before, after } = takeOut(weekly, day('2026-06-25'), 'later', at);
    const all = daysOf(weekly, day('2026-01-01'), day('2026-12-31'));
    expect(all).toEqual(['2026-06-04', '2026-06-18', '2026-06-25', '2026-07-09']);
    expect(before && daysOf(before, day('2026-01-01'), day('2026-12-31'))).toEqual(all.slice(0, 2));
    expect(daysOf(after, day('2026-01-01'), day('2026-12-31'))).toEqual(all.slice(2));
    // Two of six are gone before the 25th together with the evening that was left out.
    expect(after.every).toEqual({ n: 1, unit: 'week', count: 3 });
    expect(after.uid).toBeUndefined();
  });
  it('keeps the 31st after a series was divided in February', () => {
    const monthly = entry({ date: day('2026-01-31'), every: { n: 1, unit: 'month' } });
    const { after } = takeOut(monthly, day('2026-02-28'), 'later', at);
    expect(after.anchor).toBe(31);
    expect(daysOf(after, day('2026-02-01'), day('2026-04-30'))).toEqual([
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });
  it('leaves nothing behind when it is divided at its first day', () => {
    expect(takeOut(weekly, day('2026-06-04'), 'later', at).before).toBeUndefined();
  });
  it('never tells an older app of a yearly repeat that has an end', () => {
    const yearly = entry({ repeatYearly: true, every: { n: 1, unit: 'year' } });
    const over = ending(yearly, day('2028-06-17'));
    expect(over.repeatYearly).toBe(false);
    expect(daysOf(over, day('2026-01-01'), day('2036-01-01'))).toEqual([
      '2026-06-18',
      '2027-06-18',
    ]);
  });
});

describe('a drag on the grid', () => {
  it('moves the start and keeps the length', () => {
    const e = entry(timed({ day: day('2026-06-18'), time: '10:00', end: '11:30' }, home));
    const [h] = on([makeItem('me', e)], '2026-06-18') as [Happening];
    const next = retimed(e, dragged(h, { day: day('2026-06-19'), time: '23:00' }, home), home);
    expect(next).toMatchObject({
      date: '2026-06-19',
      time: '23:00',
      end: '00:30',
      endDate: '2026-06-20',
      durationMins: 90,
      activity: { '2026-06-19': 1 },
    });
  });
  it('moves an event of another zone on its own clock', () => {
    const e = entry(
      timed({ day: day('2026-06-18'), time: '09:00', end: '10:00', tz: 'America/New_York' }, home),
    );
    const [h] = on([makeItem('me', e)], '2026-06-18') as [Happening];
    expect(h.time).toBe('15:00');
    expect(dragged(h, { time: '16:30' }, home)).toEqual({
      day: '2026-06-18',
      time: '10:30',
      end: '11:30',
      tz: 'America/New_York',
    });
  });
  it('moves a trip by whole days', () => {
    const [h] = on([row({ endDate: day('2026-06-20') })], '2026-06-18') as [Happening];
    expect(dragged(h, { day: day('2026-06-25') }, home)).toEqual({
      day: '2026-06-25',
      endDay: '2026-06-27',
    });
  });
});

describe('words', () => {
  it('say how far away something is', () => {
    expect(inWords(day('2026-06-19'), day('2026-06-18'))).toBe('Tomorrow');
    expect(distance(day('2026-07-11'), day('2026-06-18'))).toEqual({
      figure: '23',
      rest: 'days to go',
    });
    expect(countWords(day('2026-10-28'), day('2026-06-18'))).toBe('in 132 days, 19 weeks');
    expect(distance(day('2026-06-08'), day('2026-06-18'), true).rest).toBe('days since');
  });
  it('say how long until it begins', () => {
    const [h] = on(
      [row(timed({ day: day('2026-06-18'), time: '10:00', end: '11:00' }, home))],
      '2026-06-18',
    ) as [Happening];
    const at = (d: string, now: string) => untilWords(h, day(d), now);
    expect(at('2026-06-18', '09:20')).toBe('in 40 min');
    expect(at('2026-06-17', '23:50')).toBe('in 10 h 10 min');
    expect(at('2026-06-17', '12:00')).toBe('Tomorrow');
    expect(at('2026-06-18', '10:00')).toBe('Now, until 11:00');
    const [trip] = on([row({ endDate: day('2026-06-21') })], '2026-06-20') as [Happening];
    expect(untilWords(trip, day('2026-06-20'), '09:00')).toBe('Going on now');
    expect(untilWords(trip, day('2026-06-18'), '09:00')).toBe('Today');
  });
  it('say how long it takes', () => {
    expect([lengthWords(45), lengthWords(60), lengthWords(150)]).toEqual([
      '45 min',
      '1 h',
      '2 h 30 min',
    ]);
  });
});
it('leaves no trace of a part that is switched off', () => {
  const rows = [row(), row({ kind: 'countdown' }), row({ kind: 'timeblock' })];
  const kindsOf = (parts: { countdowns: boolean; blocks: boolean }) =>
    shown(rows, parts).map((r) => r.payload.kind);
  expect(kindsOf({ countdowns: false, blocks: true })).toEqual(['event', 'timeblock']);
  expect(kindsOf({ countdowns: true, blocks: false })).toEqual(['event', 'countdown']);
});

describe('planning a week', () => {
  const at = (time: string, end: string, d = '2026-06-18') =>
    row(timed({ day: day(d), time, end }, home));
  const week = ['2026-06-18', '2026-06-19'].map((d) => day(d));
  const all = [at('09:00', '10:30'), at('12:00', '19:30'), at('09:00', '20:00', '2026-06-19')];
  const own = on(all, '2026-06-18', '2026-06-19');
  const room = (minutes: number, today: string, now: string) =>
    roomFor(minutes, week, own, { today: day(today), now });
  it('finds the next stretch with room, on a quarter of an hour', () => {
    expect(room(60, '2026-06-17', '15:00')).toEqual({ day: '2026-06-18', time: '10:30' });
    expect(room(60, '2026-06-18', '10:40')).toEqual({ day: '2026-06-18', time: '10:45' });
    // Half an hour is left in the evening. An hour is not, and the next day is full.
    expect(room(30, '2026-06-18', '11:40')).toEqual({ day: '2026-06-18', time: '19:30' });
  });
  it('proposes the morning after when nothing is free, and never an hour that has passed', () => {
    expect(room(120, '2026-06-18', '11:00')).toEqual({ day: '2026-06-20', time: '09:00' });
    expect(room(60, '2026-07-01', '11:00')).toEqual({ day: '2026-07-02', time: '09:00' });
  });
  it('takes only what waits for an hour, the most pressing first', () => {
    const task = (more: Partial<TimelineEvent>): TimelineEvent => ({
      id: 't',
      uri: 'trifena://users/me/tasks/items/t',
      pluginId: 'tasks',
      date: '2026-06-20',
      kind: 'schedule',
      title: 'Write',
      areaId: 'growth',
      routePath: '/p/tasks',
      ...more,
    });
    const found = toPlan([
      task({ title: 'Later' }),
      task({ title: 'Now', date: '2026-06-18', minutes: 90, tags: ['work'] }),
      task({ title: 'Done', kind: 'log' }),
      task({ title: 'Has its hour', at: '10:00' }),
      task({ title: 'A trip', endDate: '2026-06-24' }),
      task({ title: 'A birthday', pluginId: 'people' }),
      task({ title: 'A chore', pluginId: 'home', minutes: 20 }),
      task({ title: 'A block', pluginId: 'rhythm', minutes: 20 }),
    ]);
    expect(found.map((t) => [t.title, t.due, t.minutes])).toEqual([
      ['Now', '2026-06-18', 90],
      ['A chore', '2026-06-20', 20],
      ['Later', '2026-06-20', undefined],
    ]);
  });
  it('counts the hours of a stretch by hand: 1.5, 7.5 and 11', () => {
    expect(minutesBetween(own, day('2026-06-18'), day('2026-06-19'))).toBe(90 + 450 + 660);
    expect(fullness(all, day('2026-06-17'), day('2026-06-19'), home)).toEqual([
      { day: '2026-06-17', minutes: 0 },
      { day: '2026-06-18', minutes: 540 },
      { day: '2026-06-19', minutes: 660 },
    ]);
  });
});
describe('a quarter', () => {
  it('has its own first and last day', () => {
    expect(quarterOf(day('2026-12-31'))).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(quarterOf(day('2028-02-29'))).toEqual({ from: '2028-01-01', to: '2028-03-31' });
    expect(quarterOf(day('2026-06-30'))).toEqual({ from: '2026-04-01', to: '2026-06-30' });
  });
  it('names a week once, with the year where it is another one', () => {
    const words = (from: string, to: string) =>
      spanWords(day(from), day(to), day('2026-06-18'), 'en-GB').replace(/[\u2009\u202f]/g, ' ');
    expect(words('2026-03-09', '2026-03-15')).toMatch(/^9\s?–\s?15 March$/);
    expect(words('2027-03-09', '2027-03-15')).toMatch(/^9\s?–\s?15 March 2027$/);
  });
});
it('names a zone in a circle, but not on an old time meant for any clock', () => {
  expect(namesZone(true)).toBe(true);
  expect(namesZone(false)).toBe(false);
  expect(namesZone(true, entry({ time: '10:00' }))).toBe(false);
  expect(namesZone(true, entry({ time: '10:00', tz: home }))).toBe(true);
  const moved = retimed(
    entry({ time: '10:00' }),
    { day: day('2026-06-19'), time: '11:00' },
    home,
    namesZone(true, entry({ time: '10:00' })),
  );
  expect(moved.tz).toBeUndefined();
});
