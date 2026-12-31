import {
  type Change,
  type Documents,
  type Filter,
  type Later,
  lateWrites,
  marksOf,
  type Order,
  RevisionConflict,
  type Stretch,
  stamped,
} from '@core/data/documents';
import type { BaseDocument } from '@shared/schemas/base';
import {
  collection,
  type DocumentData,
  deleteField,
  doc,
  documentId,
  endAt,
  FieldPath,
  type Firestore,
  getCountFromServer,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  orderBy,
  type QueryDocumentSnapshot,
  query,
  runTransaction,
  type SetOptions,
  serverTimestamp,
  startAfter,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';

/** Offline commits never settle, and a stalled network can take minutes. The queue is durable. */
export function settle(commit: Promise<void>, patience = 8000, later?: Later) {
  return new Promise<void>((resolve, reject) => {
    let waiting = true;
    let decided = false;
    const release = () => {
      if (!waiting) return;
      if (!decided) later?.(commit);
      waiting = false;
      clearTimeout(timer);
      globalThis.removeEventListener?.('offline', release);
      resolve();
    };
    const timer = setTimeout(release, navigator.onLine === false ? 0 : patience);
    globalThis.addEventListener?.('offline', release);
    const done = () => {
      decided = true;
      release();
    };
    commit.then(done, (error) => {
      if (!waiting) {
        if (!later) lateWrites.failed(error);
        return;
      }
      waiting = false;
      clearTimeout(timer);
      globalThis.removeEventListener?.('offline', release);
      reject(error);
    });
  });
}
/** The fields of a patch. Null takes a field away, also inside a map, and is never kept as a value. */
const named = (fields: object): DocumentData =>
  Object.fromEntries(
    Object.entries(fields).map(([name, value]) => [
      name,
      value === null
        ? deleteField()
        : typeof value === 'object' && !Array.isArray(value)
          ? named(value)
          : value,
    ]),
  );
/** Merged changes touch only their own marks, so two devices never undo each other. */
function shape(change: Change): { data: DocumentData; options: SetOptions } {
  const { path, mergeKey, patch, add } = change;
  // The server's own time, so another device can ask what is new. A copy read earlier never goes back.
  const { syncedAt: _, ...rest } = change.data;
  const data = stamped.test(path) ? { ...rest, syncedAt: serverTimestamp() } : rest;
  if (add) {
    const marks = Object.fromEntries(
      Object.entries(add).map(([key, value]) => [key, increment(value)]),
    );
    return { data: { ...data, marks, revision: increment(1) }, options: { merge: true } };
  }
  if (!mergeKey) return { data, options: {} };
  const mark = marksOf(change.data)[mergeKey] ?? null;
  if (patch && mark && typeof mark === 'object') {
    const marks = { [mergeKey]: named(mark) };
    return { data: { ...data, marks, revision: increment(1) }, options: { merge: true } };
  }
  // Merging would keep fields that this version of the mark no longer has.
  const next = {
    ...data,
    marks: { [mergeKey]: mark ?? deleteField() },
    revision: increment(1),
  };
  const mergeFields = Object.keys(next).filter((name) => name !== 'marks');
  return {
    data: next,
    options: { mergeFields: [...mergeFields, new FieldPath('marks', mergeKey)] },
  };
}
/** Milliseconds instead of Firestore's own type. A stamp still being made is left out. */
function plain<T>(data: DocumentData): T {
  if (!('syncedAt' in data)) return data as T;
  const { syncedAt, ...rest } = data;
  return (syncedAt instanceof Timestamp ? { ...rest, syncedAt: syncedAt.toMillis() } : rest) as T;
}
/** An index that is still being built, minutes after a release. */
const unindexed = (error: unknown) =>
  !!error && typeof error === 'object' && Reflect.get(error, 'code') === 'failed-precondition';
const pause = (ms: number) => new Promise<never>((_, reject) => setTimeout(reject, ms, late));
const late = Symbol('late');
/** A connection that opens and then says nothing would hold a page for a minute. */
async function prompt<T>(server: Promise<T>, cache: () => Promise<T>, patience = 6000) {
  try {
    return await Promise.race([server, pause(patience)]);
  } catch (error) {
    if (error !== late) throw error;
    // Nothing kept on this device either: the slow answer is still better than none.
    return cache().catch(() => server);
  }
}
export class FirestoreDocuments implements Documents {
  readonly operations = { reads: 0, writes: 0 };
  constructor(
    private database: () => Firestore,
    private keepsQueue: () => boolean = () => true,
  ) {}
  /**
   * Firestore does one thing at a time. An answer from its cache therefore comes after every change
   * queued before it is on disk. Without local storage nothing is, and only the server counts.
   */
  async saved(path: string) {
    if (!this.keepsQueue()) return false;
    await getDocFromCache(doc(this.database(), path)).catch(() => {});
    return true;
  }
  async read<T extends BaseDocument>(path: string) {
    this.operations.reads++;
    const ref = doc(this.database(), path);
    const snap = await prompt(getDoc(ref), () => getDocFromCache(ref));
    const data = snap.data();
    return data ? plain<T>(data) : null;
  }
  private build(path: string, filter: Filter, size: number, after?: string, order?: Order) {
    return query(
      collection(this.database(), path),
      ...Object.entries(filter).map(([k, v]) => where(k, '==', v)),
      orderBy(order ? order.by : documentId()),
      ...(after ? [startAfter(after)] : []),
      limit(size),
    );
  }
  async page<T extends BaseDocument>(
    path: string,
    filter: Filter = {},
    after?: string,
    size = 50,
    _age?: number,
    order?: Order,
  ): Promise<T[]> {
    const query = this.build(path, filter, size, after, order);
    try {
      const snap = await prompt(getDocs(query), async () => {
        const kept = await getDocsFromCache(query);
        // An empty cache only means that this list was never opened here.
        if (kept.empty) throw late;
        return kept;
      });
      this.operations.reads += Math.max(1, snap.size);
      return snap.docs.map((d) => plain<T>(d.data()));
    } catch (error) {
      if (order && unindexed(error)) return this.page(path, filter, after, size);
      throw error;
    }
  }
  async sweep<T extends BaseDocument>(path: string, after?: string) {
    const snap = await getDocsFromServer(this.build(path, {}, 50, after));
    this.operations.reads += Math.max(1, snap.size);
    return snap.docs.map((d) => plain<T>(d.data()));
  }
  changes<T extends BaseDocument>(
    path: string,
    since: number,
    receive: (docs: T[], settled: boolean) => void,
    closed: () => void,
  ) {
    const size = 50;
    let live = true;
    let stop = () => {};
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    /** The last document already handed over. An import can give hundreds the same stamp. */
    let last: QueryDocumentSnapshot | undefined;
    const listen = () => {
      stop = onSnapshot(
        query(
          collection(this.database(), path),
          where('syncedAt', '>=', Timestamp.fromMillis(since)),
          orderBy('syncedAt'),
          orderBy(documentId()),
          ...(last ? [startAfter(last)] : []),
          limit(size),
        ),
        { includeMetadataChanges: true },
        (snap) => {
          const { fromCache } = snap.metadata;
          const news = snap.docChanges().filter((c) => c.type !== 'removed');
          if (!fromCache) {
            this.operations.reads += Math.max(1, news.length);
            failures = 0;
          }
          const full = snap.size === size && !fromCache && !snap.metadata.hasPendingWrites;
          receive(
            news.map((c) => plain<T>(c.doc.data())),
            !full && (!fromCache || !navigator.onLine),
          );
          if (!full || !live) return;
          // A full page would hide whatever comes after it, so the listener moves on.
          last = snap.docs.at(-1);
          stop();
          listen();
        },
        (error) => {
          if (!live) return;
          if (error.code === 'permission-denied' && failures >= 2) return closed();
          retry = setTimeout(listen, Math.min(60_000, 1000 * 4 ** failures++));
        },
      );
    };
    listen();
    return () => {
      live = false;
      clearTimeout(retry);
      stop();
    };
  }
  async count(path: string, { after, until, since }: Stretch) {
    const snap = await getCountFromServer(
      query(
        collection(this.database(), path),
        ...(since
          ? [where('updatedAt', '>=', since), orderBy('updatedAt')]
          : [
              orderBy(documentId()),
              ...(after ? [startAfter(after)] : []),
              ...(until ? [endAt(until)] : []),
            ]),
        limit(50),
      ),
    );
    this.operations.reads++;
    return snap.data().count;
  }
  watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[], settled: boolean) => void,
    size = 50,
    after?: string,
    order?: Order,
  ) {
    let live = true;
    let stop = () => {};
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let sorted = order;
    const known = new Map<string, T>();
    const listen = () => {
      let initial = true;
      stop = onSnapshot(
        this.build(path, filter, size, after, sorted),
        { includeMetadataChanges: true },
        (snap) => {
          const settled = !snap.metadata.fromCache || !navigator.onLine;
          if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
            this.operations.reads += initial ? Math.max(1, snap.size) : snap.docChanges().length;
            initial = false;
          }
          // Documents that did not change keep their object, so nothing below draws them again.
          for (const change of snap.docChanges())
            if (change.type === 'removed') known.delete(change.doc.id);
            else known.set(change.doc.id, plain<T>(change.doc.data()));
          // An empty cache says nothing about the server, so it never clears a screen.
          if (!settled && snap.empty) return;
          if (settled) failures = 0;
          receive(
            snap.docs.map((d) => known.get(d.id) ?? plain<T>(d.data())),
            settled,
          );
        },
        (error) => {
          if (!live) return;
          known.clear();
          if (sorted && unindexed(error)) {
            sorted = undefined;
            listen();
            return;
          }
          // Access that ended closes the list. Anything else keeps what is on screen and tries again.
          if (error.code === 'permission-denied') receive([], true);
          if (error.code !== 'permission-denied' || failures < 3)
            retry = setTimeout(listen, Math.min(60_000, 1000 * 4 ** failures++));
        },
      );
    };
    listen();
    return () => {
      live = false;
      clearTimeout(retry);
      stop();
    };
  }
  async trash<T extends BaseDocument>(path: string, size = 50) {
    const snap = await getDocs(
      query(
        collection(this.database(), path),
        where('deletedAt', '!=', null),
        orderBy('deletedAt', 'desc'),
        limit(size),
      ),
    );
    this.operations.reads += Math.max(1, snap.size);
    return snap.docs.map((d) => plain<T>(d.data()));
  }
  async write(changes: Change[], later?: Later) {
    const db = this.database();
    if (changes.some((c) => c.baseRevision !== undefined)) {
      await runTransaction(db, async (tx) => {
        for (const { path, baseRevision } of changes) {
          if (baseRevision === undefined) continue;
          this.operations.reads++;
          const old = await tx.get(doc(db, path));
          if ((old.data()?.revision ?? 0) !== baseRevision) throw new RevisionConflict();
        }
        for (const change of changes) {
          const { data, options } = shape(change);
          tx.set(doc(db, change.path), data, options);
        }
      });
    } else {
      const batch = writeBatch(db);
      for (const change of changes) {
        const { data, options } = shape(change);
        batch.set(doc(db, change.path), data, options);
      }
      await settle(batch.commit(), undefined, later);
    }
    this.operations.writes += changes.length;
  }
  async remove(paths: string[]) {
    if (!paths.length) return;
    const db = this.database();
    const batch = writeBatch(db);
    for (const path of paths) batch.delete(doc(db, path));
    await settle(batch.commit());
    this.operations.writes += paths.length;
  }
}
