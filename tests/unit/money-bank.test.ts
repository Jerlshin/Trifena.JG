import {
  allowance,
  type Layout,
  layoutOf,
  limits,
  markOf,
  orders,
  readDay,
  readFigure,
  readStatement,
} from '@plugins/money/bank';
import { type Entry, type Posted, reversal, reversalId } from '@plugins/money/engine';
import { guess } from '@plugins/money/guess';
import { finder } from '@plugins/money/search';
import { parseCsv } from '@shared/csv';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { sameCurrency } from '@shared/money/fx';
import { describe, expect, it } from 'vitest';

const wallet = { id: 'bank', currency: 'EUR' };
const posted = (id: string, patch: Partial<Entry> = {}): Posted => ({
  id,
  kind: 'expense',
  day: '2026-12-10',
  tz: 'Europe/Berlin',
  at: `${patch.day ?? '2026-12-10'}T11:30:00.000Z`,
  by: 'a',
  title: 'Market',
  category: 'Groceries',
  wallet: 'bank',
  amount: -1250,
  currency: 'EUR',
  home: 'EUR',
  homeAmount: -1250,
  fx: sameCurrency('2026-12-10'),
  ...patch,
});
/** Made up from start to end. No real statement was ever used. */
const german = `Kontonummer;DE00 0000
Zeitraum;01.12.2026 - 31.12.2026

Buchungstag;Wertstellung;Empfänger;Verwendungszweck;Betrag;Währung;Saldo
14.12.2026;14.12.2026;Bäckerei Muster;Brot;-3,40;EUR;1.200,10
14.12.2026;14.12.2026;Bäckerei Muster;Brot;-3,40;EUR;1.196,70
13.12.2026;13.12.2026;Arbeitgeber;Gehalt Dezember;2.500,00;EUR;1.203,50
02.12.2026;02.12.2026;Hausverwaltung;Miete;-900,00;EUR;-1.296,50
Summe;;;;;;`;
const american = `Date,Description,Debit,Credit
12/14/2026,"COFFEE, DOWNTOWN",4.50,
12/02/2026,PAYROLL,,"1,250.00"`;

describe('reading a statement', () => {
  it('finds the table, its columns and how numbers are written', () => {
    const rows = parseCsv(german);
    const layout = layoutOf(rows);
    expect(layout).toMatchObject({ date: 0, amount: 4, currency: 5, order: 'day', mark: ',' });
    expect(rows[layout?.skip ?? 0]?.[0]).toBe('14.12.2026');
    expect([2, 3]).toContain(layout?.text);
    expect(layoutOf(parseCsv(american))).toMatchObject({
      date: 0,
      text: 1,
      amount: 2,
      credit: 3,
      order: 'month',
      mark: '.',
    });
    expect(layoutOf(parseCsv('a,b\nc,d'))).toBeNull();
  });
  it('reads signs and separators the way banks write them', () => {
    const table: [string, string, ',' | '.', number | null][] = [
      ['-1.234,56', 'EUR', ',', -123_456],
      ['1,234.56-', 'EUR', '.', -123_456],
      ['(12.50)', 'EUR', '.', -1250],
      ['12,50 S', 'EUR', ',', -1250],
      ['12,50 H', 'EUR', ',', 1250],
      ['\u22124.50 €', 'EUR', '.', -450],
      ['€ 4.50', 'EUR', '.', 450],
      ["1'250.00", 'CHF', '.', 125_000],
      ['1.250', 'EUR', ',', 125_000],
      ['1.250', 'KWD', '.', 1250],
      ['1500.00', 'JPY', '.', 1500],
      ['12.505', 'EUR', '.', null],
      ['12,50', 'EUR', '.', null],
      ['(12.50', 'EUR', '.', null],
      ['n/a', 'EUR', '.', null],
      ['', 'EUR', '.', null],
    ];
    for (const [text, currency, mark, units] of table)
      expect([text, readFigure(text, currency, mark)]).toEqual([text, units]);
    expect(markOf(['1.250', '3,40', '12'])).toBe(',');
    expect(markOf(['1,250.00'])).toBe('.');
    expect(markOf(['12', '1.250'])).toBe('.');
  });
  it('asks about the order of a date only when both would fit', () => {
    expect(orders(['03/04/2026', '05/06/2026'])).toEqual(['day', 'month']);
    expect(orders(['03/04/2026', '25/06/2026'])).toEqual(['day']);
    expect(orders(['03/25/2026'])).toEqual(['month']);
    expect(orders(['2026-12-01', '20261202'])).toEqual(['year']);
    expect(orders(['soon'])).toEqual([]);
    expect(readDay('5.6.26', 'day')).toBe('2026-06-05');
    expect(readDay('2026-12-01T10:00:00', 'day')).toBe('2026-12-01');
    expect(readDay('31.02.2026', 'day')).toBeNull();
  });
  it('gives two equal rows an identifier each, and the same file the same ones', () => {
    const rows = parseCsv(german);
    const layout = layoutOf(rows) as Layout;
    const lines = readStatement(rows, layout, wallet, []);
    expect(lines.map((l) => [l.day, l.amount, l.state])).toEqual([
      ['2026-12-14', -340, 'new'],
      ['2026-12-14', -340, 'new'],
      ['2026-12-13', 250_000, 'new'],
      ['2026-12-02', -90_000, 'new'],
    ]);
    expect(new Set(lines.map((l) => l.id)).size).toBe(4);
    const ledger = lines.map((l) =>
      posted(l.id, { day: l.day as Day, amount: l.amount ?? 0, title: l.text }),
    );
    const again = readStatement(rows, layout, wallet, ledger);
    expect(again.map((l) => l.state)).toEqual(['known', 'known', 'known', 'known']);
    // A file with one more equal row adds exactly that one.
    const more = [
      ...rows.slice(0, layout.skip),
      rows[layout.skip] ?? [],
      ...rows.slice(layout.skip),
    ];
    expect(
      readStatement(more, layout, wallet, ledger).filter((l) => l.state === 'new'),
    ).toHaveLength(1);
    // Another wallet is another story.
    expect(
      readStatement(rows, layout, { ...wallet, id: 'other' }, ledger).every(
        (l) => l.state === 'new',
      ),
    ).toBe(true);
  });
  it('leaves what someone took back alone, and gives it a free identifier', () => {
    const rows = parseCsv(german);
    const layout = layoutOf(rows) as Layout;
    const [first] = readStatement(rows, layout, wallet, []);
    if (!first) throw Error('Missing row');
    const entry = posted(first.id, { day: '2026-12-14', amount: -340 });
    const back = { ...reversal(entry, 'a', entry.at), id: reversalId(first.id) };
    expect(readStatement(rows, layout, wallet, [entry, back])[0]).toMatchObject({
      state: 'undone',
      id: `${first.id}_2`,
    });
  });
  it('notices an entry written by hand, once, and also the other side of a transfer', () => {
    const rows = parseCsv(german);
    const layout = layoutOf(rows) as Layout;
    const own = posted('x', { day: '2026-12-13', amount: -340, title: 'Bread' });
    const transfer = posted('t', {
      kind: 'transfer',
      day: '2026-12-13',
      wallet: 'savings',
      amount: -250_000,
      toWallet: 'bank',
      toAmount: 250_000,
      title: 'From savings',
    });
    const lines = readStatement(rows, layout, wallet, [own, transfer]);
    expect(lines.map((l) => [l.state, l.why])).toEqual([
      ['similar', 'Bread'],
      ['new', undefined],
      ['similar', 'From savings'],
      ['new', undefined],
    ]);
  });
  it('says why a row cannot be read, and never guesses', () => {
    const layout: Layout = {
      skip: 0,
      date: 0,
      text: 1,
      amount: 2,
      currency: 3,
      order: 'day',
      mark: ',',
      flipped: false,
    };
    const lines = readStatement(
      [
        ['31.02.2026', 'A', '1,00', 'EUR'],
        ['01.12.2026', 'B', 'one', 'EUR'],
        ['01.12.2026', 'C', '1,00', 'USD'],
        ['01.12.2026', 'D', '0,00', 'EUR'],
        ['01.12.2026', '', '1,00', 'EUR'],
      ],
      layout,
      wallet,
      [],
    );
    expect(lines.map((l) => l.why)).toEqual([
      'The date cannot be read.',
      'The amount cannot be read.',
      'This is in USD, the wallet is in EUR.',
      'Nothing was paid.',
      undefined,
    ]);
    const flipped = readStatement(
      [['01.12.2026', 'A', '1,00']],
      { ...layout, flipped: true },
      wallet,
      [],
    );
    expect(flipped[0]?.amount).toBe(-100);
  });
  it('stays within two hundred at once and five hundred a day', () => {
    const today = '2026-12-10';
    const many = Array.from({ length: 450 }, (_, i) => posted(`i_${i}`));
    const dayOf = (at: string) => at.slice(0, 10);
    expect(allowance([], 'a', today, dayOf)).toBe(limits.run);
    expect(allowance(many, 'a', today, dayOf)).toBe(50);
    expect(allowance(many, 'b', today, dayOf)).toBe(200);
    expect(allowance(many, 'a', '2026-12-11', dayOf)).toBe(200);
  });
});

describe('guessing wallet and category', () => {
  // 10 December 2026 is a Thursday, and 11:30 in London is 12:30 in Berlin.
  const lunch = posted('l', {
    day: '2026-12-03',
    title: 'Noodle bar',
    category: 'Eating out',
    wallet: 'cash',
  });
  const petrol = posted('p', { day: '2026-12-09', title: 'Petrol', category: 'Transport' });
  const rows = [petrol, lunch];
  const now = { at: '2026-12-10T12:10:00.000Z', tz: 'Europe/Berlin' };
  it('follows a similar title first', () => {
    expect(guess(rows, ['bank', 'cash'], { title: 'petrol', ...now })).toEqual({
      wallet: 'bank',
      category: 'Transport',
      by: 'title',
    });
    expect(guess(rows, ['bank', 'cash'], { title: 'Noodle bar with Sam', ...now })).toMatchObject({
      category: 'Eating out',
    });
    expect(guess(rows, ['bank', 'cash'], { title: 'Noo', ...now })).toEqual({
      wallet: 'bank',
      by: 'last',
    });
  });
  it('then the same hour on the same weekday, where the person was', () => {
    expect(guess(rows, ['bank', 'cash'], { title: '', ...now })).toEqual({
      wallet: 'cash',
      category: 'Eating out',
      by: 'hour',
    });
    const evening = { ...now, at: '2026-12-10T20:00:00.000Z' };
    expect(guess(rows, ['bank', 'cash'], { title: '', ...evening }).by).toBe('last');
    // Written down a week later: that hour says nothing.
    const late = { ...lunch, at: '2026-12-10T11:30:00.000Z' };
    expect(guess([late], ['bank', 'cash'], { title: '', ...now }).by).toBe('last');
  });
  it('never names a closed wallet, and nothing when nothing is known', () => {
    expect(guess(rows, ['bank'], { title: 'noodle bar', ...now }).wallet).toBe('bank');
    expect(guess([], ['bank'], { title: 'x', ...now })).toEqual({ by: 'last' });
  });
});

describe('search', () => {
  const names = {
    wallet: (id: string) => ({ bank: 'Everyday account', cash: 'Pocket' })[id] ?? '',
    person: (uid: string) => ({ a: 'You', b: 'Anna' })[uid] ?? '',
    category: (name: string) => (name === 'Groceries' ? 'Food' : name),
  };
  const rows = [
    posted('1', { title: 'Market', note: 'With the good bread', tags: ['lisbon'] }),
    posted('2', { title: 'Train 12', amount: -4900, wallet: 'cash', category: 'Transport' }),
    posted('3', {
      title: 'Dinner',
      amount: -1200,
      currency: 'JPY',
      wallet: '',
      split: { paidBy: 'b', shares: { a: 600, b: 600 } },
    }),
    posted('4', { title: 'Shoes', amount: 5000 }),
    posted('5', {
      title: 'Taxi',
      amount: -1000,
      foreign: { currency: 'USD', amount: -1199, fx: sameCurrency('2026-12-10') },
    }),
  ];
  const find = (query: string) =>
    rows
      .filter(finder(query, names))
      .map((e) => e.id)
      .join('');
  it.each([
    ['', '12345'],
    ['bread', '1'],
    ['#lis', '1'],
    ['food', '1345'],
    ['anna', '3'],
    ['pocket', '2'],
    ['refund', '4'],
    ['12.50', '1'],
    ['12,50', '1'],
    ['11.99', '5'],
    // Twelve is part of a title here, and an amount nowhere.
    ['12', '12345'],
    ['49', '2'],
    ['>49', '34'],
    ['>=49', '234'],
    ['<12', '5'],
    ['10-13', '15'],
    ['market >20', ''],
    ['market 12.50', '1'],
  ])('finds "%s"', (query, ids) => {
    expect(find(query)).toBe(ids);
  });
});
