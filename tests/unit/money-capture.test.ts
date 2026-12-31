import { MemoryDocuments } from '@adapters/memory/documents';
import { change, collect } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import type { CaptureContext, SpaceContext, TrifenaPluginManifest } from '@core/plugins/types';
import { commit, match } from '@plugins/money/capture';
import {
  type Balances,
  type Bill,
  type Entry,
  entriesOf,
  type MonthDoc,
  posting,
  standing,
  type Wallet,
} from '@plugins/money/engine';
import { happened, money } from '@plugins/money/manifest';
import * as rates from '@plugins/money/rates';
import { REFERENCE_EUR_RATES_MICROS, sameCurrency } from '@shared/money/fx';
import type { BaseDocument } from '@shared/schemas/base';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const today = '2026-12-18';
const purse = (id: string, patch: Partial<Wallet> = {}): Item<Wallet> => ({
  ...makeItem<Wallet>('me', {
    kind: 'wallet',
    title: id,
    type: 'Bank',
    currency: 'EUR',
    archived: false,
    ...patch,
  }),
  id: id.toLowerCase().replace(/\W/g, '-'),
});
const wallets = [
  purse('Everyday account'),
  purse('Pocket', { type: 'Cash' }),
  purse('Savings pot', { type: 'Savings' }),
  purse('Old bank', { archived: true }),
];
const entry = (patch: Partial<Entry>): Entry => ({
  kind: 'expense',
  day: '2026-12-01',
  tz: 'Europe/Berlin',
  at: '2026-12-01T09:00:00.000Z',
  by: 'me',
  title: 'Petrol',
  category: 'Transport',
  wallet: 'pocket',
  amount: -4000,
  currency: 'EUR',
  home: 'EUR',
  homeAmount: -4000,
  fx: sameCurrency('2026-12-01'),
  ...patch,
});
const earlier = [
  entry({}),
  entry({ title: 'Swimming', category: 'Health', wallet: 'everyday-account', day: '2026-12-02' }),
];
let repo: MemoryDocuments;
const held = (collection: string): readonly BaseDocument[] => {
  if (collection === 'modules/money/items') return wallets;
  const marks = Object.fromEntries(earlier.map((e, i) => [`e${i}`, e]));
  return [{ id: '2026-12', marks } as unknown as BaseDocument];
};
const heard: CaptureContext = {
  today,
  timezone: 'Europe/Berlin',
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index: [],
  held,
};
const ctx = (patch: Partial<SpaceContext> = {}): SpaceContext => ({
  repo,
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  currency: 'EUR',
  timezone: 'Europe/Berlin',
  ...patch,
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T09:30:00.000Z'));
  repo = new MemoryDocuments();
  await repo.write(wallets.map((w) => change('users/me/modules/money/items', w)));
  for (const [i, e] of earlier.entries()) await repo.write(posting('users/me', `e${i}`, e));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const chips = (text: string, context = heard) =>
  match(text, context)?.previewChips.map((c) => c.label);

describe('one line about money', () => {
  // Title, amount in cents or its currency, kind, then whatever else has to be there.
  const lines: [string, string, number, Record<string, unknown>?][] = [
    ['spent 12 lunch', 'Lunch', 1200, { category: 'Eating out' }],
    ['spent 12 for lunch', 'Lunch', 1200],
    ['Spent 12,50 on groceries', 'Groceries', 1250, { category: 'Groceries' }],
    ['spent: 1.250,00 sofa', 'Sofa', 125_000],
    ['paid 3 coffee', 'Coffee', 300],
    ['paid Anna 20', 'Anna', 2000],
    ['paid Anna 20 for tickets', 'Anna for tickets', 2000],
    ['bought lamp 34.99', 'Lamp', 3499],
    ['bought 2 books for 30', '2 books', 3000],
    ['€4.50 coffee yesterday', 'Coffee', 450, { day: '2026-12-17' }],
    ['coffee €4.50', 'Coffee', 450],
    ['12 EUR parking 3 Dec', 'Parking', 1200, { day: '2026-12-03' }],
    ['spent 40 petrol', 'Petrol', 4000, { wallet: 'pocket', category: 'Transport' }],
    ['spent 5 swimming', 'Swimming', 500, { wallet: 'everyday-account', category: 'Health' }],
    ['spent 12 lunch with cash', 'Lunch', 1200, { wallet: 'pocket' }],
    ['spent 12 lunch with Sam', 'Lunch with Sam', 1200],
    ['spent 18.50 USD coffee #Kyoto', 'Coffee', 1850, { currency: 'USD', tags: ['kyoto'] }],
    ['got 200 refund', '', 20_000, { kind: 'refund' }],
    ['refund 15 shoes', 'Shoes', 1500, { kind: 'refund' }],
    ['got 20 back from Anna', 'Anna', 2000, { kind: 'refund' }],
    ['got 2500 salary', 'Salary', 250_000, { kind: 'income', category: 'Salary' }],
    ['received €300 from mum', 'Mum', 30_000, { kind: 'income' }],
    ['moved 100 to savings', 'To Savings pot', 10_000, { kind: 'transfer', to: 'savings-pot' }],
    [
      'transferred 50 from cash to everyday',
      'To Everyday account',
      5000,
      { kind: 'transfer', wallet: 'pocket', to: 'everyday-account' },
    ],
  ];
  it.each(lines)('understands "%s"', (text, title, minorUnits, more = {}) => {
    expect(match(text, heard)?.parsedPayload).toMatchObject({
      kind: 'expense',
      title,
      minorUnits,
      currency: 'EUR',
      ...more,
    });
  });
  it.each([
    '15 minutes stretching',
    '12 for lunch',
    'spent 2 hours reading',
    'spent 3 days in Rome',
    'bought 2 books',
    'got 3 emails',
    'got 12 eggs',
    'paid the 2 invoices',
    'paid 3 bills',
    'buy shoes €60',
    'pay rent €900 on friday',
    'Concert €40 tomorrow',
    'Dinner €40 at 19:00',
    '€12 spotify every month',
    'is €40 too much?',
    'moved 3 boxes to garage',
    'moved 100 to Old bank',
    'moved 100 from savings to savings',
    'walked 40m',
    'John 3:16',
    'spent',
    'spent 0 lunch',
    '50 kr lunch',
    'constructor',
  ])('leaves "%s" to others', (text) => {
    expect(match(text, heard)).toBeNull();
  });
  it('names wallet, category and day before anything is saved', () => {
    expect(chips('spent 40 petrol yesterday #trip')).toEqual([
      '€40.00',
      'From Pocket',
      'Transport',
      'Thu, 17 Dec',
      '#trip',
    ]);
    expect(chips('moved 100 to savings')?.[1]).toMatch(/^\S.* to Savings pot$/);
    // On a device that has seen nothing it stays quiet about the wallet instead of guessing.
    expect(chips('spent 12 lunch', { ...heard, held: undefined })).toEqual([
      '€12.00',
      'Eating out',
    ]);
    expect(match('moved 100 to savings', { ...heard, held: undefined })).toBeNull();
  });
  it('leaves shared costs to the form, which knows who takes part', () => {
    expect(match('spent 12 lunch', { ...heard, spaceType: 'circle' })).toBeNull();
  });
});

describe('keeping one line', () => {
  const read = async () => entriesOf(await collect<MonthDoc>(repo, 'users/me/ledgerMonths'));
  const keep = (text: string, context = ctx()) =>
    commit(context, match(text, heard)?.parsedPayload ?? {});
  it('stores what the preview said, says it again, and takes it back with a reversal', async () => {
    const result = await keep('spent 40 petrol yesterday');
    expect(result).toMatchObject({
      ok: true,
      label: 'Petrol · €40.00 · Pocket · Transport · Thu, 17 Dec',
    });
    const [newest] = standing(await read());
    expect(newest).toMatchObject({ day: '2026-12-17', wallet: 'pocket', amount: -4000 });
    if (!result.ok) throw Error('Not saved');
    result.undo?.();
    await Promise.resolve();
    expect(standing(await read())).toHaveLength(2);
    expect(await read()).toHaveLength(4);
    const balances = await repo.read<Balances>('users/me/ledgerBalances/current');
    expect(balances?.marks.pocket).toBe(-4000);
  });
  it('lets a refund lower what its category cost', async () => {
    await keep('refund 15 petrol');
    const [newest] = standing(await read());
    expect(newest).toMatchObject({
      kind: 'expense',
      amount: 1500,
      title: 'Petrol refund',
      category: 'Transport',
    });
  });
  it('moves money between wallets of two currencies at a frozen rate', async () => {
    vi.spyOn(rates, 'loadRates').mockResolvedValue({
      date: today,
      asOf: today,
      source: 'test',
      rates: { ...REFERENCE_EUR_RATES_MICROS, USD: 1_250_000 },
    });
    await repo.write([
      change('users/me/modules/money/items', purse('Dollars', { currency: 'USD' })),
    ]);
    const result = await commit(ctx(), {
      kind: 'transfer',
      title: 'To Dollars',
      minorUnits: 10_000,
      currency: 'EUR',
      wallet: 'everyday-account',
      to: 'dollars',
      tags: [],
    });
    expect(result).toMatchObject({
      ok: true,
      label: 'To Dollars · €100.00 · Everyday account to Dollars',
    });
    expect(standing(await read())[0]).toMatchObject({ amount: -10_000, toAmount: 12_500 });
  });
  it('says what is missing instead of failing', async () => {
    vi.spyOn(rates, 'loadRates').mockResolvedValue(null);
    expect(await keep('spent 12 USD lunch')).toMatchObject({ ok: false });
    repo = new MemoryDocuments();
    expect(await keep('spent 12 lunch')).toEqual({
      ok: false,
      why: expect.stringContaining('Add a wallet'),
    });
    expect(await keep('spent 12 lunch', ctx({ spaceType: 'circle', spaceId: 'us' }))).toEqual({
      ok: false,
      why: expect.stringContaining('own ledger'),
    });
  });
});

describe('what the module says about itself', () => {
  const bill: Bill = {
    kind: 'bill',
    title: 'Rent',
    category: 'Home',
    currency: 'EUR',
    amount: 90_000,
    wallet: 'bank',
    every: 'Monthly',
    due: '2026-12-01',
    anchor: 1,
    active: true,
  };
  it('announces a paid bill once, and stays quiet when that is undone or edited', () => {
    const paid = { ...bill, due: '2027-01-01', paid: '2026-12-01' } as const;
    expect(happened(bill, paid)).toEqual(['bill.paid']);
    expect(happened(paid, bill)).toEqual([]);
    expect(happened(paid, { ...paid, amount: 95_000 })).toEqual([]);
    expect(happened(paid, { ...paid, due: '2027-02-01', paid: '2027-01-01' })).toEqual([
      'bill.paid',
    ]);
    expect(happened(undefined, paid)).toEqual([]);
    expect(happened(undefined, wallets[0]?.payload as Wallet)).toEqual([]);
  });
  const { payloadSchema: schema } = money({
    routes: [],
    dashboardWidgets: [],
    id: 'money',
  } as unknown as TrifenaPluginManifest);
  it('reads records from before, and refuses what a screen could not show', () => {
    const old = [
      { kind: 'wallet', title: 'Cash', type: 'Cash', currency: 'EUR', archived: false },
      { kind: 'budget', title: 'Food', category: 'Groceries', currency: 'EUR', limit: 1 },
      bill,
    ];
    for (const payload of old) expect(schema?.safeParse(payload).success).toBe(true);
    const next = [
      { ...bill, kind: 'payday' },
      { ...bill, every: 'Quarterly', notice: 30, about: true, pausedUntil: '2027-01-01' },
      { ...old[1], kind: 'plan', per: 'Year', tag: 'lisbon', carry: true },
      { kind: 'base', title: 'Home currency', currency: 'EUR' },
    ];
    for (const payload of next) expect(schema?.safeParse(payload).success).toBe(true);
    for (const payload of [
      { ...bill, amount: 9.5 },
      { ...bill, due: '2026-02-30' },
      { ...bill, currency: 'XXX' },
      { ...bill, notice: 0 },
      { ...old[1], limit: 0 },
      { kind: 'loan', title: 'x' },
    ])
      expect(schema?.safeParse(payload).success).toBe(false);
  });
});
