import type { BaseDocument } from '@shared/schemas/base';
import type { Documents, Filter } from './documents';
import type { KeptList, ListState } from './shelf';

/** What a mirror needs from the list it looks after. */
interface List {
  /** Puts new rows in place. `settled` once they are what the server has now. */
  update(change: (rows: BaseDocument[]) => BaseDocument[], settled: boolean): void;
  rows(): BaseDocument[];
  /** Something posted here is still on its way, so counts cannot agree yet. */
  busy(): boolean;
}
const pageSize = 50;
/** Asked for again on every start. Covers clocks and changes that were being written at that moment. */
const overlap = 60_000;
const day = 20 * 3_600_000;
const week = 7 * 24 * 3_600_000;
/** One less than a count can say, so one record too many still shows. */
const stretch = pageSize - 1;
const byId = (rows: Iterable<BaseDocument>) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));
const denied = (error: unknown) =>
  !!error && typeof error === 'object' && Reflect.get(error, 'code') === 'permission-denied';

/**
 * Keeps every document of one list. The first time it goes through all pages. After that it only
 * asks what is new since the last answer, so a list of thousands costs one read to open.
 */
export class Mirror {
  /** Nothing is missing. */
  complete = false;
  /** The newest stamp of the server seen here, and when this device first saw it. */
  private cursor = 0;
  private movedAt = 0;
  /** Everything stamped before this is certainly here, so it is never asked for again. */
  private firm = 0;
  /** How far the first pass got, so an interrupted one goes on from there. */
  private after?: string;
  /** The last quick look at what was written lately, and the last count of everything. */
  private checkedAt = 0;
  private countedAt = 0;
  /** When the server last said what is new here, also on an earlier visit. */
  heardAt = 0;
  /** When the server last confirmed a change made here. Its stamp is no newer than that. */
  private landedAt = 0;
  /** Shown here but not confirmed. Read again if the server never mentions them. */
  private unsure = new Set<string>();
  private waiting = new Set<() => void>();
  private run = 0;
  private store?: Documents;
  private path = '';
  private paged = false;
  private refused = false;
  constructor(
    readonly own: boolean,
    private list: List,
  ) {}

  state(ahead: string[]): ListState {
    const { complete, cursor, movedAt, firm, after, checkedAt, countedAt, heardAt } = this;
    const { landedAt } = this;
    const unsure = [...new Set([...this.unsure, ...ahead])];
    return {
      complete,
      cursor,
      movedAt,
      firm,
      after,
      checkedAt,
      countedAt,
      heardAt,
      landedAt,
      unsure,
    };
  }
  recall({ state, rows }: KeptList) {
    this.complete = state.complete;
    this.cursor = state.cursor;
    this.movedAt = state.movedAt;
    this.firm = state.firm;
    this.after = state.after;
    this.checkedAt = state.checkedAt;
    this.countedAt = state.countedAt;
    this.heardAt = state.heardAt ?? 0;
    this.landedAt = state.landedAt ?? 0;
    this.unsure = new Set(state.unsure);
    return byId(rows());
  }
  /** Read in full without a listener. Worth keeping on the device like a followed list. */
  gathered = false;
  assume(id: string) {
    if (!this.paged) this.unsure.add(id);
  }
  /** Waits until nothing is missing. Rejects when the rest cannot be had in time. */
  arrival(patience: number) {
    if (this.complete) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const look = () => {
        if (!this.complete && !this.refused) return;
        clearTimeout(timer);
        this.waiting.delete(look);
        if (this.complete) resolve();
        else reject(Error('This list is not open to you.'));
      };
      const timer = setTimeout(() => {
        this.waiting.delete(look);
        reject(Error('Not everything has arrived yet.'));
      }, patience);
      this.waiting.add(look);
      look();
    });
  }
  private tell() {
    for (const look of [...this.waiting]) look();
  }
  /** Everything may have changed behind this copy. What is on screen stays until the new pass ends. */
  reset() {
    this.complete = false;
    this.cursor = 0;
    this.movedAt = 0;
    this.firm = 0;
    this.after = undefined;
    this.heardAt = 0;
    this.unsure.clear();
  }

  follow(store: Documents, path: string, filter: Filter) {
    this.store = store;
    this.path = path;
    this.refused = false;
    // Someone else's shared records can only be asked for as such, and one that stops being shared
    // simply leaves. Only a listener on each page notices that.
    this.paged = Object.keys(filter).length > 0 || !store.sweep || !store.changes;
    if (this.paged) return this.pages(store, path, filter);
    const run = ++this.run;
    let stop: (() => void) | undefined;
    const live = () => run === this.run;
    void (async () => {
      if (!this.complete) await this.fill(store, path, live);
      if (!live() || this.refused) return;
      let first = true;
      stop = store.changes?.(
        path,
        Math.max(this.firm, this.cursor - overlap),
        (docs, settled) => {
          if (!live()) return;
          this.take(docs, settled);
          if (!settled || !first) return;
          first = false;
          void this.confirm(store, path, live).catch(() => {});
        },
        () => {
          if (live()) this.end();
        },
      );
    })();
    return () => {
      this.run++;
      stop?.();
    };
  }
  /** Fills the list once and does not listen afterwards. */
  async gather(store: Documents, path: string) {
    if (this.complete || !store.sweep) return;
    this.refused = false;
    // From its first page on, so that each page reaches the device and not only the last one.
    this.gathered = true;
    const run = ++this.run;
    await this.fill(store, path, () => run === this.run);
  }
  /** Access ended. Nothing of it stays on screen. */
  private end() {
    this.refused = true;
    this.reset();
    this.list.update(() => [], true);
    this.tell();
  }
  /** The server has a change that was made here. */
  landed() {
    this.landedAt = Date.now();
  }
  /**
   * The latest this stamp can have been given, by the clock of this device. The stamp of a change made
   * here is as old as its confirmation, and the server's own stamps say how much later another came.
   */
  private given(stamp: number, docs: BaseDocument[]) {
    if (!this.landedAt || !this.unsure.size) return Date.now();
    const rows = new Map(this.list.rows().map((row) => [row.id, row]));
    const ours = docs.flatMap(({ id, syncedAt, revision, updatedAt }) => {
      const row = this.unsure.has(id) ? rows.get(id) : undefined;
      return syncedAt && row?.revision === revision && row.updatedAt === updatedAt
        ? [syncedAt]
        : [];
    });
    if (!ours.length) return Date.now();
    return Math.min(Date.now(), this.landedAt + Math.max(0, stamp - Math.max(...ours)));
  }
  private note(docs: BaseDocument[]) {
    const newest = Math.max(0, ...docs.map((d) => d.syncedAt ?? 0));
    if (newest > this.cursor) {
      this.movedAt = this.given(newest, docs);
      this.cursor = newest;
    }
    for (const { id, syncedAt } of docs) if (syncedAt) this.unsure.delete(id);
  }
  private take(docs: BaseDocument[], settled: boolean) {
    this.note(docs);
    // An import gives hundreds of records one stamp. Once a full answer comes a minute after it,
    // nothing older can still turn up, and the overlap would only read all of them again.
    if (settled && Date.now() - this.movedAt > overlap) this.firm = this.cursor + 1;
    for (const doc of docs) if (!doc.syncedAt) this.unsure.add(doc.id);
    if (settled) this.heardAt = Date.now();
    this.list.update((rows) => {
      if (!docs.length) return rows;
      const next = new Map(rows.map((row) => [row.id, row]));
      let grown = false;
      for (const doc of docs) {
        const known = next.get(doc.id);
        // An answer may be older than what this device already confirmed.
        if (known && known.revision > doc.revision) continue;
        grown ||= !known;
        next.set(doc.id, doc);
      }
      return grown ? byId(next.values()) : [...next.values()];
    }, settled);
  }
  /** Goes through every page once. A lost connection pauses it and never ends it. */
  private async fill(store: Documents, path: string, live: () => boolean) {
    const began = Date.now();
    const found = new Map<string, BaseDocument>();
    // Rows before the bookmark came with this pass earlier. The others are only better than nothing.
    if (this.after) for (const r of this.list.rows()) if (r.id <= this.after) found.set(r.id, r);
    for (let failures = 0; live(); ) {
      let page: BaseDocument[];
      try {
        page = (await store.sweep?.(path, this.after)) ?? [];
        failures = 0;
      } catch (error) {
        if (!live()) return;
        if (denied(error) && failures >= 2) return this.end();
        await nextChance(failures++, live);
        continue;
      }
      if (!live()) return;
      this.note(page);
      for (const row of page) found.set(row.id, row);
      const done = page.length < pageSize;
      this.after = done ? undefined : page.at(-1)?.id;
      if (done) {
        this.complete = true;
        this.checkedAt = this.countedAt = this.heardAt = Date.now();
        // Something may have changed on a page already read. Those moments are asked for again.
        this.cursor = Math.max(0, this.cursor - (Date.now() - began));
        this.movedAt = Date.now();
      }
      this.list.update((rows) => {
        const next = new Map(done ? [] : rows.map((row) => [row.id, row]));
        for (const row of found.values()) next.set(row.id, row);
        return byId(next.values());
      }, done);
      if (done) return this.tell();
    }
  }
  /** Looks after what a listener cannot see: a refused change, and a write without a stamp. */
  private async confirm(store: Documents, path: string, live: () => boolean) {
    for (const id of [...this.unsure].slice(0, pageSize)) {
      if (this.list.busy()) break;
      const doc = await store.read(`${path}/${id}`);
      if (!live()) return;
      // Without a stamp it is still in the queue, and may be refused later.
      if (!doc || doc.syncedAt) this.unsure.delete(id);
      this.list.update(
        (rows) =>
          doc ? byId([...rows.filter((r) => r.id !== id), doc]) : rows.filter((r) => r.id !== id),
        true,
      );
    }
    if (!this.own || !store.count || Date.now() - this.checkedAt < day || this.list.busy()) return;
    const all = Date.now() - this.countedAt > week;
    if (!(await this.agrees(store, path, all))) {
      // Another device may have been writing at that very moment. Ask once more before starting over.
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      if (!live() || this.list.busy()) return;
      if (!(await this.agrees(store, path, all))) {
        if (!live()) return;
        this.reset();
        await this.fill(store, path, live);
        return;
      }
    }
    if (!live()) return;
    this.checkedAt = Date.now();
    if (all) this.countedAt = this.checkedAt;
    this.list.update((rows) => rows, true);
  }
  /**
   * A deleted document leaves no trace, and an app from before the stamp writes without one. Counting
   * notices both. Every day what was written lately, once a week everything.
   */
  private async agrees(store: Documents, path: string, all: boolean) {
    const rows = this.list.rows();
    const since = new Date(this.checkedAt).toISOString();
    const lately = rows.filter((r) => r.updatedAt >= since).length;
    if (lately < pageSize && (await store.count?.(path, { since })) !== lately) return false;
    if (!all) return true;
    for (let i = 0; i === 0 || i < rows.length; i += stretch) {
      const part = rows.slice(i, i + stretch);
      const last = i + stretch >= rows.length;
      const until = last ? undefined : part.at(-1)?.id;
      if ((await store.count?.(path, { after: rows[i - 1]?.id, until })) !== part.length)
        return false;
    }
    return true;
  }
  /** A change was refused after it had been taken for granted. */
  doubt() {
    const { store, path, run } = this;
    if (store && !this.paged && this.unsure.size)
      void this.confirm(store, path, () => run === this.run).catch(() => {});
  }
  /** One listener for each page. Used where the server must be asked with a filter. */
  private pages(store: Documents, path: string, filter: Filter) {
    interface Page {
      after?: string;
      rows: BaseDocument[];
      settled: boolean;
      stop: () => void;
    }
    let live = true;
    const pages: Page[] = [];
    const open = (after?: string) => {
      const page: Page = { after, rows: [], settled: false, stop: () => {} };
      pages.push(page);
      page.stop = store.watch(
        path,
        filter,
        (rows, settled = true) => {
          const at = pages.indexOf(page);
          if (!live || at < 0) return;
          page.rows = rows;
          page.settled = settled;
          const end = rows.length < pageSize ? undefined : rows.at(-1)?.id;
          if (pages[at + 1] && pages[at + 1]?.after !== end)
            for (const old of pages.splice(at + 1)) old.stop();
          if (end && !pages[at + 1]) open(end);
          this.complete = pages.every((p) => p.settled);
          if (this.complete) this.heardAt = Date.now();
          this.list.update(
            (known) =>
              this.complete
                ? pages.flatMap((p) => p.rows)
                : byId(
                    new Map(
                      [...known, ...pages.flatMap((p) => p.rows)].map((r) => [r.id, r]),
                    ).values(),
                  ),
            this.complete,
          );
          this.tell();
        },
        pageSize,
        after,
      );
    };
    open();
    return () => {
      live = false;
      for (const page of pages) page.stop();
    };
  }
}
function nextChance(failures: number, live: () => boolean) {
  return new Promise<void>((resolve) => {
    const go = () => {
      clearTimeout(timer);
      globalThis.removeEventListener?.('online', go);
      resolve();
    };
    const timer = setTimeout(go, live() ? Math.min(60_000, 1_000 * 2 ** failures) : 0);
    globalThis.addEventListener?.('online', go);
  });
}
