import { MemoryDocuments } from '@adapters/memory/documents';
import { change } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import type { SpaceContext } from '@core/plugins/types';
import { type Entry, posting, type Record_, reversal, reversalId } from '@plugins/money/engine';
import { hideAmounts } from '@plugins/money/figures';
import * as all from '@plugins/money/insights';
import { withSource } from '@plugins/money/post';
import * as rates from '@plugins/money/rates';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { REFERENCE_EUR_RATES_MICROS, sameCurrency } from '@shared/money/fx';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const insights = all as { [K in keyof typeof all]: NonNullable<(typeof all)[K]> };
const root = 'users/me';
let repo: MemoryDocuments;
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
const entry = (day: Day, amount: number, patch: Partial<Entry> = {}): Entry => ({
  kind: amount < 0 ? 'expense' : 'income',
  day,
  tz: 'Europe/Berlin',
  at: `${day}T09:00:00.000Z`,
  by: 'me',
  title: 'Market',
  category: 'Groceries',
  wallet: 'bank',
  amount,
  currency: 'EUR',
  home: 'EUR',
  homeAmount: amount,
  fx: sameCurrency(day),
  ...patch,
});
const keep = (id: string, payload: Record_, at = root) =>
  repo.write([change(`${at}/modules/money/items`, { ...makeItem('me', payload), id })]);
const post = (id: string, e: Entry, at = root) => repo.write(posting(at, id, e));
const december = { startDate: '2026-12-01', endDate: '2026-12-31' } as const;
const wallet = (title: string, more: object = {}): Record_ => ({
  kind: 'wallet',
  title,
  type: 'Bank',
  currency: 'EUR',
  archived: false,
  ...more,
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T09:30:00.000Z'));
  vi.spyOn(rates, 'loadRates').mockResolvedValue(null);
  repo = new MemoryDocuments();
  await keep('bank', wallet('Everyday'));
  await post('open', entry('2026-11-01', 100_000, { kind: 'opening', category: '' }));
  await post('a', entry('2026-12-03', -1250, { tags: ['Lisbon'] }));
  await post('b', entry('2026-12-03', -800, { title: 'Bakery' }));
  await post('back', entry('2026-12-03', 300, { kind: 'expense', title: 'Bottles returned' }));
  await post('pay', entry('2026-12-01', 215_000, { title: 'Salary', category: 'Salary' }));
  await post('oops', entry('2026-12-04', -9900));
  await post(reversalId('oops'), reversal({ ...entry('2026-12-04', -9900), id: 'oops' }, 'me', ''));
});
afterEach(() => {
  hideAmounts(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('what money tells Insights', () => {
  it('sums spending by day, takes off what came back and ignores what was undone', async () => {
    const [spent] = await insights.series(ctx(), december);
    // 12.50 and 8.00, less 3.00 for the bottles.
    expect(spent?.points).toEqual([{ date: '2026-12-03', value: 1750 }]);
    expect(spent).toMatchObject({ seriesId: 'money.spent', unit: 'EUR', correlatable: true });
    const figures = await insights.kpis(ctx(), december, spent ? [spent] : []);
    expect(figures.map((k) => [k.id, k.formattedValue])).toEqual([
      ['money.spent', '€17.50'],
      ['money.earned', '€2,150.00'],
    ]);
  });
  it('offers wallets, savings and loans as measures, and one sum only for several loans', async () => {
    const ids = async () => (await insights.metrics(ctx())).map((m) => [m.id, m.better]);
    await keep('car', wallet('Car', { type: 'Liability', signed: true }));
    await keep('old', wallet('Closed', { archived: true }));
    expect(await ids()).toEqual([
      ['wallet:bank', 'more'],
      ['saved', 'more'],
      ['owed:car', 'less'],
    ]);
    await keep('study', wallet('Studies', { type: 'Liability' }));
    expect((await ids()).at(-1)).toEqual(['debt', 'less']);
    await post('c', entry('2026-11-01', -500_000, { kind: 'opening', wallet: 'car' }));
    // Kept before loans had a sign, so what is written there is what is owed.
    await post('s', entry('2026-11-01', 120_000, { kind: 'opening', wallet: 'study' }));
    const value = async (id: string) => (await insights.readMetric(ctx(), id, december))?.value;
    expect(await value('owed:car')).toBe(500_000);
    expect(await value('owed:study')).toBe(120_000);
    expect(await value('debt')).toBe(620_000);
    // 1,000.00 to begin with, 2,150.00 came in, 17.50 went out.
    expect(await value('wallet:bank')).toBe(313_250);
    expect(await value('saved')).toBe(213_250);
    expect(await insights.readMetric(ctx(), 'nonsense', december)).toBeNull();
  });
  it('says nothing about savings while an amount has no exchange rate', async () => {
    const rupiah = { currency: 'IDR', home: 'IDR', wallet: 'bali' };
    await post('i', entry('2026-12-05', -50_000, rupiah));
    expect(await insights.readMetric(ctx(), 'saved', december)).toBeNull();
    vi.mocked(rates.loadRates).mockResolvedValue({
      date: '2026-12-18',
      source: 'test',
      rates: REFERENCE_EUR_RATES_MICROS,
    } as never);
    expect(await insights.readMetric(ctx(), 'saved', december)).not.toBeNull();
  });
});

describe('money in the River', () => {
  const bill: Record_ = {
    kind: 'bill',
    title: 'Climbing hall',
    category: 'Fun',
    currency: 'EUR',
    amount: 1800,
    wallet: 'bank',
    every: 'Weekly',
    due: '2026-12-21',
    anchor: 21,
    active: true,
    about: true,
  };
  it('shows a day of spending once, and each date a bill or an income is expected', async () => {
    await keep('hall', bill);
    await keep('pay', {
      ...bill,
      kind: 'payday',
      title: 'Salary',
      every: 'Monthly',
      due: '2026-12-30',
    });
    const rows = await insights.timeline(ctx(), december);
    expect(rows.map((r) => [r.date, r.title, r.subtitle, r.kind])).toEqual([
      ['2026-12-03', '€17.50 spent', 'Market, Bakery and 1 more', 'finance'],
      ['2026-12-21', 'Climbing hall', 'about €18.00 due', 'schedule'],
      ['2026-12-28', 'Climbing hall', 'about €18.00 due', 'schedule'],
      ['2026-12-30', 'Salary', 'about €18.00 expected', 'schedule'],
    ]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(rows[1]?.routePath).toBe('/p/money/item/hall');
  });
  it('tells a page of plans what is still to come, without asking for the ledger', async () => {
    await keep('hall', bill);
    await post('gift', entry('2026-12-23', -4000, { title: 'Gift' }));
    const local = new LocalDocuments('me', Promise.resolve(repo), {
      status: () => {},
      refused: () => {},
    });
    const c = ctx({ repo: local });
    const path = `${root}/ledgerMonths`;
    const stop = local.follow({ path, whole: true }, () => {});
    await vi.waitFor(() => expect(local.holds(path)).toBe(true));
    stop();
    const asked = [vi.spyOn(repo, 'read'), vi.spyOn(repo, 'page'), vi.spyOn(repo, 'watch')];
    const plans = await insights.timeline(c, december, true);
    expect(plans.map((e) => [e.date, e.title]).sort()).toEqual([
      ['2026-12-21', 'Climbing hall'],
      ['2026-12-23', '€40.00 spent'],
      ['2026-12-28', 'Climbing hall'],
    ]);
    const paths = asked.flatMap((spy) => spy.mock.calls.map(([at]) => String(at)));
    expect(paths.filter((at) => at.includes('ledger'))).toEqual([]);
    await local.close(false);
  });
  it('leaves bills out where they are turned off, paused or in the past', async () => {
    await keep('hall', bill);
    const off = ctx({ settings: { features: { bills: false } } });
    expect(await insights.timeline(off, december)).toHaveLength(1);
    const before = { startDate: '2026-11-01', endDate: '2026-11-30' } as const;
    expect(await insights.timeline(ctx(), before)).toEqual([]);
    await keep('paused', { ...bill, active: false } as Record_);
    const ahead = (await insights.timeline(ctx(), december)).filter((e) => e.kind === 'schedule');
    expect(ahead.map((e) => e.title)).toEqual(['Climbing hall', 'Climbing hall']);
  });
  it('covers every amount once amounts are hidden', async () => {
    await keep('hall', bill);
    hideAmounts(true);
    const rows = await insights.timeline(ctx(), december);
    const series = await insights.series(ctx(), december);
    const said = [rows, await insights.kpis(ctx(), december, series)].flat();
    expect(JSON.stringify(said.map((r) => Object.values(r)))).not.toMatch(/€/);
    expect(JSON.stringify(rows)).toContain('••••');
  });
});

describe('what other rooms may ask money', () => {
  const uri = 'trifena://users/me/travel/items/lisbon';
  beforeEach(async () => {
    const note = withSource('Two nights', { label: 'Lisbon', uri });
    await post('hotel', entry('2026-11-20', -24_000, { title: 'Hotel', note, tags: ['lisbon'] }));
  });
  it('answers for a day, a tag in any spelling and the record an entry came from', async () => {
    const ask = async (about: Parameters<typeof insights.facts>[1]['about']) =>
      (await insights.facts(ctx(), { about })).map((f) => [f.label, f.minorUnits, f.formatted]);
    expect(await ask({ day: '2026-12-03' })).toEqual([['Spent, 3 entries', 1750, '€17.50']]);
    expect(await ask({ tag: '#LISBON' })).toEqual([
      ['Spent with #lisbon, 2 entries', 25_250, '€252.50'],
    ]);
    expect(await ask({ uri })).toEqual([['Hotel', 24_000, '€240.00']]);
    expect(await ask({ tag: 'rome' })).toEqual([]);
    expect(await ask({ day: '2026-12-04' })).toEqual([]);
  });
  it('never shows a circle what is in someone’s own ledger, nor the other way round', async () => {
    const circle = ctx({ spaceType: 'circle', spaceId: 'garden' });
    expect(await insights.facts(circle, { about: { tag: 'lisbon' } })).toEqual([]);
    await post('soil', entry('2026-12-02', -4200, { tags: ['lisbon'] }), 'circles/garden');
    expect(await insights.facts(circle, { about: { tag: 'lisbon' } })).toMatchObject([
      { minorUnits: 4200 },
    ]);
    expect(await insights.facts(ctx(), { about: { tag: 'lisbon' } })).toMatchObject([
      { minorUnits: 25_250 },
    ]);
  });
  it('rather says nothing than adds up part of a long ledger', async () => {
    for (let y = 2016; y < 2026; y++)
      for (let m = 1; m <= 12; m++) {
        const day = `${y}-${String(m).padStart(2, '0')}-05` as Day;
        await post(`x${day}`, entry(day, -100, { tags: ['lisbon'] }));
      }
    const local = new LocalDocuments('me', Promise.resolve(repo), {
      status: () => {},
      refused: () => {},
    });
    const c = ctx({ repo: local });
    expect(await insights.facts(c, { about: { tag: 'lisbon' } })).toEqual([]);
    const stop = local.follow({ path: `${root}/ledgerMonths`, whole: true }, () => {});
    await vi.waitFor(() => expect(local.holds(`${root}/ledgerMonths`)).toBe(true));
    // 120 entries of 1.00, 12.50 and 240.00.
    expect(await insights.facts(c, { about: { tag: 'lisbon' } })).toMatchObject([
      { minorUnits: 37_250 },
    ]);
    stop();
    await local.close(false);
  });
});
describe('one measure, asked for by its name', () => {
  const only = async (id: string) => (await insights.metrics(ctx(), id)).filter((m) => m.id === id);
  it('is the same as in the full list, and reads no list', async () => {
    await keep('house', wallet('House', { type: 'Liability' }));
    const everything = await insights.metrics(ctx());
    const page = vi.spyOn(repo, 'page');
    for (const id of ['saved', 'wallet:bank', 'owed:house'])
      expect(await only(id)).toEqual(everything.filter((m) => m.id === id));
    expect(page).not.toHaveBeenCalled();
  });
  it('is gone with its wallet, also when that was only archived', async () => {
    expect(await only('wallet:bank')).toHaveLength(1);
    await keep('old', wallet('Closed', { archived: true }));
    expect(await only('wallet:old')).toEqual([]);
    expect(await only('wallet:nowhere')).toEqual([]);
    // A budget is not a wallet, whatever a goal says.
    expect(await only('owed:bank')).toEqual([]);
  });
});
