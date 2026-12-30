import type { BaseDocument } from '@shared/schemas/base';

export type Filter = Record<string, string | boolean | null>;
export type Change = { path: string; data: BaseDocument; baseRevision?: number; mergeKey?: string };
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
  write(changes: Change[]): Promise<void>;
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
export function change<T extends BaseDocument>(
  collection: string,
  data: T,
  baseRevision?: number,
): Change {
  if (!/^[\w-]+$/.test(data.id)) throw new Error('Invalid record identifier');
  return { path: `${collection}/${data.id}`, data, baseRevision };
}
