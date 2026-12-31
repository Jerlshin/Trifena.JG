import type { Filter } from '@core/data/documents';
import type { LocalDocuments, Query } from '@core/data/local';
import { NotHereYet } from '@core/plugins/live';
import type { BaseDocument } from '@shared/schemas/base';

/** One question a room asked, and when the server last answered it. Zero when that is not known. */
export interface Asked {
  query: Query;
  heard: number;
}
const cut = (path: string) => {
  const slash = path.lastIndexOf('/');
  return [path.slice(0, slash), path.slice(slash + 1)] as const;
};
const month = /^\d{4}-\d{2}$/;

/** Asks the server once and keeps the answer on this device. False when there was none in time. */
export function hear(repo: LocalDocuments, query: Query, patience = 5_000) {
  return new Promise<boolean>((resolve) => {
    let stop = () => {};
    const end = (answered: boolean) => {
      clearTimeout(timer);
      stop();
      resolve(answered);
    };
    const timer = setTimeout(() => end(false), patience);
    const look = () => {
      if (repo.rows(query).settled) end(true);
    };
    stop = repo.follow(query, look);
    look();
  });
}

/**
 * The store as this device holds it, for a page that adds up many rooms at once. What the server has
 * answered before is taken as it is, and `asked` says for each room how old that is, so the page can
 * tell. A month or a log this device never asked for costs one read, as long as `reads` lasts. After
 * that, and for whole lists, the room is told that something is not here yet.
 */
export function atHand(
  repo: LocalDocuments,
  {
    reads,
    keepFrom = '',
  }: { reads: number /** Months before this one are not worth keeping. */; keepFrom?: string },
) {
  let left = reads;
  const running = new Map<string, Promise<boolean>>();
  const short = new Set<string>();
  const asked = new Map<string, Map<string, Asked>>();
  /** Two questions for the same thing at the same moment are one read. */
  const once = (key: string, ask: () => Promise<boolean>) => {
    const known = running.get(key);
    if (known) return known;
    if (left <= 0) return Promise.resolve(false);
    left--;
    const run = ask().catch(() => false);
    running.set(key, run);
    return run;
  };
  function room(id: string): LocalDocuments {
    const mine = asked.get(id) ?? new Map<string, Asked>();
    asked.set(id, mine);
    const met = (query: Query) =>
      void mine.set(JSON.stringify(query), { query, heard: repo.heard(query) });
    /** The answer from this device, or from the server when it never gave one. */
    async function answer(query: Query) {
      await repo.remembered;
      const whole = { path: query.path, whole: true };
      if (repo.holds(query.path)) {
        const { rows = [] } = repo.rows(whole);
        met(whole);
        const { filter = {}, after = '', size = 50 } = query;
        if (Object.keys(filter).every((name) => name === 'id'))
          return rows
            .filter((r) => (filter.id === undefined || r.id === filter.id) && r.id > after)
            .slice(0, size);
      }
      if (!repo.heard(query)) {
        const { id: only } = query.filter ?? {};
        const old = typeof only === 'string' && month.test(only) && only < keepFrom;
        const { path, filter, after, size } = query;
        const came = await once(JSON.stringify(query), () =>
          // A far month is looked at once in a while. On the shelf it would push out what is needed.
          old ? repo.page(path, filter, after, size, 0).then(() => true) : hear(repo, query),
        );
        if (!came && !repo.rows(query).rows)
          throw new NotHereYet('This is not on this device yet.');
      }
      met(query);
      return repo.rows(query).rows ?? [];
    }
    const own: Partial<LocalDocuments> = {
      async read<T extends BaseDocument>(path: string) {
        // The rates of a day belong to everyone and are asked for once a day anyway.
        if (path.startsWith('fxRates/')) return repo.read<T>(path);
        const [dir, name] = cut(path);
        const rows = await answer({ path: dir, filter: { id: name }, size: 1 });
        return (rows.find((r) => r.id === name) as T | undefined) ?? null;
      },
      async page<T extends BaseDocument>(
        path: string,
        filter: Filter = {},
        after?: string,
        size = 50,
      ) {
        return (await answer({ path, filter, size, after })) as T[];
      },
      /** One read says whether a list is so short that it can be fetched along with it. */
      async isShort(path: string) {
        await repo.remembered;
        const is = await once(`count ${path}`, () => repo.isShort(path));
        if (is) short.add(path);
        return is;
      },
      async all<T extends BaseDocument>(path: string) {
        await repo.remembered;
        const query = { path, whole: true };
        if (!repo.holds(path)) {
          if (!short.has(path)) throw new NotHereYet('This list has not fully arrived yet.');
          await repo.all(path);
        }
        met(query);
        return (repo.rows<T>(query).rows ?? []) as T[];
      },
    };
    return new Proxy(repo, {
      get(target, name) {
        const mineToo = Reflect.get(own, name);
        if (mineToo) return mineToo;
        const value = Reflect.get(target, name, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }
  return { room, asked, spent: () => reads - left };
}
