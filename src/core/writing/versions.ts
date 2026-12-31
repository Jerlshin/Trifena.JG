import type { Text } from '@core/data/drafts';

/**
 * Earlier versions of the texts written on this device. They never leave it: no reads, no writes,
 * and nothing here may get in the way of typing, so every failure is silent.
 */
export interface Version {
  /** Milliseconds, when the text was last like this. */
  at: number;
  title: string;
  body: string;
}
interface Kept {
  text: string;
  at: number;
  versions: Version[];
}
export const mostVersions = 20;
export const versionGap = 10 * 60_000;
/** Texts with a history. The ones left alone the longest make room. */
const mostTexts = 200;
const patience = 1_500;
const store = 'texts';
const nameOf = (uid: string) => `trifena_versions_v1_${uid}`;
/** When each text was last looked at, so typing asks storage at most once in ten minutes. */
const looked = new Map<string, number>();
/** Counts up on sign-out. Whatever was still on its way then is dropped. */
let era = 0;

/** The history with one more version, or undefined when it is too soon or nothing changed. */
export function withVersion(versions: Version[], next: Version): Version[] | undefined {
  const last = versions.at(-1);
  if (!next.body.trim()) return;
  // A clock that was set back must not stop the history for good.
  if (last && (Math.abs(next.at - last.at) < versionGap || last.body === next.body)) return;
  return [...versions, next].slice(-mostVersions);
}

function open(uid: string) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(nameOf(uid), 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(store, { keyPath: 'text' }).createIndex('at', 'at');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}
/** Runs one transaction and closes again, so signing out never waits for an open connection. */
async function using(
  uid: string,
  mode: IDBTransactionMode,
  work: (texts: IDBObjectStore) => void,
): Promise<void> {
  const mine = era;
  const db = await open(uid);
  try {
    if (mine !== era) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      work(tx.objectStore(store));
    });
  } finally {
    db.close();
  }
}

/** Remembers how a text was before an edit. Cheap enough to call on every keystroke. */
export function keepVersion(uid: string, path: string, id: string, was: Text, now = Date.now()) {
  const text = `${path}/${id}`;
  const key = `${uid}:${text}`;
  const before = looked.get(key);
  if (before !== undefined && Math.abs(now - before) < versionGap) return;
  if (!was.body.trim()) return;
  looked.set(key, now);
  if (typeof indexedDB === 'undefined') return;
  void using(uid, 'readwrite', (texts) => {
    const request = texts.get(text) as IDBRequest<Kept | undefined>;
    request.onsuccess = () => {
      const known = request.result?.versions ?? [];
      const versions = withVersion(known, { at: now, title: was.title, body: was.body });
      const last = known.at(-1);
      if (last && Math.abs(now - last.at) < versionGap) looked.set(key, last.at);
      if (!versions) return;
      texts.put({ text, at: now, versions } satisfies Kept);
      const count = texts.count();
      count.onsuccess = () => {
        let extra = count.result - mostTexts;
        if (extra <= 0) return;
        const oldest = texts.index('at').openCursor();
        oldest.onsuccess = () => {
          if (!oldest.result || extra-- <= 0) return;
          oldest.result.delete();
          oldest.result.continue();
        };
      };
    };
  }).catch(() => {});
}

/** Newest first. Empty when there are none, or when storage does not answer. */
export async function versionsOf(uid: string, path: string, id: string): Promise<Version[]> {
  if (typeof indexedDB === 'undefined') return [];
  let found: Version[] = [];
  const read = using(uid, 'readonly', (texts) => {
    const request = texts.get(`${path}/${id}`) as IDBRequest<Kept | undefined>;
    request.onsuccess = () => {
      found = request.result?.versions ?? [];
    };
  });
  await Promise.race([
    read.catch(() => {}),
    new Promise<void>((resolve) => setTimeout(resolve, patience)),
  ]);
  return [...found].reverse();
}

/** For a text that must not be readable here any more, such as a note that was just sealed. */
export async function dropVersions(uid: string, path: string, id: string) {
  if (typeof indexedDB === 'undefined') return;
  await using(uid, 'readwrite', (texts) => {
    texts.delete(`${path}/${id}`);
  }).catch(() => {});
}

/** Signing out leaves nothing readable behind. Never rejects and never hangs. */
export async function forgetVersions(uid: string) {
  era++;
  looked.clear();
  if (typeof indexedDB === 'undefined') return;
  const gone = new Promise<void>((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(nameOf(uid));
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  await Promise.race([gone, new Promise<void>((resolve) => setTimeout(resolve, patience))]);
}
