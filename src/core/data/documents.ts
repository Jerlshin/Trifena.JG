import type { BaseDocument } from '@shared/schemas/base';

export type Filter = Record<string, string | boolean | null>;
export interface Change {
  path: string;
  data: BaseDocument;
  baseRevision?: number;
  /** Merge only `data.marks[mergeKey]`, so devices can add marks to one document concurrently. */
  mergeKey?: string;
  /** Atomically add these integers to `marks`. Commutative, so it is safe to queue offline. */
  add?: Record<string, number>;
}
/** Told about writes the server refused after the interface had already moved on. */
export const lateWrites = { failed: (_error: unknown) => {} };
export interface Documents {
  /** `maxAge` is how old an answer already on this device may be, in milliseconds. Zero asks again. */
  read<T extends BaseDocument>(path: string, maxAge?: number): Promise<T | null>;
  page<T extends BaseDocument>(
    path: string,
    filter?: Filter,
    after?: string,
    size?: number,
    maxAge?: number,
  ): Promise<T[]>;
  /** `settled` is false while the rows are only what this device remembers from before. */
  watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[], settled: boolean) => void,
    size?: number,
    after?: string,
  ): () => void;
  /** Most recently deleted records first. */
  trash<T extends BaseDocument>(path: string, size?: number): Promise<T[]>;
  /** Resolves once the server accepts, or once the change is queued on this device when offline. */
  write(changes: Change[]): Promise<void>;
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
type Fields = Record<string, unknown>;
const nested = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Worked out from other fields, so two versions of them are not two opinions. */
const derived = ['activity', 'links', 'updatedAt', 'revision'];

function merge(before: Fields, after: Fields, latest: Fields, clashes: string[]): Fields {
  const next = { ...latest };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const [was, mine, theirs] = [before[key], after[key], latest[key]];
    if (same(mine, was)) continue;
    if (nested(was) && nested(mine) && nested(theirs))
      next[key] = merge(was, mine, theirs, derived.includes(key) ? [] : clashes);
    else {
      if (!same(theirs, was) && !same(theirs, mine) && !derived.includes(key)) clashes.push(key);
      if (mine === undefined) delete next[key];
      else next[key] = mine;
    }
  }
  return next;
}
/**
 * Carries an edit over to the newest copy. The rules take an item only when it is one revision ahead,
 * and a form may have been open while someone else saved, so only the fields this person changed move.
 * `clashes` names what both changed. There the newer copy would be lost, so a form should stop.
 */
export function rebase<T extends BaseDocument>(opened: T, draft: T, newest: T) {
  const clashes: string[] = [];
  const merged = merge({ ...opened }, { ...draft }, { ...newest }, clashes) as unknown as T;
  return { next: revise({ ...merged, revision: newest.revision }, {} as Partial<T>), clashes };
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
