import { type Item, makeItem } from '@core/data/items';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import {
  exportEvents,
  type Incoming,
  readFile,
  toRows,
  uidOf,
  withChanges,
} from '@plugins/rhythm/calendar';
import { happeningsIn, type RhythmEntry, retimed, takeOut, timed } from '@plugins/rhythm/engine';
import { assertLocalDate as day } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

type Row = Item<RhythmEntry>;
const home = 'Europe/Berlin';
const root = 'users/me';
const manifest = createDefaultPluginRegistry().getById('rhythm');
const refuse = (payload: RhythmEntry) =>
  manifest?.payloadSchema?.safeParse(payload).error?.issues[0]?.message;
const read = (text: string, rows: Row[] = [], more = {}) =>
  readFile(text, rows, { home, root, refuse, ...more });
/** What the store holds after an import: undefined fields are never written. */
const store = (rows: Row[], incoming: Incoming[]): Row[] => {
  const next = new Map(rows.map((r) => [r.id, r]));
  for (const row of toRows(incoming, 'me', false))
    next.set(row.id, JSON.parse(JSON.stringify(row)));
  return [...next.values()];
};
const states = (incoming: Incoming[]) => incoming.map((x) => [x.title, x.state]);
const file = (...lines: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR', ''].join('\r\n');

/** The order, the extra fields and the zones each program writes. */
const google = file(
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'X-WR-TIMEZONE:America/New_York',
  'BEGIN:VEVENT',
  'DTSTART;TZID=America/New_York:20270105T090000',
  'DTEND;TZID=America/New_York:20270105T093000',
  'RRULE:FREQ=WEEKLY;WKST=SU;UNTIL=20270401T035959Z;BYDAY=TU,TH',
  'EXDATE;TZID=America/New_York:20270114T090000',
  'DTSTAMP:20261230T101500Z',
  'UID:abc123@google.com',
  'LOCATION:Room 4\\, 2nd floor',
  'SUMMARY:Standup',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'TRIGGER:-P0DT0H30M0S',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=America/New_York:20270112T110000',
  'DTEND;TZID=America/New_York:20270112T113000',
  'RECURRENCE-ID;TZID=America/New_York:20270112T090000',
  'UID:abc123@google.com',
  'SUMMARY:Standup (late)',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20270201T233000Z',
  'DTEND:20270202T003000Z',
  'UID:utc@google.com',
  'SUMMARY:Night call',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20270512',
  'DTEND;VALUE=DATE:20270519',
  'UID:trip@google.com',
  'SUMMARY:Lisbon',
  'END:VEVENT',
);
const apple = file(
  'PRODID:-//Apple Inc.//macOS 15.2//EN',
  'BEGIN:VEVENT',
  'DTEND;TZID=Asia/Kolkata:20270112T193000',
  'DTSTART;TZID=Asia/Kolkata:20270112T180000',
  'RRULE:FREQ=MONTHLY;INTERVAL=1;BYDAY=2TU;COUNT=6',
  'SUMMARY:Family call',
  'UID:5B0C0D9E-1111-2222-3333-444455556666',
  'URL;VALUE=URI:https://example.com/a?b=1,2',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20240229',
  'RRULE:FREQ=YEARLY;INTERVAL=1',
  'SUMMARY:Ana’s birthday',
  'UID:LEAP',
  'END:VEVENT',
);
const outlook = file(
  'PRODID:-//Microsoft Corporation//Outlook 16.0 MIMEDIR//EN',
  'BEGIN:VEVENT',
  'DTEND;TZID="W. Europe Standard Time":20270325T150000',
  'DTSTART;TZID="W. Europe Standard Time":20270325T140000',
  'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TH;WKST=MO',
  'SUMMARY;LANGUAGE=de:Jour fixe',
  'UID:040000008200E00074C5B7101A82E008',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID="W. Europe Standard Time":20270401T080000',
  'RRULE:FREQ=HOURLY;COUNT=5',
  'SUMMARY:Water the wall',
  'UID:HOURLY',
  'END:VEVENT',
);
const span = (rows: Row[], from: string, to = from) =>
  happeningsIn(rows, day(from), day(to), home).map((h) => [
    h.entry.title,
    h.day,
    h.time ?? '',
    h.endDay,
    h.endTime ?? '',
  ]);

describe('a file from another calendar', () => {
  it('brings Google events with their zone, their changed days and their gaps', () => {
    const { incoming, unread } = read(google);
    expect(unread).toEqual([]);
    expect(states(incoming)).toEqual([
      ['Standup', 'new'],
      ['Standup (late)', 'new'],
      ['Night call', 'new'],
      ['Lisbon', 'new'],
    ]);
    const rows = store([], incoming);
    expect(span(rows, '2027-01-05', '2027-01-19')).toEqual([
      ['Standup', '2027-01-05', '15:00', '2027-01-05', '15:30'],
      ['Standup', '2027-01-07', '15:00', '2027-01-07', '15:30'],
      // The 12th was moved to 11:00 in New York and the 14th left out.
      ['Standup (late)', '2027-01-12', '17:00', '2027-01-12', '17:30'],
      ['Standup', '2027-01-19', '15:00', '2027-01-19', '15:30'],
    ]);
    // Half past midnight here.
    expect(span(rows, '2027-02-02')).toEqual([
      ['Night call', '2027-02-02', '00:30', '2027-02-02', '01:30'],
      ['Standup', '2027-02-02', '15:00', '2027-02-02', '15:30'],
    ]);
    expect(rows.find((r) => r.payload.title === 'Night call')?.payload.tz).toBeUndefined();
    expect(span(rows, '2027-05-18')).toHaveLength(1);
    expect(span(rows, '2027-05-19')).toEqual([]);
    expect(rows[0]?.payload).toMatchObject({
      place: 'Room 4, 2nd floor',
      alarm: 30,
      tz: 'America/New_York',
    });
    const [series, late] = rows;
    expect(late?.payload.split).toBe(`trifena://${root}/rhythm/items/${series?.id}`);
  });
  it('brings Apple events: the second Tuesday, half hours of India and a leap day', () => {
    const rows = store([], read(apple).incoming);
    expect(span(rows, '2027-02-01', '2027-03-31')).toEqual([
      ['Family call', '2027-02-09', '13:30', '2027-02-09', '15:00'],
      ['Ana’s birthday', '2027-02-28', '', '2027-02-28', ''],
      ['Family call', '2027-03-09', '13:30', '2027-03-09', '15:00'],
    ]);
    // An older app reads only this switch, and it is true for this one.
    expect(rows.find((r) => r.payload.title.startsWith('Ana'))?.payload.repeatYearly).toBe(true);
  });
  it('names what Outlook repeats by the hour, and offers its first date', () => {
    const { incoming, unread } = read(outlook);
    expect(states(incoming)).toEqual([['Jour fixe', 'new']]);
    expect(unread).toHaveLength(1);
    expect(unread[0]).toMatchObject({ title: 'Water the wall', single: { state: 'new' } });
    expect(unread[0]?.why).toBeTruthy();
    expect(unread[0]?.single?.payload.every).toBeUndefined();
    expect(span(store([], incoming), '2027-03-25', '2027-04-22').map(([, d]) => d)).toEqual([
      '2027-03-25',
      '2027-04-08',
      '2027-04-22',
    ]);
  });
  it('gives records that this version can store', () => {
    for (const text of [google, apple, outlook])
      for (const row of store([], read(text).incoming)) expect(refuse(row.payload)).toBeUndefined();
  });
  it('says why it cannot keep something, and offers one date of it', () => {
    const days = Array.from({ length: 201 }, (_, i) =>
      new Date(Date.UTC(2027, 0, 2 + i)).toISOString().slice(0, 10).replaceAll('-', ''),
    );
    const { incoming, unread } = read(
      file(
        'BEGIN:VEVENT',
        'UID:gaps',
        'SUMMARY:Gaps',
        'DTSTART;VALUE=DATE:20270101',
        'RRULE:FREQ=DAILY',
        `EXDATE;VALUE=DATE:${days.join(',')}`,
        'END:VEVENT',
      ),
    );
    expect(incoming).toEqual([]);
    expect(unread[0]).toMatchObject({
      title: 'Gaps',
      why: 'A series can leave out at most 200 dates.',
      single: { payload: { date: '2027-01-01' } },
    });
  });
});

describe('the same file again', () => {
  it('changes nothing', () => {
    for (const text of [google, apple, outlook]) {
      const rows = store([], read(text).incoming);
      const second = read(text, rows).incoming;
      expect(second.map((x) => x.state)).toEqual(second.map(() => 'same'));
      expect(toRows(second, 'me', false)).toEqual([]);
    }
  });
  it('changes what changed and keeps what only Trifena knows', () => {
    const [standup, ...others] = store([], read(google).incoming) as [Row, ...Row[]];
    const mine = {
      ...standup,
      payload: { ...standup.payload, tags: ['work'], areaId: 'career', kind: 'timeblock' as const },
    };
    const next = read(google.replace('Room 4', 'Room 5'), [mine, ...others]).incoming;
    expect(states(next)).toEqual([
      ['Standup', 'changed'],
      ['Standup (late)', 'same'],
      ['Night call', 'same'],
      ['Lisbon', 'same'],
    ]);
    const [saved] = toRows(next, 'me', false);
    expect(saved).toMatchObject({
      id: standup.id,
      revision: standup.revision + 1,
      payload: { place: 'Room 5, 2nd floor', tags: ['work'], areaId: 'career', kind: 'timeblock' },
    });
  });
  it('brings back what lies in Trash instead of making a second one', () => {
    const rows = store([], read(apple).incoming).map((r) => ({
      ...r,
      deletedAt: '2027-01-01T00:00:00Z',
    }));
    const again = store(rows, read(apple, rows).incoming);
    expect(again).toHaveLength(2);
    expect(again.every((r) => r.deletedAt === null)).toBe(true);
  });
  it('recognises events an earlier version imported without their name', () => {
    const old = makeItem<RhythmEntry>('me', {
      kind: 'event',
      title: 'Lisbon',
      date: day('2027-05-12'),
      body: '',
      tags: ['imported'],
      links: [],
      activity: {},
    });
    const lisbon = read(google, [old]).incoming.find((x) => x.title === 'Lisbon');
    expect(lisbon).toMatchObject({
      state: 'changed',
      id: old.id,
      payload: { endDate: '2027-05-18' },
    });
  });
});

describe('a file from Trifena', () => {
  const entry = (more: Partial<RhythmEntry>): RhythmEntry => ({
    kind: 'event',
    title: 'Choir',
    date: day('2026-06-18'),
    body: '',
    tags: [],
    links: [],
    activity: {},
    ...more,
  });
  const make = (more: Partial<RhythmEntry>): Row => makeItem('me', entry(more));
  const rows = [
    make({ title: 'Tea, cake; talk', time: '16:30', durationMins: 90, repeatYearly: true }),
    make({ ...timed({ day: day('2026-06-18'), time: '22:00', end: '01:30' }, home), alarm: 30 }),
    make({
      title: 'Call home',
      ...timed(
        { day: day('2026-06-18'), time: '09:00', end: '09:45', tz: 'America/New_York' },
        home,
      ),
      every: { n: 2, unit: 'week', days: [0, 3], count: 9 },
      skip: [day('2026-06-29')],
      url: 'https://example.com/a?b=1',
      body: 'Two lines\nof text',
    }),
    make({ title: 'Rent', date: day('2026-01-31'), every: { n: 1, unit: 'month' } }),
    make({
      kind: 'countdown',
      title: 'Kyoto',
      date: day('2027-05-12'),
      endDate: day('2027-05-20'),
    }),
  ];
  it('says the same after it was read again', () => {
    const text = exportEvents(rows, 'Trifena', new Date('2026-06-18T10:00:00Z'));
    expect(text).toContain('DTSTAMP:20260618T100000Z');
    expect(text.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(
      true,
    );
    const { incoming, unread } = read(text);
    expect(unread).toEqual([]);
    const back = store([], incoming);
    expect(span(back, '2026-01-01', '2027-12-31')).toEqual(span(rows, '2026-01-01', '2027-12-31'));
    // Reading it into the space it came from finds every record.
    expect(read(text, rows).incoming.map((x) => x.id)).toEqual(rows.map((r) => r.id));
    expect(read(text, rows).incoming.every((x) => x.state !== 'new')).toBe(true);
  });
  it('keeps the name of an event, also one that came from elsewhere', () => {
    const [brought] = store([], read(google).incoming) as [Row];
    expect(uidOf(brought)).toBe('abc123@google.com');
    expect(exportEvents([brought], 'Trifena')).toContain('UID:abc123@google.com');
    expect(uidOf(rows[0] as Row)).toBe(`${rows[0]?.id}@trifena.local`);
  });
  it('takes an evening that was moved along with its series', () => {
    const series = make({ every: { n: 1, unit: 'week' }, time: '19:00' });
    const { before, after } = takeOut(series.payload, day('2026-06-25'), 'one', {
      uri: `trifena://${root}/rhythm/items/${series.id}`,
      uid: uidOf(series),
      home,
    });
    const changed = { ...series, payload: before as RhythmEntry };
    const moved = makeItem('me', retimed(after, { day: day('2026-06-26'), time: '20:00' }, home));
    expect(withChanges(changed, [changed, moved, ...rows])).toEqual([changed, moved]);
    const text = exportEvents([changed, moved], 'Trifena');
    expect(span(store([], read(text).incoming), '2026-06-18', '2026-07-02')).toEqual([
      ['Choir', '2026-06-18', '19:00', '2026-06-18', ''],
      ['Choir', '2026-06-26', '20:00', '2026-06-26', ''],
      ['Choir', '2026-07-02', '19:00', '2026-07-02', ''],
    ]);
  });
  it('writes a series that aims at the 30th and begins in February as two entries', () => {
    const e = make({
      date: day('2026-02-28'),
      anchor: 30,
      every: { n: 1, unit: 'month', count: 4 },
    });
    const dates = span([e], '2026-01-01', '2026-12-31');
    expect(dates.map(([, d]) => d)).toEqual([
      '2026-02-28',
      '2026-03-30',
      '2026-04-30',
      '2026-05-30',
    ]);
    expect(
      span(store([], read(exportEvents([e], 'Trifena')).incoming), '2026-01-01', '2026-12-31'),
    ).toEqual(dates);
  });
  it('handles two thousand events', () => {
    const many = Array.from({ length: 2000 }, (_, i) =>
      make({ title: `Event ${i}`, time: '10:00' }),
    );
    const { incoming } = read(exportEvents(many, 'Trifena'));
    expect(incoming).toHaveLength(2000);
    expect(new Set(incoming.map((x) => x.id)).size).toBe(2000);
  });
});
it('keeps the writer’s zone when a file is read into a circle', () => {
  const { incoming } = read(google, [], { circle: true, root: 'circles/c' });
  const night = incoming.find((x) => x.title === 'Night call')?.payload;
  expect(night).toMatchObject({ tz: home, date: '2027-02-02', time: '00:30' });
});
