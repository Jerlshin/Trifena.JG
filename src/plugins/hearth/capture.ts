import { permits } from '@core/connections/model';
import { put } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { logChange, logKey } from '@core/data/logs';
import { keep } from '@core/data/save';
import { entityUri } from '@core/links/types';
import { featureEnabled, rootOf } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { findDay, findMoney, without } from '@shared/capture';
import { getTodayLocalDate, isValidLocalDate } from '@shared/dates/localDate';
import {
  aisleFor,
  alreadyThere,
  dateWords,
  dayWords,
  type Good,
  goodKey,
  goodsText,
  type HearthEntry,
  isGrocery,
  type Meal,
  type Row,
  readGoods,
  readMeal,
  readWish,
  SLOTS,
  type Slot,
  slotNames,
  type WishLine,
} from './engine';

const found = (
  previewTitle: string,
  confidence: number,
  previewChips: CaptureCandidate['previewChips'],
  parsedPayload: Record<string, unknown>,
): CaptureCandidate => ({
  pluginId: 'hearth',
  actionId: 'add-hearth',
  confidence,
  previewTitle,
  previewChips,
  parsedPayload,
});

export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  const text = raw.trim();
  const on = (part: string) => featureEnabled(ctx.settings, part);
  const { today, weekStart } = ctx;
  const meal = on('meals') ? readMeal(text, today, weekStart) : null;
  if (meal)
    return found(
      meal.title,
      0.94,
      [{ label: `${slotNames[meal.slot]} ${dayWords(meal.day, today)}`, tone: 'shared' }],
      { ...meal, as: 'meal' },
    );
  const wished = /^(?:wish(?:list)?\s*:\s*|wishlist\s+|wish\s+for\s+)(.+)$/i.exec(text)?.[1];
  if (wished) {
    const wish = on('wishlists') ? readWish(wished, ctx.currency) : null;
    if (!wish) return null;
    const chips: CaptureCandidate['previewChips'] = [{ label: 'Wishlist', tone: 'shared' }];
    if (wish.minor && wish.currency) chips.push({ label: cash(wish.minor, wish.currency) });
    if (wish.for) chips.push({ label: `For ${wish.for}` });
    if (wish.url) chips.push({ label: 'With a link' });
    return found(wish.title, 0.92, chips, { wish, as: 'wish' });
  }
  const bought = /^(?:buy|groceries|grocery|shopping(?:\s+list)?)\s*:?\s+(.+)$/i.exec(text)?.[1];
  // "groceries 45€" is something that was paid.
  if (!bought || !on('groceries') || findMoney(bought, ctx.currency)) return null;
  const day = findDay(bought, today, { weekStart });
  const goods = readGoods(without(bought, day).replace(/[\s,]+(?:on|by|for|until)$/i, ''));
  if (!goods.length) return null;
  const titles = new Set(
    ctx.index.flatMap((i) => (i.pluginId === 'hearth' ? [goodKey(i.title)] : [])),
  );
  const known = goods.some((g) => isGrocery(g.title, titles));
  // "buy tickets tomorrow" is a task. Milk is milk on any day.
  if (day && !known) return null;
  const chips: CaptureCandidate['previewChips'] = [
    {
      label: goods.length === 1 ? 'Groceries' : `Groceries · ${goods.length} things`,
      tone: 'shared',
    },
  ];
  if (day) chips.push({ label: `Needed ${dayWords(day.value, today)}` });
  return found(goods.map((g) => goodsText(g.title, g)).join(', '), known ? 0.92 : 0.8, chips, {
    goods,
    as: 'goods',
    ...(day ? { day: day.value } : {}),
  });
}

/** What this device already holds. A line of text never starts a download. */
export function rowsHere(ctx: SpaceContext): Row[] {
  const { repo } = ctx;
  const path = `${rootOf(ctx)}/modules/hearth/items`;
  const all = repo instanceof LocalDocuments ? repo.peek({ path, whole: true }) : undefined;
  return (all ?? ctx.records?.hearth ?? []) as unknown as Row[];
}
export const grocery = (good: Good, rows: readonly Row[]): HearthEntry => {
  const { title, qty, unit, note, tags, url } = good;
  return {
    kind: 'grocery',
    title,
    ...(qty ? { qty } : {}),
    ...(unit ? { unit } : {}),
    ...(good.for ? { for: good.for } : {}),
    ...(url ? { url } : {}),
    aisle: aisleFor(title, rows),
    checked: false,
    body: note ?? '',
    tags,
    links: [],
    activity: {},
  };
};

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const shared = ctx.spaceType === 'circle';
  const today = getTodayLocalDate(ctx.timezone);
  if (parsed.as === 'meal') return plan(ctx, parsed, today);
  if (parsed.as === 'wish') {
    const { minor, currency, ...wish } = parsed.wish as WishLine;
    return keep(
      ctx,
      'hearth',
      makeItem<HearthEntry>(
        ctx.viewerUid,
        {
          ...wish,
          kind: 'wishlist',
          recipientUid: ctx.viewerUid,
          ...(minor && currency ? { minor, currency, priceHint: cash(minor, currency) } : {}),
          body: '',
          tags: [],
          links: [],
          activity: {},
        },
        shared,
      ),
      { label: `${wish.title} · Wishlist` },
    );
  }
  const rows = rowsHere(ctx);
  const goods = (parsed.goods as Good[] | undefined) ?? [];
  const news = goods.filter((g) => !alreadyThere(g, rows));
  const { day } = parsed;
  if (!news.length)
    return {
      ok: false,
      why: `Already on the list: ${goods.map((g) => g.title).join(', ')}.`,
    };
  const undo: (() => void)[] = [];
  let uri = '';
  for (const good of news) {
    const entry = grocery(good, rows);
    if (typeof day === 'string' && isValidLocalDate(day))
      entry.body = [entry.body, `Needed ${dateWords(day)}`].filter(Boolean).join(' · ');
    const kept = keep(ctx, 'hearth', makeItem(ctx.viewerUid, entry, shared));
    if (!kept.ok) return kept;
    uri ||= kept.uri;
    if (kept.undo) undo.push(kept.undo);
  }
  return {
    ok: true,
    uri,
    label: `${news.map((g) => goodsText(g.title, g)).join(', ')} · Groceries`,
    undo: () => {
      for (const back of undo) back();
    },
  };
}

async function plan(
  ctx: SpaceContext,
  { slot, day, title }: Record<string, unknown>,
  today: string,
): Promise<CommitResult> {
  const { repo } = ctx;
  if (
    typeof day !== 'string' ||
    !isValidLocalDate(day) ||
    !SLOTS.includes(slot as Slot) ||
    typeof title !== 'string'
  )
    return { ok: false, why: 'This meal could not be read. Write it as “dinner fri: soup”.' };
  // Only the people of a circle, or the owner of a space, may write its log.
  const own = ctx.spaceType === 'circle' || ctx.spaceId === ctx.viewerUid;
  if (!repo || !own || ctx.readOnly || !permits(ctx.effectiveScope, 'contribute'))
    return { ok: false, why: 'You can look here, but not add anything.' };
  const root = rootOf(ctx);
  const recipe = rowsHere(ctx).find(
    (r) =>
      !r.deletedAt && r.payload.kind === 'recipe' && goodKey(r.payload.title) === goodKey(title),
  );
  const place = { root, plugin: 'hearth', uid: ctx.viewerUid };
  const key = mealKey(day, slot as Slot);
  const meal: Meal = {
    title: recipe?.payload.title ?? title,
    state: 'planned',
    ...(recipe ? { recipe: recipe.id } : {}),
  };
  await put(repo, [logChange<Meal>(place, day, key, meal)]);
  return {
    ok: true,
    uri: entityUri(root, 'hearth', 'items', recipe?.id ?? key),
    label: `${meal.title} · ${slotNames[slot as Slot]} ${dayWords(day, today as typeof day)}`,
    undo: () => void put(repo, [logChange<Meal>(place, day, key, null)]),
  };
}
/** Two people planning the same evening at the same moment never write over each other. */
export const mealKey = (day: string, slot: Slot) =>
  logKey(day, slot, crypto.randomUUID().slice(0, 6));
