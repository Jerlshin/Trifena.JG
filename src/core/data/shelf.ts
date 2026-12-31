import type { BaseDocument } from '@shared/schemas/base';

/** What a screen last showed, kept on this device so the next visit can start from it. */
export interface Kept {
  key: string;
  rows: string;
  at: number;
  /** When the server last answered for these rows. */
  heard?: number;
}
/** How far a complete list got. Stored together with its rows, so the two always match. */
export interface ListState {
  complete: boolean;
  cursor: number;
  movedAt: number;
  firm: number;
  after?: string;
  checkedAt: number;
  countedAt: number;
  /** When the server last said what is new. Missing from earlier versions. */
  heardAt?: number;
  /** When it last confirmed a change made here. Missing from earlier versions. */
  landedAt?: number;
  /** Rows shown before the server had confirmed them. */
  unsure: string[];
}
export interface KeptList {
  path: string;
  complete: boolean;
  state: ListState;
  /** Unpacked only when a screen needs it. */
  rows: () => BaseDocument[];
}
interface Part extends Kept {
  path: string;
  /** How many records this part holds. In the header: how many the whole list has. */
  n: number;
}
const month = 30 * 86_400_000;
const most = 80;
/** One long note collection should not make every start slower. */
const heaviest = 400_000;
/** Records purged from Trash leave no trace for longer than this, so an older copy starts over. */
const longest = 25 * 86_400_000;
/** A complete list is stored in this many parts, so one change rewrites a small piece of it. */
const parts = 16;
const nameOf = (uid: string) => `trifena_rows_v1_${uid}`;
function partOf(id: string) {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum = (sum * 31 + id.charCodeAt(i)) >>> 0;
  return sum % parts;
}

/** A small IndexedDB table. Every failure here means a slower start and never an error. */
export class Shelf {
  private opening?: Promise<IDBDatabase | null>;
  private waiting = new Map<string, { rows: () => string; heard?: number }>();
  private lately = new Map<
    string,
    { parts: Set<number>; read: () => { rows: BaseDocument[]; state?: ListState } }
  >();
  private timer = 0;
  private closed = false;
  /** Complete lists from an earlier visit. Filled by `load`. */
  readonly lists = new Map<string, KeptList>();
  constructor(private uid: string) {
    globalThis.addEventListener?.('pagehide', this.flush);
    globalThis.document?.addEventListener('visibilitychange', this.flush);
  }
  private open() {
    this.opening ??= new Promise((resolve) => {
      try {
        const request = indexedDB.open(nameOf(this.uid), 2);
        request.onupgradeneeded = () => {
          const { objectStoreNames: has } = request.result;
          if (!has.contains('views')) request.result.createObjectStore('views', { keyPath: 'key' });
          if (!has.contains('lists')) request.result.createObjectStore('lists', { keyPath: 'key' });
        };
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
        const table = db.transaction(['views', 'lists']);
        const views = table.objectStore('views').getAll();
        const lists = table.objectStore('lists').getAll();
        table.oncomplete = () => {
          this.gather(db, lists.result as Part[]);
          const all = (views.result as Kept[]).sort((a, b) => b.at - a.at);
          const fresh = all.filter((k, i) => i < most && Date.now() - k.at < month);
          for (const old of all) if (!fresh.includes(old)) this.drop(db, 'views', old.key);
          resolve(fresh);
        };
        table.onerror = table.onabort = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }
  private gather(db: IDBDatabase, all: Part[]) {
    const byPath = new Map<string, Part[]>();
    for (const part of all) byPath.set(part.path, [...(byPath.get(part.path) ?? []), part]);
    for (const [path, found] of byPath) {
      const head = found.find((p) => p.key === path);
      try {
        if (!head || Date.now() - head.at > longest) throw Error('old');
        const state = JSON.parse(head.rows) as ListState;
        // A write that failed once, on a full device, would leave a gap nobody notices.
        const held = found.reduce((sum, p) => sum + (p === head ? 0 : (p.n ?? 0)), 0);
        if (held < (head.n ?? Number.POSITIVE_INFINITY)) throw Error('incomplete');
        const rows = () =>
          found.flatMap((p) => (p === head ? [] : (JSON.parse(p.rows) as BaseDocument[])));
        this.lists.set(path, { path, complete: state.complete, state, rows });
      } catch {
        for (const part of found) this.drop(db, 'lists', part.key);
      }
    }
  }
  private drop(db: IDBDatabase, table: 'views' | 'lists', key: string) {
    try {
      db.transaction(table, 'readwrite').objectStore(table).delete(key);
    } catch {
      // Tried again the next time the app starts.
    }
  }
  dropLists() {
    this.lists.clear();
    this.lately.clear();
    void this.open().then((db) => {
      try {
        db?.transaction('lists', 'readwrite').objectStore('lists').clear();
      } catch {
        // The lists are filled again from the server either way.
      }
    });
  }
  private plan() {
    this.timer ||= globalThis.setTimeout(this.flush, 400) as unknown as number;
  }
  keep(key: string, rows: () => string, heard?: number) {
    if (this.closed) return;
    this.waiting.set(key, { rows, heard });
    this.plan();
  }
  /** Stores what changed between two states of a complete list. */
  keepList(
    path: string,
    before: BaseDocument[],
    after: BaseDocument[],
    read: () => { rows: BaseDocument[]; state?: ListState },
  ) {
    if (this.closed) return;
    const touched = this.lately.get(path)?.parts ?? new Set<number>();
    const known = new Map(before.map((row) => [row.id, row]));
    for (const row of after) {
      if (known.get(row.id) !== row) touched.add(partOf(row.id));
      known.delete(row.id);
    }
    for (const id of known.keys()) touched.add(partOf(id));
    this.lately.set(path, { parts: touched, read });
    this.plan();
  }
  private flush = () => {
    clearTimeout(this.timer);
    this.timer = 0;
    if ((!this.waiting.size && !this.lately.size) || this.closed) return;
    const batch = [...this.waiting];
    const lists = [...this.lately];
    this.waiting.clear();
    this.lately.clear();
    void this.open().then((db) => {
      if (!db || this.closed) return;
      try {
        const table = db.transaction(['views', 'lists'], 'readwrite');
        const at = Date.now();
        for (const [key, { rows: read, heard }] of batch) {
          const rows = read();
          if (rows.length < heaviest)
            table.objectStore('views').put({ key, rows, at, heard } satisfies Kept);
          else table.objectStore('views').delete(key);
        }
        for (const [path, { parts: touched, read }] of lists) {
          const { rows, state } = read();
          if (!state) continue;
          const store = table.objectStore('lists');
          const piles = new Map([...touched].map((n) => [n, [] as BaseDocument[]]));
          for (const row of rows) piles.get(partOf(row.id))?.push(row);
          const put = (key: string, value: unknown, n: number) =>
            store.put({ key, path, rows: JSON.stringify(value), at, n } satisfies Part);
          for (const [n, pile] of piles) put(`${path}#${n}`, pile, pile.length);
          put(path, state, rows.length);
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
    this.lately.clear();
    this.lists.clear();
    globalThis.removeEventListener?.('pagehide', this.flush);
    globalThis.document?.removeEventListener('visibilitychange', this.flush);
    (await this.opening)?.close();
    await eraseShelf(this.uid);
  }
}
/**
 * Tables a module keeps for itself, by what their name begins with. They hold what may not be in the
 * shared lists, such as the pages of a journal for its own search. Leaving the account deletes them.
 */
export const privateTables = new Set<string>();
function erase(name: string) {
  return new Promise<void>((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}
export async function eraseShelf(uid: string) {
  await Promise.all([nameOf(uid), ...[...privateTables].map((name) => name + uid)].map(erase));
}
