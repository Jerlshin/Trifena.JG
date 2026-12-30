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
  read<T extends BaseDocument>(path: string): Promise<T | null>;
  page<T extends BaseDocument>(
    path: string,
    filter?: Filter,
    after?: string,
    size?: number,
  ): Promise<T[]>;
  watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[]) => void,
    size?: number,
    after?: string,
  ): () => void;
  /** Most recently deleted records first. */
  trash<T extends BaseDocument>(path: string, size?: number): Promise<T[]>;
  /** Resolves once the server accepts, or once the change is queued on this device when offline. */
  write(changes: Change[]): Promise<void>;
  /** Permanently purges soft-deleted documents (rules reject unless `deletedAt != null`). */
  remove?(paths: string[]): Promise<void>;
}
export class RevisionConflict extends Error {}
export async function collect<T extends BaseDocument>(
  repo: Documents,
  path: string,
  filter: Filter = {},
) {
  const result: T[] = [];
  for (;;) {
    const page = await repo.page<T>(path, filter, result.at(-1)?.id);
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
/** Firestore refuses undefined fields. Leaving them out here keeps every store in agreement. */
function tidy<T>(value: T): T {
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
