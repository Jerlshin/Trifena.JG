import { put } from '@core/data/documents';
import { adapters, live, rootOf } from '@core/plugins/live';
import type { SpaceContext, TrifenaPluginManifest } from '@core/plugins/types';
import { getTodayLocalDate, isValidLocalDate } from '@shared/dates/localDate';
import { createMoney, ISO_4217_CURRENCIES, parseAmountInput } from '@shared/money/minorUnits';
import { z } from 'zod';

const title = z.string();
const currency = z.string().refine((c) => c in ISO_4217_CURRENCIES);
const minor = z.number().int();
const shape = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('wallet'),
    title,
    type: z.enum(['Bank', 'Cash', 'Card', 'Savings', 'Investment', 'Liability']),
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
      defaultAreaId: 'finances',
      sharingTier: 'personal_only',
      subFeatures: [
        {
          key: 'runway',
          label: '90-day cashflow runway',
          description: 'Show safe-to-spend runway after upcoming scheduled bills.',
          defaultEnabled: true,
        },
        {
          key: 'envelopes',
          label: 'Trip & tag envelopes',
          description: 'Group tagged expenses (like #lisbon) into automatic spending envelopes.',
          defaultEnabled: true,
        },
        {
          key: 'budgets',
          label: 'Monthly budgets',
          description: 'Show the Budgets tab and pace meters.',
          defaultEnabled: true,
        },
        {
          key: 'bills',
          label: 'Recurring bills & subscriptions',
          description: 'Show the Bills tab and annualized subscription summary.',
          defaultEnabled: true,
        },
      ],
      payloadSchema: shape,
      standalone: true,
      dashboardQuery: () => ({ filter: { 'payload.kind': 'wallet', deletedAt: null }, size: 8 }),
      captureMatcher: {
        scoreInput(raw, { currency, spaceType }) {
          // Shared spending uses the split editor with explicit participants.
          if (spaceType !== 'personal') return null;
          const trimmed = raw.trim();
          const hasVerb = /^(?:spent|paid|bought|expense):?\s+/i.test(trimmed);
          const cleaned = trimmed.replace(/^(?:spent|paid|bought|expense):?\s+/i, '');
          const m =
            /^(?:([A-Z]{3}|[€$£₹])\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s+([A-Z]{3}))?\s+(.+)$/i.exec(
              cleaned,
            );
          if (!m) return null;
          const symMap: Record<string, string> = { '€': 'EUR', $: 'USD', '£': 'GBP', '₹': 'INR' };
          const leadToken = m[1] ?? '';
          const trailToken = m[3] ?? '';
          const resolvedCurrency =
            symMap[leadToken] ??
            (leadToken.length === 3
              ? leadToken.toUpperCase()
              : trailToken.length === 3
                ? trailToken.toUpperCase()
                : currency);
          const amountText = m[2] ?? '';
          const rest = m[4] ?? '';
          const tags = [...rest.matchAll(/#([a-z0-9_-]+)/gi)].map((x) =>
            (x[1] ?? '').toLowerCase(),
          );
          const titleText = rest.replace(/#[a-z0-9_-]+/gi, '').trim() || 'Expense';
          return {
            pluginId: 'money',
            actionId: 'quick-expense',
            confidence: hasVerb || leadToken || trailToken ? 0.96 : 0.82,
            previewTitle: `${titleText} (${amountText} ${resolvedCurrency})`,
            previewChips: [
              { label: `${amountText} ${resolvedCurrency}`, tone: 'warning' },
              ...tags.slice(0, 2).map((t) => ({ label: `#${t}` })),
            ],
            parsedPayload: { amountText, currency: resolvedCurrency, title: titleText, tags },
          };
        },
        lazyCommit: async () => async (ctx, parsed) => {
          if (
            !ctx.repo ||
            ctx.spaceType !== 'personal' ||
            ctx.spaceId !== ctx.viewerUid ||
            ctx.readOnly
          )
            throw new Error('Open your own ledger to record a personal expense.');
          const [{ applyFx, sameCurrency, snapshotRate }, engine, ratesMod] = await Promise.all([
            import('@shared/money/fx'),
            import('./engine'),
            import('./rates'),
          ]);
          const root = rootOf(ctx);
          const wallets = await ctx.repo.page<
            import('@core/data/items').Item<import('./engine').Wallet>
          >(
            `${root}/modules/money/items`,
            { 'payload.kind': 'wallet', deletedAt: null },
            undefined,
            10,
          );
          const activeWallet = wallets.find((w) => !w.payload.archived);
          if (!activeWallet) throw new Error('Create a wallet first');
          const native = activeWallet.payload.currency;
          const cur = String(parsed.currency ?? native);
          const typed = parseAmountInput(String(parsed.amountText ?? '0'), cur);
          const today = getTodayLocalDate(ctx.timezone ?? 'UTC');
          const home = ctx.currency ?? native;
          const table =
            cur === native && native === home
              ? null
              : await ratesMod.loadRates(ctx.repo, ctx.viewerUid);
          const fx =
            native === home ? sameCurrency(today) : table && snapshotRate(table, native, home);
          const rate =
            cur === native ? sameCurrency(today) : table && snapshotRate(table, cur, native);
          if (!fx || !rate)
            throw new Error('Exchange rate unavailable. Open Money to enter a rate.');
          const nativeAmt = cur === native ? typed : applyFx(typed, native, rate);
          const signed = createMoney(-Math.abs(nativeAmt.minorUnits), native);
          const entry: import('./engine').Entry = {
            kind: 'expense',
            day: today,
            tz: ctx.timezone ?? 'UTC',
            at: new Date().toISOString(),
            by: ctx.viewerUid,
            title: String(parsed.title ?? 'Expense').slice(0, 140),
            category: 'Other',
            wallet: activeWallet.id,
            amount: signed.minorUnits,
            currency: native,
            home,
            homeAmount: applyFx(signed, home, fx).minorUnits,
            fx,
            ...(Array.isArray(parsed.tags) && parsed.tags.length
              ? { tags: parsed.tags as string[] }
              : {}),
          };
          await put(ctx.repo, engine.posting(root, crypto.randomUUID(), entry));
        },
      },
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
