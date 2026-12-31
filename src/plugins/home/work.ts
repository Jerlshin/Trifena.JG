import { effective, permits } from '@core/connections/model';
import { rebase } from '@core/data/documents';
import { LocalDocuments } from '@core/data/local';
import { type Log, logChange } from '@core/data/logs';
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
/**
 * A chore is done. The record and its line in the history go in one commit, and one call takes both
 * back. Pass `logs` when they are loaded.
 */
export function markDone(
  ctx: SpaceContext,
  item: Row,
  did: Did,
  { logs, active }: { logs?: readonly Log<Work>[]; active: readonly string[] },
): () => void {
  const desk = deskOf(ctx, 'home');
  const { repo } = desk;
  const find = () =>
    repo instanceof LocalDocuments ? repo.find<Row>(`${itemsOf(ctx)}/${item.id}`) : undefined;
  const known = find();
  const before = known && known.revision > item.revision ? known : item;
  const p = before.payload;
  const { day, cost } = did;
  const who = ctx.spaceType === 'circle' ? (did.who ?? ctx.viewerUid) : undefined;
  const patch: Partial<HomeEntry> = donePatch(p, { day, who, active });
  // A helper may not write a cost on the chore of someone else. It stands in the history then.
  if (cost?.minor && reach(ctx, before) === 'edit')
    patch.cost = { ...cost, day, ...(p.asset ? { tags: [tagOf(p.asset.label)] } : {}) };
  const patched = (row: Row, fields: Partial<HomeEntry>) =>
    rebase(row, { ...row, payload: { ...row.payload, ...fields } }, row).next;
  const key = freshKey(item.id, day);
  const place = placeOf(ctx);
  const mark = workOf(ctx, 'done', did, p.lastDone);
  const { item: after } = keepItem(desk, patched(before, patch), before, {
    extra: logOpen(ctx) ? [logChange<Work>(place, day, key, mark, { logs })] : [],
  });
  return () => {
    const newest = find();
    // Done again since. Only this one time goes, and the later one stays the last.
    if (newest && newest.revision > after.revision)
      keepItem(desk, patched(newest, removePatch(newest.payload, day, p.lastDone)), newest, {
        quiet: true,
      });
    else takeBack(desk, before, after);
    if (!logOpen(ctx)) return;
    const gone = logChange<Work>(place, day, key, null);
    if (repo instanceof LocalDocuments) repo.post([gone]);
    else void repo.write([gone]);
  };
}
