import { type Change, type Documents, type Filter, RevisionConflict } from '@core/data/documents';
import type { BaseDocument } from '@shared/schemas/base';

export class MemoryDocuments implements Documents {
  private records = new Map<string, BaseDocument>();
  private listeners = new Set<() => void>();
  private key = 'trifena.sandbox.documents';
  constructor(private persist = false) {}
  private refresh() {
    if (this.persist) this.records = new Map(JSON.parse(localStorage.getItem(this.key) ?? '[]'));
  }
  async read<T extends BaseDocument>(path: string) {
    this.refresh();
    return structuredClone(this.records.get(path) ?? null) as T | null;
  }
  async page<T extends BaseDocument>(path: string, filter: Filter = {}, after = '', size = 50) {
    this.refresh();
    return structuredClone(
      [...this.records]
        .filter(
          ([key, data]) =>
            key === `${path}/${data.id}` &&
            data.id > after &&
            Object.entries(filter).every(
              ([k, v]) =>
                k
                  .split('.')
                  .reduce<unknown>(
                    (d, key) => (d && typeof d === 'object' ? Reflect.get(d, key) : undefined),
                    data,
                  ) === v,
            ),
        )
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .slice(0, size)
        .map(([, doc]) => doc),
    ) as T[];
  }
  watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[]) => void,
    size = 50,
    after = '',
  ) {
    let live = true;
    const send = () =>
      void this.page<T>(path, filter, after, size).then((items) => {
        if (live) receive(items);
      });
    this.listeners.add(send);
    if (this.persist) window.addEventListener('storage', send);
    send();
    return () => {
      live = false;
      this.listeners.delete(send);
      if (this.persist) window.removeEventListener('storage', send);
    };
  }
  async write(changes: Change[]): Promise<void> {
    // localStorage has no compare-and-swap. Serialize the whole revision check and commit across sandbox tabs.
    if (this.persist && navigator.locks)
      return navigator.locks.request(this.key, () => this.commit(changes));
    this.commit(changes);
  }
  private commit(changes: Change[]) {
    this.refresh();
    for (const { path, baseRevision } of changes) {
      if (baseRevision !== undefined && (this.records.get(path)?.revision ?? 0) !== baseRevision)
        throw new RevisionConflict();
    }
    for (const { path, data, mergeKey } of changes) {
      const old = this.records.get(path);
      const value =
        mergeKey && old
          ? {
              ...data,
              revision: old.revision + 1,
              marks: {
                ...Reflect.get(old, 'marks'),
                [mergeKey]: Reflect.get(data, 'marks')[mergeKey],
              },
            }
          : data;
      this.records.set(path, structuredClone(value));
    }
    if (this.persist) localStorage.setItem(this.key, JSON.stringify([...this.records]));
    for (const send of this.listeners) send();
  }
  clear() {
    this.records.clear();
    if (this.persist) localStorage.removeItem(this.key);
  }
}
