import {
  type Change,
  type Documents,
  type Filter,
  marked,
  marksOf,
  type Order,
  RevisionConflict,
  type Stretch,
  stamped,
} from '@core/data/documents';
import type { BaseDocument } from '@shared/schemas/base';

/** The rules let an item move forward one revision at a time. The sandbox holds callers to the same. */
const advancing = /\/modules\/[^/]+\/items\/[^/]+$/;
const field = (doc: BaseDocument, name: string) =>
  name
    .split('.')
    .reduce<unknown>(
      (d, key) => (d && typeof d === 'object' ? Reflect.get(d, key) : undefined),
      doc,
    );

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
  async page<T extends BaseDocument>(
    path: string,
    filter: Filter = {},
    after = '',
    size = 50,
    _age?: number,
    order?: Order,
  ) {
    this.refresh();
    const place = (d: BaseDocument) => (order ? `${field(d, order.by)} ${d.id}` : d.id);
    return structuredClone(
      [...this.records]
        .filter(
          ([key, data]) =>
            key === `${path}/${data.id}` &&
            data.id > after &&
            // Firestore leaves out documents without the field it sorts by.
            (!order || field(data, order.by) !== undefined) &&
            Object.entries(filter).every(([k, v]) => field(data, k) === v),
        )
        .map(([, doc]) => doc)
        .sort((a, b) => (place(a) < place(b) ? -1 : 1))
        .slice(0, size),
    ) as T[];
  }
  sweep<T extends BaseDocument>(path: string, after?: string) {
    return this.page<T>(path, {}, after);
  }
  async count(path: string, { after = '', until, since = '' }: Stretch) {
    this.refresh();
    const found = [...this.records].filter(
      ([key, { id, updatedAt }]) =>
        key === `${path}/${id}` && id > after && (!until || id <= until) && updatedAt >= since,
    );
    return Math.min(50, found.length);
  }
  changes<T extends BaseDocument>(
    path: string,
    since: number,
    receive: (docs: T[], settled: boolean) => void,
  ) {
    const seen = new Map<string, string>();
    let first = true;
    return this.listen(async () => {
      this.refresh();
      const news = [...this.records].flatMap(([key, data]) => {
        const stamp = `${data.syncedAt} ${data.revision}`;
        if (key !== `${path}/${data.id}` || !data.syncedAt || data.syncedAt < since) return [];
        if (seen.get(key) === stamp) return [];
        seen.set(key, stamp);
        return [data];
      });
      if (news.length || first) receive(structuredClone(news) as T[], true);
      first = false;
    });
  }
  async trash<T extends BaseDocument>(path: string, size = 50) {
    this.refresh();
    return structuredClone(
      [...this.records]
        .filter(([key, data]) => key === `${path}/${data.id}` && data.deletedAt)
        .map(([, data]) => data)
        .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)))
        .slice(0, size),
    ) as T[];
  }
  watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[], settled: boolean) => void,
    size = 50,
    after = '',
    order?: Order,
  ) {
    return this.listen(async (live) => {
      const items = await this.page<T>(path, filter, after, size, undefined, order);
      if (live()) receive(items, true);
    });
  }
  /** Runs now, after every change made here and after every change made in another tab. */
  private listen(run: (live: () => boolean) => Promise<void>) {
    let live = true;
    // Answers never come within the same call, just as they never do from a server.
    const send = () => void Promise.resolve().then(() => (live ? run(() => live) : undefined));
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
    for (const { path, data, mergeKey, add } of changes) {
      const known = this.records.get(path);
      // Sent twice, an entry would count twice. The live rules refuse the second one as well.
      if (known && mergeKey && /\/ledgerMonths\//.test(path) && marksOf(known)[mergeKey])
        throw Error(`Refused: ${path} already has this entry`);
      if (
        known &&
        !mergeKey &&
        !add &&
        advancing.test(path) &&
        data.revision !== known.revision + 1
      )
        throw Error(`Refused: ${path} must advance from revision ${known.revision}`);
    }
    for (const change of changes) {
      const { path, data, mergeKey, add } = change;
      const old = this.records.get(path);
      const { syncedAt: _, ...value } = data;
      this.records.set(
        path,
        structuredClone({
          ...value,
          ...(mergeKey || add
            ? { revision: (old?.revision ?? 0) + 1, marks: marked(old, change) }
            : {}),
          ...(stamped.test(path) ? { syncedAt: Date.now() } : {}),
        }),
      );
    }
    if (this.persist) localStorage.setItem(this.key, JSON.stringify([...this.records]));
    for (const send of this.listeners) send();
  }
  async remove(paths: string[]) {
    if (!paths.length) return;
    const run = () => {
      this.refresh();
      for (const path of paths) this.records.delete(path);
      if (this.persist) localStorage.setItem(this.key, JSON.stringify([...this.records]));
      for (const send of this.listeners) send();
    };
    if (this.persist && navigator.locks) return navigator.locks.request(this.key, run);
    run();
  }
  clear() {
    this.records.clear();
    if (this.persist) localStorage.removeItem(this.key);
  }
}
