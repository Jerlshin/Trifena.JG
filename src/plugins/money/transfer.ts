import { collect } from '@core/data/documents';
import { pack, repository } from '@core/plugins/live';
import type { SpaceContext } from '@core/plugins/types';
import { toCsv } from '@shared/csv';
import { isValidLocalDate } from '@shared/dates/localDate';
import { describeRate } from '@shared/money/fx';
import {
  createMoney,
  formatMinorToPlainDecimal,
  ISO_4217_CURRENCIES,
} from '@shared/money/minorUnits';
import type { BackupPluginPayload, PluginRecord } from '@shared/schemas/base';
import { z } from 'zod';
import { type Entry, entriesOf, type MonthDoc, posting, type Record_ } from './engine';

const currency = z.string().refine((c) => c in ISO_4217_CURRENCIES);
const units = z.number().int();
const fx = z.object({
  fxRateMicros: units.positive(),
  inverted: z.boolean(),
  fxDate: z.string(),
  fxSource: z.string(),
});
export const EntrySchema = z
  .object({
    kind: z.enum(['expense', 'income', 'transfer', 'opening', 'adjustment', 'settlement']),
    day: z.string().refine(isValidLocalDate),
    tz: z.string(),
    at: z.string().datetime(),
    by: z.string().min(1),
    title: z.string().max(140),
    category: z.string().max(40),
    wallet: z.string(),
    amount: units,
    currency,
    toWallet: z.string().optional(),
    toAmount: units.optional(),
    toCurrency: currency.optional(),
    home: currency,
    homeAmount: units,
    fx,
    foreign: z.object({ currency, amount: units, fx }).optional(),
    split: z.object({ paidBy: z.string(), shares: z.record(units) }).optional(),
    clears: z.record(units).optional(),
    note: z.string().max(2000).optional(),
    tags: z.array(z.string()).optional(),
    bill: z.string().optional(),
    reverses: z.string().optional(),
  })
  // A posted entry never changes, so a field from a newer app is kept as it is.
  .passthrough();

const months = (c: SpaceContext, root: string) =>
  collect<MonthDoc>(repository(c), `${root}/ledgerMonths`);
/** Months hold every entry in full, so a complete export costs one read per month. */
export async function exportEntries(c: SpaceContext, root: string): Promise<PluginRecord[]> {
  return entriesOf(await months(c, root)).map(({ id, ...entry }) =>
    pack('money', 'transactions', {
      id,
      schemaVersion: 1,
      createdAt: entry.at,
      updatedAt: entry.at,
      revision: 1,
      deletedAt: null,
      deletedBy: null,
      purgeAfter: null,
      author: entry.by,
      month: entry.day.slice(0, 7),
      entry,
    }),
  );
}
export async function importEntries(
  c: SpaceContext,
  root: string,
  payload: BackupPluginPayload,
  apply: boolean,
) {
  const rows = payload.records.transactions ?? [];
  if (!rows.length) return { added: 0, kept: 0, warnings: [] };
  const known = new Set((await months(c, root)).flatMap((m) => Object.keys(m.marks)));
  const warnings: string[] = [];
  const missing = rows
    .filter((r) => !known.has(r.id))
    .flatMap((r) => {
      const read = EntrySchema.safeParse(r.payload.entry);
      if (read.success) return [{ id: r.id, entry: read.data as Entry }];
      const { title, day } = (r.payload.entry ?? {}) as { title?: unknown; day?: unknown };
      warnings.push(`Money: “${title ?? r.id}”${day ? ` of ${day}` : ''} could not be read.`);
      return [];
    })
    // A reversal needs the entry it reverses to exist first.
    .sort(
      (a, b) =>
        Number(!!a.entry.reverses) - Number(!!b.entry.reverses) ||
        a.entry.at.localeCompare(b.entry.at),
    );
  if (apply)
    for (const { id, entry } of missing)
      await repository(c).write(posting(root, id, { ...entry, by: c.viewerUid }));
  return { added: missing.length, kept: rows.length - missing.length, warnings };
}
export async function exportCsv(c: SpaceContext, root: string) {
  const [ledger, items] = await Promise.all([
    months(c, root),
    collect<{ payload: Record_ } & MonthDoc>(repository(c), `${root}/modules/money/items`),
  ]);
  const names = new Map(items.map((i) => [i.id, i.payload.title]));
  const plain = (minor: number, code: string) =>
    formatMinorToPlainDecimal(createMoney(minor, code));
  const rows = entriesOf(ledger)
    .reverse()
    .map((e) => [
      e.day,
      e.reverses ? `${e.kind} reversal` : e.kind,
      e.title,
      e.category,
      e.wallet ? (names.get(e.wallet) ?? e.wallet) : 'Paid personally',
      plain(e.amount, e.currency),
      e.currency,
      e.toWallet ? (names.get(e.toWallet) ?? e.toWallet) : '',
      e.toWallet && e.toCurrency ? plain(e.toAmount ?? 0, e.toCurrency) : '',
      e.toCurrency ?? '',
      plain(e.homeAmount, e.home),
      e.home,
      describeRate(e.fx, e.currency, e.home),
      e.fx.fxSource,
      e.fx.fxDate,
      e.tz,
      e.id,
    ]);
  const header = [
    'Date',
    'Type',
    'Description',
    'Category',
    'Wallet',
    'Amount',
    'Currency',
    'To wallet',
    'To amount',
    'To currency',
    'Home amount',
    'Home currency',
    'Frozen rate',
    'Rate source',
    'Rate date',
    'Timezone',
    'Entry ID',
  ];
  return [{ filename: 'trifena-money.csv', csvContent: toCsv(header, rows) }];
}
