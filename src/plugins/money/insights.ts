import { collect } from '@core/data/documents';
import type { Item } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { entityUri } from '@core/links/types';
import {
  everyItem,
  type Insights,
  monthsIn,
  NotHereYet,
  readOnce,
  repository,
  rootOf,
  sum,
  within,
} from '@core/plugins/live';
import type { DateRange, Fact, SpaceContext, TimelineEvent } from '@core/plugins/types';
import { assertLocalDate, getTodayLocalDate } from '@shared/dates/localDate';
import {
  type Balances,
  type Bill,
  converted,
  entriesOf,
  flow,
  isKind,
  type MonthDoc,
  type Payday,
  type Posted,
  type Record_,
  spendingByDay,
  standing,
  type Wallet,
} from './engine';
import { cash } from './figures';
import { datesOf } from './plan';
import { noteOf } from './post';
import { loadRates } from './rates';
import { exportCsv as csv } from './transfer';
import { owed } from './worth';

const home = (c: SpaceContext) => c.currency ?? 'EUR';
const ledgerPath = (c: SpaceContext) => `${rootOf(c)}/ledgerMonths`;
const table = (c: SpaceContext) => loadRates(repository(c), c.viewerUid);
const today = (c: SpaceContext) => getTodayLocalDate(c.timezone);

/**
 * Every entry, when this device has them all or there are so few months that asking costs next to
 * nothing. Null otherwise, because a sum over part of a ledger is a wrong number.
 */
async function everyEntry(c: SpaceContext): Promise<Posted[] | null> {
  const repo = repository(c);
  const path = ledgerPath(c);
  if (!(repo instanceof LocalDocuments))
    return standing(entriesOf(await collect<MonthDoc>(repo, path)));
  if (!repo.holds(path) && !(await repo.isShort(path))) return null;
  return standing(entriesOf(await repo.all<MonthDoc>(path)));
}
async function load(c: SpaceContext, r: DateRange): Promise<Posted[]> {
  const repo = repository(c);
  const path = ledgerPath(c);
  const last = today(c).slice(0, 7);
  const months =
    repo instanceof LocalDocuments && repo.holds(path)
      ? await repo.all<MonthDoc>(path)
      : await Promise.all(
          monthsIn(r)
            .filter((m) => m <= last)
            .map((m) => readOnce<MonthDoc>(c, `${path}/${m}`)),
        );
  return standing(entriesOf(months.filter((d) => d !== null))).filter(
    (e) => e.day >= r.startDate && e.day <= r.endDate,
  );
}
/**
 * Entries someone wrote down for a day still to come. They are rare, so a page of plans takes them
 * from what this device holds and does not ask for the ledger.
 */
async function dated(c: SpaceContext, r: DateRange): Promise<Posted[]> {
  const repo = repository(c);
  if (!(repo instanceof LocalDocuments)) return [];
  await repo.remembered;
  return standing(entriesOf(repo.held<MonthDoc>(ledgerPath(c)))).filter(
    (e) => e.day > today(c) && e.day >= r.startDate && e.day <= r.endDate,
  );
}
/** Records of some kinds. A dashboard that does not hold the list asks only for these. */
async function kept<T extends Record_>(c: SpaceContext, ...kinds: T['kind'][]) {
  try {
    return (await everyItem<Item<Record_>>(c, 'money')).filter(isKind<T>(...kinds));
  } catch (error) {
    if (!(error instanceof NotHereYet)) throw error;
    const path = `${rootOf(c)}/modules/money/items`;
    const pages = kinds.map((kind) =>
      repository(c).page<Item<T>>(path, { 'payload.kind': kind, deletedAt: null }, undefined, 50),
    );
    return (await Promise.all(pages)).flat();
  }
}

export const series: Insights['series'] = async (c, r) => {
  const currency = home(c);
  return [
    {
      pluginId: 'money',
      seriesId: 'money.spent',
      label: 'Spending',
      unit: currency,
      currency,
      aggregation: 'sum',
      correlatable: true,
      points: within(spendingByDay(await load(c, r), currency, await table(c)), r),
    },
  ];
};
export const kpis: Insights['kpis'] = async (c, r, rows) => {
  const currency = home(c);
  const { earned } = flow(await load(c, r), currency, await table(c));
  return [
    { id: 'money.spent', label: 'Spent', value: sum(rows[0]) },
    { id: 'money.earned', label: 'Came in', value: earned },
  ].map((k) => ({ ...k, pluginId: 'money', formattedValue: cash(k.value, currency) }));
};
export const digest: Insights['digest'] = async (c, r, rows) => {
  const entries = await load(c, r);
  if (!entries.length) return { headline: '', highlights: [] };
  const [largest] = entries
    .filter((e) => e.kind === 'expense' && e.amount < 0)
    .sort((a, b) => a.homeAmount - b.homeAmount);
  return {
    headline: `${cash(sum(rows[0]), home(c))} spent`,
    highlights: largest
      ? [`Largest: ${largest.title}, ${cash(Math.abs(largest.amount), largest.currency)}`]
      : [],
  };
};

// ---- What a goal can follow ----

const isLoan = ({ payload }: Item<Wallet>) => payload.type === 'Liability';
export const metrics: Insights['metrics'] = async (c, only) => {
  const currency = home(c);
  const saved = {
    id: 'saved',
    label: 'Saved in this period',
    unit: currency,
    currency,
    better: 'more' as const,
  };
  // It is always there, so nobody has to read the wallets to find it.
  if (only === saved.id) return [saved];
  const [what, which] = only?.split(':') ?? [];
  // One balance needs one wallet. It may be archived or gone by now, so that one is looked at.
  const one =
    which && (what === 'wallet' || what === 'owed')
      ? await readOnce<Item<Record_>>(c, `${rootOf(c)}/modules/money/items/${which}`)
      : undefined;
  const found =
    one === undefined
      ? await kept<Wallet>(c, 'wallet')
      : (one && !one.deletedAt ? [one] : []).filter(isKind<Wallet>('wallet'));
  const wallets = found.filter((w) => !w.payload.archived);
  const loans = wallets.filter(isLoan);
  return [
    ...wallets
      .filter((w) => !isLoan(w))
      .map(({ id, payload }) => ({
        id: `wallet:${id}`,
        label: `${payload.title} balance`,
        unit: payload.currency,
        currency: payload.currency,
        better: 'more' as const,
      })),
    saved,
    ...loans.map(({ id, payload }) => ({
      id: `owed:${id}`,
      label: `Left to pay on ${payload.title}`,
      unit: payload.currency,
      currency: payload.currency,
      better: 'less' as const,
    })),
    ...(loans.length > 1
      ? [
          {
            id: 'debt',
            label: 'Debt remaining, all loans',
            unit: currency,
            currency,
            better: 'less' as const,
          },
        ]
      : []),
  ];
};
export const readMetric: Insights['readMetric'] = async (c, id, r) => {
  const repo = repository(c);
  const asOf = new Date().toISOString();
  const [what, which = ''] = id.split(':');
  if (what === 'saved') {
    const { spent, earned, missing } = flow(await load(c, r), home(c), await table(c));
    // Leaving an amount out would make the rest look better or worse than it is.
    return missing ? null : { value: earned - spent, asOf };
  }
  const marks = (await repo.read<Balances>(`${rootOf(c)}/ledgerBalances/current`))?.marks ?? {};
  if (what === 'wallet') return { value: marks[which] ?? 0, asOf };
  if (what === 'owed') {
    const loan = await repo.read<Item<Wallet>>(`${rootOf(c)}/modules/money/items/${which}`);
    return loan && { value: owed(loan.payload, marks[which] ?? 0), asOf };
  }
  if (what !== 'debt') return null;
  const loans = (await kept<Wallet>(c, 'wallet')).filter((w) => isLoan(w) && !w.payload.archived);
  const rates = await table(c);
  let value = 0;
  for (const { id: loan, payload } of loans) {
    const part = converted(owed(payload, marks[loan] ?? 0), payload.currency, home(c), rates);
    if (part === null) return null;
    value += part;
  }
  return { value, asOf };
};

// ---- In the River ----

/** Bills and income that are still to come, each on its own day. */
async function coming(c: SpaceContext, r: DateRange): Promise<TimelineEvent[]> {
  const features = c.settings?.features as Record<string, boolean> | undefined;
  if (features?.bills === false || r.endDate < today(c)) return [];
  const last = assertLocalDate(r.endDate);
  return (await kept<Bill | Payday>(c, 'bill', 'payday')).flatMap(({ id, payload }) =>
    datesOf(payload, today(c), last)
      .filter((day) => day >= r.startDate)
      .map((date) => {
        const income = payload.kind === 'payday';
        return {
          id: `money-${id}-${date}`,
          uri: entityUri(rootOf(c), 'money', 'items', id),
          pluginId: 'money',
          date,
          kind: 'schedule' as const,
          title: payload.title,
          subtitle: [
            `${payload.about ? 'about ' : ''}${cash(payload.amount, payload.currency)}`,
            income ? 'expected' : date < today(c) ? 'not marked as paid' : 'due',
          ].join(' '),
          areaId: 'finances',
          tone: income ? ('positive' as const) : ('neutral' as const),
          routePath: `/p/money/item/${id}`,
        };
      }),
  );
}
export const timeline: Insights['timeline'] = async (c, r, plans) => {
  const [entries, ahead] = await Promise.all([plans ? dated(c, r) : load(c, r), coming(c, r)]);
  const currency = home(c);
  const spent = entries.filter((e) => e.kind === 'expense');
  const daily = spendingByDay(spent, currency, await table(c));
  const days = [...daily].map(([date, value]) => {
    const titles = [...new Set(spent.filter((e) => e.day === date).map((e) => e.title))];
    const more = titles.length > 2 ? ` and ${titles.length - 2} more` : '';
    return {
      id: `money-${date}`,
      uri: entityUri(rootOf(c), 'money', 'day', date),
      pluginId: 'money',
      date,
      kind: 'finance' as const,
      title: value < 0 ? `${cash(-value, currency)} came back` : `${cash(value, currency)} spent`,
      subtitle: titles.slice(0, 2).join(', ') + more,
      areaId: 'finances',
      tone: 'neutral' as const,
      routePath: '/p/money',
    };
  });
  return [...days, ...ahead];
};

// ---- What other rooms may ask ----

export const facts: Insights['facts'] = async (c, { about, range }) => {
  const currency = home(c);
  if ('day' in about) {
    const spent = (await load(c, { startDate: about.day, endDate: about.day })).filter(
      (e) => e.kind === 'expense',
    );
    if (!spent.length) return [];
    const { spent: total, missing } = flow(spent, currency, await table(c));
    if (missing) return [];
    return [
      {
        id: `day-${about.day}`,
        pluginId: 'money',
        label: `Spent, ${spent.length === 1 ? spent[0]?.title : `${spent.length} entries`}`,
        formatted: cash(total, currency),
        minorUnits: total,
        currency,
        day: about.day,
      },
    ];
  }
  const all = (await everyEntry(c))?.filter(
    (e) =>
      (e.kind === 'expense' || e.kind === 'income') &&
      (!range || (e.day >= range.startDate && e.day <= range.endDate)),
  );
  if (!all) return [];
  if ('tag' in about) {
    const tag = about.tag.replace(/^#/, '').trim().toLowerCase();
    const mine = all.filter(
      (e) => e.kind === 'expense' && e.tags?.some((t) => t.trim().toLowerCase() === tag),
    );
    if (!tag || !mine.length) return [];
    const { spent, missing } = flow(mine, currency, await table(c));
    return [
      {
        id: `tag-${tag}`,
        pluginId: 'money',
        label: [
          `Spent with #${tag}, ${mine.length} ${mine.length === 1 ? 'entry' : 'entries'}`,
          missing ? `${missing} without an exchange rate left out` : '',
        ]
          .filter(Boolean)
          .join('. '),
        formatted: cash(spent, currency),
        minorUnits: spent,
        currency,
      },
    ];
  }
  const mine = all.filter((e) => noteOf(e.note).from?.uri === about.uri);
  return mine.slice(0, 8).map((e): Fact => {
    const paid = e.foreign ?? e;
    const amount = Math.abs(paid.amount);
    return {
      id: e.id,
      pluginId: 'money',
      label: e.title,
      formatted: cash(amount, paid.currency),
      minorUnits: amount,
      currency: paid.currency,
      day: e.day,
      uri: entityUri(rootOf(c), 'money', 'entry', e.id),
    };
  });
};

export const exportCsv: Insights['exportCsv'] = (c) => csv(c, rootOf(c));
