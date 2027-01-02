import { adapters, live, rootOf } from '@core/plugins/live';
import type { SpaceContext, TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import { z } from 'zod';

const title = z.string();
const currency = z.string().refine((c) => c in ISO_4217_CURRENCIES);
const minor = z.number().int();
const day = z.string().refine(isValidLocalDate);
const yes = z.literal(true).optional();
const repeating = {
  title,
  category: z.string(),
  currency,
  amount: minor.positive(),
  wallet: z.string(),
  every: z.enum(['Weekly', 'Every 2 weeks', 'Monthly', 'Quarterly', 'Twice a year', 'Yearly']),
  due: day,
  anchor: z.number().int().min(1).max(31),
  active: z.boolean(),
  about: yes,
  paid: day.optional(),
};
const budget = {
  title,
  category: z.string(),
  currency,
  limit: minor.positive(),
  tag: z.string().optional(),
  group: z.enum(['Fixed', 'Everyday', 'Occasional']).optional(),
  per: z.enum(['Month', 'Year']).optional(),
  carry: yes,
};
const shape = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('wallet'),
    title,
    type: z.enum(['Bank', 'Cash', 'Card', 'Savings', 'Investment', 'Liability']),
    currency,
    archived: z.boolean(),
    rank: z.number().int().optional(),
    closedOn: day.optional(),
    keep: minor.nonnegative().optional(),
    signed: yes,
  }),
  z.object({ kind: z.literal('budget'), ...budget }),
  z.object({ kind: z.literal('plan'), ...budget }),
  z.object({
    kind: z.literal('bill'),
    ...repeating,
    notice: z.number().int().min(1).max(366).optional(),
    pausedUntil: day.optional(),
  }),
  z.object({ kind: z.literal('payday'), ...repeating }),
  z.object({ kind: z.literal('base'), title, currency }),
]);
type Payload = z.infer<typeof shape>;
/** Only a date that moved forward is a payment. Undoing one moves it back or takes it away. */
export function happened(before: Payload | undefined, after: Payload): string[] {
  if (after.kind !== 'bill' || !after.paid) return [];
  const last = before?.kind === 'bill' ? (before.paid ?? '') : '';
  return before && after.paid > last ? ['bill.paid'] : [];
}
const items = adapters('money');
const ledger = () => import('./transfer');
export function money(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      defaultAreaId: 'finances',
      sharingTier: 'personal_only',
      subFeatures: [
        {
          key: 'runway',
          label: 'Until payday and 90 days ahead',
          description:
            'What is left until the next income, and how the next 90 days may look. Needs bills and income.',
          defaultEnabled: true,
        },
        {
          key: 'cover',
          label: 'Months of cover',
          description: 'How long the money in bank and cash would last at a typical month.',
          defaultEnabled: true,
        },
        {
          key: 'envelopes',
          label: 'Trips and projects',
          description: 'Add up what carries the same tag, such as #lisbon.',
          defaultEnabled: true,
        },
        {
          key: 'budgets',
          label: 'Budgets',
          description: 'Plan an amount for a category, a group or a tag.',
          defaultEnabled: true,
        },
        {
          key: 'bills',
          label: 'Bills and income that repeat',
          description: 'Rent, subscriptions and salary, with what they cost in a year.',
          defaultEnabled: true,
        },
        {
          key: 'import',
          label: 'Bank statements',
          description: 'Bring in entries from a CSV file. The file never leaves this device.',
          defaultEnabled: true,
        },
      ],
      happened,
      accepts: ['title', 'body', 'day', 'minorUnits', 'currency', 'tags', 'from'],
      payloadSchema: shape,
      standalone: true,
      // The same question as `useKinds` asks, so both are answered by one list.
      dashboardQuery: () => ({ filter: { 'payload.kind': 'wallet', deletedAt: null }, size: 50 }),
      // The ledger is append-only, so it travels as entries that are posted again, never overwritten.
      exportAdapter: {
        async exportJson(c: SpaceContext) {
          const backup = await items.exportAdapter.exportJson(c);
          backup.records.transactions = await (await ledger()).exportEntries(c, rootOf(c));
          return backup;
        },
      },
      importAdapter: {
        async dryRunImport(c, payload, mode) {
          const plain = await items.importAdapter.dryRunImport(c, payload, mode);
          const posted = await (await ledger()).importEntries(c, rootOf(c), payload, false);
          return {
            ...plain,
            toInsert: plain.toInsert + posted.added,
            toSkip: plain.toSkip + posted.kept,
            warnings: [...plain.warnings, ...posted.warnings],
          };
        },
        async commitImport(c, payload, mode) {
          const plain = await items.importAdapter.commitImport(c, payload, mode);
          const posted = await (await ledger()).importEntries(c, rootOf(c), payload, true);
          return { imported: plain.imported + posted.added, skipped: plain.skipped + posted.kept };
        },
      },
    },
    {
      route: () => import('./Money'),
      widget: async () => ({ default: (await import('./Widgets')).Cashflow }),
      widgets: [
        {
          widgetId: 'money.budgets',
          title: 'Budgets and bills',
          description: 'What is left of your budgets, and what is due soon.',
          defaultSize: '2x1',
          lazyComponent: async () => ({ default: (await import('./Widgets')).Plans }),
        },
      ],
      capture: async () => ({ default: (await import('./Compose')).Capture }),
      label: 'New expense',
      omnibox: () => import('./capture'),
      guide: () => import('./guide'),
      insights: () => import('./insights'),
    },
  );
}
