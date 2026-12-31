import { emitCoreEvent } from '@core/automations/engine';
import { effective, permits, summarized } from '@core/connections/model';
import { entityUri } from '@core/links/types';
import type { CommitResult, SpaceContext, TrifenaPluginManifest } from '@core/plugins/types';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { base, type Change, change, type Documents, put, rebase, revise } from './documents';
import type { Item } from './item';
import { LocalDocuments } from './local';

/** Where a record is saved and by whom. The same for a form, a tick and a line of text. */
export interface Desk {
  repo: Documents;
  root: string;
  plugin: string;
  uid: string;
  timezone?: string;
  /** Only the owner of a space publishes its daily totals. */
  owner: boolean;
  personal: boolean;
  manifest?: TrifenaPluginManifest;
}
export class Unsaved extends Error {}
type Rules = {
  soon?: (payload: unknown, today: string) => string | undefined;
  finished?: (before: unknown, after: unknown) => boolean;
  happened?: (before: unknown, after: unknown) => string[];
};
const rulesOf = (manifest?: TrifenaPluginManifest) => (manifest ?? {}) as Rules;
export const pathOf = ({ root, plugin }: Pick<Desk, 'root' | 'plugin'>) =>
  `${root}/modules/${plugin}/items`;

/** Works out the day a record wants to be seen next. The same object when nothing changes. */
export function timed<T>(
  item: Item<T>,
  manifest: TrifenaPluginManifest | undefined,
  today: string,
) {
  const { soon } = rulesOf(manifest);
  if (!soon) return item;
  const { soon: old, ...rest } = item.payload as T & { soon?: string };
  const next = item.deletedAt ? undefined : soon(item.payload, today);
  if (next === old) return item;
  return { ...item, payload: (next ? { ...rest, soon: next } : rest) as T };
}

/** A record that a screen could not read later is refused now, while the form is still open. */
function check(item: Item<unknown>, manifest?: TrifenaPluginManifest) {
  const result = manifest?.payloadSchema?.safeParse(item.payload);
  const [issue] = result?.error?.issues ?? [];
  if (issue)
    throw new Unsaved(`Please check ${issue.path.join(' ') || 'this entry'}: ${issue.message}`);
}
const dayActive = (x: Item<unknown>, day: string) =>
  !!(x.payload as { activity?: Record<string, number> })?.activity?.[day];

/** Daily counts for people who may see totals only. They never hold a title or an amount. */
function totals(desk: Desk, item: Item<unknown>, day: string): Change | undefined {
  const { repo, root, plugin, uid, owner, personal } = desk;
  if (!owner || plugin === 'habits' || !summarized.includes(plugin)) return;
  if (personal && !item.summarized) return;
  const count = (rows: Item<unknown>[]) => {
    const all = [item, ...rows.filter((x) => x.id !== item.id)].filter(
      (x) => !x.deletedAt && (!personal || x.summarized),
    );
    return change(`${root}/modules/${plugin}/summaries`, {
      ...base(`${uid}_${day}`),
      actor: uid,
      day,
      done: all.filter((x) => dayActive(x, day)).length,
      total: all.length,
    });
  };
  if (!(repo instanceof LocalDocuments)) return;
  const { rows, whole } = repo.rows<Item<unknown>>({ path: pathOf(desk), whole: true });
  if (rows && whole) return count(rows);
  // A dashboard holds only a few records. A count made from those would tell others something wrong.
  void repo.all<Item<unknown>>(pathOf(desk)).then(
    (all) => put(repo, [count(all)]),
    () => {},
  );
}

/**
 * Saves one record: works out when it is wanted, checks it, publishes totals and says what happened.
 * It is on screen before this returns. `extra` travels in the same commit.
 */
export function keepItem<T>(
  desk: Desk,
  item: Item<T>,
  before?: Item<T>,
  {
    quiet = false,
    careful = false,
    extra = [],
  }: { quiet?: boolean; careful?: boolean; extra?: Change[] } = {},
) {
  const { repo, manifest } = desk;
  const day = getTodayLocalDate(desk.timezone);
  const next = timed(item, manifest, day);
  if (!next.deletedAt) check(next, manifest);
  const counted = totals(desk, next, day);
  const saved = put(repo, [
    { ...change(pathOf(desk), next), ...(careful ? { careful } : {}) },
    ...extra,
    ...(counted ? [counted] : []),
  ]);
  if (!quiet && !next.deletedAt) announce(desk, day, next, before);
  return { saved, item: next };
}
function announce(desk: Desk, day: string, item: Item<unknown>, before?: Item<unknown>) {
  const { finished, happened } = rulesOf(desk.manifest);
  const say = (event: 'record.created' | 'record.completed', on?: string) =>
    emitCoreEvent({
      event,
      on,
      pluginId: desk.plugin,
      itemId: item.id,
      root: desk.root,
      day,
      data: (item.payload as Record<string, unknown>) ?? {},
    });
  if (!before && item.revision === 1) say('record.created');
  if (finished?.(before?.payload, item.payload)) say('record.completed');
  for (const name of happened?.(before?.payload, item.payload) ?? []) say('record.completed', name);
}
/** Puts back the fields one change touched, on top of whatever happened since. */
export function takeBack<T>(desk: Desk, before: Item<T>, after: Item<T>) {
  const { repo } = desk;
  const known =
    repo instanceof LocalDocuments ? repo.find<Item<T>>(`${pathOf(desk)}/${after.id}`) : undefined;
  const newest = known && known.revision > after.revision ? known : after;
  const { next } = rebase(after, { ...after, payload: before.payload }, newest);
  keepItem(desk, { ...next, deletedAt: before.deletedAt }, newest, { quiet: true });
}

export function deskOf(ctx: SpaceContext, plugin: string): Desk {
  if (!ctx.repo) throw Error('Missing data store');
  return {
    repo: ctx.repo,
    root: `${ctx.spaceType === 'circle' ? 'circles' : 'users'}/${ctx.spaceId}`,
    plugin,
    uid: ctx.viewerUid,
    timezone: ctx.timezone,
    owner: ctx.effectiveScope === 'full_edit',
    personal: ctx.spaceType === 'personal',
    manifest: ctx.manifest,
  };
}
/**
 * Stores what someone typed into the capture line. Give `before` when it changes a record that was
 * there already. The answer holds a way back.
 */
export function keep<T>(
  ctx: SpaceContext,
  plugin: string,
  item: Item<T>,
  { before, label, extra }: { before?: Item<T>; label?: string; extra?: Change[] } = {},
): CommitResult {
  const desk = deskOf(ctx, plugin);
  const allowed = effective('editor', ctx.effectiveScope, item.cap);
  if (
    ctx.readOnly ||
    (before && !permits(allowed, item.author === desk.uid ? 'contribute' : 'full_edit'))
  )
    return { ok: false, why: 'You can look here, but not add anything.' };
  try {
    const { item: stored } = keepItem(desk, item, before, { extra });
    const { title } = stored.payload as { title?: string };
    return {
      ok: true,
      uri: entityUri(desk.root, plugin, 'items', stored.id),
      label: label ?? title ?? 'Saved',
      undo: () => {
        if (before) return takeBack(desk, before, stored);
        keepItem(desk, binned(stored, desk.uid), stored, { quiet: true });
      },
    };
  } catch (error) {
    if (error instanceof Unsaved) return { ok: false, why: error.message };
    throw error;
  }
}
/** The record as it goes to Trash, for thirty days. */
export function binned<T>(item: Item<T>, uid: string): Item<T> {
  return revise(item, {
    deletedBy: uid,
    deletedAt: new Date().toISOString(),
    purgeAfter: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });
}
