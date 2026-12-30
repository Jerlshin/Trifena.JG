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
  getDocs,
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
function settle(commit: Promise<void>, patience = 8000) {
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
export class FirestoreDocuments implements Documents {
  readonly operations = { reads: 0, writes: 0 };
  constructor(private database: () => Firestore) {}
  async read<T extends BaseDocument>(path: string) {
    this.operations.reads++;
    return ((await getDoc(doc(this.database(), path))).data() as T | undefined) ?? null;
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
    const snap = await getDocs(this.build(path, filter, size, after));
    this.operations.reads += Math.max(1, snap.size);
    return snap.docs.map((d) => d.data() as T);
  }
  watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[]) => void,
    size = 50,
    after?: string,
  ) {
    let initial = true;
    return onSnapshot(
      this.build(path, filter, size, after),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.fromCache && navigator.onLine) return;
        if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
          this.operations.reads += initial ? Math.max(1, snap.size) : snap.docChanges().length;
          initial = false;
        }
        receive(snap.docs.map((d) => d.data() as T));
      },
      () => receive([]),
    );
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
