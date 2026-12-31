import { MemoryDocuments } from '@adapters/memory/documents';
import { collect } from '@core/data/documents';
import type { SpaceContext } from '@core/plugins/types';
import {
  audit,
  type Bill,
  byCategory,
  type Entry,
  entriesOf,
  fairSplit,
  flow,
  likelyBills,
  type MonthDoc,
  nets,
  nextDue,
  type Posted,
  pace,
  posting,
  reversal,
  reversalId,
  shareOut,
  simplify,
  standing,
  valueIn,
} from '@plugins/money/engine';
import { exportCsv, exportEntries, importEntries } from '@plugins/money/transfer';
import { toCsv } from '@shared/csv';
import {
  applyFx,
  describeRate,
  type FxTable,
  impliedRate,
  manualRate,
  plausible,
  REFERENCE_EUR_RATES_MICROS,
  readCurrencyApi,
  readFrankfurter,
  sameCurrency,
  snapshotRate,
  withinReferenceBands,
} from '@shared/money/fx';
import {
  createMoney,
  formatMoney,
  ISO_4217_CURRENCIES,
  parseAmountInput,
} from '@shared/money/minorUnits';
import { describe, expect, it } from 'vitest';

const day = '2026-12-10';
const rates: Record<string, number> = {
  USD: 1.08,
  INR: 98.4,
  IDR: 19694.42,
  JPY: 171.2,
  KWD: 0.33,
};
const table = readFrankfurter(
  Object.keys(ISO_4217_CURRENCIES)
    .filter((c) => c !== 'EUR')
    .map((quote) => ({
      date: day,
      base: 'EUR',
      quote,
      rate: rates[quote] ?? (REFERENCE_EUR_RATES_MICROS[quote] ?? 1_500_000) / 1_000_000,
    })),
  day,
);
const entry = (patch: Partial<Entry> = {}): Entry => ({
  kind: 'expense',
  day,
  tz: 'Europe/Berlin',
  at: `${day}T10:00:00.000Z`,
  by: 'a',
  title: 'Market',
  category: 'Groceries',
  wallet: 'cash',
  amount: -1250,
  currency: 'EUR',
  home: 'EUR',
  homeAmount: -1250,
  fx: sameCurrency(day),
  ...patch,
});
const posted = (id: string, patch: Partial<Entry> = {}): Posted => ({ ...entry(patch), id });

describe('exchange rates', () => {
  it('converts between 0, 2 and 3 decimal currencies without floating point drift', () => {
    const eurToIdr = snapshotRate(table, 'EUR', 'IDR');
    const idrToEur = snapshotRate(table, 'IDR', 'EUR');
    if (!eurToIdr || !idrToEur) throw Error('Missing rate');
    // Weak to strong keeps full precision because the stronger direction is what gets stored.
    expect(idrToEur).toMatchObject({ inverted: true, fxRateMicros: 19_694_420_000 });
    expect(applyFx(createMoney(1000, 'EUR'), 'IDR', eurToIdr).minorUnits).toBe(
      createMoney(196944, 'IDR').exponent === 0 ? 196944 : 19694420,
    );
    const kwd = snapshotRate(table, 'KWD', 'JPY');
    if (!kwd) throw Error('Missing rate');
    // 1.234 KWD at 518.787879 JPY each
    expect(applyFx(createMoney(1234, 'KWD'), 'JPY', kwd).minorUnits).toBe(640);
    expect(applyFx(createMoney(-1234, 'KWD'), 'JPY', kwd).minorUnits).toBe(-640);
    expect(describeRate(idrToEur, 'IDR', 'EUR')).toBe('1 EUR = 19694.42 IDR');
  });
  it('stays exact at sizes where floating point would lose units', () => {
    const rate = manualRate('1.000001', false, day);
    if (!rate) throw Error('Missing rate');
    expect(applyFx(createMoney(900_000_000_000_001, 'USD'), 'EUR', rate).minorUnits).toBe(
      900_000_900_000_001,
    );
  });
  it('works out the rate a statement used from its two amounts', () => {
    const implied = impliedRate(createMoney(150_000, 'JPY'), createMoney(90_000, 'EUR'), day);
    if (!implied) throw Error('Missing rate');
    expect(implied).toMatchObject({ fxSource: 'statement', inverted: true });
    expect(applyFx(createMoney(150_000, 'JPY'), 'EUR', implied).minorUnits).toBe(90_000);
  });
  it('rejects incomplete, nonsensical and suspicious tables', () => {
    expect(() => readFrankfurter([], day)).toThrow();
    expect(() => readCurrencyApi({ date: day, eur: { usd: 0 } }, day)).toThrow();
    expect(plausible(table, null)).toBe(true);
    expect(withinReferenceBands(table)).toBe(true);
    // Rejects poisoned non-default currencies even on a brand-new device with empty localStorage!
    expect(plausible({ ...table, rates: { ...table.rates, JPY: 100 } }, null)).toBe(false);
    expect(plausible({ ...table, rates: { ...table.rates, GBP: 999_000_000 } }, null)).toBe(false);
    const odd: FxTable = { ...table, rates: { ...table.rates, USD: (table.rates.USD ?? 0) * 3 } };
    expect(plausible(odd, table)).toBe(false);
    expect(manualRate('0', false, day)).toBeNull();
    expect(manualRate('1.2.3', false, day)).toBeNull();
  });
});
describe('typed amounts', () => {
  it.each([
    ['12.50', 'EUR', 1250],
    ['12,50', 'EUR', 1250],
    ['1.234,56', 'EUR', 123456],
    ['1,234.56', 'USD', 123456],
    ['12.50 + 4', 'EUR', 1650],
    ['1500', 'JPY', 1500],
    ['1.234', 'KWD', 1234],
    ['1,00,000.50', 'INR', 10_000_050],
    ['1,00,000', 'INR', 10_000_000],
    ['1.250.000', 'JPY', 1_250_000],
    ['.5', 'EUR', 50],
  ])('reads %s %s', (text, currency, minor) => {
    expect(parseAmountInput(text, currency).minorUnits).toBe(minor);
  });
  it('refuses more decimals than the currency has, instead of rounding quietly', () => {
    expect(() => parseAmountInput('1.234,567', 'EUR')).toThrow();
    expect(() => parseAmountInput('10.5', 'JPY')).toThrow();
    expect(() => parseAmountInput('1.2.3', 'EUR')).toThrow();
    expect(() => parseAmountInput('1,2,3', 'EUR')).toThrow();
    expect(() => parseAmountInput('1,234.567,89', 'EUR')).toThrow();
    expect(() => parseAmountInput('abc', 'EUR')).toThrow();
  });
  it('formats large amounts exactly', () => {
    expect(formatMoney(createMoney(900_719_925_474_099, 'USD'), 'en-US')).toBe(
      '$9,007,199,254,740.99',
    );
    // Nobody pays in sen, but an amount that has them still shows them.
    expect(formatMoney(createMoney(500_000_000, 'IDR'), 'id-ID')).toBe('Rp\u00a05.000.000');
    expect(formatMoney(createMoney(500_000_050, 'IDR'), 'id-ID')).toBe('Rp\u00a05.000.000,50');
  });
});
describe('ledger', () => {
  it('keeps both sides of a correction and lets neither count', () => {
    const old = posted('one');
    const back = { ...reversal(old, 'a', `${day}T11:00:00.000Z`), id: reversalId('one') };
    const next = posted('two', { amount: -1300, homeAmount: -1300 });
    const all = [old, back, next];
    expect(all.reduce((sum, e) => sum + e.amount, 0)).toBe(-1300);
    expect(standing(all).map((e) => e.id)).toEqual(['two']);
    expect(flow(standing(all), 'EUR', table)).toMatchObject({ spent: 1300, earned: 0 });
  });
  it('rebuilds every balance and notices a single wrong unit', async () => {
    const repo = new MemoryDocuments();
    await repo.write(posting('users/a', 'open', entry({ kind: 'opening', amount: 10_000 })));
    await repo.write(posting('users/a', 'one', entry()));
    await repo.write(
      posting(
        'users/a',
        'swap',
        entry({
          day: '2026-11-30',
          kind: 'transfer',
          amount: -5000,
          toWallet: 'rupiah',
          toAmount: 984_721,
          toCurrency: 'IDR',
        }),
      ),
    );
    const months = await collect<MonthDoc>(repo, 'users/a/ledgerMonths');
    expect(months.map((m) => m.id)).toEqual(['2026-11', '2026-12']);
    expect(audit(months, { cash: 3750, rupiah: 984_721 })).toMatchObject({ ok: true, entries: 3 });
    expect(audit(months, { cash: 3751, rupiah: 984_721 }).ok).toBe(false);
  });
  it('never changes the past when today’s rate or the display currency changes', () => {
    const frozen = entry({ currency: 'IDR', amount: -1_000_000, homeAmount: -5078 });
    expect(valueIn(frozen, 'EUR', null)).toEqual({ value: -5078, estimated: false });
    expect(valueIn(frozen, 'IDR', table)).toEqual({ value: -1_000_000, estimated: false });
    expect(valueIn(frozen, 'USD', table)?.estimated).toBe(true);
    expect(valueIn(frozen, 'USD', null)).toBeNull();
  });
  it('moves through backup and CSV, and a second import adds nothing', async () => {
    const from = new MemoryDocuments();
    const to = new MemoryDocuments();
    const context = (repo: MemoryDocuments): SpaceContext => ({
      repo,
      spaceType: 'personal',
      spaceId: 'a',
      viewerUid: 'a',
      effectiveScope: 'full_edit',
      readOnly: false,
    });
    const first = posted('one');
    await from.write(posting('users/a', 'one', entry({ title: '=HYPERLINK("x")' })));
    await from.write(
      posting('users/a', reversalId('one'), reversal(first, 'a', `${day}T12:00:00.000Z`)),
    );
    const payload = {
      pluginId: 'money',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      records: { transactions: await exportEntries(context(from), 'users/a') },
    };
    expect(await importEntries(context(to), 'users/a', payload, true)).toEqual({
      added: 2,
      kept: 0,
      warnings: [],
    });
    expect(await importEntries(context(to), 'users/a', payload, true)).toEqual({
      added: 0,
      kept: 2,
      warnings: [],
    });
    const read = async (repo: MemoryDocuments) =>
      entriesOf(await collect<MonthDoc>(repo, 'users/a/ledgerMonths'));
    expect(await read(to)).toEqual(await read(from));
    const [csv] = await exportCsv(context(to), 'users/a');
    expect(csv?.csvContent).toContain('-12.50,EUR');
    expect(csv?.csvContent).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
describe('budgets and bills', () => {
  it('compares spending with where the month is, and lowers the daily amount as it goes', () => {
    expect(pace(30_000, 10_000, '2026-04-10')).toMatchObject({
      left: 20_000,
      perDay: 952,
      tone: 'accent',
    });
    expect(pace(30_000, 27_000, '2026-04-10').tone).toBe('warning');
    expect(pace(30_000, 27_000, '2026-04-29').tone).toBe('accent');
    expect(pace(30_000, 30_000, '2026-04-10')).toMatchObject({ tone: 'danger', perDay: 0 });
  });
  it('returns to the 31st after a short month', () => {
    const bill = { every: 'Monthly', due: '2027-01-31', anchor: 31 } as const;
    expect(nextDue(bill)).toBe('2027-02-28');
    expect(nextDue({ ...bill, due: '2027-02-28' })).toBe('2027-03-31');
    expect(nextDue({ every: 'Yearly', due: '2028-02-29', anchor: 29 })).toBe('2029-02-28');
  });
  it('suggests a bill only after three steady monthly charges', () => {
    const rows = ['2026-10-05', '2026-11-05', '2026-12-05'].map((date, i) =>
      posted(`n${i}`, { title: 'Streaming', day: date as Entry['day'], amount: -999 }),
    );
    const newest = rows.toReversed();
    expect(likelyBills(newest, []).map((e) => e.title)).toEqual(['Streaming']);
    expect(likelyBills(newest.slice(0, 2), [])).toEqual([]);
    expect(likelyBills(newest, [{ title: 'streaming', currency: 'EUR' } as Bill])).toEqual([]);
  });
  it('orders categories by size', () => {
    const rows = [posted('a'), posted('b', { category: 'Home', amount: -9000, homeAmount: -9000 })];
    expect(byCategory(rows, 'EUR', table)).toEqual([
      ['Home', 9000],
      ['Groceries', 1250],
    ]);
  });
});
describe('splits', () => {
  it('always adds up to the last unit, whatever the method', () => {
    expect(shareOut(1000, 'EUR', ['a', 'b', 'c'], 'Equal', {})).toEqual({ a: 334, b: 333, c: 333 });
    expect(shareOut(100, 'JPY', ['a', 'b'], 'Shares', { a: 1, b: 2 })).toEqual({ a: 33, b: 67 });
    expect(shareOut(1000, 'EUR', ['a', 'b'], 'Percent', { a: 60, b: 40 })).toEqual({
      a: 600,
      b: 400,
    });
    expect(shareOut(1000, 'EUR', ['a', 'b'], 'Percent', { a: 60, b: 39 })).toBeNull();
    expect(shareOut(1000, 'EUR', ['a', 'b'], 'Exact', { a: 999, b: 2 })).toBeNull();
    for (let total = 1; total < 400; total += 7)
      for (const people of [2, 3, 7]) {
        const ids = Array.from({ length: people }, (_, i) => `p${i}`);
        const parts = shareOut(total, 'EUR', ids, 'Equal', {}) ?? {};
        expect(Object.values(parts).reduce((x, y) => x + y, 0)).toBe(total);
      }
  });
  const dinner = (
    id: string,
    paidBy: string,
    amount: number,
    shares: Record<string, number>,
    currency = 'EUR',
  ) => posted(id, { wallet: '', currency, amount: -amount, split: { paidBy, shares } });
  it('settles a group with as few payments as possible', () => {
    const rows = [
      dinner('1', 'a', 900, { a: 300, b: 300, c: 300 }),
      dinner('2', 'b', 300, { c: 300 }),
    ];
    const net = nets(rows).EUR ?? {};
    expect(net).toEqual({ a: 600, b: 0, c: -600 });
    expect(simplify(net)).toEqual([{ from: 'c', to: 'a', amount: 600 }]);
  });
  it('brings everyone to zero in at most n - 1 payments', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed;
    };
    for (let round = 0; round < 60; round++) {
      const ids = Array.from({ length: 2 + (random() % 7) }, (_, i) => `p${i}`);
      const row: Record<string, number> = {};
      let rest = 0;
      for (const id of ids.slice(1)) {
        row[id] = (random() % 20_001) - 10_000;
        rest += row[id];
      }
      row.p0 = -rest;
      const payments = simplify(row);
      expect(payments.length).toBeLessThan(ids.length);
      for (const p of payments) {
        expect(p.amount).toBeGreaterThan(0);
        row[p.from] = (row[p.from] ?? 0) + p.amount;
        row[p.to] = (row[p.to] ?? 0) - p.amount;
      }
      expect(Object.values(row).every((v) => v === 0)).toBe(true);
    }
  });
  it('clears debts in several currencies with one payment', () => {
    const rows = [
      dinner('1', 'a', 1000, { b: 1000 }),
      dinner('2', 'b', 50_000, { a: 50_000 }, 'IDR'),
      posted('3', {
        kind: 'settlement',
        wallet: '',
        amount: -746,
        split: { paidBy: 'b', shares: { a: 746 } },
        clears: { EUR: 1000, IDR: -50_000 },
      }),
    ];
    const net = nets(rows);
    expect(Object.values(net).flatMap((n) => Object.values(n))).toEqual([0, 0, 0, 0]);
    expect(rows.every(fairSplit)).toBe(true);
    expect(fairSplit(dinner('4', 'a', 1000, { b: 999 }))).toBe(false);
  });
});
it('writes CSV that spreadsheets read as text, not as formulas', () => {
  expect(
    toCsv(
      ['a', 'b'],
      [
        ['=1+1', 'x,"y"'],
        ['-12.50', '+49'],
      ],
    ),
  ).toBe(`a,b\r\n'=1+1,"x,""y"""\r\n-12.50,'+49\r\n`);
});
