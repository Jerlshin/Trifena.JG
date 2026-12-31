import { MemoryDocuments } from '@adapters/memory/documents';
import { collect, marksOf } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { SpaceContext } from '@core/plugins/types';
import {
  audit,
  type Entry,
  entriesOf,
  type MonthDoc,
  type Posted,
  posting,
  type Wallet,
} from '@plugins/money/engine';
import { entryFrom, noteOf, withSource } from '@plugins/money/post';
import {
  balancesAt,
  endedMonths,
  history,
  markChanges,
  missingMarks,
  owed,
  type WorthDoc,
  type WorthMark,
  worthOf,
} from '@plugins/money/worth';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { type FxTable, REFERENCE_EUR_RATES_MICROS, sameCurrency } from '@shared/money/fx';
import { createMoney } from '@shared/money/minorUnits';
import { describe, expect, it } from 'vitest';

const today: Day = '2026-12-18';
const table: FxTable = {
  date: today,
  asOf: today,
  source: 'test',
  rates: { ...REFERENCE_EUR_RATES_MICROS, USD: 1_250_000, JPY: 160_000_000, KWD: 400_000 },
};
const purse = (id: string, patch: Partial<Wallet> = {}): Item<Wallet> => ({
  ...makeItem<Wallet>('a', {
    kind: 'wallet',
    title: id,
    type: 'Bank',
    currency: 'EUR',
    archived: false,
    ...patch,
  }),
  id,
});
const teller = (home = 'EUR', rates: FxTable | null = table) => ({
  home,
  table: rates,
  stamp: { by: 'a', at: `${today}T10:00:00.000Z`, tz: 'Europe/Berlin' },
});

describe('making an entry', () => {
  const eur = { id: 'bank', currency: 'EUR' };
  const buy = (units: number, currency: string, wallet = eur) => ({
    kind: 'expense' as const,
    day: today,
    title: ' Ramen ',
    category: 'Eating out',
    wallet,
    amount: createMoney(units, currency),
  });
  it('keeps the receipt beside what the wallet paid, in currencies with 0, 2 and 3 decimals', () => {
    // 1,600 yen at 160 a euro are 10 euros.
    expect(entryFrom(buy(-1600, 'JPY'), teller())).toMatchObject({
      title: 'Ramen',
      amount: -1000,
      currency: 'EUR',
      homeAmount: -1000,
      foreign: { currency: 'JPY', amount: -1600 },
    });
    // 1.250 dinars at 0.4 a euro are 3.125 euros, which is 500 yen.
    const dinar = { id: 'kw', currency: 'KWD' };
    expect(entryFrom(buy(-1250, 'KWD', dinar), teller('JPY'))).toMatchObject({
      amount: -1250,
      currency: 'KWD',
      home: 'JPY',
      homeAmount: -500,
    });
  });
  it('never makes an entry one to one when a rate is missing', () => {
    expect(entryFrom(buy(-1600, 'JPY'), teller('EUR', null))).toBeNull();
    expect(entryFrom(buy(-1600, 'EUR'), teller('USD', null))).toBeNull();
    expect(entryFrom(buy(-1600, 'EUR'), teller('EUR', null))).not.toBeNull();
  });
  it('moves money between two currencies, and refuses what rounds to nothing', () => {
    const move = {
      ...buy(-1000, 'EUR'),
      kind: 'transfer' as const,
      to: { id: 'yen', currency: 'JPY' },
    };
    expect(entryFrom(move, teller())).toMatchObject({
      amount: -1000,
      toWallet: 'yen',
      toAmount: 1600,
      toCurrency: 'JPY',
    });
    expect(entryFrom({ ...move, amount: createMoney(0, 'EUR') }, teller())).toBeNull();
  });
  it('keeps where it came from as the last line of the memo', () => {
    const from = { label: 'Boiler [old]', uri: 'trifena://users/a/home/items/x1' };
    const note = withSource('New valve', from);
    expect(note).toBe('New valve\n[Boiler  old ](trifena://users/a/home/items/x1)');
    expect(noteOf(note)).toEqual({ text: 'New valve', from: { ...from, label: 'Boiler  old ' } });
    expect(noteOf('Just words (really)')).toEqual({ text: 'Just words (really)' });
    expect(withSource('x'.repeat(500), from).length).toBeLessThanOrEqual(400);
    expect(noteOf(withSource('x'.repeat(500), from)).from?.uri).toBe(from.uri);
  });
});

describe('a loan from opening to paid off', () => {
  it('shrinks with every payment, and net worth never moves', () => {
    const loan = { id: 'loan', currency: 'EUR' };
    const bank = { id: 'bank', currency: 'EUR' };
    const wallets = [purse('bank'), purse('loan', { type: 'Liability', signed: true })];
    const make = (id: string, entry: Entry | null): Posted => {
      if (!entry) throw Error('No entry');
      return { ...entry, id };
    };
    const open = { kind: 'opening' as const, day: today, title: 'Opening balance' };
    const pay = (id: string) =>
      make(
        id,
        entryFrom(
          {
            kind: 'transfer',
            day: today,
            title: 'Loan payment',
            wallet: bank,
            to: loan,
            amount: createMoney(-250_000, 'EUR'),
          },
          teller(),
        ),
      );
    const rows = [
      make(
        '1',
        entryFrom({ ...open, wallet: bank, amount: createMoney(800_000, 'EUR') }, teller()),
      ),
      make(
        '2',
        entryFrom({ ...open, wallet: loan, amount: createMoney(-500_000, 'EUR') }, teller()),
      ),
      pay('3'),
      pay('4'),
    ];
    const worth = (count: number) => {
      const months = [{ marks: Object.fromEntries(rows.slice(0, count).map((e) => [e.id, e])) }];
      const { wallets: sums } = audit(months as unknown as MonthDoc[], {});
      const balances = Object.fromEntries(sums.map((w) => [w.id, w.computed]));
      return worthOf(wallets, balances, 'EUR', () => null);
    };
    expect(worth(2)).toMatchObject({ assets: 800_000, debts: 500_000, net: 300_000 });
    expect(worth(3)).toMatchObject({ assets: 550_000, debts: 250_000, net: 300_000 });
    expect(worth(4)).toMatchObject({ assets: 300_000, debts: 0, net: 300_000 });
  });
  it('still counts an old positive one as a debt until someone says otherwise (F-05)', () => {
    const old = purse('l', { type: 'Liability' }).payload;
    expect(owed(old, 500_000)).toBe(500_000);
    expect(owed(old, -500_000)).toBe(500_000);
    expect(owed({ ...old, signed: true }, 500_000)).toBe(0);
    expect(Object.is(owed({ ...old, signed: true }, 0), 0)).toBe(true);
  });
});

describe('net worth at month ends', () => {
  const row = (id: string, day: Day, amount: number, patch: Partial<Entry> = {}): Posted => ({
    id,
    kind: 'income',
    day,
    tz: 'Europe/Berlin',
    at: `${day}T10:00:00.000Z`,
    by: 'a',
    title: id,
    category: '',
    wallet: 'bank',
    amount,
    currency: 'EUR',
    home: 'EUR',
    homeAmount: amount,
    fx: sameCurrency(day),
    ...patch,
  });
  const dollars = {
    wallet: 'usd',
    currency: 'USD',
    homeAmount: 8000,
    fx: { fxRateMicros: 1_250_000, inverted: true, fxDate: '2026-11-20', fxSource: 'test' },
  };
  const entries = [
    row('d', '2026-12-05', -20_000),
    row('c', '2026-11-20', 10_000, dollars),
    row('b', '2026-11-10', -30_000),
    row('a', '2026-10-02', 100_000),
  ];
  const wallets = [purse('bank'), purse('usd', { currency: 'USD' })];
  const balances = { bank: 50_000, usd: 10_000 };
  it('works back from what is there now', () => {
    expect(endedMonths(entries, today)).toEqual(['2026-10', '2026-11']);
    expect(balancesAt(balances, entries, '2026-10-31')).toEqual({ bank: 100_000, usd: 0 });
    // 700 euros and 100 dollars at 1.25 a euro.
    expect(history(wallets, balances, entries, 'EUR', today, {})).toMatchObject([
      { month: '2026-10', net: 100_000 },
      { month: '2026-11', net: 78_000, missing: [] },
    ]);
  });
  it('leaves an open point where no rate of that month is known', () => {
    const later = entries.map((e) => (e.id === 'c' ? { ...e, day: '2026-10-20' as Day } : e));
    const [first, second] = history(wallets, balances, later, 'EUR', today, {});
    expect(first?.missing).toEqual([]);
    expect(second).toMatchObject({ missing: ['USD'], assets: 70_000 });
  });
  it('writes each month once, and again only when an older entry was added', async () => {
    const none = async () => null;
    const marks = await missingMarks(wallets, balances, entries, 'EUR', today, {}, none);
    expect(marks).toMatchObject({
      '2026-10': { home: 'EUR', assets: 100_000, debts: 0, wallets: { bank: 100_000 } },
      '2026-11': { assets: 78_000, wallets: { bank: 70_000, usd: 10_000 } },
    });
    expect(marks['2026-11']?.rates?.USD?.fxRateMicros).toBe(1_250_000);
    const again = (rows: Posted[], now = balances) =>
      missingMarks(wallets, now, rows, 'EUR', today, marks, none);
    expect(await again(entries)).toEqual({});
    const imported = [...entries, row('e', '2026-10-15', -1000)];
    const next = await again(imported, { ...balances, bank: 49_000 });
    expect(Object.keys(next)).toEqual(['2026-10', '2026-11']);
    // The rate of back then is still known, so nothing is lost by writing it again.
    expect(next['2026-11']).toMatchObject({ assets: 77_000, rates: marks['2026-11']?.rates });
  });
  it('is one write for a new year, and only the new marks in one that exists', async () => {
    const repo = new MemoryDocuments();
    const mark = (assets: number): WorthMark => ({
      home: 'EUR',
      assets,
      debts: 0,
      fxDate: '2026-10-31',
      wallets: { bank: assets },
    });
    const first = markChanges('users/a', { '2025-12': mark(1), '2026-10': mark(2) }, []);
    expect(first.map((c) => c.path)).toEqual([
      'users/a/netWorthRollups/2025',
      'users/a/netWorthRollups/2026',
    ]);
    await repo.write(first);
    await repo.write(markChanges('users/a', { '2026-11': mark(3) }, ['2025', '2026']));
    const doc = await repo.read<WorthDoc>('users/a/netWorthRollups/2026');
    expect(Object.keys(marksOf(doc))).toEqual(['2026-10', '2026-11']);
  });
});

describe('a ledger with memo and tags', () => {
  it('comes back whole from a backup, month ends included (F-03)', async () => {
    const money = createDefaultPluginRegistry().getById('money');
    if (!money) throw Error('Missing module');
    const context = (repo: MemoryDocuments): SpaceContext => ({
      repo,
      spaceType: 'personal',
      spaceId: 'a',
      viewerUid: 'a',
      effectiveScope: 'full_edit',
      readOnly: false,
    });
    const from = new MemoryDocuments();
    const to = new MemoryDocuments();
    const entry = entryFrom(
      {
        kind: 'expense',
        day: today,
        title: 'Tram',
        category: 'Transport',
        wallet: { id: 'bank', currency: 'EUR' },
        amount: createMoney(-290, 'EUR'),
        note: 'From the airport',
        tags: ['lisbon'],
      },
      teller(),
    );
    if (!entry) throw Error('No entry');
    await from.write(posting('users/a', 'one', entry));
    await from.write(
      markChanges(
        'users/a',
        { '2026-11': { home: 'EUR', assets: 5, debts: 1, fxDate: '2026-11-30', wallets: {} } },
        [],
      ),
    );
    const backup = await money.exportAdapter.exportJson(context(from));
    await money.importAdapter.commitImport(context(to), backup, 'merge_newer');
    const [back] = entriesOf(await collect<MonthDoc>(to, 'users/a/ledgerMonths'));
    expect(back).toMatchObject({ note: 'From the airport', tags: ['lisbon'], amount: -290 });
    const worth = await to.read<WorthDoc>('users/a/netWorthRollups/2026');
    expect(worth?.marks['2026-11']?.debts).toBe(1);
  });
});
