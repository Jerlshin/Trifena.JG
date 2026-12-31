import { put } from '@core/data/documents';
import { rootOf } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { createMoney, parseAmountInput } from '@shared/money/minorUnits';

export function match(
  raw: string,
  { currency, spaceType }: CaptureContext,
): CaptureCandidate | null {
  // Shared spending uses the split editor with explicit participants.
  if (spaceType !== 'personal') return null;
  const trimmed = raw.trim();
  const hasVerb = /^(?:spent|paid|bought|expense):?\s+/i.test(trimmed);
  const cleaned = trimmed.replace(/^(?:spent|paid|bought|expense):?\s+/i, '');
  const m = /^(?:([A-Z]{3}|[€$£₹])\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s+([A-Z]{3}))?\s+(.+)$/i.exec(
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
  const tags = [...rest.matchAll(/#([a-z0-9_-]+)/gi)].map((x) => (x[1] ?? '').toLowerCase());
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
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  if (!ctx.repo || ctx.spaceType !== 'personal' || ctx.spaceId !== ctx.viewerUid || ctx.readOnly)
    throw new Error('Open your own ledger to record a personal expense.');
  const [{ applyFx, sameCurrency, snapshotRate }, engine, ratesMod] = await Promise.all([
    import('@shared/money/fx'),
    import('./engine'),
    import('./rates'),
  ]);
  const root = rootOf(ctx);
  const wallets = await ctx.repo.page<import('@core/data/items').Item<import('./engine').Wallet>>(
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
    cur === native && native === home ? null : await ratesMod.loadRates(ctx.repo, ctx.viewerUid);
  const fx = native === home ? sameCurrency(today) : table && snapshotRate(table, native, home);
  const rate = cur === native ? sameCurrency(today) : table && snapshotRate(table, cur, native);
  if (!fx || !rate) throw new Error('Exchange rate unavailable. Open Money to enter a rate.');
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
    ...(Array.isArray(parsed.tags) && parsed.tags.length ? { tags: parsed.tags as string[] } : {}),
  };
  await put(ctx.repo, engine.posting(root, crypto.randomUUID(), entry));

  return { ok: true, uri: '', label: String(parsed.title ?? '') };
}
