import type { BaseDocument } from '@shared/schemas/base';
import {
  type Change,
  type Documents,
  type Filter,
  type Later,
  lateWrites,
  marked,
  marksOf,
  type Order,
  RevisionConflict,
  rebase,
} from './documents';
import { Mirror } from './mirror';
import { abandoned, leftovers, stash, unstash, type Waiting } from './outbox';
import { type KeptList, Shelf } from './shelf';

export interface Query {
  path: string;
  filter?: Filter;
  size?: number;
  after?: string;
  /** Sorts a short list by this field. Documents without it are left out. */
  order?: Order;
  /** Every document there is, however many. `size`, `after` and `order` do not apply. */
  whole?: boolean;
}
interface Posted {
  changes: Change[];
  /** What each record looked like here before, so a refused change can be redone on a newer copy. */
  before: (BaseDocument | null)[];
}
type Sent = Promise<unknown>;
interface Ahead {
  change: Change;
  post: Posted;
  /** The store took it, but the answer this view is waiting for may be older than that. */
  landed?: boolean;
}
export interface View {
  key: string;
  path: string;
  filter: Filter;
  size: number;
  after?: string;
  order?: Order;
  /** Set for a list that holds every document. It knows how to stay that way. */
  mirror?: Mirror;
  /** The last answer from the store, before anything posted here since. */
  rows?: BaseDocument[];
  /** What screens see: `rows` with this device's own changes on top. */
  shown?: BaseDocument[];
  /** What the shelf already has of a whole list. Rows seen before that were never put there. */
  shelved?: BaseDocument[];
  settled: boolean;
  /** When the store last answered. Zero while the rows come from an earlier visit. */
  at: number;
  /** The same, but an answer from an earlier visit counts as well. */
  heard: number;
  version: number;
  ahead: Ahead[];
  watchers: Set<() => void>;
  stop?: () => void;
  rest?: ReturnType<typeof setTimeout>;
  loading?: Promise<void>;
}
export interface Report {
  status(status: 'syncing' | 'synced' | 'offline' | 'error'): void;
  refused(error: unknown, changes: Change[]): void;
  /** Someone else had changed the same words. `theirs` is kept, and `mine` is what was meant here. */
  clashed?(mine: Change, theirs: BaseDocument): void;
}

/** A screen someone just left keeps listening this long, so coming back costs nothing. */
const linger = 300_000;
/** The size of the largest list a dashboard asks for. */
const shortest = 8;
const mostResting = 60;
/** How long a page waits for a newer answer when it already has an older one. */
const patience = 2_500;
/** Device storage that has not answered by now is treated as empty. */
const shelfPatience = 1_500;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const cut = (path: string) => {
  const slash = path.lastIndexOf('/');
  return [path.slice(0, slash), path.slice(slash + 1)] as const;
};
export const field = (doc: BaseDocument, name: string) =>
  name
    .split('.')
    .reduce<unknown>(
      (value, part) => (value && typeof value === 'object' ? Reflect.get(value, part) : undefined),
      doc,
    );
/** Where a document stands in a list: by the field asked for, then by identifier. */
const before = (a: BaseDocument, b: BaseDocument, order?: Order) => {
  const [x, y] = order ? [String(field(a, order.by)), String(field(b, order.by))] : ['', ''];
  return x === y ? a.id < b.id : x < y;
};
const fits = ({ filter, order }: Pick<View, 'filter' | 'order'>, doc: BaseDocument) =>
  Object.entries(filter).every(([name, value]) => field(doc, name) === value) &&
  (!order || field(doc, order.by) !== undefined);

/** Whether an answer from the store already contains this change. */
export function included(row: BaseDocument | undefined, change: Change) {
  const { data, mergeKey, add } = change;
  if (!row || row.updatedAt < data.updatedAt) return false;
  if (add) return true;
  if (mergeKey) return sorted(marksOf(row)[mergeKey]) === sorted(marked(row, change)[mergeKey]);
  return row.revision >= data.revision;
}
/** A record sent as it is, not a mark or a sum that is merged into one. */
const entire = ({ mergeKey, add, baseRevision }: Change) =>
  !mergeKey && !add && baseRevision === undefined;
/** The same text for the same content. A store may hand back the fields of a mark in any order. */
const sorted = (value: unknown) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
/** The document a store would hold afterwards. Follows the same merge rules as the adapters. */
function merged(old: BaseDocument | undefined, change: Change): BaseDocument {
  const { data, mergeKey, add } = change;
  if (!mergeKey && !add) return data;
  const revision = (old?.revision ?? 0) + 1;
  return { ...old, ...data, revision, marks: marked(old, change) } as BaseDocument;
}
function apply(view: View, rows: BaseDocument[], change: Change) {
  const { id } = change.data;
  const at = rows.findIndex((r) => r.id === id);
  if (included(rows[at], change)) return rows;
  const next = merged(rows[at], change);
  const belongs = fits(view, next);
  // In a list sorted by a field the record may have moved. Elsewhere it keeps its place.
  if (at >= 0 && !view.order)
    return rows.flatMap((row, i) => (i !== at ? [row] : belongs ? [next] : []));
  const others = at >= 0 ? rows.filter((_, i) => i !== at) : rows;
  if (!belongs) return others;
  // A page ends somewhere. What sorts after its last row belongs to the page after this one.
  const last = others.at(-1);
  if (view.after !== undefined && id <= view.after) return others;
  if (rows.length >= view.size && last && !before(next, last, view.order)) return others;
  const place = others.findIndex((r) => before(next, r, view.order));
  const grown =
    place < 0 ? [...others, next] : [...others.slice(0, place), next, ...others.slice(place)];
  // A page by identifier may hold one more for a moment. Cutting it would hide a record.
  return view.order ? grown.slice(0, view.size) : grown;
}
/** Keeps the objects that did not change, so a screen only draws what did. */
function adopt(before: BaseDocument[] | undefined, after: BaseDocument[]) {
  if (!before || before === after) return after;
  const known = new Map(before.map((row) => [row.id, row]));
  const next = after.map((row) => {
    const old = known.get(row.id);
    return old && (old === row || JSON.stringify(old) === JSON.stringify(row)) ? old : row;
  });
  return next.length === before.length && next.every((row, i) => row === before[i]) ? before : next;
}

/**
 * The copy of someone's records on this device. Every screen reads and writes here and answers in
 * the same frame. The real store loads, confirms and corrects in the background.
 */
export class LocalDocuments implements Documents {
  private views = new Map<string, View>();
  private shelf: Shelf;
  private source: Promise<Documents>;
  private open?: Documents;
  private waiting = new Map<Posted, Sent>();
  /** Whole lists kept from an earlier visit and not read yet. Most screens need only a few. */
  private known = new Map<string, KeptList>();
  private unsent: { one: Waiting<Posted>; post: Posted }[] = [];
  private flying = 0;
  /** The last change on its way to each record. */
  private lanes = new Map<string, Promise<void>>();
  private closed = false;
  /** Resolves when the rows from the last visit are in memory. Never rejects and never hangs. */
  readonly remembered: Promise<void>;

  constructor(
    readonly uid: string,
    source: Promise<Documents>,
    private report: Report,
  ) {
    const earlier = leftovers<Posted>('records', uid);
    this.shelf = new Shelf(uid);
    const shelved = Promise.race([this.shelf.load(), pause(shelfPatience).then(() => [])]);
    const unsent = Promise.race([
      abandoned('records', uid, earlier),
      pause(shelfPatience).then(() => earlier),
    ]);
    this.remembered = Promise.all([shelved, unsent])
      .then(([kept, found]) => {
        for (const { key, rows, heard } of kept) this.recall(key, rows, heard);
        for (const list of this.shelf.lists.values()) this.known.set(list.path, list);
        this.unsent = found.map((one) => ({ one, post: this.hold(one.value) }));
      })
      .catch(() => {});
    this.source = source.then(async (store) => {
      await this.remembered;
      // Older changes go first. The rules expect revisions in order.
      // Two changes to one record wait for each other, all others go at once.
      for (const { one, post } of this.unsent) {
        const paths = post.changes.filter(entire).map((c) => c.path);
        const ahead = Promise.all(paths.map((path) => this.lanes.get(path)));
        const lane = ahead.then(() => this.resend(store, one.key, post));
        for (const path of paths) this.lanes.set(path, lane);
        void lane.then(() => {
          for (const path of paths) if (this.lanes.get(path) === lane) this.lanes.delete(path);
        });
      }
      this.open = store;
      return store;
    });
    this.source.catch(() => {});
  }

  // ---- What screens see, without waiting ----

  private keyOf({ path, filter = {}, size = 50, after = '', order, whole }: Query) {
    if (whole) return JSON.stringify([path, filter, 'whole']);
    return JSON.stringify([path, filter, size, after, ...(order ? [order.by] : [])]);
  }
  private view(query: Query, key = this.keyOf(query)): View {
    const known = this.views.get(key);
    if (known) return known;
    const view: View = {
      key,
      path: query.path,
      filter: query.filter ?? {},
      size: query.whole ? Number.POSITIVE_INFINITY : (query.size ?? 50),
      after: query.after || undefined,
      order: query.order,
      settled: false,
      at: 0,
      heard: 0,
      version: 0,
      ahead: [],
      watchers: new Set(),
    };
    this.views.set(key, view);
    if (query.whole) this.reflect(view);
    // A screen opened a moment after a change shows it too, even if its answer was already on the way.
    for (const post of this.waiting.keys())
      for (const change of post.changes)
        if (this.touches(view, change)) view.ahead.push({ change, post });
    if (view.rows) this.render(view);
    if (this.views.size > 500) this.tidyUp();
    return view;
  }
  /** Prepares a list that holds everything, starting from whatever this device already has. */
  private reflect(view: View) {
    const own = view.path.startsWith(`users/${this.uid}/`) && !Object.keys(view.filter).length;
    const kept = own ? this.known.get(view.path) : undefined;
    this.known.delete(view.path);
    view.mirror = new Mirror(own, {
      update: (change, settled) => {
        view.rows = change(view.rows ?? []);
        if (settled) view.at = Date.now();
        const news = settled && !view.settled;
        view.settled ||= settled;
        this.catchUp(view);
        this.render(view, news);
      },
      rows: () => view.rows ?? [],
      busy: () => view.ahead.length > 0,
    });
    if (kept) view.rows = view.shelved = view.mirror.recall(kept);
    // Pages seen by an earlier version are better than an empty screen until the rest is here.
    if (!view.rows) {
      const seen = this.pieces(view.path).filter((row) => fits(view, row));
      if (seen.length) view.rows = seen;
    }
  }
  /** The newest copy of every document of a list that some screen has shown, in order. */
  private pieces(path: string) {
    const seen = new Map<string, BaseDocument>();
    for (const other of this.views.values())
      if (other.path === path && !other.key.startsWith('doc:'))
        for (const row of other.shown ?? []) {
          const same = seen.get(row.id);
          if (!same || same.revision < row.revision) seen.set(row.id, row);
        }
    return [...seen.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  /**
   * What this device holds of a list right now, which may be only a part. Never asks the store. For
   * a hint such as the name of a wallet, and never for a total.
   */
  held<T extends BaseDocument>(path: string) {
    return (this.rows<T>({ path, whole: true }).rows ?? this.pieces(path)) as T[];
  }
  /** Whether every record of a list is on this device, so nothing smaller needs to be asked for. */
  holds(path: string) {
    const view = this.views.get(this.keyOf({ path, whole: true }));
    return view ? !!view.mirror?.complete : !!this.known.get(path)?.complete;
  }
  private tidyUp() {
    for (const [key, view] of this.views) {
      if (this.views.size <= 400) return;
      if (!view.stop && !view.mirror && !view.ahead.length && !view.loading) this.views.delete(key);
    }
  }
  /** Undefined until something is known, which is different from knowing there is nothing. */
  rows<T extends BaseDocument>(query: Query) {
    const key = this.keyOf(query);
    const view =
      this.views.get(key) ??
      (query.whole && this.known.has(query.path) ? this.view(query, key) : undefined);
    return {
      rows: view?.shown as T[] | undefined,
      settled: !!view?.settled,
      /** For a whole list: nothing is missing. */
      whole: !!view?.mirror?.complete,
      version: view?.version ?? 0,
    };
  }
  /**
   * When the server last answered a question, on this visit or an earlier one. Zero for never. For
   * whoever may rest on what this device holds and has to know, or say, how old that is.
   */
  heard(query: Query) {
    const view = this.views.get(this.keyOf(query));
    if (view?.stop && this.current(view)) return Date.now();
    if (view?.mirror) return view.mirror.heardAt;
    return view?.heard ?? (query.whole ? (this.known.get(query.path)?.state.heardAt ?? 0) : 0);
  }
  /** What a list held when it was last on screen. Never unpacks, asks or listens. */
  peek<T extends BaseDocument>(query: Query) {
    return this.views.get(this.keyOf(query))?.shown as T[] | undefined;
  }
  /** The newest copy of one document known here, including changes still on their way. */
  find<T extends BaseDocument>(path: string) {
    const [dir, id] = cut(path);
    let best: BaseDocument | undefined;
    for (const view of this.views.values()) {
      if (view.path !== dir) continue;
      const row = view.shown?.find((r) => r.id === id);
      if (row && (!best || row.revision > best.revision)) best = row;
    }
    // A record can leave every list on screen, such as one just moved to Trash.
    for (const post of this.waiting.keys())
      for (const { path: at, data, mergeKey, add } of post.changes)
        if (at === path && !mergeKey && !add && (!best || data.revision > best.revision))
          best = data;
    return best as T | undefined;
  }
  /** Listens without repeating what `rows` already says. */
  follow(query: Query, changed: () => void) {
    const view = this.view(query);
    view.watchers.add(changed);
    clearTimeout(view.rest);
    view.rest = undefined;
    if (!view.stop && !this.closed) this.connect(view);
    return () => {
      view.watchers.delete(changed);
      this.settleDown(view);
    };
  }
  private settleDown(view: View) {
    if (view.watchers.size || view.rest || !view.stop) return;
    view.rest = setTimeout(() => this.disconnect(view), linger);
    const resting = [...this.views.values()].filter((v) => v.rest);
    if (resting.length > mostResting && resting[0]) this.disconnect(resting[0]);
  }
  /** A module that was switched off stops listening at once. */
  quiet(path: string) {
    for (const view of this.views.values())
      if (view.path.startsWith(path) && !view.watchers.size) this.disconnect(view);
  }

  // ---- Listening ----

  private connect(view: View) {
    let live = true;
    let stop: (() => void) | undefined;
    view.stop = () => {
      live = false;
      stop?.();
    };
    void this.source.then(
      (store) => {
        if (!live) return;
        stop = view.mirror
          ? view.mirror.follow(store, view.path, view.filter)
          : store.watch(
              view.path,
              view.filter,
              (rows, settled = true) => {
                if (live) this.receive(view, rows, settled);
              },
              view.size,
              view.after,
              view.order,
            );
      },
      () => {},
    );
  }
  /** A listener without a connection hears of nothing, so it says nothing about how old its rows are. */
  private current(view: View) {
    return view.settled && navigator.onLine;
  }
  private disconnect(view: View) {
    clearTimeout(view.rest);
    view.rest = undefined;
    // It was listening until now, so nothing had changed before this moment.
    if (this.current(view)) {
      view.heard = Date.now();
      if (view.mirror) view.mirror.heardAt = view.heard;
    }
    view.stop?.();
    view.stop = undefined;
    // Still good to show while asking again, but no longer up to date by itself.
    view.settled = false;
  }
  private receive(view: View, rows: BaseDocument[], settled: boolean) {
    // Firestore's own cache may hold only part of a list. It never replaces more with less.
    if (!settled && view.rows && view.rows.length >= rows.length) return;
    view.rows = rows;
    if (settled) view.at = view.heard = Date.now();
    const news = settled && !view.settled;
    view.settled ||= settled;
    this.catchUp(view);
    this.render(view, news);
  }
  /** Changes reach the store in order, so whatever came before an included one is in there too. */
  private catchUp(view: View) {
    if (!view.rows || !view.ahead.length) return;
    const done = new Map<string, number>();
    view.ahead.forEach(({ change, landed }, i) => {
      const row = view.rows?.find((r) => r.id === change.data.id);
      const plain = !change.mergeKey && !change.add;
      const gone = !row && plain && view.settled && !fits(view, change.data);
      if (landed || gone || included(row, change)) done.set(change.path, i);
    });
    if (!done.size) return;
    const past = (a: Ahead, i: number) => i <= (done.get(a.change.path) ?? -1);
    for (const [i, a] of view.ahead.entries())
      if (past(a, i) && a.landed) {
        view.rows = apply(view, view.rows, a.change);
        view.mirror?.assume(a.change.data.id);
      }
    view.ahead = view.ahead.filter((a, i) => !past(a, i));
  }
  private render(view: View, force = false) {
    if (!view.rows) return;
    const next = adopt(
      view.shown,
      view.ahead.reduce((rows, { change }) => apply(view, rows, change), view.rows),
    );
    if (next === view.shown && !force) return;
    view.shown = next;
    view.version++;
    if (view.mirror) {
      // A list fetched for one number is kept as well, or the next visit would pay for it again.
      if (view.mirror.own && (view.stop || view.mirror.gathered)) {
        this.shelf.keepList(view.path, view.shelved ?? [], next, () => ({
          rows: view.shown ?? [],
          state: view.mirror?.state(view.ahead.map((a) => a.change.data.id)),
        }));
        view.shelved = next;
      }
    } else if (this.keeps(view))
      this.shelf.keep(view.key, () => JSON.stringify(view.shown), view.heard);
    for (const tell of [...view.watchers]) tell();
  }
  /** Only someone's own records and the list of their circles stay behind, never a shared space. */
  private keeps(view: View) {
    return (
      !!view.stop &&
      !view.key.startsWith('doc:') &&
      (view.path.startsWith(`users/${this.uid}/`) ||
        view.filter.uid === this.uid ||
        view.filter.viewer === this.uid)
    );
  }
  private recall(key: string, rows: string, heard = 0) {
    try {
      const [path, filter, size, after, by] = JSON.parse(key) as [
        string,
        Filter,
        number,
        string,
        Order['by']?,
      ];
      const view = this.view({ path, filter, size, after, order: by && { by } }, key);
      if (view.rows) return;
      view.rows = JSON.parse(rows) as BaseDocument[];
      view.heard = heard;
      this.catchUp(view);
      this.render(view);
    } catch {
      // An unreadable copy is the same as none.
    }
  }

  // ---- The store contract ----

  watch<T extends BaseDocument>(
    path: string,
    filter: Filter,
    receive: (docs: T[], settled: boolean) => void,
    size = 50,
    after?: string,
    order?: Order,
  ) {
    const query = { path, filter, size, after, order };
    const tell = () => {
      const { rows, settled } = this.rows<T>(query);
      if (rows) receive(rows, settled);
    };
    const stop = this.follow(query, tell);
    tell();
    return stop;
  }
  /** A listener that is already asking brings the answer. A second question would cost reads. */
  private async arrival(view: View) {
    if (view.settled) return;
    let look = () => {};
    const arrived = new Promise<void>((resolve) => {
      look = () => {
        if (view.settled) resolve();
      };
    });
    view.watchers.add(look);
    await Promise.race([arrived, pause(patience)]);
    view.watchers.delete(look);
    this.settleDown(view);
  }
  private async load(view: View, ask: (store: Documents) => Promise<BaseDocument[]>, age: number) {
    if (view.stop && age > 0) {
      await this.arrival(view);
      if (view.shown) return view.shown;
    }
    if (view.shown && age > 0 && Date.now() - view.at < age) return view.shown;
    view.loading ??= this.source
      .then(ask)
      .then((rows) => {
        view.rows = rows;
        view.at = view.heard = Date.now();
        this.catchUp(view);
        this.render(view);
      })
      .finally(() => {
        view.loading = undefined;
      });
    if (!view.shown || age === 0) await view.loading;
    // A slow connection must not hold up a page that already has something to show.
    else await Promise.race([view.loading.catch(() => {}), pause(patience)]);
    return view.shown ?? [];
  }
  async page<T extends BaseDocument>(
    path: string,
    filter: Filter = {},
    after?: string,
    size = 50,
    maxAge = 10_000,
    order?: Order,
  ) {
    const view = this.view({ path, filter, size, after, order });
    const ask = (store: Documents) => store.page(path, filter, after, size, undefined, order);
    return (await this.load(view, ask, maxAge)) as T[];
  }
  /** Answers of `isShort`, so several totals on one page ask once. */
  private short = new Map<string, { at: number; answer: Promise<boolean> }>();
  /**
   * Whether a list is so short that reading all of it costs next to nothing. Asking costs one read.
   * Without a connection the answer is no.
   */
  isShort(path: string) {
    const known = this.short.get(path);
    if (known && Date.now() - known.at < linger) return known.answer;
    const answer = this.source
      .then((store) => store.count?.(path, {}))
      .then((n) => n !== undefined && n <= shortest)
      .catch(() => false);
    this.short.set(path, { at: Date.now(), answer });
    return answer;
  }
  /**
   * Every document of a list. Costs nothing when this device already follows it. Rejects when some are
   * missing and cannot be fetched now, because a total made from part of a list is wrong.
   */
  async all<T extends BaseDocument>(path: string, age = 300_000, patience = 15_000): Promise<T[]> {
    await this.remembered;
    const query = { path, whole: true };
    const view = this.view(query);
    if (!view.mirror?.complete && !view.stop) {
      // A total needs the list once. Listening on would cost another read for every module.
      const run = this.source.then((store) => view.mirror?.gather(store, path));
      await Promise.race([run, view.mirror?.arrival(patience)]);
      await view.mirror?.arrival(patience);
    } else if (view.stop || Date.now() - view.at > age) {
      const stop = this.follow(query, () => {});
      try {
        if (!view.mirror?.complete) await view.mirror?.arrival(patience);
        // Kept from an earlier visit: a moment for what is new, and never longer.
        else await this.arrival(view);
      } finally {
        stop();
      }
    }
    return (view.shown ?? []) as T[];
  }
  async read<T extends BaseDocument>(path: string, maxAge = 10_000) {
    const [dir, id] = cut(path);
    if (maxAge > 0)
      for (const view of this.views.values()) {
        if (view.path !== dir || !view.stop || !view.settled) continue;
        const row = view.shown?.find((r) => r.id === id);
        if (row) return row as T;
        if (view.mirror?.complete && !Object.keys(view.filter).length) return null;
        const { id: only, ...rest } = view.filter;
        if (only === id && !Object.keys(rest).length) return null;
      }
    const view = this.view({ path: dir, filter: { id }, size: 1 }, `doc:${path}`);
    const ask = async (store: Documents) => {
      const doc = await store.read(path);
      return doc ? [doc] : [];
    };
    const answer = this.load(view, ask, maxAge);
    if (maxAge > 0 && this.find(path)) {
      // A copy from an earlier visit is there already. The server gets a moment to improve on it.
      await Promise.race([answer.catch(() => {}), pause(patience)]);
      return this.find<T>(path) ?? null;
    }
    return ((await answer)[0] as T | undefined) ?? null;
  }
  async trash<T extends BaseDocument>(path: string, size = 50) {
    return (await this.source).trash<T>(path, size);
  }

  // ---- Writing ----

  private touches(view: View, change: Change) {
    const [dir, id] = cut(change.path);
    return view.path === dir && (!view.key.startsWith('doc:') || view.filter.id === id);
  }
  /** How often something beside the lists changed here: a ledger, a log or a month of marks. */
  noted = 0;
  private listeners = new Set<() => void>();
  onNote(tell: () => void) {
    this.listeners.add(tell);
    return () => {
      this.listeners.delete(tell);
    };
  }
  /** Records of a list reach the screen with the list. Whoever adds up the rest has to be told. */
  private note({ changes }: Posted) {
    if (changes.every((c) => /\/items\/[^/]+$/.test(c.path))) return;
    this.noted++;
    for (const tell of [...this.listeners]) tell();
  }
  /** Puts a change on top of everything shown here. */
  private hold(post: Posted) {
    this.waiting.set(post, Promise.resolve());
    const touched = new Set<View>();
    for (const change of post.changes)
      for (const view of this.views.values())
        if (this.touches(view, change)) {
          view.ahead.push({ change, post });
          touched.add(view);
        }
    for (const view of touched) this.render(view);
    this.note(post);
    return post;
  }
  post(changes: Change[]) {
    const post = this.hold({ changes, before: changes.map((c) => this.find(c.path) ?? null) });
    // Already on screen, so from here on it must survive anything, even the page closing right now.
    const kept = stash('records', this.uid, post);
    const sent = this.inTurn(post, kept).then(
      () => this.land(post),
      (error) => {
        this.withdraw(post);
        this.report.refused(error, changes);
      },
    );
    this.waiting.set(post, sent);
  }
  /**
   * Waits for the store and shows nothing early. For changes other people depend on: joining,
   * approving, sealing, and answers that open only once the server has them.
   */
  async write(changes: Change[]) {
    const post: Posted = { changes, before: [] };
    // A guarded save compares revisions with the server, so quick changes to the record go first.
    const paths = new Set(changes.map((c) => c.path));
    await Promise.all(
      [...this.waiting].flatMap(([p, sent]) =>
        p.changes.some((c) => paths.has(c.path)) ? [sent] : [],
      ),
    );
    const kept = this.open ? '' : stash('records', this.uid, post);
    await this.send(post, kept, (store, later) => store.write(changes, later));
    for (const view of this.views.values()) {
      const mine = changes.filter((change) => this.touches(view, change));
      if (!mine.length) continue;
      for (const change of mine) view.ahead.push({ change, post });
      this.land(post, view);
      // Screens that wait for the confirmation look again, even when the rows read the same.
      if (view.shown) view.shown = [...view.shown];
      this.render(view, true);
    }
  }
  async remove(paths: string[]) {
    const store = await this.source;
    await store.remove?.(paths);
    for (const path of paths)
      for (const view of this.views.values()) {
        if (!this.touches(view, { path } as Change)) continue;
        view.rows = view.rows?.filter((r) => r.id !== cut(path)[1]);
        this.render(view);
      }
  }
  /**
   * Changes to one record go one after the other. The rules only count revisions, so a second change
   * would be taken where the first was refused, and with it what someone else wrote would be gone.
   */
  private inTurn(post: Posted, kept: string) {
    const paths = post.changes.filter(entire).map((c) => c.path);
    const ahead = kept ? paths.flatMap((path) => this.lanes.get(path) ?? []) : [];
    let decided = () => {};
    const lane = new Promise<void>((resolve) => {
      decided = resolve;
    });
    for (const path of paths) this.lanes.set(path, lane);
    void lane.then(() => {
      for (const path of paths) if (this.lanes.get(path) === lane) this.lanes.delete(path);
    });
    const go = () =>
      this.send(post, kept, (store, later) => this.deliver(store, post, later), decided);
    if (!ahead.length) return go();
    if (!navigator.onLine) this.report.status('offline');
    return Promise.all(ahead).then(go);
  }
  /** The server took the change into its queue without an answer, and has now refused it after all. */
  private async again(post: Posted, kept: string) {
    this.doubt();
    this.hold(post);
    const store = this.open ?? (await this.source);
    await this.resend(store, kept, post);
  }
  private async send(
    post: Posted,
    kept: string,
    deliver: (store: Documents, later: Later) => Promise<void>,
    decided = () => {},
  ) {
    this.flying++;
    this.report.status('syncing');
    let failed = true;
    let late: Promise<void> | undefined;
    const risky = post.changes.some((c, i) => entire(c) && post.before[i]);
    try {
      const store = this.open ?? (await this.source);
      const delivery = deliver(store, (decision) => {
        late = decision;
      });
      const first = post.changes[0];
      // What someone else may have changed as well stays here until the server has decided.
      if (kept && first && !risky)
        void store.saved?.(first.path).then(
          (safe) => safe && unstash(kept),
          () => {},
        );
      await delivery;
      failed = false;
    } finally {
      if (late) {
        const settled = () => unstash(kept);
        void late
          .then(settled, (error) => {
            if (risky) return this.again(post, kept);
            settled();
            lateWrites.failed(error);
          })
          .then(decided, decided);
        if (!risky) unstash(kept);
      } else {
        unstash(kept);
        decided();
      }
      this.flying--;
      if (failed) this.report.status('error');
      else if (!this.flying) this.report.status(navigator.onLine ? 'synced' : 'offline');
    }
  }
  /**
   * The rules take a record only one revision ahead. This device may start from an older copy, so a
   * refusal is checked against the newest one and the same edit is made again on top of it.
   */
  private async deliver(store: Documents, post: Posted, later?: Later) {
    for (let attempt = 0; ; attempt++)
      try {
        return await store.write(post.changes, later);
      } catch (error) {
        if (attempt === 2 || error instanceof RevisionConflict) throw error;
        if (!(await this.redo(store, post).catch(() => false))) throw error;
      }
  }
  private async redo(store: Documents, post: Posted) {
    let moved = false;
    for (const [i, change] of post.changes.entries()) {
      const before = post.before[i];
      if (!before || change.mergeKey || change.add || change.baseRevision !== undefined) continue;
      const newest = await store.read(change.path);
      if (!newest || newest.revision + 1 === change.data.revision) continue;
      // Clocks differ between devices, so only an identical stamp proves this edit is in there.
      const { revision, updatedAt } = change.data;
      if (newest.revision === revision && newest.updatedAt === updatedAt) continue;
      const { next, clashes } = rebase(before, change.data, newest);
      if (change.careful && clashes.length) {
        // Words of two people. Neither may vanish without being told, so this person decides.
        this.report.clashed?.({ ...change, data: next }, newest);
        change.data = rebase(before, change.data, newest, true).next;
      } else change.data = next;
      post.before[i] = newest;
      moved = true;
    }
    if (moved)
      for (const view of this.views.values())
        if (view.ahead.some((a) => a.post === post)) this.render(view);
    return moved;
  }
  private land(post: Posted, only?: View) {
    this.waiting.delete(post);
    for (const view of only ? [only] : this.views.values()) {
      const mine = view.ahead.filter((a) => a.post === post);
      if (!mine.length) continue;
      for (const a of mine) a.landed = true;
      // An answer still on the way may have been given before this change. It is kept until then.
      if (!view.rows || view.loading) continue;
      this.catchUp(view);
      this.render(view);
    }
  }
  private withdraw(post: Posted) {
    this.waiting.delete(post);
    for (const view of this.views.values()) {
      if (!view.ahead.some((a) => a.post === post)) continue;
      view.ahead = view.ahead.filter((a) => a.post !== post);
      this.render(view);
    }
    this.note(post);
  }
  /** Sending something twice is harmless: the rules refuse a repeat. Only a real loss is reported. */
  private async resend(store: Documents, key: string, post: Posted) {
    try {
      for (let sure = false; !sure; ) {
        let late: Promise<void> | undefined;
        await this.deliver(store, post, (decision) => {
          late = decision;
        });
        // Queued without an answer. Refused after all, it is made again on the newest copy.
        sure = await (late ?? Promise.resolve()).then(
          () => true,
          () => false,
        );
      }
      this.land(post);
    } catch (error) {
      const first = post.changes[0];
      const row = first && (await store.read(first.path).catch(() => null));
      this.withdraw(post);
      if (first && !included(row ?? undefined, first)) this.report.refused(error, post.changes);
    } finally {
      unstash(key);
    }
  }

  // ---- Starting over ----

  /** A queued change was refused after all. Answers built on it are asked for again. */
  doubt() {
    for (const view of this.views.values()) {
      if (!view.stop) view.at = view.heard = 0;
      view.mirror?.doubt();
    }
  }
  /** After a restore everything may have changed behind this copy. */
  refresh() {
    this.known.clear();
    this.shelf.dropLists();
    for (const [key, view] of this.views) {
      this.disconnect(view);
      view.at = view.heard = 0;
      view.mirror?.reset();
      view.shelved = undefined;
      if (view.watchers.size) this.connect(view);
      else if (!view.ahead.length && !view.loading) this.views.delete(key);
    }
  }
  /** Signing out leaves nothing readable on this device. */
  async close(erase: boolean) {
    this.closed = true;
    for (const view of this.views.values()) this.disconnect(view);
    this.views.clear();
    this.known.clear();
    if (erase) await this.shelf.destroy();
  }
}
