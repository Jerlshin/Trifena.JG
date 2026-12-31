import {
  buildCalendar,
  type CalendarEvent,
  parseCalendar,
  recordId,
  toZone,
} from '@shared/calendar/index';
import { readRule, writeRule } from '@shared/calendar/rules';
import { windowsZones } from '@shared/calendar/zones';
import { isValidTimezone, type LocalDateString } from '@shared/dates/localDate';
import { occurrences, type Repeat } from '@shared/repeat';
import { describe, expect, it } from 'vitest';

const file = (...lines: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR', ''].join('\r\n');
const event = (...lines: string[]) =>
  file('BEGIN:VEVENT', 'UID:1', 'SUMMARY:Test', ...lines, 'END:VEVENT');
const only = (...lines: string[]) => parseCalendar(event(...lines)).events[0];
const options = { name: 'Trifena', stamp: new Date('2026-12-30T10:20:30.456Z') };
const again = (...events: CalendarEvent[]) => parseCalendar(buildCalendar(events, options));

/** Written the way each program does it: its order, its extra fields and its zones. */
const google = file(
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'X-WR-CALNAME:Sam',
  'X-WR-TIMEZONE:America/New_York',
  'BEGIN:VTIMEZONE',
  'TZID:America/New_York',
  'X-LIC-LOCATION:America/New_York',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0400',
  'TZNAME:EDT',
  'DTSTART:19700308T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'END:VTIMEZONE',
  'BEGIN:VEVENT',
  'DTSTART;TZID=America/New_York:20270105T090000',
  'DTEND;TZID=America/New_York:20270105T093000',
  'RRULE:FREQ=WEEKLY;WKST=SU;UNTIL=20270401T035959Z;BYDAY=TU,TH',
  'EXDATE;TZID=America/New_York:20270114T090000',
  'DTSTAMP:20261230T101500Z',
  'UID:abc123@google.com',
  'CREATED:20261201T080000Z',
  'DESCRIPTION:Join: https://meet.example.com/x\\nBring: notes\\, pens\\; and a very',
  '  long line that Google folds',
  'LOCATION:Room 4\\, 2nd floor',
  'SEQUENCE:0',
  'STATUS:CONFIRMED',
  'SUMMARY:Standup',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'DESCRIPTION:This is an event reminder',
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
  'DTSTART:20270201T140000Z',
  'DTEND:20270201T150000Z',
  'UID:utc@google.com',
  'SUMMARY:Call',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20270512',
  'DTEND;VALUE=DATE:20270519',
  'UID:trip@google.com',
  'SUMMARY:Lisbon',
  'TRANSP:TRANSPARENT',
  'END:VEVENT',
);
const apple = file(
  'CALSCALE:GREGORIAN',
  'PRODID:-//Apple Inc.//macOS 15.2//EN',
  'BEGIN:VEVENT',
  'CREATED:20261201T080000Z',
  'DTEND;TZID=Asia/Kolkata:20270113T193000',
  'DTSTAMP:20261230T101500Z',
  'DTSTART;TZID=Asia/Kolkata:20270112T180000',
  'RRULE:FREQ=MONTHLY;INTERVAL=1;BYDAY=2TU;COUNT=6',
  'SUMMARY:Overnight',
  'UID:5B0C0D9E-1111-2222-3333-444455556666',
  'URL;VALUE=URI:https://example.com/a?b=1,2',
  'X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-APPLE-RADIUS=70;X-TITLE="Home; sweet: home":geo:1,2',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'TRIGGER:-PT1H',
  'UID:ALARM-1',
  'END:VALARM',
  'BEGIN:VALARM',
  'ACTION:NONE',
  'TRIGGER;VALUE=DATE-TIME:19760401T005545Z',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20240229',
  'DTEND;VALUE=DATE:20240301',
  'RRULE:FREQ=YEARLY;INTERVAL=1',
  'SUMMARY:Ana’s birthday 🎂',
  'UID:LEAP',
  'END:VEVENT',
);
const outlook = file(
  'PRODID:-//Microsoft Corporation//Outlook 16.0 MIMEDIR//EN',
  'METHOD:PUBLISH',
  'BEGIN:VTIMEZONE',
  'TZID:W. Europe Standard Time',
  'BEGIN:STANDARD',
  'DTSTART:16011028T030000',
  'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'END:STANDARD',
  'END:VTIMEZONE',
  'BEGIN:VEVENT',
  'CLASS:PUBLIC',
  'DTEND;TZID="W. Europe Standard Time":20270325T150000',
  'DTSTART;TZID="W. Europe Standard Time":20270325T140000',
  'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TH;WKST=MO',
  'SUMMARY;LANGUAGE=de:Jour fixe',
  'UID:040000008200E00074C5B7101A82E008',
  'X-MICROSOFT-CDO-ALLDAYEVENT:FALSE',
  'BEGIN:VALARM',
  'TRIGGER:-PT15M',
  'ACTION:DISPLAY',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID="W. Europe Standard Time":20270401T000000',
  'DTEND;TZID="W. Europe Standard Time":20270403T000000',
  'SUMMARY:Holiday',
  'UID:ALLDAY',
  'X-MICROSOFT-CDO-ALLDAYEVENT:TRUE',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Customized Time Zone:20270401T000000',
  'SUMMARY:Lost',
  'UID:LOST',
  'END:VEVENT',
);

describe('files of other programs', () => {
  it('reads Google', () => {
    const { events, unsupported } = parseCalendar(google);
    expect(unsupported).toEqual([]);
    expect(events).toEqual([
      {
        uid: 'abc123@google.com',
        title: 'Standup',
        day: '2027-01-05',
        time: '09:00',
        tz: 'America/New_York',
        endTime: '09:30',
        repeat: { n: 1, unit: 'week', days: [1, 3], until: '2027-03-31' },
        skip: ['2027-01-12', '2027-01-14'],
        place: 'Room 4, 2nd floor',
        note: 'Join: https://meet.example.com/x\nBring: notes, pens; and a very long line that Google folds',
        alarm: 30,
      },
      {
        uid: 'abc123@google.com',
        title: 'Standup (late)',
        day: '2027-01-12',
        time: '11:00',
        tz: 'America/New_York',
        endTime: '11:30',
        recurrenceId: '2027-01-12',
      },
      {
        uid: 'utc@google.com',
        title: 'Call',
        day: '2027-02-01',
        time: '14:00',
        tz: 'UTC',
        endTime: '15:00',
      },
      { uid: 'trip@google.com', title: 'Lisbon', day: '2027-05-12', endDay: '2027-05-18' },
    ]);
  });

  it('reads Apple', () => {
    const { events, unsupported } = parseCalendar(apple);
    expect(unsupported).toEqual([]);
    expect(events).toEqual([
      {
        uid: '5B0C0D9E-1111-2222-3333-444455556666',
        title: 'Overnight',
        day: '2027-01-12',
        time: '18:00',
        tz: 'Asia/Kolkata',
        endDay: '2027-01-13',
        endTime: '19:30',
        repeat: { n: 1, unit: 'month', nth: { week: 2, day: 1 }, count: 6 },
        url: 'https://example.com/a?b=1,2',
        alarm: 60,
      },
      {
        uid: 'LEAP',
        title: 'Ana’s birthday 🎂',
        day: '2024-02-29',
        repeat: { n: 1, unit: 'year' },
      },
    ]);
  });

  it('reads Outlook, with the names Windows gives to zones', () => {
    const { events, unsupported } = parseCalendar(outlook);
    expect(events).toEqual([
      {
        uid: '040000008200E00074C5B7101A82E008',
        title: 'Jour fixe',
        day: '2027-03-25',
        time: '14:00',
        tz: 'Europe/Berlin',
        endTime: '15:00',
        repeat: { n: 2, unit: 'week', days: [3] },
        alarm: 15,
      },
      { uid: 'ALLDAY', title: 'Holiday', day: '2027-04-01', endDay: '2027-04-02' },
    ]);
    expect(unsupported).toEqual([
      { title: 'Lost', why: 'Unknown time zone "Customized Time Zone"' },
    ]);
    expect(windowsZones().every(isValidTimezone)).toBe(true);
  });

  it.each([
    ['Google', google],
    ['Apple', apple],
    ['Outlook', outlook],
  ])('writes what it read from %s without a change', (_, text) => {
    const { events } = parseCalendar(text);
    expect(again(...events)).toEqual({ events, unsupported: [] });
  });
});

describe('dates and lengths', () => {
  it('understands every way an event can end', () => {
    expect(only('DTSTART:20270105T090000')).toEqual({
      uid: '1',
      title: 'Test',
      day: '2027-01-05',
      time: '09:00',
    });
    expect(only('DTSTART:20270105T230000', 'DURATION:PT1H30M')).toMatchObject({
      endDay: '2027-01-06',
      endTime: '00:30',
    });
    expect(only('DTSTART;VALUE=DATE:20270105', 'DURATION:P3D')).toMatchObject({
      endDay: '2027-01-07',
    });
    expect(only('DTSTART;VALUE=DATE:20270105', 'DTEND;VALUE=DATE:20270106')).not.toHaveProperty(
      'endDay',
    );
    expect(only('DTSTART:20270105T090000', 'DTEND:20270105T080000')).not.toHaveProperty('endTime');
  });

  it('counts real hours across a clock change', () => {
    const berlin = 'DTSTART;TZID=Europe/Berlin:20270327T230000';
    expect(only(berlin, 'DURATION:PT4H')).toMatchObject({ endTime: '04:00' });
    expect(only(berlin, 'DURATION:P1D')).toMatchObject({ endTime: '23:00' });
  });

  it('brings an end in another zone to the zone of the start', () => {
    expect(
      only(
        'DTSTART;TZID=Europe/Berlin:20270110T100000',
        'DTEND;TZID=America/New_York:20270110T130000',
      ),
    ).toMatchObject({ time: '10:00', endTime: '19:00' });
  });

  it('reads the end and the skipped days of a series in its own zone', () => {
    const series = only(
      'DTSTART;TZID=America/New_York:20270105T210000',
      'RRULE:FREQ=DAILY;UNTIL=20270111T020000Z',
      'EXDATE:20270108T020000Z,20270109T020000Z',
    );
    expect(series?.repeat?.until).toBe('2027-01-10');
    expect(series?.skip).toEqual(['2027-01-07', '2027-01-08']);
    // One second before the start on the last day, that day is not reached.
    const early = only(
      'DTSTART;TZID=America/New_York:20270105T210000',
      'RRULE:FREQ=DAILY;UNTIL=20270111T010000Z',
    );
    expect(early?.repeat?.until).toBe('2027-01-09');
  });

  it('reads alarms given as a moment, and none that ring later', () => {
    const start = 'DTSTART:20270105T090000Z';
    const alarm = (...lines: string[]) =>
      only(start, 'BEGIN:VALARM', 'ACTION:DISPLAY', ...lines, 'END:VALARM')?.alarm;
    expect(alarm('TRIGGER;VALUE=DATE-TIME:20270105T081500Z')).toBe(45);
    expect(alarm('TRIGGER:PT0S')).toBe(0);
    expect(alarm('TRIGGER:-P1W')).toBe(10080);
    expect(alarm('TRIGGER:PT15M')).toBeUndefined();
    expect(alarm('TRIGGER;RELATED=END:-PT15M')).toBeUndefined();
  });
});

describe('what cannot be kept', () => {
  it.each([
    ['FREQ=HOURLY', 'It repeats several times a day'],
    ['FREQ=MONTHLY;BYMONTHDAY=1,15', 'It repeats on several days of the month'],
    ['FREQ=MONTHLY;BYDAY=1MO,3MO', 'It repeats on several days of the month'],
    ['FREQ=MONTHLY;BYMONTHDAY=20', 'Its first date does not follow its own rule'],
    ['FREQ=YEARLY;BYWEEKNO=20', 'Its repeat uses a rule that Trifena does not have'],
    ['FREQ=MONTHLY;BYMONTHDAY=-3', 'Its first date does not follow its own rule'],
    ['FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,TU;WKST=SU', 'Its weeks begin on another day than Monday'],
    ['FREQ=NONSENSE', 'Its repeat uses a rule that Trifena does not have'],
  ])('%s', (rule, why) => {
    const { events, unsupported } = parseCalendar(
      event('DTSTART:20270105T090000', `RRULE:${rule}`),
    );
    expect(events).toEqual([]);
    expect(unsupported).toEqual([
      {
        title: 'Test',
        why,
        event: { uid: '1', title: 'Test', day: '2027-01-05', time: '09:00' },
      },
    ]);
  });

  it('says so for tasks, cancelled events and lists of dates', () => {
    const { events, unsupported } = parseCalendar(
      file(
        ...['BEGIN:VTODO', 'SUMMARY:Buy milk', 'END:VTODO'],
        ...['BEGIN:VEVENT', 'UID:a', 'SUMMARY:Off', 'DTSTART:20270105T090000'],
        ...['STATUS:CANCELLED', 'END:VEVENT'],
        ...['BEGIN:VEVENT', 'UID:b', 'SUMMARY:Odd', 'DTSTART:20270105T090000'],
        ...['RDATE:20270107T090000', 'END:VEVENT'],
        ...['BEGIN:VEVENT', 'UID:c', 'SUMMARY:Broken', 'DTSTART:2027', 'END:VEVENT'],
      ),
    );
    expect(events).toEqual([]);
    const titles = unsupported.map(({ title }) => title).sort();
    expect(titles).toEqual(['Broken', 'Buy milk', 'Odd', 'Off'].sort());
  });

  it('skips a day of a series that was cancelled', () => {
    const { events } = parseCalendar(
      file(
        ...['BEGIN:VEVENT', 'UID:a', 'SUMMARY:Run', 'DTSTART:20270105T090000'],
        ...['RRULE:FREQ=DAILY', 'END:VEVENT'],
        ...['BEGIN:VEVENT', 'UID:a', 'SUMMARY:Run', 'DTSTART:20270107T090000'],
        ...['RECURRENCE-ID:20270107T090000', 'STATUS:CANCELLED', 'END:VEVENT'],
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.skip).toEqual(['2027-01-07']);
  });

  it('takes 2,000 events and says how many are left', () => {
    const many = Array.from({ length: 2003 }, (_, i) => [
      ...['BEGIN:VEVENT', `UID:e${i}`, `SUMMARY:E${i}`],
      ...['DTSTART;TZID=America/New_York:20270105T090000', 'END:VEVENT'],
    ]);
    const { events, unsupported } = parseCalendar(file(...many.flat()));
    expect(events).toHaveLength(2000);
    expect(unsupported).toEqual([
      { title: '3 more events', why: 'A file can bring 2,000 events at most' },
    ]);
  });

  it('survives text that is no calendar', () => {
    const none = { events: [], unsupported: [] };
    expect(parseCalendar('')).toEqual(none);
    expect(parseCalendar('END:VEVENT\nEND:X\nhello')).toEqual(none);
    expect(parseCalendar('BEGIN:VEVENT\nDTSTART:20270105')).toEqual(none);
    expect(only('DTSTART:20270105', 'URL:javascript:alert(1)')).not.toHaveProperty('url');
  });
});

describe('rules', () => {
  const day = '2027-01-31';
  it.each<[Repeat, string, LocalDateString?]>([
    [{ n: 1, unit: 'day' }, 'FREQ=DAILY'],
    [{ n: 3, unit: 'day', count: 4 }, 'FREQ=DAILY;INTERVAL=3;COUNT=4'],
    [{ n: 2, unit: 'week', days: [0, 3] }, 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH'],
    [{ n: 1, unit: 'month' }, 'FREQ=MONTHLY', '2027-01-12'],
    [{ n: 1, unit: 'month' }, 'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1'],
    [{ n: 1, unit: 'month', last: true }, 'FREQ=MONTHLY;BYMONTHDAY=-1'],
    [{ n: 1, unit: 'month', nth: { week: -1, day: 6 } }, 'FREQ=MONTHLY;BYDAY=-1SU'],
    [{ n: 1, unit: 'month', months: [1, 3] }, 'FREQ=MONTHLY;BYMONTH=1,3;BYMONTHDAY=31'],
    [{ n: 1, unit: 'year' }, 'FREQ=YEARLY'],
    [{ n: 1, unit: 'year' }, 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1', '2024-02-29'],
    [
      { n: 1, unit: 'year', nth: { week: 4, day: 3 } },
      'FREQ=YEARLY;BYMONTH=11;BYDAY=4TH',
      '2026-11-26',
    ],
    [{ n: 1, unit: 'year', months: [3, 9] }, 'FREQ=YEARLY;BYMONTH=3,9;BYMONTHDAY=5', '2027-03-05'],
  ])('%j is %s', (rule, text, start = day) => {
    expect(writeRule(rule, start)).toBe(text);
    expect(readRule(text, start)).toEqual(rule);
  });

  it('keeps dates that other programs would leave out from being added', () => {
    // "FREQ=MONTHLY" on the 31st means only months that have one.
    const range = { from: '2027-01-01', to: '2027-07-31' } as const;
    expect(occurrences(readRule('FREQ=MONTHLY', day), day, range)).toEqual([
      '2027-01-31',
      '2027-03-31',
      '2027-05-31',
      '2027-07-31',
    ]);
  });

  it('reads other spellings', () => {
    const workdays = { n: 1, unit: 'week', days: [0, 1, 2, 3, 4] };
    expect(readRule('FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR', day)).toEqual(workdays);
    expect(readRule('FREQ=MONTHLY;BYDAY=TU;BYSETPOS=2', day)).toEqual({
      n: 1,
      unit: 'month',
      nth: { week: 2, day: 1 },
    });
    expect(writeRule({ n: 3, unit: 'day', after: true }, day)).toBeNull();
  });
});

describe('writing', () => {
  const lesson: CalendarEvent = {
    uid: 'a@trifena',
    title: 'Unterricht, Grüße; \\ 数学 🎻'.repeat(4),
    day: '2027-01-12',
    time: '18:00',
    tz: 'America/New_York',
    endTime: '19:00',
    repeat: { n: 1, unit: 'week', until: '2027-06-29' },
    skip: ['2027-02-02'],
    place: 'Köln',
    url: 'https://example.com/?q=a,b;c',
    note: 'One\nTwo, three',
    alarm: 15,
  };
  const text = buildCalendar([lesson], options);
  const lines = text.split('\r\n');

  it('follows the format to the letter', () => {
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(text.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    const size = new TextEncoder();
    expect(Math.max(...lines.map((line) => size.encode(line).length))).toBeLessThanOrEqual(75);
    // A character cut in two would leave half a pair behind.
    expect(lines.every((line) => line === new TextDecoder().decode(size.encode(line)))).toBe(true);
    expect(lines).toContain('DTSTAMP:20261230T102030Z');
    expect(lines).toContain('DTSTART;TZID=America/New_York:20270112T180000');
    // 18:00 on 29 June is summer time in New York.
    expect(lines).toContain('RRULE:FREQ=WEEKLY;UNTIL=20270629T220000Z');
    expect(lines).toContain('EXDATE;TZID=America/New_York:20270202T180000');
    expect(lines).toContain('TRIGGER:-PT15M');
  });

  it('describes the zones it names', () => {
    expect(lines).toContain('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU');
    expect(lines).toContain('RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU');
    expect(lines).toContain('TZOFFSETTO:-0400');
    const india = buildCalendar([{ ...lesson, tz: 'Asia/Kolkata' }], options);
    expect(india).toContain('TZOFFSETFROM:+0530\r\nTZOFFSETTO:+0530');
    expect(india).not.toContain('DAYLIGHT');
    const berlin = buildCalendar([{ ...lesson, tz: 'Europe/Berlin' }], options);
    expect(berlin).toContain('BYMONTH=10;BYDAY=-1SU');
  });

  it('gives back every event unchanged', () => {
    const base = { uid: 'x', title: 'X', day: '2027-01-31' } as const;
    const timed = { ...base, time: '09:00', endTime: '10:00' };
    const events: CalendarEvent[] = [
      lesson,
      { ...base, uid: '1' },
      { ...base, uid: '2', endDay: '2027-02-03' },
      { ...timed, uid: '3' },
      { ...timed, uid: '4', tz: 'UTC', repeat: { n: 1, unit: 'day', until: '2027-02-10' } },
      { ...timed, uid: '5', endDay: '2027-02-01', repeat: { n: 1, unit: 'month' } },
      {
        ...base,
        uid: '6',
        repeat: { n: 1, unit: 'year', until: '2030-01-31' },
        skip: ['2028-01-31'],
      },
      { ...timed, uid: '7', repeat: { n: 1, unit: 'day', until: '2027-02-10' }, alarm: 0 },
      // An all-day series with one day that has a time.
      { ...base, uid: '8', repeat: { n: 1, unit: 'day' }, skip: ['2027-02-02'] },
      { ...timed, uid: '8', day: '2027-02-02', tz: 'Asia/Tokyo', recurrenceId: '2027-02-02' },
      { ...timed, uid: 'with\nbreak, and; marks', title: ' padded ' },
    ];
    expect(again(...events)).toEqual({ events, unsupported: [] });
  });

  it('writes the earlier of two ends', () => {
    const both = { n: 1, unit: 'day', count: 3, until: '2027-03-01' } as const;
    const ends = again({ ...lesson, skip: undefined, repeat: both }).events[0]?.repeat;
    expect(ends).toEqual({ n: 1, unit: 'day', until: '2027-01-14' });
  });

  it('writes a rule no calendar knows as one event', () => {
    const after = { n: 10, unit: 'day', after: true } as const;
    expect(again({ ...lesson, repeat: after }).events[0]).not.toHaveProperty('repeat');
  });
});

describe('ids', () => {
  it('are stable, safe and different', () => {
    expect(recordId('abc')).toBe(recordId('abc'));
    expect(recordId('abc', '2027-01-12')).not.toBe(recordId('abc'));
    const ids = Array.from({ length: 20000 }, (_, i) => recordId(`event-${i}@example.com`));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[\w-]+$/.test(id))).toBe(true);
  });

  it('stay the same on a second import, also where a file repeats one', () => {
    const ids = (text: string) =>
      parseCalendar(text).events.map((e) => recordId(e.uid, e.recurrenceId));
    expect(ids(google)).toEqual(ids(google));
    expect(new Set(ids(google)).size).toBe(4);
    const twins = file(
      ...['BEGIN:VEVENT', 'UID:0', 'SUMMARY:A', 'DTSTART:20270105', 'END:VEVENT'],
      ...['BEGIN:VEVENT', 'UID:0', 'SUMMARY:B', 'DTSTART:20270106', 'END:VEVENT'],
      ...['BEGIN:VEVENT', 'SUMMARY:C', 'DTSTART:20270107', 'END:VEVENT'],
    );
    expect(new Set(ids(twins)).size).toBe(3);
    expect(ids(twins)).toEqual(ids(twins));
  });
});

describe('zones', () => {
  it.each<[LocalDateString, string, string, string, string]>([
    ['2027-01-12', '09:00', 'America/New_York', 'Asia/Kolkata', '2027-01-12 19:30'],
    ['2027-03-15', '09:00', 'America/New_York', 'Asia/Kolkata', '2027-03-15 18:30'],
    ['2027-01-12', '22:00', 'America/New_York', 'Asia/Kolkata', '2027-01-13 08:30'],
    ['2027-01-12', '03:00', 'Asia/Kolkata', 'America/New_York', '2027-01-11 16:30'],
    // Europe changes its clocks two weeks after America.
    ['2027-03-20', '09:00', 'America/New_York', 'Europe/Berlin', '2027-03-20 14:00'],
    ['2027-03-29', '09:00', 'America/New_York', 'Europe/Berlin', '2027-03-29 15:00'],
    // 02:30 does not exist on this day, so it counts as 03:30.
    ['2027-03-28', '02:30', 'Europe/Berlin', 'UTC', '2027-03-28 01:30'],
    ['2027-03-28', '03:00', 'Europe/Berlin', 'UTC', '2027-03-28 01:00'],
    // 02:30 comes twice on this day, and the first one counts.
    ['2027-10-31', '02:30', 'Europe/Berlin', 'UTC', '2027-10-31 00:30'],
    ['2027-10-31', '03:00', 'Europe/Berlin', 'UTC', '2027-10-31 02:00'],
    ['2027-06-01', '12:00', 'Asia/Kathmandu', 'UTC', '2027-06-01 06:15'],
    ['2027-06-01', '12:00', 'Nowhere/Land', 'UTC', '2027-06-01 12:00'],
    ['2026-12-31', '23:30', 'UTC', 'Pacific/Auckland', '2027-01-01 12:30'],
  ])('%s %s in %s', (day, time, from, to, there) => {
    const at = toZone(day, time, from, to);
    expect(`${at.day} ${at.time}`).toBe(there);
  });
});
