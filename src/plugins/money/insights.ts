import {
  type Insights,
  monthsIn,
  readOnce,
  repository,
  rootOf,
  sum,
  within,
} from '@core/plugins/live';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import {
  type Balances,
  entriesOf,
  flow,
  type MonthDoc,
  type Posted,
  spendingByDay,
  standing,
} from './engine';
import { loadRates } from './rates';
import { exportCsv as csv } from './transfer';

const home = (c: SpaceContext) => c.currency ?? 'EUR';
async function load(c: SpaceContext, r: DateRange): Promise<Posted[]> {
  const docs = await Promise.all(
    monthsIn(r).map((m) => readOnce<MonthDoc>(c, `${rootOf(c)}/ledgerMonths/${m}`)),
  );
  return standing(entriesOf(docs.filter((d) => d !== null))).filter(
    (e) => e.day >= r.startDate && e.day <= r.endDate,
  );
}
export const series: Insights['series'] = async (c, r) => {
  const currency = home(c);
  const table = await loadRates(repository(c), c.viewerUid);
  return [
    {
      pluginId: 'money',
      seriesId: 'money.spent',
      label: 'Spending',
      unit: currency,
      currency,
      aggregation: 'sum',
      correlatable: true,
      points: within(spendingByDay(await load(c, r), currency, table), r),
    },
  ];
};
export const kpis: Insights['kpis'] = async (c, r, rows) => {
  const currency = home(c);
  const spent = sum(rows[0]);
  const table = await loadRates(repository(c), c.viewerUid);
  const { earned } = flow(await load(c, r), currency, table);
  return [
    ['money.spent', 'Spent', spent],
    ['money.earned', 'Came in', earned],
  ].map(([id, label, value]) => ({
    id: String(id),
    pluginId: 'money',
    label: String(label),
    value: Number(value),
    formattedValue: cash(Number(value), currency),
  }));
};
export const digest: Insights['digest'] = async (c, r, rows) => {
  const entries = await load(c, r);
  const spent = sum(rows[0]);
  if (!entries.length) return { headline: '', highlights: [] };
  const largest = entries
    .filter((e) => e.kind === 'expense')
    .sort((a, b) => Math.abs(b.homeAmount) - Math.abs(a.homeAmount))[0];
  return {
    headline: `${cash(spent, home(c))} spent`,
    highlights: largest
      ? [`Largest: ${largest.title}, ${cash(Math.abs(largest.amount), largest.currency)}`]
      : [],
  };
};
export const metrics: Insights['metrics'] = async (c) => {
  const wallets = await repository(c).page<
    MonthDoc & { payload: { title: string; currency: string; archived: boolean } }
  >(`${rootOf(c)}/modules/money/items`, { 'payload.kind': 'wallet', deletedAt: null });
  return wallets
    .filter((w) => !w.payload.archived)
    .map((w) => ({
      id: `wallet:${w.id}`,
      label: `${w.payload.title} balance`,
      unit: w.payload.currency,
      currency: w.payload.currency,
    }));
};
export const readMetric: Insights['readMetric'] = async (c, id) => {
  const balances = await repository(c).read<Balances>(`${rootOf(c)}/ledgerBalances/current`);
  return {
    value: balances?.marks[id.replace('wallet:', '')] ?? 0,
    asOf: new Date().toISOString(),
  };
};
export const timeline: Insights['timeline'] = async (c, r) => {
  const entries = await load(c, r);
  const currency = home(c);
  const table = await loadRates(repository(c), c.viewerUid);
  const byDay = new Map<string, { spent: number; count: number; top: string }>();
  for (const e of entries) {
    if (e.kind !== 'expense') continue;
    const cur = byDay.get(e.day) ?? { spent: 0, count: 0, top: e.title };
    const amt = Math.abs(e.home === currency ? e.homeAmount : e.amount);
    byDay.set(e.day, {
      spent: cur.spent + amt,
      count: cur.count + 1,
      top: cur.count === 0 ? e.title : cur.top,
    });
  }
  const daily = spendingByDay(entries, currency, table);
  return [...daily.entries()].map(([date, value]) => ({
    id: `money-${date}`,
    uri: `trifena://${rootOf(c)}/money/day/${date}`,
    pluginId: 'money',
    date,
    kind: 'finance' as const,
    title: `${cash(value, currency)} spent`,
    subtitle: byDay.get(date)?.top,
    areaId: 'finances',
    tone: 'warning' as const,
    routePath: '/p/money',
  }));
};

export const exportCsv: Insights['exportCsv'] = (c) => csv(c, rootOf(c));
