import { base, type Change } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import { type Entry, posting } from '@plugins/money/engine';
import {
  addDaysLocalDate as add,
  getTodayLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { sameCurrency } from '@shared/money/fx';
import type { BaseDocument } from '@shared/schemas/base';
import { household } from './household';
import { company, life, uid, zone } from './life';

const root = `users/${uid}`;
const registry = createDefaultPluginRegistry();
const blank = { tags: [] as string[], links: [], activity: {} as Record<string, number>, body: '' };
const words =
  'river lamp garden letter winter bread ladder harbour cousin window orchard violin'.split(' ');
const pick = <T>(list: readonly T[], i: number) => list[i % list.length] as T;
const name = (i: number) => `${pick(words, i)} ${pick(words, Math.floor(i / 12) + 3)} ${i}`;

/**
 * Two years of a life in all sixteen modules, with 60 to 400 records each, on top of the small seed.
 * For volume, reads and speed. Reference images use the small seed, so they never move with this one.
 */
export function fullLife(
  today: LocalDateString = getTodayLocalDate(zone),
): [string, BaseDocument][] {
  const all: [string, BaseDocument][] = [...life(today), ...household(today), ...company(today)];
  const put = (plugin: string, i: number, payload: object, at = root) => {
    // The app hides what it cannot read, so a typo here must fail loudly instead.
    registry.getById(plugin)?.payloadSchema?.parse(payload);
    const id = `${plugin}-${String(i).padStart(3, '0')}`;
    const stamp = `${add(today, -(i % 700))}T09:00:00.000Z`;
    all.push([
      `${at}/modules/${plugin}/items/${id}`,
      { ...makeItem(uid, payload, true), id, revision: 1, createdAt: stamp, updatedAt: stamp },
    ]);
  };
  const many = (count: number, make: (i: number) => void) => {
    for (let i = 0; i < count; i++) make(i);
  };
  many(60, (i) =>
    put('habits', i, {
      title: `Habit ${name(i)}`,
      mode: 'Binary',
      goal: 1,
      unit: '',
      steps: [],
      start: add(today, -600),
      anchor: pick(['Morning', 'Afternoon', 'Evening', 'Anytime'], i),
      area: 'Health',
      cue: '',
      schedule: 'Daily',
      days: [0, 1, 2, 3, 4, 5, 6],
      interval: 1,
      // Nobody keeps sixty habits at once. Most of these are finished chapters.
      state: i < 6 ? 'Active' : 'Archived',
      summary: false,
    }),
  );
  many(400, (i) =>
    put('tasks', i, {
      ...blank,
      title: `Task ${name(i)}`,
      due: i % 5 ? add(today, (i % 90) - 20) : null,
      priority: pick(['high', 'medium', 'low'], i),
      rank: i,
      stage: i % 3 ? 'Done' : 'Inbox',
      repeat: 'Never',
      assignee: '',
      subtasks: [],
      tags: [pick(words, i)],
      activity: i % 3 ? { [add(today, -(i % 300))]: 1 } : {},
    }),
  );
  many(200, (i) =>
    put('notes', i, {
      ...blank,
      title: `Note ${name(i)}`,
      body: `Something about ${name(i + 5)}.\n\nA second paragraph for ${name(i + 9)}.`,
      folder: pick(['Notebook', 'Ideas', 'Work'], i),
      pinned: i % 60 === 0,
    }),
  );
  many(60, (i) =>
    put('goals', i, {
      ...blank,
      title: `Goal ${name(i)}`,
      start: add(today, -300),
      due: add(today, (i % 200) - 60),
      target: 100,
      unit: 'pages',
      currency: '',
      metric: null,
      progress: { value: i, asOf: add(today, -1) },
      milestones: [],
      state: i < 8 ? 'Active' : 'Reached',
    }),
  );
  many(150, (i) =>
    put('scripture', i, {
      ...blank,
      kind: 'prayer',
      title: `For ${name(i)}`,
      status: i % 4 ? 'Answered' : 'Active',
      ...(i % 4 ? { answeredOn: add(today, -i) } : {}),
    }),
  );
  many(300, (i) =>
    put('rhythm', i, {
      ...blank,
      kind: pick(['event', 'timeblock', 'event', 'countdown'], i),
      title: `Plan ${name(i)}`,
      date: add(today, i - 240),
      time: `${String(8 + (i % 10)).padStart(2, '0')}:30`,
      durationMins: 30 + (i % 4) * 15,
    }),
  );
  many(80, (i) =>
    put('people', i, {
      ...blank,
      title: `Person ${name(i)}`,
      relationship: pick(['Family', 'Close Friend', 'Mentor', 'Community'], i),
      birthday: add(today, i * 4).slice(5),
      cadenceDays: pick([7, 14, 30, 90], i),
      lastConnected: add(today, -(i % 60)),
      favorites: '',
      giftIdeas: [],
    }),
  );
  many(60, (i) =>
    put('travel', i, {
      ...blank,
      title: `Trip ${name(i)}`,
      destination: pick(words, i),
      startDate: add(today, i * 12 - 660),
      endDate: add(today, i * 12 - 655),
      currency: 'EUR',
      phase: i * 12 - 655 < 0 ? 'Memory' : 'Planning',
      envelopeTag: `trip-${i}`,
      packing: [],
      bookings: [],
    }),
  );
  many(80, (i) =>
    put('home', i, {
      ...blank,
      kind: i % 4 ? 'chore' : 'asset',
      title: `Upkeep ${name(i)}`,
      room: pick(['Kitchen', 'Bathroom', 'Hallway'], i),
      ...(i % 4
        ? { cadenceDays: pick([7, 30, 180], i), lastDone: add(today, -(i % 40)) }
        : { warrantyUntil: add(today, i * 9 - 100) }),
    }),
  );
  many(150, (i) =>
    put('library', i, {
      ...blank,
      title: `Work ${name(i)}`,
      creator: `Author ${pick(words, i + 2)}`,
      mediaType: pick(['Book', 'Article', 'Podcast', 'Film', 'Course'], i),
      status: i < 5 ? 'In Progress' : i % 3 ? 'Finished' : 'Want',
      progress: i < 5 ? 40 : 0,
      total: 200,
      unit: 'pages',
      rating: i % 3 ? 1 + (i % 5) : 0,
      mood: '',
      quotes: [],
      ...(i >= 5 && i % 3 ? { finishedOn: add(today, -i * 4) } : {}),
    }),
  );
  many(70, (i) =>
    put('decisions', i, {
      ...blank,
      kind: 'decision',
      title: `Choice ${name(i)}`,
      context: '',
      options: ['One way', 'Another'],
      chosen: 'One way',
      assumptions: '',
      emotionalState: 'Calm',
      reviewDate: add(today, i * 7 - 200),
      status: i * 7 - 200 < 0 ? 'Reviewed' : 'Open',
    }),
  );
  many(180, (i) =>
    put('hearth', i, {
      ...blank,
      kind: i % 3 ? 'grocery' : 'recipe',
      title: `Kitchen ${name(i)}`,
      ...(i % 3
        ? { aisle: pick(['Produce', 'Pantry', 'Dairy'], i), checked: i > 25 }
        : { ingredients: ['Salt', pick(words, i)] }),
    }),
  );
  many(60, (i) =>
    put('body', i, {
      ...blank,
      kind: 'workout',
      title: `Session ${name(i)}`,
      category: 'Strength',
      targetMins: 30,
    }),
  );
  many(60, (i) =>
    put(
      'tasks',
      i,
      {
        ...blank,
        title: `Shared ${name(i)}`,
        due: i % 2 ? add(today, i % 30) : null,
        priority: 'medium',
        rank: i,
        stage: i % 2 ? 'Inbox' : 'Done',
        repeat: 'Never',
        assignee: '',
        subtasks: [],
      },
      'circles/garden',
    ),
  );
  return [...all, ...ledger(today), ...months(today)];
}
/** Twenty months before the small seed begins, so its own months stay exactly as they are. */
function ledger(today: LocalDateString): [string, BaseDocument][] {
  const changes: Change[] = [];
  const edge = add(today, -120).slice(0, 7);
  for (let i = 150; i < 730; i += 2) {
    const day = add(today, -i);
    if (day.slice(0, 7) >= edge) continue;
    const amount = -(700 + ((i * 37) % 4000));
    const entry: Entry = {
      kind: 'expense',
      day,
      tz: zone,
      at: `${day}T12:00:00.000Z`,
      by: uid,
      title: pick(['Market', 'Bakery', 'Tram', 'Chemist'], i),
      category: pick(['Groceries', 'Eating out', 'Transport', 'Health'], i / 2),
      wallet: 'main',
      amount,
      currency: 'EUR',
      home: 'EUR',
      homeAmount: amount,
      fx: sameCurrency(day),
    };
    changes.push(...posting(root, `old${i}`, entry).filter((c) => c.path.includes('ledgerMonths')));
  }
  const docs = new Map<string, BaseDocument & { marks?: Record<string, unknown> }>();
  for (const { path, data } of changes) {
    const next = structuredClone(data) as BaseDocument & { marks?: Record<string, unknown> };
    next.marks = { ...docs.get(path)?.marks, ...next.marks };
    docs.set(path, next);
  }
  return [...docs];
}
/** Body months for the time before the small seed. */
function months(today: LocalDateString): [string, BaseDocument][] {
  const marks: Record<string, Record<string, object>> = {};
  const edge = add(today, -31).slice(0, 7);
  for (let i = 32; i < 730; i++) {
    const day = add(today, -i);
    const month = day.slice(0, 7);
    if (month >= edge) continue;
    marks[month] ??= {};
    marks[month][day] = {
      sleepHours: 6 + (i % 5) / 2,
      moveMins: (i * 7) % 60,
      moveType: 'Walk',
      water: 4 + (i % 5),
      recovery: 'Steady',
      factors: [],
      note: '',
    };
  }
  return Object.entries(marks).map(([month, days]) => [
    `${root}/bodyRollups/${month}`,
    { ...base(month), revision: 1, marks: days } as BaseDocument,
  ]);
}
