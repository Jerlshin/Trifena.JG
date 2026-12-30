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
            Object.entries(filter).every(([k, v]) => Reflect.get(data, k) === v),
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
  ) {
    let live = true;
    const send = () =>
      void this.page<T>(path, filter, '', size).then((items) => {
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
  async write(changes: Change[]) {
    this.refresh();
    for (const { path, baseRevision } of changes) {
      if (baseRevision !== undefined && (this.records.get(path)?.revision ?? 0) !== baseRevision)
        throw new RevisionConflict();
    }
    for (const { path, data } of changes) this.records.set(path, structuredClone(data));
    if (this.persist) localStorage.setItem(this.key, JSON.stringify([...this.records]));
    for (const send of this.listeners) send();
  }
  clear() {
    this.records.clear();
    if (this.persist) localStorage.removeItem(this.key);
  }
}
