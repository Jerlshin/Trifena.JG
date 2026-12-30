import { adapters, live, rootOf } from '@core/plugins/live';
import type { SpaceContext, TrifenaPluginManifest } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import { z } from 'zod';

const title = z.string();
const currency = z.string().refine((c) => c in ISO_4217_CURRENCIES);
const minor = z.number().int();
const shape = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('wallet'),
    title,
    type: z.enum(['Bank', 'Cash', 'Card', 'Savings']),
    currency,
    archived: z.boolean(),
  }),
  z.object({
    kind: z.literal('budget'),
    title,
    category: z.string(),
    currency,
    limit: minor.positive(),
  }),
  z.object({
    kind: z.literal('bill'),
    title,
    category: z.string(),
    currency,
    amount: minor.positive(),
    wallet: z.string(),
    every: z.enum(['Weekly', 'Monthly', 'Yearly']),
    due: z.string().refine(isValidLocalDate),
    anchor: z.number().int().min(1).max(31),
    active: z.boolean(),
  }),
]);
const items = adapters('money');
const ledger = () => import('./transfer');
export function money(spec: TrifenaPluginManifest): TrifenaPluginManifest {
  return live(
    {
      ...spec,
      payloadSchema: shape,
      standalone: true,
      dashboardQuery: () => ({ filter: { 'payload.kind': 'wallet', deletedAt: null }, size: 5 }),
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
          title: 'Budgets & Bills',
          description: 'What is left to spend, and what is due soon.',
          defaultSize: '2x1',
          lazyComponent: async () => ({ default: (await import('./Widgets')).Plans }),
        },
      ],
      capture: async () => ({ default: (await import('./Compose')).Capture }),
      label: 'Log money',
      insights: () => import('./insights'),
    },
  );
}
