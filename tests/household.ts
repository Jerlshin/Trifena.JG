import { base, type Change } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  getTodayLocalDate,
  type LocalDateString,
  localMidnightMillis,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { uid, zone } from './life';

const root = `users/${uid}`;
const registry = createDefaultPluginRegistry();
const blank = { tags: [] as string[], links: [], activity: {}, body: '' };

/**
 * The second half of an ordinary life: time, body, people, trips, upkeep, reading, choices and the
 * kitchen. Kept apart from `life`, so its counts, reads and reference images never move with it.
 */
export function household(
  today: LocalDateString = getTodayLocalDate(zone),
): [string, BaseDocument][] {
  const all: [string, BaseDocument][] = [];
  const put = (plugin: string, id: string, payload: object, at = root) => {
    registry.getById(plugin)?.payloadSchema?.parse(payload);
    all.push([
      `${at}/modules/${plugin}/items/${id}`,
      { ...makeItem(uid, payload, true), id, revision: 1 },
    ]);
  };
  const event = (id: string, title: string, inDays: number, more: object = {}) =>
    put('rhythm', id, { ...blank, kind: 'event', title, date: add(today, inDays), ...more });
  event('stand', 'Dentist', 0, { time: '09:15', durationMins: 45 });
  event('write', 'Write the grant draft', 0, {
    kind: 'timeblock',
    time: '10:30',
    durationMins: 90,
  });
  event('choir', 'Choir rehearsal', 1, { time: '19:00', durationMins: 120, tags: ['music'] });
  event('exam', 'Statistics exam', 23, { kind: 'countdown', body: 'Two sheets of notes allowed.' });
  event('home', 'Flight home', 41, { kind: 'countdown' });
  event('anniv', 'Our anniversary', -200, { kind: 'countdown', repeatYearly: true });
  event('visit', 'Visit from Cleo', -6, { time: '16:00' });

  const marks: Record<string, Record<string, object>> = {};
  for (let i = 0; i < 24; i++) {
    const day = add(today, -i);
    const wave = Math.sin(i * 1.7);
    const key = day.slice(0, 7);
    marks[key] ??= {};
    marks[key][day] = {
      sleepHours: 7 + Math.round(wave * 2) / 2,
      moveMins: i % 4 === 3 ? 0 : 25 + Math.round(20 * Math.abs(wave)),
      moveType: i % 4 === 3 ? 'Rest' : i % 3 ? 'Walk' : 'Strength',
      water: 5 + (i % 4),
      recovery: i % 5 ? 'Steady' : 'Rest & Recover',
      factors: i % 3 ? ['hydrated', 'outdoors'] : ['stretched'],
      note: i === 0 ? 'Legs heavy, head clear.' : '',
    };
  }
  for (const [month, days] of Object.entries(marks))
    all.push([
      `${root}/bodyRollups/${month}`,
      { ...base(month), revision: 1, marks: days } as BaseDocument,
    ]);
  put('body', 'push', {
    ...blank,
    kind: 'workout',
    title: 'Short strength circuit',
    category: 'Strength',
    targetMins: 30,
    body: 'Squats, rows, press. Three easy rounds.',
    activity: { [add(today, -2)]: 1, [add(today, -5)]: 1 },
  });
  put('body', 'wind', {
    ...blank,
    kind: 'care',
    title: 'Evening wind-down',
    category: 'Care',
    targetMins: 15,
  });

  const person = (id: string, title: string, more: object) =>
    put('people', id, {
      ...blank,
      title,
      relationship: 'Close Friend',
      cadenceDays: 30,
      lastConnected: today,
      favorites: '',
      giftIdeas: [],
      ...more,
    });
  person('amma', 'Amma', {
    relationship: 'Family',
    cadenceDays: 7,
    lastConnected: add(today, -9),
    birthday: '07-02',
    favorites: 'Filter coffee, jasmine, long calls on Sunday',
    giftIdeas: ['A framed photo of the river', 'Wool shawl'],
  });
  person('bea', 'Bea Lindqvist', { lastConnected: add(today, -12), birthday: '11-23' });
  person('prof', 'Dr. Okonkwo', {
    relationship: 'Mentor',
    cadenceDays: 90,
    lastConnected: add(today, -40),
    body: 'Ask about the summer school.',
  });
  person('cleo', 'Cleo', { cadenceDays: 21, lastConnected: add(today, -6) });

  const trip = (id: string, title: string, from: number, to: number, more: object) =>
    put('travel', id, {
      ...blank,
      title,
      destination: '',
      startDate: add(today, from),
      endDate: add(today, to),
      currency: 'EUR',
      phase: 'Planning',
      envelopeTag: id,
      packing: [],
      bookings: [],
      ...more,
    });
  trip('kochi', 'Three weeks at home', 41, 62, {
    destination: 'Kochi, India',
    currency: 'INR',
    packing: [
      { label: 'Passport & visa', packed: true },
      { label: 'Gifts for the cousins', packed: false },
      { label: 'Power adapter', packed: false },
    ],
    bookings: [
      { kind: 'Flight', title: 'FRA → COK', code: 'K7TQ2P', date: add(today, 41) },
      { kind: 'Stay', title: 'Guesthouse by the ferry', code: '', date: add(today, 48) },
    ],
  });
  trip('alps', 'A weekend above the trees', -1, 1, {
    destination: 'Mittenwald',
    phase: 'Active',
    packing: [
      { label: 'Boots', packed: true },
      { label: 'Rain jacket', packed: true },
      { label: 'Head torch', packed: false },
    ],
    bookings: [{ kind: 'Transit', title: 'Regional train', code: '', date: add(today, 1) }],
  });
  trip('lisbon', 'Lisbon in February', -122, -117, {
    destination: 'Lisbon',
    phase: 'Memory',
    body: 'Custard tarts before nine. The tram that never came, and the walk that did.',
  });

  const chore = (id: string, title: string, room: string, cadenceDays: number, ago: number) =>
    put('home', id, {
      ...blank,
      kind: 'chore',
      title,
      room,
      cadenceDays,
      lastDone: add(today, -ago),
      activity: { [add(today, -ago)]: 1 },
    });
  chore('sheets', 'Change the sheets', 'Bedroom', 14, 16);
  chore('kettle', 'Descale the kettle', 'Kitchen', 45, 30);
  chore('plants', 'Water the big plants', 'Living room', 7, 2);
  chore('filter', 'Clean the extractor filter', 'Kitchen', 60, 71);
  put('home', 'machine', {
    ...blank,
    kind: 'asset',
    title: 'Washing machine',
    room: 'Bathroom',
    purchaseDate: add(today, -400),
    warrantyUntil: add(today, 330),
    serial: 'WM-2041-88',
    body: 'Manual is in the blue folder.',
  });
  put('home', 'bike', {
    ...blank,
    kind: 'asset',
    title: 'City bicycle',
    room: 'Hallway',
    serial: 'FR-77120',
  });

  const work = (id: string, title: string, creator: string, more: object) =>
    put('library', id, {
      ...blank,
      title,
      creator,
      mediaType: 'Book',
      status: 'In Progress',
      progress: 0,
      total: 0,
      unit: 'pages',
      rating: 0,
      mood: '',
      quotes: [],
      ...more,
    });
  work('rivers', 'A Field Guide to Slow Rivers', 'M. Andersen', {
    progress: 148,
    total: 312,
    quotes: ['Water is patient with stone.'],
    activity: { [add(today, -1)]: 1 },
  });
  work('stats', 'Statistics Without Tears', 'Course notes', {
    mediaType: 'Course',
    unit: 'lessons',
    progress: 9,
    total: 14,
  });
  work('winter', 'The Winter Kitchen', 'Ines Falk', { status: 'Want' });
  work('atlas', 'Atlas of Small Islands', 'J. Roe', {
    status: 'Finished',
    progress: 220,
    total: 220,
    rating: 4,
    finishedOn: add(today, -31),
  });

  put('decisions', 'flat', {
    ...blank,
    kind: 'decision',
    title: 'Stay in the flat another year',
    context: 'The rent rises in autumn, and moving would land in exam season.',
    options: ['Stay a year', 'Move across the river', 'Sublet over summer'],
    chosen: 'Stay a year',
    assumptions: 'The rise stays under five percent.',
    emotionalState: 'Relieved, a little cautious',
    reviewDate: add(today, 12),
    status: 'Open',
    activity: { [add(today, -20)]: 1 },
  });
  put('decisions', 'course', {
    ...blank,
    kind: 'decision',
    title: 'Drop the evening course',
    context: 'Three nights a week had become five.',
    options: ['Drop it', 'Finish the term'],
    chosen: 'Drop it',
    assumptions: 'The free evenings will go to rest and choir.',
    emotionalState: 'Tired',
    reviewDate: add(today, -4),
    outcome: 'Choir, yes. Rest took longer to learn.',
    lessons: 'An empty evening needs protecting too.',
    status: 'Reviewed',
    activity: { [add(today, -95)]: 1 },
  });
  const principle = (id: string, title: string, body: string) =>
    put('decisions', id, {
      ...blank,
      kind: 'principle',
      title,
      context: '',
      options: [],
      chosen: '',
      assumptions: '',
      emotionalState: '',
      status: 'Open',
      body,
    });
  principle('sleep', 'Sleep on anything that costs a month', 'Money, time or peace.');
  principle('first', 'Call before writing', '');

  const hearth = (id: string, kind: string, title: string, more: object = {}) =>
    put('hearth', id, { ...blank, kind, title, ...more });
  hearth('oats', 'grocery', 'Rolled oats', { aisle: 'Pantry', checked: false });
  hearth('spinach', 'grocery', 'Spinach', { aisle: 'Produce', checked: false });
  hearth('lemons', 'grocery', 'Lemons', { aisle: 'Produce', checked: true });
  hearth('dal', 'recipe', 'Dal with spinach', {
    dayOfWeek: 'Monday',
    ingredients: ['Red lentils', 'Spinach', 'Cumin', 'Lemon'],
    body: 'Lentils first, spinach at the end. Lemon off the heat.',
  });
  hearth('soup', 'recipe', 'Clear vegetable soup', {
    dayOfWeek: 'Thursday',
    ingredients: ['Carrots', 'Leek', 'Stock'],
  });
  hearth('lamp', 'wishlist', 'A warm reading lamp', { recipientUid: uid, priceHint: 'about 40' });

  put('scripture', 'plan', {
    ...blank,
    kind: 'plan',
    title: 'Psalms, unhurried',
    canon: 73,
    books: ['PSA'],
    days: 75,
    start: add(today, -30),
    done: 24,
  });
  put('scripture', 'prayer', {
    ...blank,
    kind: 'prayer',
    title: 'For Amma’s operation',
    status: 'Active',
  });
  put('scripture', 'thanks', {
    ...blank,
    kind: 'prayer',
    title: 'A place to live near the river',
    status: 'Answered',
    answeredOn: add(today, -70),
  });
  return all;
}

/** Sealed and opened appreciation in the shared circle, and one half of this month's answers. */
export function rituals(today: LocalDateString = getTodayLocalDate(zone)): Change[] {
  const circle = 'circles/garden';
  const end = `${today.slice(0, 4)}-12-31`;
  const jar = (id: string, author: string, unlockDate: string, body: string) => {
    const receipt = {
      ...base(id),
      author,
      authorLabel: author === uid ? 'You' : author,
      unlockDate,
      unlockAt: localMidnightMillis(assertLocalDate(unlockDate), zone),
    } as BaseDocument;
    return [
      { path: `${circle}/jarReceipts/${id}`, data: receipt },
      { path: `${circle}/jarNotes/${id}`, data: { ...receipt, body } as BaseDocument },
    ];
  };
  const month = `m_${today.slice(0, 7)}`;
  const receipt = {
    ...base(`${month}_Bea`),
    author: 'Bea',
    question: 'Monthly State of Us — Joyful, Heavy & One Wish',
    prompt: month,
  } as BaseDocument;
  return [
    ...jar('sealed', 'Bea', end, 'This text must never reach the page before its day.'),
    ...jar('mine', uid, end, 'You waited up for me on the late train night.'),
    ...jar(
      'opened',
      'Cleo',
      add(today, -30),
      'Thank you for carrying the soil up four flights without saying a word about it.',
    ),
    { path: `${circle}/receipts/${month}_Bea`, data: receipt },
    {
      path: `${circle}/answers/${month}_Bea`,
      data: {
        ...receipt,
        body: 'Joyful: The first tomatoes, and eating them on the roof.\n\nHeavy: Two weeks without a free evening.\n\nWish for next month: One whole Sunday with no plans.',
      } as BaseDocument,
    },
  ];
}
