import { type Change, type Documents, type Filter, RevisionConflict } from '@core/data/documents';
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
        for (const { path, data } of changes) tx.set(doc(db, path), data);
      });
    } else {
      const batch = writeBatch(db);
      for (const { path, data, mergeKey } of changes) {
        if (mergeKey) {
          const marks = Reflect.get(data, 'marks');
          batch.set(
            doc(db, path),
            { ...data, marks: { [mergeKey]: marks[mergeKey] }, revision: increment(1) },
            { merge: true },
          );
        } else batch.set(doc(db, path), data);
      }
      await batch.commit();
    }
    this.operations.writes += changes.length;
  }
}
