import type { Item } from '@core/data/item';
import type { Fact } from '@core/plugins/types';
import {
  addThings,
  asKind,
  asPack,
  type Booking,
  bookingsOf,
  bookingTrouble,
  broughtBy,
  clockWords,
  costsOf,
  costWords,
  dateTrouble,
  dayGap,
  dayOrder,
  daysOf,
  firstTrip,
  groupsOf,
  guessClocks,
  howLong,
  ideasOf,
  isUsed,
  type Kind,
  kindOf,
  lasting,
  mapLink,
  momentsOf,
  moneyTags,
  movePlan,
  named,
  newTrip,
  nextMoment,
  nightsAway,
  nightsOf,
  type Plan,
  packedBefore,
  packedShare,
  packingOf,
  packingWords,
  packsOf,
  paperWords,
  placeWords,
  type Row,
  readThings,
  retagged,
  shifted,
  soon,
  stageOf,
  starters,
  type Thing,
  type Trip,
  tagFor,
  takenTags,
  turned,
  unnamed,
  webAddress,
  whenWords,
  withLine,
  yearsOf,
} from '@plugins/travel/engine';
import { type LocalDateString as Day, formatLocalDate } from '@shared/dates/localDate';
import { expect, it } from 'vitest';

const home = 'Europe/Berlin';
const day = (text: string) => text as Day;
const at = (iso: string) => new Date(iso);
/** Eight days in Lisbon in May 2027, seven nights. */
const trip = (patch: Partial<Trip> = {}): Trip => ({
  ...newTrip(
    {
      title: 'Lisbon in spring',
      destination: 'Lisbon, Portugal',
      startDate: day('2027-05-12'),
      endDate: day('2027-05-19'),
      currency: 'EUR',
    },
    day('2027-02-01'),
    [],
  ),
  ...patch,
});
const row = (payload: Trip, id = payload.title): Row =>
  ({ id, author: 'me', shared: false, cap: 'full_edit', revision: 1, payload }) as Item<Trip>;
const booking = (patch: Partial<Booking> = {}): Booking => ({
  id: 'b',
  kind: 'Flight',
  title: 'LH1166',
  code: 'K7TQ2P',
  date: '2027-05-12',
  ...patch,
});
const words = (t: Trip, iso: string, zone = home) => whenWords(t, stageOf(t, zone, at(iso)));
let n = 0;
const id = () => `new${++n}`;

// ---- Where a trip stands ----

it('changes its phase with the days, and never reads as days away once it is over', () => {
  const t = trip();
  expect(words(t, '2027-05-04T10:00Z')).toBe('8 days to go');
  expect(words(t, '2027-05-11T10:00Z')).toBe('Tomorrow');
  expect(words(t, '2027-05-12T10:00Z')).toBe('Day 1 of 8');
  expect(words(t, '2027-05-14T10:00Z')).toBe('Day 3 of 8');
  expect(words(t, '2027-05-19T10:00Z')).toBe('Day 8 of 8');
  const after = words(t, '2027-05-20T10:00Z');
  expect(after).toBe(
    `in ${formatLocalDate(day('2027-05-12'), undefined, { month: 'long', year: 'numeric' })}`,
  );
  expect(after).not.toMatch(/day/);
});

it('keeps the clock of the place on the last evening and the first morning', () => {
  const stops = [
    {
      id: 's',
      place: 'Honolulu',
      from: day('2027-05-12'),
      to: day('2027-05-19'),
      tz: 'Pacific/Honolulu',
    },
  ];
  const west = trip({ stops });
  // 08:00 in Berlin on the day of departure is still the evening before in Honolulu.
  expect(stageOf(west, home, at('2027-05-12T06:00Z'))).toMatchObject({ phase: 'Active', nth: 1 });
  // 19 May, 22:00 there, is already the 20th at home.
  expect(stageOf(west, home, at('2027-05-20T08:00Z'))).toMatchObject({
    phase: 'Active',
    day: '2027-05-19',
    nth: 8,
    tz: 'Pacific/Honolulu',
  });
  expect(stageOf(west, home, at('2027-05-20T10:30Z')).phase).toBe('Memory');
  const lisbon = trip({
    stops: stops.map((s) => ({ ...s, place: 'Lisbon', tz: 'Europe/Lisbon' })),
  });
  // Half past midnight in Berlin, 23:30 on the last day in Lisbon.
  expect(stageOf(lisbon, home, at('2027-05-19T22:30Z')).phase).toBe('Active');
  expect(stageOf(lisbon, home, at('2027-05-19T23:30Z')).phase).toBe('Memory');
});

it('starts by the clock of the first booking', () => {
  const stops = [
    { id: 's', place: 'Tokyo', from: day('2027-05-12'), to: day('2027-05-19'), tz: 'Asia/Tokyo' },
  ];
  // 18:00 in Berlin on the 11th is the 12th in Tokyo already.
  const evening = at('2027-05-11T16:00Z');
  expect(stageOf(trip({ stops }), home, evening).phase).toBe('Active');
  const bookings = [booking({ at: '10:00', tz: home, endTz: 'Asia/Tokyo' })];
  expect(stageOf(trip({ stops, bookings }), home, evening).phase).toBe('Planning');
});

it('lets a choice by hand win over the days', () => {
  const chosen = (phase: Trip['phase']) => trip({ phase, phaseSet: true });
  expect(words(chosen('Active'), '2027-05-01T10:00Z')).toBe('Under way');
  expect(words(chosen('Active'), '2027-06-01T10:00Z')).toBe('Under way');
  expect(words(chosen('Memory'), '2027-05-14T10:00Z')).toMatch(/^in /);
  expect(words(chosen('Planning'), '2027-06-01T10:00Z')).toMatch(/^Planned for /);
  // Without the mark the stored phase is only what the days said at the last save.
  expect(words(trip({ phase: 'Planning' }), '2027-05-14T10:00Z')).toBe('Day 3 of 8');
});

it('says which place it is and for how long', () => {
  const stops = [
    { id: '2', place: 'Porto', from: day('2027-05-15'), to: day('2027-05-18') },
    { id: '1', place: 'Lisbon', from: day('2027-05-12'), to: day('2027-05-15') },
  ];
  const t = trip({ stops });
  const say = (iso: string) => placeWords(t, stageOf(t, home, at(iso)));
  expect(say('2027-05-14T10:00Z')).toBe('Lisbon, day 3 of 4.');
  // On the day of the move the new place counts.
  expect(say('2027-05-15T10:00Z')).toBe('Porto, day 1 of 4.');
  expect(say('2027-05-17T10:00Z')).toBe('Porto, day 3 of 4.');
  expect(say('2027-05-01T10:00Z')).toBe('Lisbon and Porto, 7 nights.');
});

it('says once that a trip began or ended, and never about old ones', () => {
  const t = trip();
  const on = (iso: string) => stageOf(t, home, at(iso));
  expect(turned(t, on('2027-05-11T10:00Z'))).toBeUndefined();
  expect(turned(t, on('2027-05-12T10:00Z'))).toBe('Active');
  // This device has seen it already, or somebody saved the trip on the way.
  expect(turned(t, on('2027-05-13T10:00Z'), 'Active')).toBeUndefined();
  expect(turned({ ...t, phase: 'Active' }, on('2027-05-13T10:00Z'))).toBeUndefined();
  expect(turned(t, on('2027-05-20T10:00Z'), 'Active')).toBe('Memory');
  expect(turned(t, on('2027-05-20T10:00Z'))).toBeUndefined();
  expect(turned({ ...t, phase: 'Active' }, on('2027-08-20T10:00Z'))).toBeUndefined();
  const chosen: Trip = { ...t, phase: 'Active', phaseSet: true };
  expect(
    turned(chosen, stageOf(chosen, home, at('2027-01-01T10:00Z')), 'Planning'),
  ).toBeUndefined();
});

it('wants to be seen until it is over', () => {
  const t = trip();
  expect(soon(t, '2027-05-01')).toBe('2027-05-12');
  expect(soon(t, '2027-05-12')).toBe('2027-05-12');
  expect(soon(t, '2027-05-13')).toBe('2027-05-19');
  expect(soon(t, '2027-05-19')).toBe('2027-05-19');
  expect(soon(t, '2027-05-20')).toBeUndefined();
  expect(soon({ ...t, phase: 'Memory', phaseSet: true }, '2027-05-01')).toBeUndefined();
  expect(soon({ ...t, phase: 'Active', phaseSet: true }, '2027-06-01')).toBe('2027-05-19');
});

it('refuses an end before the start with a sentence', () => {
  expect(dateTrouble('2027-05-12', '2027-05-11')).toBe('The last day is before the first one.');
  expect(dateTrouble('2027-05-12', '')).toBe('Please give both days.');
  expect(dateTrouble('2027-05-12', '2027-05-12')).toBe('');
});

it('shows what is under way first, then the next one ahead', () => {
  const now = at('2027-05-14T10:00Z');
  const past = row(trip({ startDate: day('2026-05-12'), endDate: day('2026-05-19') }), 'past');
  const under = row(trip(), 'under');
  const next = row(trip({ startDate: day('2027-06-01'), endDate: day('2027-06-02') }), 'next');
  const later = row(trip({ startDate: day('2027-08-01'), endDate: day('2027-08-02') }), 'later');
  const first = (...rows: Row[]) => firstTrip(rows, (r) => stageOf(r.payload, home, now))?.id;
  expect(first(later, past, next, under)).toBe('under');
  expect(first(later, past, next)).toBe('next');
  expect(first(past)).toBeUndefined();
});

it('moves stops and plans along with a trip, and leaves real bookings alone', () => {
  const t = trip({
    stops: [{ id: 's', place: 'Lisbon', from: day('2027-05-12'), to: day('2027-05-19') }],
    plans: [
      { id: 'a', title: 'Tram', day: day('2027-05-13') },
      { id: 'b', title: 'Tiles' },
    ],
  });
  expect(shifted(t, 7)).toEqual({
    stops: [{ id: 's', place: 'Lisbon', from: '2027-05-19', to: '2027-05-26' }],
    plans: [
      { id: 'a', title: 'Tram', day: '2027-05-20' },
      { id: 'b', title: 'Tiles' },
    ],
  });
  expect(shifted(t, 0).plans).toBe(t.plans);
});

// ---- Tags ----

it('gives every trip a tag of its own, in any script', () => {
  const may = day('2027-05-12');
  expect(tagFor('Lisbon, Portugal', may, [])).toBe('lisbon-2027-05');
  expect(tagFor('Lisbon', may, ['lisbon-2027-05'])).toBe('lisbon-2027-05-2');
  expect(tagFor('Lisbon', may, ['lisbon-2027-05', 'lisbon-2027-05-2'])).toBe('lisbon-2027-05-3');
  expect(tagFor('Київ', may, [])).toBe('київ-2027-05');
  expect(tagFor('東京', may, [])).toBe('東京-2027-05');
  expect(tagFor('!?', may, [])).toBe('trip-2027-05');
  const long = tagFor('A very long name of a very small village', may, []);
  expect(long.length).toBeLessThanOrEqual(30);
  expect(long).toMatch(/[a-z]-2027-05$/);
});

it('follows the old tag as well when expenses keep it', () => {
  const t = trip({ tags: ['lisbon-2027-05', 'family'] });
  const kept = { ...t, ...retagged(t, 'spring', true) };
  expect(moneyTags(kept)).toEqual(['spring', 'lisbon-2027-05']);
  expect(kept.tags).toEqual(['spring', 'lisbon-2027-05', 'family']);
  const left = { ...t, ...retagged(t, 'spring', false) };
  expect(moneyTags(left)).toEqual(['spring']);
  expect(left.tags).toEqual(['spring', 'family']);
  // Going back to a former tag does not list it twice.
  expect(moneyTags({ ...kept, ...retagged(kept, 'lisbon-2027-05', true) })).toEqual([
    'lisbon-2027-05',
    'spring',
  ]);
  expect(takenTags([row(kept, 'a'), row(left, 'b')], 'b')).toEqual(['spring', 'lisbon-2027-05']);
});

// ---- Bookings ----

it('gives older lists the same identifiers on every device', () => {
  const old = trip({
    packing: [
      { label: 'Passport', packed: true },
      { label: 'Socks', packed: false },
    ],
    bookings: [{ kind: 'Stay', title: 'Room', code: '', date: '2027-05-12' }],
  });
  expect(unnamed(old)).toBe(true);
  expect(packingOf(old).map((p) => p.id)).toEqual(['p0', 'p1']);
  expect(packingOf(old)).toEqual(packingOf(structuredClone(old)));
  expect(bookingsOf(old)[0]).toEqual({ ...old.bookings[0], id: 'b0' });
  // An older app may add one more without an identifier later.
  const mixed: { id?: string; label: string }[] = [{ id: 'p1', label: 'A' }, { label: 'B' }];
  expect(named(mixed, 'p').map((p) => p.id)).toEqual(['p1', 'p1x']);
  expect(unnamed(trip())).toBe(false);
});

it('keeps kinds an older app does not know beside one that it does', () => {
  expect(asKind('Car')).toEqual({ kind: 'Transit', sort: 'Car' });
  expect(asKind('Restaurant')).toEqual({ kind: 'Activity', sort: 'Restaurant' });
  expect(asKind('Flight')).toEqual({ kind: 'Flight', sort: undefined });
  expect(kindOf(booking({ kind: 'Transit', sort: 'Car' }))).toBe('Car');
});

it('understands a flight that lands the day before it left', () => {
  // Auckland is 22 hours ahead of Honolulu in June. A flight of 8 h 45.
  const back = booking({
    date: '2027-06-14',
    at: '09:55',
    tz: 'Pacific/Auckland',
    endDate: day('2027-06-13'),
    endAt: '20:40',
    endTz: 'Pacific/Honolulu',
  });
  expect(bookingTrouble(back, home)).toBe('');
  expect(lasting(back, home)).toBe(8 * 60 + 45);
  expect(howLong(8 * 60 + 45)).toBe('8 h 45 min');
  expect(dayGap(back)).toBe('the day before');
  const t = trip({
    startDate: day('2027-06-10'),
    endDate: day('2027-06-14'),
    bookings: [back],
  });
  // It leaves first and lands afterwards, although the calendar says otherwise.
  expect(momentsOf(t, home).map((m) => [m.label, m.day, m.at, m.tz])).toEqual([
    ['Departs', '2027-06-14', '09:55', 'Pacific/Auckland'],
    ['Lands', '2027-06-13', '20:40', 'Pacific/Honolulu'],
  ]);
});

it('counts real hours across midnight and time zones', () => {
  const east = booking({
    at: '20:35',
    tz: home,
    endDate: day('2027-05-13'),
    endAt: '08:05',
    endTz: 'Asia/Kolkata',
  });
  // 18:35 to 02:35 in UTC.
  expect(lasting(east, home)).toBe(8 * 60);
  expect(dayGap(east)).toBe('the next day');
  expect(lasting(booking({ at: '10:00' }), home)).toBeUndefined();
  expect(clockWords('08:05', 'Asia/Kolkata', home)).toBe('08:05, Kolkata time');
  expect(clockWords('08:05', home, home)).toBe('08:05');
  expect(clockWords(undefined, home, home)).toBe('');
});

it('guesses the clocks of a new booking from the days of the trip', () => {
  const t = trip({
    stops: [
      {
        id: 's',
        place: 'Lisbon',
        from: day('2027-05-12'),
        to: day('2027-05-19'),
        tz: 'Europe/Lisbon',
      },
    ],
  });
  const guess = (...[kind, from, to]: [Kind, string, string]) =>
    guessClocks(t, kind, from, to, home);
  expect(guess('Flight', '2027-05-12', '')).toEqual({ tz: undefined, endTz: 'Europe/Lisbon' });
  expect(guess('Flight', '2027-05-19', '')).toEqual({ tz: 'Europe/Lisbon', endTz: home });
  expect(guess('Transit', '2027-05-14', '')).toEqual({ tz: 'Europe/Lisbon', endTz: undefined });
  expect(guess('Stay', '2027-05-12', '2027-05-19')).toEqual({
    tz: 'Europe/Lisbon',
    endTz: undefined,
  });
  expect(guessClocks(trip(), 'Flight', '2027-05-12', '', home)).toEqual({});
});

it('refuses a booking that ends before it begins', () => {
  const wrong = 'This ends before it begins.';
  expect(bookingTrouble(booking({ at: '10:00', endAt: '09:00' }), home)).toBe(wrong);
  expect(bookingTrouble(booking({ endDate: day('2027-05-11') }), home)).toBe(wrong);
  expect(
    bookingTrouble(booking({ endDate: day('2027-05-11'), endTz: 'Pacific/Honolulu' }), home),
  ).toBe('');
  expect(bookingTrouble(booking({ title: ' ' }), home)).toBe('Please give it a name.');
  expect(bookingTrouble(booking({ date: '' }), home)).toBe('Please give the day.');
});

it('finds what comes next, by real time', () => {
  const t = trip({
    bookings: [
      booking({ id: 'out', at: '10:05', endAt: '12:10', tz: home, endTz: 'Europe/Lisbon' }),
      booking({
        id: 'room',
        kind: 'Stay',
        title: 'Casa',
        at: '15:00',
        endDate: day('2027-05-19'),
        tz: 'Europe/Lisbon',
      }),
      booking({ id: 'back', date: '2027-05-19', at: '17:55', tz: 'Europe/Lisbon' }),
    ],
  });
  const next = (iso: string) => nextMoment(t, home, at(iso))?.id;
  expect(next('2027-05-10T08:00Z')).toBe('out:start');
  // Half an hour after departure its code still matters, unless it has landed.
  expect(next('2027-05-12T08:35Z')).toBe('out:start');
  expect(next('2027-05-12T11:15Z')).toBe('room:start');
  // On the last day the flight counts, because a room can be left at any time.
  expect(next('2027-05-19T08:00Z')).toBe('back:start');
  expect(next('2027-05-19T18:30Z')).toBe('room:end');
  expect(next('2027-05-21T08:00Z')).toBeUndefined();
  const [out = booking()] = t.bookings;
  expect(isUsed(out, t, home, at('2027-05-12T11:00Z'))).toBe(false);
  expect(isUsed(out, t, home, at('2027-05-12T11:11Z'))).toBe(true);
  // Someone who says otherwise is right.
  expect(isUsed({ ...out, used: false }, t, home, at('2027-06-01T00:00Z'))).toBe(false);
  expect(isUsed({ ...out, used: true }, t, home, at('2027-05-01T00:00Z'))).toBe(true);
});

it('opens addresses in a map of the device and accepts only web addresses as links', () => {
  expect(mapLink('Rua 1, Lisboa', 'iPhone')).toBe('https://maps.apple.com/?q=Rua%201%2C%20Lisboa');
  expect(mapLink('Rua 1', 'Android')).toBe('geo:0,0?q=Rua%201');
  expect(mapLink('Rua 1', 'Windows')).toBe('https://www.openstreetmap.org/search?query=Rua%201');
  expect(webAddress('example.com/a')).toBe('https://example.com/a');
  expect(webAddress('javascript:alert(1)')).toBeUndefined();
  expect(webAddress('nothing')).toBeUndefined();
});

// ---- Days ----

const plans: Plan[] = [
  { id: 'late', title: 'Fado', day: day('2027-05-13'), at: '21:00' },
  { id: 'free', title: 'Walk', day: day('2027-05-13') },
  { id: 'early', title: 'Tiles', day: day('2027-05-13'), at: '11:00' },
  { id: 'idea', title: 'Boat' },
];
it('puts one day in the order it happens and keeps what has no time where it was put', () => {
  const t = trip({
    plans,
    bookings: [
      booking({ id: 'x', kind: 'Activity', date: '2027-05-13', at: '14:00' }),
      booking({ id: 'y', kind: 'Stay', date: '2027-05-12', endDate: day('2027-05-13') }),
      booking({ id: 'z', kind: 'Stay', date: '2027-05-13' }),
    ],
  });
  const order = (bookings = true) =>
    dayOrder(t, day('2027-05-13'), home, bookings).map((e) => e.id);
  expect(order()).toEqual(['y:end', 'early', 'free', 'x:start', 'late', 'z:start']);
  expect(order(false)).toEqual(['early', 'free', 'late']);
  expect(ideasOf(t).map((p) => p.id)).toEqual(['idea']);
});

it('has every day of the trip and the days around it that hold something', () => {
  const t = trip({
    endDate: day('2027-05-14'),
    plans: [{ id: 'a', title: 'Night before', day: day('2027-05-10') }],
    bookings: [booking({ date: '2027-05-16' })],
  });
  expect(daysOf(t, home)).toEqual([
    '2027-05-10',
    '2027-05-12',
    '2027-05-13',
    '2027-05-14',
    '2027-05-16',
  ]);
  expect(daysOf(t, home, false)).toHaveLength(4);
});

it('moves a plan to a day, in front of another one, or back to the ideas', () => {
  const ids = (list: Plan[]) => list.map((p) => `${p.id}${p.day ? `@${p.day.slice(8)}` : ''}`);
  expect(ids(movePlan(plans, 'idea', day('2027-05-14')))).toEqual([
    'late@13',
    'free@13',
    'early@13',
    'idea@14',
  ]);
  expect(ids(movePlan(plans, 'idea', day('2027-05-13'), 'free'))).toEqual([
    'late@13',
    'idea@13',
    'free@13',
    'early@13',
  ]);
  expect(ids(movePlan(plans, 'free', undefined))).toEqual(['late@13', 'early@13', 'idea', 'free']);
  expect(movePlan(plans, 'nobody', undefined)).toEqual(plans);
});

// ---- Packing ----

it('says which groups are done and what is left', () => {
  const things = named<Thing>(
    [
      { label: 'Passport', packed: true, group: 'Papers' },
      { label: 'Visa', packed: true, group: 'Papers' },
      { label: 'Socks', packed: false, n: 5, group: 'Clothes' },
      { label: 'Shirt', packed: true, group: 'Clothes' },
      { label: 'Book', packed: false },
      { label: 'Sunscreen', packed: false, there: true as const },
    ],
    'p',
  );
  // Six things. One is bought there, three are packed, two are left.
  expect(packingWords(things)).toBe('Papers done. 2 things left. 1 thing to buy there.');
  expect(groupsOf(things).map((g) => [g.name, g.packed, g.of])).toEqual([
    ['Papers', 2, 2],
    ['Clothes', 1, 2],
    ['Everything else', 0, 1],
  ]);
  expect(packedShare(things)).toBe(3 / 5);
  expect(packingWords(things.map((t) => ({ ...t, packed: true })))).toBe('Everything is packed.');
  expect(packingWords([])).toBe('Nothing on the list yet.');
  expect(packedShare([])).toBe(0);
});

it('knows whose things are whose', () => {
  const things = [
    { label: 'A', packed: false, who: 'me' },
    { label: 'B', packed: false, who: 'you' },
    { label: 'C', packed: false },
  ];
  expect(broughtBy(things, 'me').map((t) => t.label)).toEqual(['A']);
  expect(broughtBy(things, '').map((t) => t.label)).toEqual(['C']);
});

it('reads several things at once with their number', () => {
  expect(readThings('3 socks, charger; shirts x2\nT-shirt 4 x, 1 hat, 220V adapter')).toEqual([
    { label: 'socks', n: 3 },
    { label: 'charger' },
    { label: 'shirts', n: 2 },
    { label: 'T-shirt 4 x' },
    { label: 'hat' },
    { label: '220V adapter' },
  ]);
  expect(readThings(' , ')).toEqual([]);
});

it('takes a list along without what was packed, and adds nothing twice', () => {
  const before = [
    { id: 'a', label: 'Passport', packed: true, group: 'Papers', who: 'me' },
    { id: 'b', label: 'Socks', packed: true, n: 4, there: true as const },
  ];
  expect(asPack(before)).toEqual([
    { label: 'Passport', group: 'Papers' },
    { label: 'Socks', n: 4, there: true },
  ]);
  const next = addThings([{ id: 'x', label: 'passport ', packed: true }], asPack(before), id);
  expect(next.map((t) => [t.label, t.packed])).toEqual([
    ['passport ', true],
    ['Socks', false],
  ]);
});

it('reads own lists from the settings and leaves out what it cannot read', () => {
  const pack = { id: 'a', name: 'Hut', things: [{ label: 'Lamp' }], note: 'Warmer socks' };
  expect(packsOf({ packs: [pack, null, { id: 'b' }, 'x'] })).toEqual([pack]);
  expect(packsOf({})).toEqual([]);
  expect(packsOf(undefined)).toEqual([]);
  expect(starters.every((p) => p.things.length > 0)).toBe(true);
});

it('offers the lists of earlier trips, the latest first', () => {
  const packing = [{ id: 'a', label: 'Lamp', packed: true }];
  const on = (start: string, end: string, more: Partial<Trip> = {}) =>
    row(trip({ startDate: day(start), endDate: day(end), packing, ...more }), start);
  const now = on('2027-05-12', '2027-05-19');
  const rows = [
    now,
    on('2025-01-01', '2025-01-02'),
    on('2026-01-01', '2026-01-02'),
    on('2026-06-01', '2026-06-02', { packing: [] }),
    on('2028-01-01', '2028-01-02'),
  ];
  expect(packedBefore(rows, now).map((r) => r.id)).toEqual(['2026-01-01', '2025-01-01']);
});

// ---- Papers and money ----

it('says when a paper runs out, seen from the trip', () => {
  const t = trip();
  const today = day('2027-02-01');
  const say = (until?: string) =>
    paperWords({ id: 'p', label: 'Passport', until: until as Day }, t, today);
  expect(say()).toEqual({ words: '', attention: false });
  expect(say('2027-01-31').words).toMatch(/^Ran out on /);
  expect(say('2027-05-18').words).toMatch(/before you are back$/);
  expect(say('2027-11-18')).toMatchObject({ attention: true });
  expect(say('2027-11-18').words).toMatch(/less than six months/);
  expect(say('2027-11-19')).toMatchObject({ attention: false });
});

const cash = (minor: number, currency: string) => `${currency} ${(minor / 100).toFixed(2)}`;
const fact = (minorUnits: number, currency = 'EUR', pluginId = 'money'): Fact => ({
  id: `${pluginId}${minorUnits}`,
  pluginId,
  label: '',
  formatted: '',
  minorUnits,
  currency,
});
it('adds up what is planned and spent, one currency at a time', () => {
  const t = trip({
    budget: 90_000,
    bookings: [
      booking({ minor: 31_240 }),
      booking({ kind: 'Stay', minor: 20_000, paid: true }),
      booking({ kind: 'Transit', sort: 'Car', minor: 5_000, currency: 'EUR' }),
      booking({ kind: 'Activity', minor: 1_200, currency: 'USD' }),
      booking({}),
    ],
  });
  // Planned: 312.40 + 50.00. The room is paid. Spent: 200.00 + 41.30 from two tags.
  const c = costsOf(t, [fact(20_000), fact(4_130), fact(999, 'EUR', 'home'), fact(700, 'GBP')]);
  expect(c).toMatchObject({ currency: 'EUR', planned: 36_240, spent: 24_130 });
  expect(c.others).toEqual([
    { currency: 'USD', planned: 1_200, spent: 0 },
    { currency: 'GBP', planned: 0, spent: 700 },
  ]);
  expect(c.kinds.map((k) => [k.label, k.minor])).toEqual([
    ['Flights', 31_240],
    ['Stays', 20_000],
    ['Cars', 5_000],
  ]);
  // 900.00 - 241.30 - 362.40 = 296.30
  expect(costWords(c, cash)).toBe(
    'EUR 241.30 spent and EUR 362.40 still planned of EUR 900.00. EUR 296.30 left.',
  );
  expect(costWords({ ...c, budget: 50_000 }, cash)).toMatch(/EUR 103.70 more than set aside\.$/);
});

it('gives no hint of spending to someone Money does not answer', () => {
  const t = trip({ budget: 90_000, bookings: [booking({ minor: 31_240 })] });
  const c = costsOf(t, []);
  expect(c.spent).toBeUndefined();
  const said = costWords(c, cash);
  expect(said).toBe('EUR 312.40 of EUR 900.00 planned in bookings.');
  expect(said).not.toMatch(/spent|left/);
  expect(costWords(costsOf(trip()), cash)).toBe('');
  expect(costWords(costsOf(trip({ budget: 5_000 })), cash)).toBe('EUR 50.00 set aside.');
  // Prices belong to bookings, so they go when those are switched off.
  expect(costsOf(t, [], false)).toMatchObject({ planned: 0, kinds: [] });
});

it('keeps the budget in its own currency', () => {
  const t = trip({ currency: 'INR', budget: 10_000, budgetCurrency: 'EUR' });
  expect(costsOf({ ...t, bookings: [booking({ minor: 500 })] })).toMatchObject({
    currency: 'EUR',
    planned: 0,
    others: [{ currency: 'INR', planned: 500 }],
  });
  // Without one, what Money knows comes in its own currency and stays readable.
  const plain = costsOf(trip({ currency: 'INR' }), [fact(24_000)]);
  expect(plain).toMatchObject({ currency: 'EUR', spent: 24_000, others: [] });
});

// ---- Diary and years ----

it('keeps one line for each person and day', () => {
  const d = day('2027-05-13');
  const one = { ...trip(), lines: withLine(trip(), d, 'me', ' Rain, then tarts ', id) };
  const two = { ...one, lines: withLine(one, d, 'you', 'The tram', id) };
  const changed = { ...two, lines: withLine(two, d, 'me', 'Only tarts', id) };
  expect(changed.lines?.map((l) => [l.by, l.text])).toEqual([
    ['me', 'Only tarts'],
    ['you', 'The tram'],
  ]);
  expect(changed.lines?.[0]?.id).toBe(one.lines?.[0]?.id);
  expect(withLine(changed, d, 'me', ' ', id)?.map((l) => l.by)).toEqual(['you']);
});

it('counts nights, each once and in the year it was slept', () => {
  const winter = row(trip({ startDate: day('2026-12-29'), endDate: day('2027-01-03') }), 'w');
  const inside = row(trip({ startDate: day('2026-12-30'), endDate: day('2026-12-31') }), 'i');
  // 29, 30 and 31 December, then 1 and 2 January. The other trip adds none.
  const nights = nightsAway([winter, inside], day('2026-01-01'), day('2027-12-31'));
  expect([...nights.keys()]).toEqual([
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
  ]);
  expect(nightsOf(winter.payload)).toBe(5);
  // One day at a time gives the same total.
  const single = [...nights.keys()].reduce(
    (sum, d) => sum + nightsAway([winter, inside], d, d).size,
    0,
  );
  expect(single).toBe(5);
  // A trip put back into planning did not happen on its days.
  const off = { ...winter.payload, phase: 'Planning' as const, phaseSet: true as const };
  expect(nightsAway([row(off)], day('2026-01-01'), day('2027-12-31')).size).toBe(0);
  const years = yearsOf([winter, inside], day('2027-01-02'));
  // The night of 2 January has not been slept yet on that day.
  expect(years.map((y) => [y.year, y.trips.length, y.nights])).toEqual([['2026', 2, 3]]);
  expect(yearsOf([row(trip())], day('2027-05-14'))[0]?.nights).toBe(2);
});
