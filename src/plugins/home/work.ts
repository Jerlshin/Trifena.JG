import { effective, permits } from '@core/connections/model';
import { type Change, put, rebase } from '@core/data/documents';
import { LocalDocuments } from '@core/data/local';
import { logChange } from '@core/data/logs';
import { deskOf, keepItem, takeBack } from '@core/data/save';
import { rootOf } from '@core/plugins/live';
import type { SpaceContext } from '@core/plugins/types';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import {
  type Amount,
  donePatch,
  type HomeEntry,
  type Row,
  removePatch,
  tagOf,
  type Work,
  workKey,
} from './engine';
import { lastTime, skipTo } from './rhythm';

/** One time something was done, as a form or a line of text tells it. */
export interface Did {
  day: Day;
  who?: string;
  mins?: number;
  cost?: Amount;
  line?: string;
}
export const itemsOf = (ctx: SpaceContext) => `${rootOf(ctx)}/modules/home/items`;
/** Only the owner of a space, or the people of a circle, may read and write its history. */
export const logOpen = (ctx: SpaceContext) =>
  ctx.spaceType === 'circle' || ctx.spaceId === ctx.viewerUid;
export const freshKey = (id: string, day: string) =>
  workKey(id, day, crypto.randomUUID().slice(0, 6));
const placeOf = (ctx: SpaceContext) => ({
  root: rootOf(ctx),
  plugin: 'home',
  uid: ctx.viewerUid,
});
/** What someone may do with a record: change it, tick it for others (R-3), or only look. */
export function reach(ctx: SpaceContext, item: Row): 'edit' | 'help' | 'look' {
  if (ctx.readOnly) return 'look';
  // What someone allows others to do with a record says nothing about themselves.
  if (ctx.spaceType === 'personal' && ctx.spaceId === ctx.viewerUid) return 'edit';
  const level = effective('editor', ctx.effectiveScope, item.cap);
  if (permits(level, item.author === ctx.viewerUid ? 'contribute' : 'full_edit')) return 'edit';
  const helps = ctx.spaceType === 'circle' && item.payload.kind === 'chore';
  return helps && permits(level, 'contribute') ? 'help' : 'look';
}
/** The marks of a log without empty fields. */
export function workOf(ctx: SpaceContext, kind: Work['kind'], did: Did, was?: string): Work {
  const { who, mins, cost, line } = did;
  return {
    kind,
    ...(who && who !== ctx.viewerUid ? { who } : {}),
    ...(mins ? { mins } : {}),
    ...(cost?.minor ? { minor: cost.minor, currency: cost.currency } : {}),
    ...(line?.trim() ? { line: line.trim() } : {}),
    ...(was ? { was } : {}),
  };
}
type Write = (day: string, key: string, mark: Work | null) => Change;
/**
 * Changes a chore and its history in one commit. One call takes both back, also when the chore was
 * done again meanwhile: then only this one time goes, and `back` says what that means.
 */
function commitWork(
  ctx: SpaceContext,
  item: Row,
  {
    day,
    change = (on, key, mark) => logChange<Work>(placeOf(ctx), on, key, mark),
    plan,
    back,
  }: {
    day: Day;
    /** From a page that has the history open. Without it a new mark is still safe to write. */
    change?: Write;
    plan: (now: Row) => { patch: Partial<HomeEntry>; mark: Work };
    back: (now: HomeEntry, before: HomeEntry) => Partial<HomeEntry>;
  },
): () => void {
  const desk = deskOf(ctx, 'home');
  const { repo } = desk;
  const find = () =>
    repo instanceof LocalDocuments ? repo.find<Row>(`${itemsOf(ctx)}/${item.id}`) : undefined;
  const patched = (row: Row, fields: Partial<HomeEntry>) =>
    rebase(row, { ...row, payload: { ...row.payload, ...fields } }, row).next;
  const known = find();
  const before = known && known.revision > item.revision ? known : item;
  const { patch, mark } = plan(before);
  const key = freshKey(item.id, day);
  const { item: after } = keepItem(desk, patched(before, patch), before, {
    extra: logOpen(ctx) ? [change(day, key, mark)] : [],
  });
  return () => {
    const newest = find();
    if (newest && newest.revision > after.revision)
      keepItem(desk, patched(newest, back(newest.payload, before.payload)), newest, {
        quiet: true,
      });
    else takeBack(desk, before, after);
    if (logOpen(ctx)) void put(repo, [change(day, key, null)]);
  };
}
/** A chore is done. */
export function markDone(
  ctx: SpaceContext,
  item: Row,
  did: Did,
  { active, change }: { active: readonly string[]; change?: Write },
) {
  const { day, cost } = did;
  const who = ctx.spaceType === 'circle' ? (did.who ?? ctx.viewerUid) : undefined;
  return commitWork(ctx, item, {
    day,
    change,
    plan: (now) => {
      const p = now.payload;
      const patch: Partial<HomeEntry> = donePatch(p, { day, who, active });
      // A helper may not write a cost on the chore of someone else. It stands in the history then.
      if (cost?.minor && reach(ctx, now) === 'edit') patch.cost = costFor(p, cost, day);
      return { patch, mark: workOf(ctx, 'done', did, lastTime(p)) };
    },
    back: (now, before) => removePatch(now, day, lastTime(before)),
  });
}
export const costFor = (p: HomeEntry, cost: Amount, day: string): HomeEntry['cost'] => ({
  ...cost,
  day,
  ...(p.asset ? { tags: [tagOf(p.asset.label)] } : {}),
});
/** Leaves a chore out this once. It comes back at the next date of its rhythm. */
export function markSkipped(
  ctx: SpaceContext,
  item: Row,
  today: Day,
  { change }: { change?: Write } = {},
) {
  return commitWork(ctx, item, {
    day: today,
    change,
    plan: ({ payload }) => ({
      patch: { snoozeUntil: skipTo(payload, today) },
      mark: workOf(ctx, 'skip', { day: today }),
    }),
    back: (_, before) => ({ snoozeUntil: before.snoozeUntil }),
  });
}
