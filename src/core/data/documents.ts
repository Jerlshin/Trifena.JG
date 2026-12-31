import type { BaseDocument } from '@shared/schemas/base';

export type Filter = Record<string, string | boolean | null>;
/** What a short list may be sorted by instead of its identifier. A closed list: each needs an index. */
export interface Order {
  by: 'payload.soon';
}
export interface Change {
  path: string;
  data: BaseDocument;
  baseRevision?: number;
  /**
   * Replace only `data.marks[mergeKey]`, so devices can add marks to one document concurrently. A
   * mark that is null or missing in `data` is removed.
   */
  mergeKey?: string;
  /**
   * With `mergeKey`: send only the fields named in that mark and leave its others. Null removes one.
   * Maps inside the mark are merged the same way. Lists are replaced.
   */
  patch?: boolean;
  /**
   * From a form. When someone else changed the same words meanwhile, theirs are kept and this person
   * is asked. Without it the later change wins, which is right for a tick.
   */
  careful?: boolean;
  /** Atomically add these integers to `marks`. Commutative, so it is safe to queue offline. */
  add?: Record<string, number>;
}
/** Handed over when a store stops waiting for the server. Settles once the server has decided. */
export type Later = (decision: Promise<void>) => void;
/** Told about writes the server refused after the interface had already moved on. */
export const lateWrites = { failed: (_error: unknown) => {} };
/** Identifiers after one and up to another, or everything written since a moment. */
export interface Stretch {
  after?: string;
  until?: string;
  since?: string;
}
export interface Documents {
  /** `maxAge` is how old an answer already on this device may be, in milliseconds. Zero asks again. */
  read<T extends BaseDocument>(path: string, maxAge?: number): Promise<T | null>;
  page<T extends BaseDocument>(
    path: string,
    filter?: Filter,
    after?: string,
    size?: number,
    maxAge?: number,
    order?: Order,
  ): Promise<T[]>;
  /** `settled` is false while the rows are only what this device remembers from before. */
  watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[], settled: boolean) => void,
    size?: number,
    after?: string,
    order?: Order,
  ): () => void;
  /** Up to fifty documents by identifier. From the server only: rejects when it cannot be reached. */
  sweep?<T extends BaseDocument>(path: string, after?: string): Promise<T[]>;
  /**
   * Everything the server stamped at or after a moment, then whatever changes from now on. Each call
   * to `receive` holds only what is new. `closed` means access ended.
   */
  changes?<T extends BaseDocument>(
    path: string,
    since: number,
    receive: (docs: T[], settled: boolean) => void,
    closed: () => void,
  ): () => void;
  /**
   * How many documents lie in a stretch, up to fifty. The rules cannot tell a count from a list, so a
   * longer list is counted in stretches. Each costs one read.
   */
  count?(path: string, stretch: Stretch): Promise<number>;
  /** Most recently deleted records first. */
  trash<T extends BaseDocument>(path: string, size?: number): Promise<T[]>;
  /** Resolves once the server accepts, or once the change is queued on this device when offline. */
  /**
   * Resolves when the server has the changes, or when it cannot be reached and the store has queued
   * them. Then `later` learns what the server decides in the end.
   */
  write(changes: Change[], later?: Later): Promise<void>;
  /**
   * Shows the change at once and sends it in the background. A refusal takes it back and says so.
   * Only the copy on this device can do that, so use `put` where a plain store may be handed in.
   */
  post?(changes: Change[]): void;
  /**
   * Resolves true once a change just handed over would survive closing the page, which is long before
   * the server answers. A store without this has only the end of `write` to go by.
   */
  saved?(path: string): Promise<boolean>;
  /** Permanently purges soft-deleted documents (rules reject unless `deletedAt != null`). */
  remove?(paths: string[]): Promise<void>;
}
export class RevisionConflict extends Error {}
/** Documents the server stamps with its own time, so another device can ask what is new. */
export const stamped = /\/(modules\/[^/]+\/(items|logs)|ledgerMonths)\/[^/]+$/;
type Fields = Record<string, unknown>;
const nested = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
export const marksOf = (doc?: BaseDocument | null) =>
  ((doc && Reflect.get(doc, 'marks')) ?? {}) as Fields;
const fieldsOf = (value: unknown) => (nested(value) ? value : {});
/** Changes the names given at every depth and leaves the others, as a merge in Firestore does. */
function merged(old: unknown, next: Fields): Fields {
  const result = { ...fieldsOf(old) };
  for (const [name, value] of Object.entries(next))
    if (value === null) delete result[name];
    // An empty map says that nothing is left under this name.
    else
      result[name] =
        nested(value) && Object.keys(value).length ? merged(result[name], value) : value;
  return result;
}
/** The marks a document holds after a change. Every store follows these rules. */
export function marked(old: BaseDocument | undefined, change: Change): Fields {
  const { data, mergeKey, patch, add } = change;
  const marks = { ...marksOf(old) };
  if (mergeKey) {
    const next = marksOf(data)[mergeKey];
    if (next === null || next === undefined) delete marks[mergeKey];
    else marks[mergeKey] = patch && nested(next) ? merged(marks[mergeKey], next) : next;
  }
  for (const [key, value] of Object.entries(add ?? {}))
    marks[key] = Number(marks[key] ?? 0) + value;
  return marks;
}
/** Saves without making anyone wait for the server, wherever the store allows it. */
export async function put(repo: Documents, changes: Change[]) {
  if (repo.post) repo.post(changes);
  else await repo.write(changes);
}
export async function collect<T extends BaseDocument>(
  repo: Documents,
  path: string,
  filter: Filter = {},
  maxAge?: number,
) {
  const result: T[] = [];
  for (;;) {
    const page = await repo.page<T>(path, filter, result.at(-1)?.id, 50, maxAge);
    result.push(...page);
    if (page.length < 50) return result;
  }
}
export function base(id: string = crypto.randomUUID()): BaseDocument {
  const now = new Date().toISOString();
  return {
    id,
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    deletedAt: null,
    deletedBy: null,
    purgeAfter: null,
  };
}
export function revise<T extends BaseDocument>(doc: T, patch: Partial<T>): T {
  return { ...doc, ...patch, updatedAt: new Date().toISOString(), revision: doc.revision + 1 };
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Worked out from other fields, so two versions of them are not two opinions. */
const derived = ['activity', 'links', 'updatedAt', 'revision', 'soon', 'syncedAt'];

type Entry = Fields & { id: string };
/** A list whose every entry has an identifier of its own, such as subtasks or a packing list. */
const entries = (v: unknown): v is Entry[] =>
  Array.isArray(v) &&
  v.every((e) => nested(e) && typeof e.id === 'string') &&
  new Set(v.map((e) => (e as Entry).id)).size === v.length;
/** An identifier for one entry of a list inside a record. */
export const entryId = () => crypto.randomUUID().slice(0, 8);

/**
 * Two versions of a list, entry by entry. Someone ticking one line and someone adding another both
 * win. An entry removed on one side stays removed, unless the other side changed it meanwhile.
 */
function mergeEntries(
  before: Entry[],
  after: Entry[],
  latest: Entry[],
  clashes: string[],
  yields: boolean,
) {
  const find = (list: Entry[], id: string) => list.find((e) => e.id === id);
  const kept = latest.flatMap((theirs) => {
    const was = find(before, theirs.id);
    const mine = find(after, theirs.id);
    if (!mine) return was && same(was, theirs) ? [] : [theirs];
    return [was ? (merge(was, mine, theirs, clashes, yields) as Entry) : theirs];
  });
  const news = after.filter((mine) => {
    if (find(latest, mine.id)) return false;
    const was = find(before, mine.id);
    return !was || !same(was, mine);
  });
  // This person's order wins only when they changed it. What the other side added goes last.
  const order = (list: Entry[]) => list.map((e) => e.id);
  const shared = (list: Entry[], other: Entry[]) =>
    order(list).filter((id) => order(other).includes(id));
  const next = [...kept];
  if (!same(shared(before, after), shared(after, before))) {
    const place = order(after);
    const at = (e: Entry) => (place.includes(e.id) ? place.indexOf(e.id) : place.length);
    next.sort((a, b) => at(a) - at(b));
  }
  for (const entry of news) {
    const ahead = order(after).slice(0, order(after).indexOf(entry.id)).reverse();
    const near = ahead.map((id) => next.findIndex((e) => e.id === id)).find((i) => i >= 0);
    next.splice(near === undefined ? (ahead.length ? next.length : 0) : near + 1, 0, entry);
  }
  return next;
}

function merge(
  before: Fields,
  after: Fields,
  latest: Fields,
  clashes: string[],
  yields: boolean,
): Fields {
  const next = { ...latest };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const [was, mine, theirs] = [before[key], after[key], latest[key]];
    if (same(mine, was)) continue;
    if (nested(was) && nested(mine) && nested(theirs))
      next[key] = merge(was, mine, theirs, derived.includes(key) ? [] : clashes, yields);
    // A record from before it had such a list. Two people who both begin one keep both entries.
    else if (entries(was ?? []) && entries(mine) && entries(theirs))
      next[key] = mergeEntries((was ?? []) as Entry[], mine, theirs, clashes, yields);
    else {
      const both = !same(theirs, was) && !same(theirs, mine) && !derived.includes(key);
      if (both) clashes.push(key);
      if (both && yields) continue;
      if (mine === undefined) delete next[key];
      else next[key] = mine;
    }
  }
  return next;
}
/**
 * Carries an edit over to the newest copy. The rules take an item only when it is one revision ahead,
 * and a form may have been open while someone else saved, so only the fields this person changed move.
 * `clashes` names what both changed. There the newer copy would be lost, so a form should stop. With
 * `yields` the newer copy keeps those fields, and everything else moves.
 */
export function rebase<T extends BaseDocument>(opened: T, draft: T, newest: T, yields = false) {
  const clashes: string[] = [];
  const merged = merge({ ...opened }, { ...draft }, { ...newest }, clashes, yields);
  return { next: revise({ ...(merged as unknown as T), revision: newest.revision }, {}), clashes };
}
/** Firestore refuses undefined fields. Leaving them out here keeps every store in agreement. */
export function tidy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(tidy) as T;
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, tidy(v)]),
  ) as T;
}
export function change<T extends BaseDocument>(
  collection: string,
  data: T,
  baseRevision?: number,
): Change {
  if (!/^[\w-]+$/.test(data.id)) throw new Error('Invalid record identifier');
  return { path: `${collection}/${data.id}`, data: tidy(data), baseRevision };
}
