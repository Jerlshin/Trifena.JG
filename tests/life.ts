import { base, type Change } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import { blankDay, blankWeek, moodIndex } from '@plugins/journal/engine';
import { type Entry, posting, shareOut } from '@plugins/money/engine';
import { label, parsePassage } from '@plugins/scripture/engine';
import {
  addDaysLocalDate as add,
  getTodayLocalDate,
  getWeekStartLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import {
  type FxTable,
  REFERENCE_EUR_RATES_MICROS,
  sameCurrency,
  snapshotRate,
} from '@shared/money/fx';
import type { BaseDocument } from '@shared/schemas/base';

export const uid = 'local-sandbox-owner';
const root = `users/${uid}`;
export const zone = 'Europe/Berlin';
export const today = getTodayLocalDate(zone);
export const rates: FxTable = {
  date: new Date().toISOString().slice(0, 10),
  asOf: today,
  source: 'frankfurter',
  rates: {
    ...REFERENCE_EUR_RATES_MICROS,
    EUR: 1_000_000,
    USD: 1_080_000,
    INR: 98_400_000,
    IDR: 19_694_420_000,
  },
};
/** Applies the same merge rules as the stores, so seeded months look exactly like posted ones. */
function apply(changes: Change[]) {
  const docs = new Map<string, BaseDocument & { marks?: Record<string, unknown> }>();
  for (const c of changes) {
    const old = docs.get(c.path);
    const next = structuredClone(c.data) as BaseDocument & { marks?: Record<string, unknown> };
    if (old && c.mergeKey) next.marks = { ...old.marks, ...next.marks };
    if (c.add) {
      const sums = { ...(old?.marks as Record<string, number> | undefined) };
      for (const [k, v] of Object.entries(c.add)) sums[k] = (sums[k] ?? 0) + v;
      next.marks = sums;
    }
    docs.set(c.path, next);
  }
  return [...docs];
}
let state = 11;
function random() {
  state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
  return state / 4_294_967_296;
}
const registry = createDefaultPluginRegistry();
const at = (path: string, id: string, payload: object, shared = true): Change => {
  // The app hides records it cannot read, so a typo here must fail loudly instead.
  registry.getById(path.split('/')[3] ?? '')?.payloadSchema?.parse(payload);
  const data = { ...makeItem(uid, payload, shared), id, revision: 1 };
  return { path: `${path}/${id}`, data };
};
const common = { tags: [] as string[], links: [], activity: {} };
/** Four months of an ordinary life: enough for charts, budgets, comparisons and a full calendar. */
export function life(today: LocalDateString = getTodayLocalDate(zone)) {
  state = 11;
  const start = add(today, -120);
  const all: Change[] = [];
  const mine = (plugin: string, id: string, payload: object) =>
    all.push(at(`${root}/modules/${plugin}/items`, id, payload));
  const habit = (id: string, title: string, more: object = {}) =>
    mine('habits', id, {
      title,
      mode: 'Binary',
      goal: 1,
      unit: '',
      steps: [],
      start,
      anchor: 'Morning',
      area: 'Health',
      cue: '',
      schedule: 'Daily',
      days: [0, 1, 2, 3, 4, 5, 6],
      interval: 1,
      state: 'Active',
      summary: false,
      ...more,
    });
  habit('walk', 'Morning walk');
  habit('water', 'Drink water', { mode: 'Target', goal: 8, unit: 'glasses', anchor: 'Anytime' });
  habit('read', 'Read before bed', { anchor: 'Evening', area: 'Mind' });
  mine('money', 'main', {
    kind: 'wallet',
    title: 'Everyday',
    type: 'Bank',
    currency: 'EUR',
    archived: false,
  });
  mine('money', 'home', {
    kind: 'wallet',
    title: 'Family rupiah',
    type: 'Savings',
    currency: 'IDR',
    archived: false,
  });
  mine('money', 'food', {
    kind: 'budget',
    title: 'Groceries',
    category: 'Groceries',
    limit: 32_000,
    currency: 'EUR',
  });
  mine('money', 'fun', {
    kind: 'budget',
    title: 'Eating out',
    category: 'Eating out',
    limit: 9_000,
    currency: 'EUR',
  });
  mine('money', 'rent', {
    kind: 'bill',
    title: 'Rent',
    amount: 72_000,
    currency: 'EUR',
    category: 'Home',
    wallet: 'main',
    every: 'Monthly',
    due: add(today, 3),
    anchor: Number(add(today, 3).slice(-2)),
    active: true,
  });
  const entry = (
    day: LocalDateString,
    title: string,
    category: string,
    amount: number,
    more: Partial<Entry> = {},
  ): Entry => ({
    kind: amount < 0 ? 'expense' : 'income',
    day,
    tz: zone,
    at: `${day}T10:00:00.000Z`,
    by: uid,
    title,
    category,
    wallet: 'main',
    amount,
    currency: 'EUR',
    home: 'EUR',
    homeAmount: amount,
    fx: sameCurrency(day),
    ...more,
  });
  const post = (id: string, e: Entry) => all.push(...posting(root, id, e));
  post('open', entry(start, 'Opening balance', '', 240_000, { kind: 'opening' }));
  for (let i = 0; i <= 120; i++) {
    const day = add(start, i);
    const slept = random();
    const page = blankDay(uid, day);
    const mood = Math.max(1, Math.min(5, Math.round(1.6 + slept * 3.2 + random())));
    const written = i % 6 === 0;
    const item = {
      ...page,
      revision: 1,
      payload: {
        ...page.payload,
        mood,
        energy: Math.max(1, Math.min(5, Math.round(1 + slept * 4))),
        line: written ? 'A slow start, then the light came in.' : '',
        gratitude: written ? ['A long call with home'] : [],
        body: written ? 'Walked the long way back and **noticed the river**.' : '',
      },
    };
    if (i % 11 !== 5) {
      const path = `${root}/modules/journal/items`;
      all.push({ path: `${path}/${day}`, data: item }, ...moodIndex(path, item));
    }
    const walked = slept > 0.35;
    const marks = {
      walk: { value: Number(walked), score: Number(walked) },
      water: { value: Math.round(slept * 8), score: Math.min(1, Math.round(slept * 8) / 8) },
      read: { value: Number(random() > 0.4), score: 1 },
    };
    marks.read.score = marks.read.value;
    for (const [id, m] of Object.entries(marks))
      if (i < 120 || id === 'walk') {
        const mark = {
          root,
          steps: [],
          skip: false,
          note: '',
          recorded: true,
          timezone: zone,
          ...m,
        };
        const key = `${id}_${day}`;
        const log = {
          ...base(key),
          habitId: id,
          localDate: day,
          ...mark,
        } as unknown as BaseDocument;
        const month = { ...base(day.slice(0, 7)), marks: { [key]: mark } } as BaseDocument;
        all.push(
          { path: `${root}/habitLogs/${key}`, data: log },
          { path: `${root}/habitRollups/${month.id}`, data: month, mergeKey: key },
        );
      }
    if (day.endsWith('-01')) post(`pay${i}`, entry(day, 'Stipend', 'Salary', 165_000));
    if (day.endsWith('-05')) post(`tv${i}`, entry(day, 'Streaming', 'Subscriptions', -1299));
    if (i % 3 === 0)
      post(`food${i}`, entry(day, 'Market', 'Groceries', -Math.round(900 + random() * 3200)));
    if (i % 9 === 4)
      post(
        `out${i}`,
        entry(day, 'Dinner with friends', 'Eating out', -Math.round(1400 + random() * 1800)),
      );
    if (i % 40 === 10) {
      const fx = snapshotRate(rates, 'EUR', 'IDR');
      if (fx)
        post(
          `send${i}`,
          entry(day, 'To family', '', -10_000, {
            kind: 'transfer',
            toWallet: 'home',
            toAmount: 196_944_200,
            toCurrency: 'IDR',
            fx,
          }),
        );
    }
  }
  const monday = getWeekStartLocalDate(today, 'monday');
  const week = blankWeek(uid, monday);
  all.push({
    path: `${root}/modules/journal/items/${monday}-week`,
    data: {
      ...week,
      id: `${monday}-week`,
      revision: 1,
      payload: { ...week.payload, answers: ['Quiet mornings', '', ''] },
    } as BaseDocument,
  });
  const task = (
    id: string,
    title: string,
    stage: string,
    due: string | null,
    priority = 'medium',
  ) =>
    mine('tasks', id, {
      ...common,
      title,
      body: '',
      due,
      priority,
      rank: 1,
      stage,
      repeat: 'Never',
      assignee: '',
      subtasks: [],
      tags: ['home'],
      activity: stage === 'Done' ? { [add(today, -2)]: 1 } : {},
    });
  task('seeds', 'Order seeds for the balcony', 'Inbox', today, 'high');
  task('call', 'Call the dentist', 'Doing', add(today, 2));
  task('letter', 'Post the letter', 'Done', add(today, -2));
  mine('notes', 'river', {
    ...common,
    title: 'Things worth keeping',
    body: '# Small list\n- The river at seven\n- [ ] Print the photo',
    folder: 'Notebook',
    pinned: true,
  });
  for (const [i, ref, text] of [
    [0, 'Sirach 2:1-6', 'Held steady when the wind picked up.'],
    [1, 'Psalms 46:10', 'Stop. Breathe. Begin again.'],
    [2, '1 Corinthians 13:4-7', 'Patience first, and then the rest follows.'],
  ] as const) {
    const passage = parsePassage(ref);
    if (passage)
      mine('scripture', `v${i}`, {
        ...common,
        ...passage,
        kind: 'verse',
        title: label(passage),
        translation: 'RSV-2CE',
        text: '',
        body: text,
        codes: i ? [] : ['CCC 227'],
        activity: { [add(today, -i * 3)]: 1 },
      });
  }
  mine('goals', 'trip', {
    ...common,
    title: 'Three weeks at home',
    body: 'See everyone, unhurried.',
    start,
    due: add(today, 90),
    target: 1_000_000_000,
    unit: 'IDR',
    currency: 'IDR',
    metric: { plugin: 'money', id: 'wallet:home', label: 'Family rupiah balance' },
    progress: { value: 590_832_600, asOf: today },
    milestones: [
      { title: 'Pick the dates', done: true },
      { title: 'Book flights', done: false },
    ],
    state: 'Active',
  });
  return apply(all);
}
export const others = [
  ['Bea', 'Bea'],
  ['Cleo', 'Cleo'],
] as const;
/** A circle of three with shared costs, for pages that only make sense with company. */
export function company(
  today: LocalDateString = getTodayLocalDate(zone),
): [string, BaseDocument][] {
  const circle = 'garden';
  const scopes = Object.fromEntries(
    ['habits', 'tasks', 'notes', 'money', 'scripture', 'goals', 'journal'].map((m) => [
      m,
      'full_edit',
    ]),
  );
  const people = [[uid, 'You'], ...others] as const;
  const all: Change[] = people.map(([id, name], i) => ({
    path: `memberships/${circle}_${id}`,
    data: {
      ...base(`${circle}_${id}`),
      revision: 1,
      circle,
      uid: id,
      label: name,
      name: 'Garden',
      role: i ? 'editor' : 'owner',
      active: true,
      scopes,
      requestId: `r${i}`,
      inviteHash: '',
      owner: uid,
    } as BaseDocument,
  }));
  const cost = (id: string, title: string, paidBy: string, amount: number) => {
    const shares =
      shareOut(
        amount,
        'EUR',
        people.map(([p]) => p),
        'Equal',
        {},
      ) ?? {};
    all.push(
      ...posting(`circles/${circle}`, id, {
        kind: 'expense',
        day: add(today, -1),
        tz: zone,
        at: `${add(today, -1)}T18:00:00.000Z`,
        by: paidBy,
        title,
        category: 'Groceries',
        wallet: '',
        amount: -amount,
        currency: 'EUR',
        home: 'EUR',
        homeAmount: -amount,
        fx: sameCurrency(today),
        split: { paidBy, shares },
      }),
    );
  };
  cost('soil', 'Soil and pots', uid, 4_750);
  cost('dinner', 'Harvest dinner', 'Bea', 6_100);
  return apply(all);
}
