import { bookOf, categoriesOf, mergeInto, renameTo, starters } from '@plugins/money/categories';
import {
  annualBillCost,
  type Bill,
  type Budget,
  type Entry,
  likelyBills,
  nets,
  nextDue,
  type Payday,
  type Posted,
  paidDay,
  paymentId,
  reversal,
  reversalId,
  settlementId,
  simplify,
  standing,
  unpaid,
  unused,
} from '@plugins/money/engine';
import {
  ahead,
  budgetView,
  cancelBy,
  cover,
  covers,
  type Desk,
  datesOf,
  everyday,
  kindOf,
  periodOf,
  prices,
  resumed,
  runway,
  statement,
  untilPayday,
  usualByCategory,
  usualPace,
} from '@plugins/money/plan';
import { addDaysLocalDate as add, type LocalDateString as Day } from '@shared/dates/localDate';
import { type FxTable, REFERENCE_EUR_RATES_MICROS, sameCurrency } from '@shared/money/fx';
import { describe, expect, it } from 'vitest';

const today: Day = '2026-12-18';
const table: FxTable = {
  date: today,
  asOf: today,
  source: 'test',
  rates: { ...REFERENCE_EUR_RATES_MICROS, USD: 1_250_000, JPY: 160_000_000, KWD: 400_000 },
};
const desk: Desk = { home: 'EUR', table, today, book: bookOf([...starters]) };
let count = 0;
const entry = (patch: Partial<Entry> & { id?: string } = {}): Posted => {
  const { id = `e${count++}`, ...rest } = patch;
  const day = rest.day ?? today;
  const amount = rest.amount ?? -1000;
  return {
    id,
    kind: 'expense',
    day,
    tz: 'Europe/Berlin',
    at: `${day}T10:00:00.000Z`,
    by: 'a',
    title: 'Market',
    category: 'Groceries',
    wallet: 'bank',
    amount,
    currency: 'EUR',
    home: 'EUR',
    homeAmount: amount,
    fx: sameCurrency(day),
    ...rest,
  };
};
const newestFirst = (rows: Posted[]) =>
  [...rows].sort((a, b) => (a.day === b.day ? 0 : a.day < b.day ? 1 : -1));
const bill = (patch: Partial<Bill> = {}): Bill => ({
  kind: 'bill',
  title: 'Rent',
  category: 'Home',
  currency: 'EUR',
  amount: 90_000,
  wallet: 'bank',
  every: 'Monthly',
  due: '2027-01-01',
  anchor: 1,
  active: true,
  ...patch,
});
const payday = (patch: Partial<Payday> = {}): Payday => ({
  ...bill(),
  kind: 'payday',
  title: 'Salary',
  category: 'Salary',
  amount: 250_000,
  due: '2026-12-28',
  anchor: 28,
  ...patch,
});
const due = (payload: Bill | Payday, id = payload.title) => ({ id, payload });

describe('own categories', () => {
  it('starts with the names entries have always carried', () => {
    expect(categoriesOf(undefined).map((c) => c.name)).toContain('Eating out');
    expect(categoriesOf({ categories: [] })).toHaveLength(starters.length);
    // Someone else's nonsense in the settings never empties the list or breaks it.
    expect(categoriesOf({ categories: [null, { id: 'x' }, 5] })).toHaveLength(starters.length);
    expect(categoriesOf({ categories: [{ id: 'x', name: 'Bees', group: 'No' }] })).toEqual([
      { id: 'x', name: 'Bees', icon: 'dots', group: 'Occasional' },
    ]);
  });
  it('merges two by reading both as one, and moves nothing', () => {
    const merged = mergeInto([...starters], 'eating-out', 'groceries');
    const book = bookOf(merged);
    expect(book.of('Eating out').name).toBe('Groceries');
    expect(merged.some((c) => c.name === 'Eating out')).toBe(false);
    const again = mergeInto(merged, 'groceries', 'home');
    expect(bookOf(again).of('eating OUT ').name).toBe('Home');
    expect(mergeInto([...starters], 'home', 'home')).toHaveLength(starters.length);
  });
  it('keeps counting entries made under an old name', () => {
    const list = renameTo([...starters], 'fun', 'Evenings');
    expect(bookOf(list).of('Fun').name).toBe('Evenings');
    expect(bookOf(renameTo(list, 'fun', 'Fun')).of('Evenings').name).toBe('Fun');
    // Two of the same name could not be told apart.
    expect(renameTo(list, 'fun', 'home')).toBe(list);
  });
  it('lets a name nobody listed stand for itself', () => {
    expect(bookOf([...starters]).of('Bees')).toMatchObject({ name: 'Bees', group: 'Occasional' });
  });
});

describe('the month as a statement', () => {
  const rows = newestFirst([
    entry({ day: '2026-10-01', kind: 'opening', amount: 100_000, category: '' }),
    entry({ day: '2026-11-30', amount: -10_000 }),
    entry({ day: '2026-12-01', kind: 'income', amount: 250_000, category: 'Salary' }),
    entry({ day: '2026-12-01', amount: -90_000, category: 'Home' }),
    entry({ day: '2026-12-03', amount: -20_000, category: 'Groceries' }),
    // A refund lowers the spending of its category.
    entry({ day: '2026-12-04', amount: 5_000, category: 'Groceries' }),
    entry({ day: '2026-12-05', amount: -7_000, category: 'Fun' }),
    entry({ day: '2026-12-06', amount: -2_000, category: 'Fun', bill: 'gym' }),
    entry({ day: '2026-12-07', kind: 'adjustment', amount: -100, category: '' }),
    entry({
      day: '2026-12-08',
      kind: 'transfer',
      amount: -30_000,
      toWallet: 'savings',
      toAmount: 30_000,
      toCurrency: 'EUR',
    }),
  ]);
  it('leads from the opening to the closing balance without a unit missing', () => {
    // By hand: 1,000 − 100 = 900. 2,500 − (900 + 20) − (200 − 50) − 70 = 1,360 saved. 900 + 1,360 − 1.
    const s = statement(rows, '2026-12', desk);
    expect(s).toMatchObject({
      opening: 90_000,
      income: 250_000,
      spent: { Fixed: 92_000, Everyday: 15_000, Occasional: 7_000 },
      saved: 136_000,
      counted: -100,
      closing: 225_900,
      missing: 0,
    });
    expect(s.rows.Everyday).toHaveLength(2);
    expect(statement(rows, '2026-11', desk).closing).toBe(s.opening);
  });
  it('does not let what people paid themselves move a shared wallet', () => {
    const s = statement(
      [entry({ wallet: '', amount: -3000, split: { paidBy: 'a', shares: { a: 1500, b: 1500 } } })],
      '2026-12',
      desk,
    );
    expect(s).toMatchObject({ opening: 0, closing: 0, saved: -3000, outside: -3000 });
  });
  it('names entries without a rate instead of leaving them out quietly', () => {
    const odd = entry({ currency: 'USD', home: 'INR', homeAmount: -5 });
    expect(statement([odd], '2026-12', { ...desk, table: null }).missing).toBe(1);
    expect(statement([odd], '2026-12', desk)).toMatchObject({ missing: 0, estimated: true });
  });
});

describe('how a month compares', () => {
  const month = (m: string, early: number, late: number) => [
    entry({ day: `${m}-05` as Day, amount: -early }),
    entry({ day: `${m}-20` as Day, amount: -late, category: 'Fun' }),
  ];
  const rows = newestFirst([
    ...month('2026-08', 1000, 4000),
    ...month('2026-09', 2000, 4000),
    ...month('2026-10', 3000, 4000),
    ...month('2026-11', 4000, 4000),
    entry({ day: '2026-12-05', amount: -2500 }),
  ]);
  it('sets the running total against the middle half of earlier months', () => {
    const p = usualPace(rows, '2026-12', desk);
    expect(p.months).toBe(4);
    expect(p.now[17]).toBe(2500);
    expect(p.now[18]).toBeNull();
    // Quartiles of 1000, 2000, 3000, 4000.
    expect(p.band?.[10]).toEqual({ low: 1750, mid: 2500, high: 3250, n: 4 });
    expect(p.last?.[30]).toBe(8000);
  });
  it('calls nothing usual after two months', () => {
    const p = usualPace(
      rows.filter((e) => e.day > '2026-10-01'),
      '2026-12',
      desk,
    );
    expect(p.band).toBeNull();
    expect(p.last?.[0]).toBe(0);
  });
  it('knows the usual month of a category, also one that was often empty', () => {
    expect(usualByCategory(rows, '2026-12', desk).get('Groceries')).toBe(2500);
    expect(usualByCategory(rows, '2026-12', desk).get('Fun')).toBe(4000);
    expect(usualByCategory(rows.slice(0, 3), '2026-12', desk).size).toBe(0);
  });
});

describe('budgets', () => {
  const plan = (patch: Partial<Budget> = {}): Budget => ({
    kind: 'budget',
    title: 'Food',
    category: 'Groceries',
    currency: 'EUR',
    limit: 30_000,
    ...patch,
  });
  it('covers a category, a group, a tag or everything', () => {
    const { book } = desk;
    const food = entry({ tags: ['Lisbon'] });
    expect(covers(plan(), food, book)).toBe(true);
    expect(covers(plan({ category: 'Fun' }), food, book)).toBe(false);
    expect(covers(plan({ category: '' }), food, book)).toBe(true);
    expect(covers(plan({ group: 'Everyday' }), food, book)).toBe(true);
    expect(covers(plan({ group: 'Fixed' }), entry({ bill: 'x' }), book)).toBe(true);
    expect(covers(plan({ tag: 'lisbon' }), food, book)).toBe(true);
    expect(covers(plan({ tag: 'lis' }), food, book)).toBe(false);
    expect(covers(plan({ category: '' }), entry({ kind: 'income' }), book)).toBe(false);
  });
  const rows = newestFirst([
    entry({ day: '2026-09-10', amount: -20_000 }),
    entry({ day: '2026-10-10', amount: -10_000 }),
    entry({ day: '2026-11-10', amount: -45_000 }),
    entry({ day: '2026-12-10', amount: -5_000 }),
  ]);
  it('carries what is left, and never a debt to oneself', () => {
    const view = budgetView(plan({ carry: true }), '2026-10-01', rows, desk);
    // October leaves 200. November spends 450 of 500 and leaves 50. December has 350.
    expect(view).toMatchObject({ spent: 5000, carried: 5000, allowed: 35_000, left: 30_000 });
    expect(view.history.map((h) => [h.id, h.spent, h.allowed])).toEqual([
      ['2026-09', 20_000, 30_000],
      ['2026-10', 10_000, 30_000],
      ['2026-11', 45_000, 50_000],
      ['2026-12', 5000, 35_000],
    ]);
    expect(budgetView(plan({ carry: true }), '2026-11-01', rows, desk).carried).toBe(0);
    expect(budgetView(plan(), '2026-10-01', rows, desk).allowed).toBe(30_000);
  });
  it('measures a year as a year', () => {
    const view = budgetView(plan({ per: 'Year', limit: 100_000 }), '2026-02-01', rows, desk);
    expect(view).toMatchObject({ spent: 80_000, left: 20_000 });
    // 18 December is day 352 of 365.
    expect(view.expected).toBeCloseTo(352 / 365, 10);
    expect(periodOf('Year', today)).toEqual({ id: '2026', from: '2026-01-01', to: '2026-12-31' });
  });
  it('gives a budget an earlier app would misread a kind of its own', () => {
    expect(kindOf(plan())).toBe('budget');
    for (const patch of [
      { tag: 'x' },
      { group: 'Fixed' as const },
      { per: 'Year' as const },
      { carry: true as const },
    ])
      expect(kindOf(plan(patch))).toBe('plan');
  });
});

describe('what is ahead', () => {
  it('counts a weekly bill on every date in ninety days', () => {
    const weekly = bill({ every: 'Weekly', due: '2026-12-21', anchor: 21 });
    const days = datesOf(weekly, today, add(today, 90));
    // The 21st of December to the 15th of March, thirteen Mondays.
    expect(days).toHaveLength(13);
    expect(days.at(-1)).toBe('2027-03-15');
  });
  it('knows every rhythm and returns to its day', () => {
    const next = (every: Bill['every']) => nextDue({ every, due: '2026-11-30', anchor: 31 });
    expect(next('Every 2 weeks')).toBe('2026-12-14');
    expect(next('Quarterly')).toBe('2027-02-28');
    expect(next('Twice a year')).toBe('2027-05-31');
    expect(annualBillCost([bill({ every: 'Quarterly', amount: 100 })], 'EUR', null)).toBe(400);
  });
  it('puts something overdue on today once, and waits for income instead of counting it', () => {
    const late = due(bill({ due: '2026-10-01' }));
    const missed = due(payday({ due: '2026-12-15', anchor: 15 }));
    const a = ahead([late, missed], '2027-01-31', desk);
    expect(a.steps.map((s) => [s.title, s.day, s.late])).toEqual([
      ['Rent', '2026-12-18', true],
      ['Rent', '2027-01-01', false],
      ['Salary', '2027-01-15', false],
    ]);
    expect(a.waiting).toHaveLength(1);
  });
  it('names a bill in a currency without a rate', () => {
    const a = ahead([due(bill({ currency: 'USD' }))], '2027-01-31', { ...desk, table: null });
    expect(a).toMatchObject({ steps: [], missing: ['Rent'] });
  });
  it('says what is left until payday, also when it is too little', () => {
    const records = [
      due(bill({ due: '2026-12-20', amount: 40_000, title: 'Power' })),
      due(bill()),
      due(payday()),
    ];
    // 1,000 − 400 − 100 to keep = 500 for ten days. The rent comes after the salary.
    expect(untilPayday(100_000, 10_000, records, desk)).toMatchObject({
      left: 50_000,
      perDay: 5000,
      until: '2026-12-28',
      payday: 'Salary',
      days: 10,
      due: 40_000,
    });
    expect(untilPayday(46_000, 10_000, records, desk)).toMatchObject({ left: -4000, perDay: 0 });
  });
  it('looks to the end of the month without a payday, and waits for a late one', () => {
    expect(untilPayday(1000, 0, [], desk)).toMatchObject({ until: '2027-01-01', days: 14 });
    const late = untilPayday(1000, 0, [due(payday({ due: '2026-12-15' })), due(bill())], desk);
    expect(late).toMatchObject({ until: today, expected: '2026-12-15', due: 0, left: 1000 });
  });
});

describe('ninety days', () => {
  const weekly = Array.from({ length: 13 }, (_, i) =>
    entry({ day: add(today, -7 * i - 3), amount: -(7000 + i * 700) }),
  );
  const start = entry({ day: add(today, -100), kind: 'expense', amount: -1 });
  const history = newestFirst([...weekly, start]);
  it('needs six weeks before it says what is usual', () => {
    expect(everyday(history.slice(0, 5), desk)).toBeNull();
    // Thirteen weeks from 70 to 154, so the quartiles are the 4th, 7th and 10th.
    expect(everyday(history, desk)).toEqual({ low: 9100, mid: 11_200, high: 13_300, n: 13 });
    const paid = history.map((e) => ({ ...e, bill: 'x' }));
    expect(everyday(paid, desk)?.mid).toBe(0);
  });
  it('steps through known dates and names the lowest point', () => {
    const records = [due(bill({ due: '2027-01-01' })), due(payday())];
    const view = runway(200_000, records, history, desk);
    expect(view.points).toHaveLength(91);
    expect(view.points[0]).toEqual({ day: today, low: 200_000, mid: 200_000, high: 200_000 });
    // A week later the middle week is gone, to the cent.
    expect(view.points[7]?.mid).toBe(200_000 - 11_200);
    expect(view.points[7]?.low).toBe(200_000 - 13_300);
    // Nine days and one more seventh before the salary comes: 11,200 + 2 × 1,600.
    expect(view.lowest).toMatchObject({ day: '2026-12-27', mid: 200_000 - 14_400 });
  });
  it('draws only known dates when there is too little to go by', () => {
    const view = runway(10_000, [due(bill({ due: '2027-01-01' }))], [], desk);
    expect(view.weekly).toBeNull();
    expect(view.lowest).toMatchObject({ day: '2027-03-01', mid: 10_000 - 270_000 });
    expect(view.points.every((p) => p.low === p.high)).toBe(true);
  });
  it('says how many months liquid money lasts', () => {
    const rows = newestFirst(
      ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((m, i) =>
        entry({ day: `${m}-10` as Day, amount: -(100_000 + i * 10_000) }),
      ),
    );
    // Whole months are August to November: 1,100 to 1,400, middle 1,250. 5,300 / 1,250 = 4.24.
    expect(cover(530_000, rows, desk)).toEqual({ typical: 125_000, tenths: 42, n: 4 });
    expect(cover(530_000, rows.slice(0, 2), desk)).toBeNull();
    expect(cover(-100, rows, desk)?.tenths).toBe(0);
  });
});

describe('bills over time', () => {
  it('lists a price each time it changed', () => {
    const rows = newestFirst([
      entry({ day: '2026-09-01', bill: 'tv', amount: -999 }),
      entry({ day: '2026-10-01', bill: 'tv', amount: -999 }),
      entry({ day: '2026-11-01', bill: 'tv', amount: -1299 }),
      entry({ day: '2026-11-02', bill: 'gym', amount: -1 }),
    ]);
    expect(prices(rows, 'tv').map((p) => [p.day, p.amount])).toEqual([
      ['2026-09-01', 999],
      ['2026-11-01', 1299],
    ]);
  });
  it('knows the last day to cancel and where a pause ends', () => {
    expect(cancelBy({ due: '2027-03-31', notice: 30 })).toBe('2027-03-01');
    expect(cancelBy({ due: '2027-03-31' })).toBeNull();
    expect(resumed(bill({ due: '2026-12-31', anchor: 31 }), '2027-02-10')).toBe('2027-02-28');
  });
  it('moves a bill back only while its date is the one that payment set', () => {
    const paid = bill({ due: '2027-02-01', paid: '2027-01-01' });
    const entryOf = { id: paymentId('rent', '2027-01-01') };
    expect(unpaid(paid, entryOf)).toEqual(bill({ due: '2027-01-01' }));
    expect(unpaid({ ...paid, due: '2027-02-05' }, entryOf)).toBeNull();
    expect(unpaid(paid, { id: 'other' })).toBeNull();
    expect(paidDay('b_a_b_2027-01-01_2')).toBe('2027-01-01');
  });
  it('gives a date that was paid, undone and paid again an identifier of its own', () => {
    const id = paymentId('rent', '2027-01-01');
    const first = entry({ id });
    const back = { ...reversal(first, 'a', first.at), id: reversalId(id) };
    expect(unused(id, [first])).toBe(id);
    expect(unused(id, [first, back])).toBe(`${id}_2`);
    const second = entry({ id: `${id}_2` });
    const again = { ...reversal(second, 'a', first.at), id: reversalId(second.id) };
    expect(unused(id, [first, back, second, again])).toBe(`${id}_3`);
  });
  it('suggests a repeating income the same way as a bill', () => {
    const rows = ['2026-12-01', '2026-11-01', '2026-10-01'].map((day) =>
      entry({ day: day as Day, kind: 'income', title: 'Salary', amount: 250_000 }),
    );
    expect(likelyBills(rows, [], 'income').map((e) => e.title)).toEqual(['Salary']);
    expect(likelyBills(rows, [])).toEqual([]);
  });
});

describe('between people', () => {
  const shared = (id: string, day: Day, paidBy: string, amount: number, both: number) =>
    entry({
      id,
      day,
      at: `${day}T12:00:00.000Z`,
      wallet: '',
      amount,
      split: { paidBy, shares: { a: both, b: both } },
    });
  it('settles over the whole history, so an old debt never turns around (F-04)', () => {
    const trip = shared('trip', '2025-12-20', 'a', -80_000, 40_000);
    const paid = entry({
      id: 'paid',
      kind: 'settlement',
      day: '2026-12-30',
      wallet: '',
      amount: -40_000,
      split: { paidBy: 'b', shares: { a: 40_000 } },
    });
    expect(simplify(nets([paid, trip]).EUR ?? {})).toEqual([]);
    // The last twelve months alone would say that a owes b.
    expect(simplify(nets([paid]).EUR ?? {})).toEqual([{ from: 'a', to: 'b', amount: 40_000 }]);
  });
  it('turns a refund of something shared the other way', () => {
    const paid = shared('p', '2026-12-01', 'a', -6000, 3000);
    const back = shared('r', '2026-12-05', 'a', 2000, 1000);
    // b owed 30, and gets back 10 of it.
    expect(nets([back, paid]).EUR).toEqual({ a: 2000, b: -2000 });
  });
  it('names the same payment on two devices, and another one afterwards', () => {
    const rows = [shared('p', '2026-12-01', 'a', -6000, 3000)];
    const payment = { from: 'b', to: 'a', amount: 3000 };
    const id = settlementId(rows, payment, 'EUR');
    expect(id).toMatch(/^s_[a-z0-9]{28}$/);
    expect(settlementId(structuredClone(rows), { ...payment }, 'EUR')).toBe(id);
    expect(settlementId(rows, { ...payment, amount: 3001 }, 'EUR')).not.toBe(id);
    expect(settlementId(rows, payment, 'USD')).not.toBe(id);
    const settled = entry({
      id,
      kind: 'settlement',
      wallet: '',
      at: '2026-12-02T10:00:00.000Z',
      amount: -3000,
      split: { paidBy: 'b', shares: { a: 3000 } },
    });
    const undone = { ...reversal(settled, 'a', '2026-12-03T10:00:00.000Z'), id: reversalId(id) };
    const all = [undone, settled, ...rows];
    expect(nets(all).EUR).toEqual({ a: 3000, b: -3000 });
    expect(settlementId(all, payment, 'EUR')).not.toBe(id);
    expect(standing(all)).toHaveLength(1);
  });
});
