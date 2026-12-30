/** What a screen last showed, kept on this device so the next visit can start from it. */
export interface Kept {
  key: string;
  rows: string;
  at: number;
}
const month = 30 * 86_400_000;
const most = 80;
/** One long note collection should not make every start slower. */
const heaviest = 400_000;
const nameOf = (uid: string) => `trifena_rows_v1_${uid}`;

/** A small IndexedDB table. Every failure here means a slower start and never an error. */
export class Shelf {
  private opening?: Promise<IDBDatabase | null>;
  private waiting = new Map<string, () => string>();
  private timer = 0;
  private closed = false;
  constructor(private uid: string) {
    globalThis.addEventListener?.('pagehide', this.flush);
    globalThis.document?.addEventListener('visibilitychange', this.flush);
  }
  private open() {
    this.opening ??= new Promise((resolve) => {
      try {
        const request = indexedDB.open(nameOf(this.uid), 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore('views', { keyPath: 'key' });
        request.onsuccess = () => {
          // Signing out in another tab deletes this table, which waits for every open handle.
          request.result.onversionchange = () => request.result.close();
          resolve(request.result);
        };
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.opening;
  }
  async load(): Promise<Kept[]> {
    const db = await this.open();
    if (!db) return [];
    return new Promise((resolve) => {
      try {
        const request = db.transaction('views').objectStore('views').getAll();
        request.onsuccess = () => {
          const all = (request.result as Kept[]).sort((a, b) => b.at - a.at);
          const fresh = all.filter((k, i) => i < most && Date.now() - k.at < month);
          for (const old of all) if (!fresh.includes(old)) this.drop(db, old.key);
          resolve(fresh);
        };
        request.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }
  private drop(db: IDBDatabase, key: string) {
    try {
      db.transaction('views', 'readwrite').objectStore('views').delete(key);
    } catch {
      // Tried again the next time the app starts.
    }
  }
  keep(key: string, rows: () => string) {
    if (this.closed) return;
    this.waiting.set(key, rows);
    this.timer ||= globalThis.setTimeout(this.flush, 400) as unknown as number;
  }
  private flush = () => {
    clearTimeout(this.timer);
    this.timer = 0;
    if (!this.waiting.size || this.closed) return;
    const batch = [...this.waiting];
    this.waiting.clear();
    void this.open().then((db) => {
      if (!db || this.closed) return;
      try {
        const store = db.transaction('views', 'readwrite').objectStore('views');
        for (const [key, read] of batch) {
          const rows = read();
          if (rows.length < heaviest) store.put({ key, rows, at: Date.now() } satisfies Kept);
          else store.delete(key);
        }
      } catch {
        // The device is full or closing. The server copy is unaffected.
      }
    });
  };
  async destroy() {
    this.closed = true;
    clearTimeout(this.timer);
    this.waiting.clear();
    globalThis.removeEventListener?.('pagehide', this.flush);
    globalThis.document?.removeEventListener('visibilitychange', this.flush);
    (await this.opening)?.close();
    await eraseShelf(this.uid);
  }
}
export function eraseShelf(uid: string) {
  return new Promise<void>((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(nameOf(uid));
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}
