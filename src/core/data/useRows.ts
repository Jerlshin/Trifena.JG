import type { BaseDocument } from '@shared/schemas/base';
import { useCallback, useEffect, useReducer, useRef, useSyncExternalStore } from 'react';
import type { Documents, Filter, Order } from './documents';
import { LocalDocuments, type Query } from './local';

export interface Rows<T> {
  /** Undefined until something is known. */
  rows?: T[];
  /** False while the rows are only what this device remembers. */
  settled: boolean;
}
const nothing: Rows<never> = { settled: false };
function localOf(repo: Documents) {
  if (repo instanceof LocalDocuments) return repo;
  throw Error('Screens read from the copy on this device.');
}
/**
 * Live rows, already there on the first render when this device knows them. An empty path asks for
 * nothing.
 */
export function useRows<T extends BaseDocument>(
  repo: Documents,
  path: string,
  filter: Filter = {},
  size = 50,
  after?: string,
  order?: Order,
): Rows<T> {
  const local = localOf(repo);
  const serialized = JSON.stringify(filter);
  const by = order?.by;
  const query = useCallback(
    (): Query => ({
      path,
      filter: JSON.parse(serialized) as Filter,
      size,
      after,
      order: by && { by },
    }),
    [path, serialized, size, after, by],
  );
  const follow = useCallback(
    (changed: () => void) => (path ? local.follow(query(), changed) : () => {}),
    [local, path, query],
  );
  useSyncExternalStore(follow, () => (path ? local.rows(query()).version : 0));
  if (!path) return nothing;
  const { rows, settled } = local.rows<T>(query());
  return { rows, settled };
}
/** Listens to several lists at once. What they hold is read with `repo.rows`, without waiting. */
export function useListening(repo: LocalDocuments, queries: Query[]) {
  const [, look] = useReducer((n: number) => n + 1, 0);
  const versions = (list: Query[]) => list.map((q) => repo.rows(q).version).join();
  const wanted = JSON.stringify(queries);
  const drawn = useRef('');
  drawn.current = versions(queries);
  useEffect(() => {
    const list = JSON.parse(wanted) as Query[];
    const stops = list.map((q) => repo.follow(q, look));
    // Something may have arrived between drawing and listening.
    if (versions(list) !== drawn.current) look();
    return () => {
      for (const stop of stops) stop();
    };
  }, [repo, wanted]);
}
/**
 * Moves with every change made here beside the lists, such as an expense or a noted call. For pages
 * that ask other modules for a sum, together with `index`, which moves with the records.
 */
export function useNoted(repo: LocalDocuments) {
  const follow = useCallback((tell: () => void) => repo.onNote(tell), [repo]);
  return useSyncExternalStore(follow, () => repo.noted);
}
