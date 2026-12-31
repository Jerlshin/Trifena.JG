import type { Item } from '@core/data/item';
import type { Mark } from '@core/data/logs';
import {
  agoWords,
  bornOf,
  byPerson,
  calendarOf,
  cardOf,
  coming,
  contactYear,
  counted,
  datesOf,
  dateTitle,
  fallsIn,
  filledIn,
  giftsOf,
  groupsOf,
  happened,
  helloOn,
  inGroup,
  letterOf,
  type Note,
  newPerson,
  type Person,
  type Row,
  ringOf,
  searched,
  silentOn,
  soon,
  spokeOn,
  standing,
  stretch,
  type Talk,
  talkKey,
  talksOf,
  twin,
  warmthRatio,
  warmthWords,
  webAddress,
  withGifts,
  yearWords,
} from '@plugins/people/engine';
import { buildCalendar } from '@shared/calendar';
import { parseContacts } from '@shared/contacts';
import { type LocalDateString as Day, formatLocalDate } from '@shared/dates/localDate';
import { expect, it } from 'vitest';

const today = '2026-05-20' as Day;
const made = '2026-05-01' as Day;
const day = (text: string) => text as Day;
const person = (patch: Partial<Person> = {}): Person => ({
  ...newPerson('Mum', made),
  ...patch,
});
/** A record as every app before this one wrote it. */
const old = (patch: Partial<Person> = {}): Person => {
  const { notYet: _, ...rest } = person({ activity: { [made]: 1 }, ...patch });
  return rest;
};
const row = (payload: Person, id = payload.title): Row =>
  ({ id, payload, createdAt: `${made}T10:00:00.000Z` }) as Item<Person>;
const days = (list: readonly Talk[]) => list.map((t) => t.day);

it('says "not yet" of someone new, in new records and in old ones', () => {
  expect(talksOf(row(person()), [], made)).toEqual([]);
  expect(talksOf(row(old()), [], made)).toEqual([]);
  expect(standing(person(), [], today, made)).toEqual({ since: null, due: '2026-05-31', left: 11 });
  expect(agoWords(null)).toBe('No contact noted yet');
});
it('counts a contact on the day somebody was added when it was really noted', () => {
  expect(days(talksOf(row(spokeOn(person(), made, made)), [], made))).toEqual([made]);
});
it('keeps every contact of an old record', () => {
  const p = old({
    activity: { [made]: 1, '2026-05-10': 1 },
    lastConnected: day('2026-05-10'),
  });
  expect(days(talksOf(row(p), [], made))).toEqual(['2026-05-10', made]);
  // Seeds and imports hold only the last day.
  const bare = old({ activity: {}, lastConnected: day('2026-05-11') });
  expect(days(talksOf(row(bare), [], made))).toEqual(['2026-05-11']);
});
it('does not turn the day of an old record into a contact once something is noted', () => {
  const later = spokeOn(old(), day('2026-05-12'), made);
  const logged: Talk[] = [{ day: day('2026-05-12'), key: 'x', by: 'me' }];
  expect(days(talksOf(row(later), logged, made))).toEqual(['2026-05-12']);
  // Noted for a day before the record was made, and read where there is no log.
  const earlier = spokeOn(old(), day('2026-04-20'), made);
  expect(days(talksOf(row(earlier), [], made))).toEqual(['2026-04-20']);
});
it('shows a day once when the log and the record both hold it', () => {
  const p = spokeOn(person(), today, made);
  expect(talksOf(row(p), [{ day: today, key: 'k', how: 'call' }], made)).toHaveLength(1);
});

it('moves the numbers older apps read, and takes them back', () => {
  const p = person({ asks: [{ id: 'a', text: 'Exam?' }], snooze: '2026-06-10' });
  const spoken = spokeOn(p, today, made, ['a']);
  expect(spoken).toMatchObject({
    lastConnected: today,
    notYet: false,
    activity: { [today]: 1 },
    asks: [{ id: 'a', done: today }],
  });
  expect(spoken.snooze).toBeUndefined();
  const back = silentOn(spoken, today, made, []);
  expect(back).toMatchObject({ lastConnected: made, notYet: true, activity: {} });
  // Backdating never moves the last contact to an earlier day, and leaves a pause alone.
  const late = spokeOn({ ...spoken, snooze: '2026-06-10' }, day('2026-05-05'), made);
  expect(late).toMatchObject({ lastConnected: today, snooze: '2026-06-10' });
  expect(silentOn(spokeOn(spoken, today, made), today, made, [today]).activity).toEqual({
    [today]: 1,
  });
});

it('reads the log by person, also for identifiers with an underscore', () => {
  const key = talkKey('p_1', today, 'n1');
  const marks: Record<string, Mark<Note>> = {
    [key]: { by: 'me', how: 'call', line: 'The garden' },
    [talkKey('p_1', day('2026-05-03'), 'n2')]: { by: 'sam' },
    [talkKey('b', today, 'n3')]: { by: 'sam' },
    nonsense: { by: 'x' },
  };
  const all = byPerson(marks);
  expect([...all.keys()].sort()).toEqual(['b', 'p-1']);
  expect(all.get('p-1')?.[0]).toMatchObject({ day: today, key, how: 'call', by: 'me' });
});
it('counts a hello for everyone only when one of us is enough', () => {
  const talks: Talk[] = [
    { day: today, by: 'sam', key: 'a' },
    { day: day('2026-05-02'), by: 'me', key: 'b' },
    { day: day('2026-04-20') },
  ];
  expect(days(counted(talks, person(), 'me', true))).toEqual(['2026-05-02', '2026-04-20']);
  expect(counted(talks, person({ oneIsEnough: true }), 'me', true)).toHaveLength(3);
  expect(counted(talks, person(), 'me', false)).toHaveLength(3);
});

it('knows when a hello is due, resting or never', () => {
  const p = person({ cadenceDays: 7, lastConnected: day('2026-05-10') });
  expect(helloOn(p)).toBe('2026-05-17');
  expect(helloOn({ ...p, snooze: '2026-06-03' })).toBe('2026-06-03');
  expect(helloOn({ ...p, noRhythm: true })).toBeUndefined();
  const last: Talk[] = [{ day: day('2026-05-10') }];
  const say = (d: Day) => formatLocalDate(d, 'en-GB', { day: 'numeric', month: 'long' });
  const words = (q: Person) => warmthWords(standing(q, last, today, made), say);
  expect(words(p)).toBe('3 days past your usual rhythm');
  expect(words({ ...p, cadenceDays: 10 })).toBe('A good day for a hello');
  expect(words({ ...p, cadenceDays: 11 })).toBe('Next hello tomorrow');
  expect(words({ ...p, snooze: '2026-06-03' })).toBe('Resting until 3 June');
  expect(words({ ...p, noRhythm: true })).toBe('No rhythm');
});
it('speaks of time the way people do', () => {
  expect([1, 13, 21, 91, 400, 800].map(stretch)).toEqual([
    '1 day',
    '13 days',
    '3 weeks',
    '3 months',
    '13 months',
    '2 years',
  ]);
  expect([0, 1, 9].map(agoWords)).toEqual(['Spoke today', 'Spoke yesterday', 'Spoke 9 days ago']);
});
it('keeps the warmth of older versions', () => {
  const p = person({ cadenceDays: 30, lastConnected: day('2026-05-05') });
  expect(warmthRatio(p, today)).toBe(0.5);
  expect(warmthRatio({ ...p, lastConnected: day('2026-01-01') }, today)).toBe(0);
});

it('takes the birthday from whichever app wrote it last', () => {
  expect(bornOf({ birthday: '1961-07-02' })).toEqual({ y: 1961, m: 7, d: 2 });
  expect(bornOf({ birthday: '07-02' })).toEqual({ m: 7, d: 2 });
  expect(bornOf({ born: { m: 2, d: 29 } })).toEqual({ m: 2, d: 29 });
  expect(bornOf({ birthday: '1961-07-03', born: { y: 1961, m: 7, d: 2 } })?.d).toBe(3);
  // An older app removed it. It knows nothing of `born`, so that one stayed behind.
  expect(bornOf({ born: { y: 1961, m: 7, d: 2 } })).toBeUndefined();
  expect(bornOf({ birthday: '2026-13-40' })).toBeUndefined();
});
it('celebrates 29 February on the last day of February in other years', () => {
  const leap = row(person({ born: { m: 2, d: 29 } }));
  expect(coming([leap], day('2026-02-01'), true)[0]).toMatchObject({ on: '2026-02-28', in: 27 });
  expect(coming([leap], day('2028-02-01'), true)[0]?.on).toBe('2028-02-29');
  expect(fallsIn({ m: 2, d: 29 }, day('2026-01-01'), day('2028-12-31'))).toEqual([
    '2026-02-28',
    '2027-02-28',
    '2028-02-29',
  ]);
});

it('is wanted at the next hello or a week before the next date, whichever is first', () => {
  const p = person({ lastConnected: today, notYet: false });
  expect(soon(p, today)).toBe('2026-06-19');
  expect(soon({ ...p, birthday: '1961-06-10' }, today)).toBe('2026-06-03');
  // Inside that week it stays wanted.
  expect(soon({ ...p, born: { m: 5, d: 22 } }, today)).toBe('2026-05-15');
  // The day after, the next one is a year away.
  expect(soon({ ...p, noRhythm: true, born: { m: 5, d: 19 } }, today)).toBe('2027-05-12');
  expect(soon({ ...p, noRhythm: true }, today)).toBeUndefined();
});
it('never counts down to a day of remembrance', () => {
  const quiet = {
    id: 'q',
    label: 'The day we said goodbye',
    m: 6,
    d: 1,
    y: 2019,
    quiet: true,
  } as const;
  const p = person({ noRhythm: true, dates: [quiet] });
  expect(soon(p, today)).toBe('2026-06-01');
  expect(datesOf(row(p), false)).toEqual([]);
  const [date] = coming([row(p)], today, true);
  if (!date) throw Error('Missing date');
  expect(dateTitle(date, 'Grandpa')).toBe('Remembering Grandpa');
  const [event] = calendarOf([row(p)], today, true);
  expect(event).toMatchObject({ title: 'Remembering Mum', day: '2026-06-01' });
  expect(event?.alarm).toBeUndefined();
});
it('exports dates with an alarm on the day before', () => {
  const list = [
    row(person({ title: 'Ann', born: { m: 2, d: 29 } })),
    row(person({ title: 'Bo', birthday: '1990-06-10' })),
  ];
  const events = calendarOf(list, today, true);
  expect(events.map((e) => [e.title, e.day, e.alarm])).toEqual([
    ['Bo’s birthday', '2026-06-10', 900],
    ['Ann’s birthday', '2027-02-28', 900],
  ]);
  const file = buildCalendar(events, { name: 'Dates', stamp: new Date('2026-05-20T10:00:00Z') });
  expect(file).toContain('BYMONTHDAY=-1');
  expect(file.match(/BEGIN:VALARM/g)).toHaveLength(2);
});

it('says what happened only when a contact was added', () => {
  const asks = [{ id: 'a', text: 'Exam?' }];
  const before = person({ asks });
  expect(happened(before, spokeOn(before, today, made))).toEqual([
    'contact.logged',
    'contact.asks',
  ]);
  expect(happened(before, spokeOn(before, today, made, ['a']))).toEqual(['contact.logged']);
  expect(happened(before, { ...before, body: 'New words' })).toEqual([]);
  expect(happened(spokeOn(before, today, made), before)).toEqual([]);
  // Moving an entry to another day is a correction and no new contact.
  const spoken = spokeOn(before, today, made);
  const moved = spokeOn(silentOn(spoken, today, made, []), day('2026-05-18'), made);
  expect(happened(spoken, moved)).toEqual([]);
});

it('reads a year of contact', () => {
  const talks: Talk[] = [
    { day: day('2026-05-19'), how: 'met' },
    { day: day('2026-05-18'), how: 'message' },
    { day: day('2026-04-14') },
    { day: day('2026-03-10'), how: 'call' },
    { day: day('2024-03-10'), how: 'call' },
  ];
  const year = contactYear(talks, person({ cadenceDays: 30 }), today, 'monday');
  expect(year.weeks).toHaveLength(52);
  expect(year.weeks.at(-1)).toBe('2026-05-18');
  expect(year.values.at(-1)).toBe(1);
  expect(year.values.filter((v) => v > 0)).toHaveLength(3);
  expect(year.count).toBe(4);
  // Between the four days lie 35, 34 and 1 days.
  expect(year.gap).toBe(34);
  expect(yearWords(year)).toBe('Spoke 4 times in twelve months, about every 5 weeks.');
  // Every 30 days back from today, within the 359 days since the first week began.
  expect(year.rhythm).toHaveLength(12);
  expect(yearWords({ ...year, count: 1, gap: undefined })).toBe('Spoke once in twelve months.');
  expect(contactYear(talks, person({ noRhythm: true }), today, 'monday').rhythm).toEqual([]);
});

it('keeps gift ideas that only an older app knows', () => {
  const gifts = [
    { id: 'g', text: 'Vinyl', state: 'given', year: 2025 },
    { id: 'h', text: 'Tea', state: 'idea', minor: 1200, currency: 'EUR' },
  ] as const;
  const p = { gifts: [...gifts], giftIdeas: ['Tea', 'A walk', 'A walk'] };
  expect(giftsOf(p).map((g) => g.text)).toEqual(['Vinyl', 'Tea', 'A walk']);
  expect(giftsOf(p)[2]?.id).toBe(giftsOf(p)[2]?.id);
  expect(withGifts(giftsOf(p)).giftIdeas).toEqual(['Tea', 'A walk']);
});

it('finds people by name, by marks they are written with, and by group', () => {
  expect(searched(person({ title: 'José' }), 'jose')).toBe(true);
  expect(searched(person({ tags: ['choir'] }), '#cho')).toBe(true);
  expect(searched(person(), 'bob')).toBe(false);
  expect(['Zoë', 'éva', '1st floor', 'Ünal', '山田', ''].map(letterOf)).toEqual([
    'Z',
    'E',
    '#',
    'U',
    '山',
    '#',
  ]);
  const rows = [
    row(person({ relationship: 'Family' })),
    row(person({ title: 'Bo', tags: ['choir'] })),
  ];
  expect(groupsOf(rows)).toEqual(['Family', 'Close Friend', '#choir']);
  expect(inGroup(person({ tags: ['choir'] }), '#choir')).toBe(true);
  expect([7, 30, 90].map(ringOf)).toEqual([0, 1, 2]);
});

it('recognises someone from a contact file and adds only what is missing', () => {
  const [card] = parseContacts(
    [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Maya Lind',
      'BDAY:1990-04-02',
      'TEL:+49 151 2345678',
      'EMAIL:maya@example.org',
      'NOTE:private words',
      'END:VCARD',
    ].join('\r\n'),
  );
  if (!card) throw Error('Missing card');
  const by = (patch: Partial<Person>) => twin(card, [row(person({ title: 'Someone', ...patch }))]);
  expect(by({})).toBeUndefined();
  expect(by({ title: 'maya  lind' })).toBeDefined();
  expect(by({ reach: [{ id: 'r', kind: 'phone', value: '0151 2345678' }] })).toBeDefined();
  expect(by({ reach: [{ id: 'r', kind: 'mail', value: 'Maya@Example.org' }] })).toBeDefined();
  let n = 0;
  const id = () => `n${n++}`;
  const full = filledIn(person({ title: 'Maya', born: { m: 4, d: 2 } }), card, id);
  expect(full.title).toBe('Maya');
  expect(full.born).toEqual({ m: 4, d: 2 });
  expect(full.reach).toHaveLength(2);
  expect(filledIn(full, card, id).reach).toHaveLength(2);
  expect(filledIn(person(), card, id).birthday).toBe('1990-04-02');
  expect(JSON.stringify(full)).not.toContain('private');
  expect(cardOf(row(full))).toMatchObject({ name: 'Maya', emails: ['maya@example.org'] });
});
it('opens only web addresses', () => {
  expect(webAddress('signal.me/x')).toBe('https://signal.me/x');
  expect(webAddress('javascript:alert(1)')).toBeUndefined();
  expect(webAddress('not a link')).toBeUndefined();
});
