import {
  type Change,
  type Documents,
  type Filter,
  lateWrites,
  RevisionConflict,
} from '@core/data/documents';
import type { BaseDocument } from '@shared/schemas/base';
import {
  collection,
  doc,
  documentId,
  type Firestore,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  startAfter,
  where,
  writeBatch,
} from 'firebase/firestore';

/** Offline commits never settle, and a stalled network can take minutes. The queue is durable. */
export function settle(commit: Promise<void>, patience = 8000) {
  return new Promise<void>((resolve, reject) => {
    let waiting = true;
    const release = () => {
      if (!waiting) return;
      waiting = false;
      clearTimeout(timer);
      globalThis.removeEventListener?.('offline', release);
      resolve();
    };
    const timer = setTimeout(release, navigator.onLine === false ? 0 : patience);
    globalThis.addEventListener?.('offline', release);
    commit.then(release, (error) => {
      if (!waiting) {
        lateWrites.failed(error);
        return;
      }
      waiting = false;
      clearTimeout(timer);
      globalThis.removeEventListener?.('offline', release);
      reject(error);
    });
  });
}
/** Merged changes touch only their own marks, so two devices never undo each other. */
function shape({ data, mergeKey, add }: Change) {
  if (add) {
    const marks = Object.fromEntries(
      Object.entries(add).map(([key, value]) => [key, increment(value)]),
    );
    return { data: { ...data, marks, revision: increment(1) }, merge: true };
  }
  if (mergeKey) {
    const marks = { [mergeKey]: Reflect.get(data, 'marks')[mergeKey] };
    return { data: { ...data, marks, revision: increment(1) }, merge: true };
  }
  return { data, merge: false };
}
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
    return (snap.data() as T | undefined) ?? null;
  }
  private build(path: string, filter: Filter, size: number, after?: string) {
    return query(
      collection(this.database(), path),
      ...Object.entries(filter).map(([k, v]) => where(k, '==', v)),
      orderBy(documentId()),
      ...(after ? [startAfter(after)] : []),
      limit(size),
    );
  }
  async page<T extends BaseDocument>(path: string, filter: Filter = {}, after?: string, size = 50) {
    const query = this.build(path, filter, size, after);
    const snap = await prompt(getDocs(query), async () => {
      const kept = await getDocsFromCache(query);
      // An empty cache only means that this list was never opened here.
      if (kept.empty) throw late;
      return kept;
    });
    this.operations.reads += Math.max(1, snap.size);
    return snap.docs.map((d) => d.data() as T);
  }
  watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[], settled: boolean) => void,
    size = 50,
    after?: string,
  ) {
    let live = true;
    let stop = () => {};
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const known = new Map<string, T>();
    const listen = () => {
      let initial = true;
      stop = onSnapshot(
        this.build(path, filter, size, after),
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
            else known.set(change.doc.id, change.doc.data() as T);
          // An empty cache says nothing about the server, so it never clears a screen.
          if (!settled && snap.empty) return;
          if (settled) failures = 0;
          receive(
            snap.docs.map((d) => known.get(d.id) ?? (d.data() as T)),
            settled,
          );
        },
        (error) => {
          if (!live) return;
          known.clear();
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
    return snap.docs.map((d) => d.data() as T);
  }
  async write(changes: Change[]) {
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
          const { data, merge } = shape(change);
          if (merge) tx.set(doc(db, change.path), data, { merge });
          else tx.set(doc(db, change.path), data);
        }
      });
    } else {
      const batch = writeBatch(db);
      for (const change of changes) {
        const { data, merge } = shape(change);
        if (merge) batch.set(doc(db, change.path), data, { merge });
        else batch.set(doc(db, change.path), data);
      }
      await settle(batch.commit());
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
