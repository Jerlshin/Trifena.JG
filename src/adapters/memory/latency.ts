import type { Documents } from '@core/data/documents';
import type { AuthAdapter, DataRuntime, DataStore } from '@core/data/types';

/**
 * A distant server for the local sandbox. Tests set `trifenaLatency` before the app starts, in
 * milliseconds for one round trip. `Infinity` is a server that never answers.
 */
export function sandboxLatency(): number {
  return Number(Reflect.get(globalThis, 'trifenaLatency') ?? 0);
}
const travel = (ms: number) =>
  new Promise<void>((resolve) => {
    if (Number.isFinite(ms)) setTimeout(resolve, ms);
  });
function farDocuments(near: Documents, trip: number): Documents {
  const ask = async <T>(run: () => Promise<T>) => {
    await travel(trip / 2);
    const answer = await run();
    await travel(trip / 2);
    return answer;
  };
  /** A listener whose question and answers each travel half the way. */
  const later = <T>(
    receive: (docs: T[], settled: boolean) => void,
    open: (send: (docs: T[], settled: boolean) => void) => (() => void) | undefined,
  ) => {
    let live = true;
    let stop: (() => void) | undefined;
    void travel(trip / 2).then(() => {
      if (!live) return;
      stop = open((docs, settled) => {
        void travel(trip / 2).then(() => {
          if (live) receive(docs, settled);
        });
      });
    });
    return () => {
      live = false;
      stop?.();
    };
  };
  return {
    read: (path) => ask(() => near.read(path)),
    page: (path, filter, after, size, age, order) =>
      ask(() => near.page(path, filter, after, size, age, order)),
    sweep:
      near.sweep && ((path, after) => ask(async () => (await near.sweep?.(path, after)) ?? [])),
    count:
      near.count && ((path, stretch) => ask(async () => (await near.count?.(path, stretch)) ?? 0)),
    changes:
      near.changes &&
      ((path, since, receive, closed) =>
        later(receive, (send) => near.changes?.(path, since, send, closed))),
    trash: (path, size) => ask(() => near.trash(path, size)),
    write: (changes) => ask(() => near.write(changes)),
    remove: (paths) => ask(async () => near.remove?.(paths)),
    watch: (path, filter, receive, size, after, order) =>
      later(receive, (send) => near.watch(path, filter, send, size, after, order)),
  };
}
function farStore(near: DataStore, trip: number): DataStore {
  const documents = farDocuments(near.documents, trip);
  return new Proxy(near, {
    get(target, name) {
      if (name === 'documents') return documents;
      const value = Reflect.get(target, name) as unknown;
      if (typeof value !== 'function') return value;
      return async (...args: unknown[]) => {
        await travel(trip);
        return value.apply(target, args) as unknown;
      };
    },
  });
}
function farAuth(near: AuthAdapter, trip: number): AuthAdapter {
  return {
    mode: near.mode,
    getCurrentUser: () => near.getCurrentUser(),
    signInWithGoogle: () => near.signInWithGoogle(),
    signOut: () => near.signOut(),
    subscribe(listener) {
      let stop: (() => void) | undefined;
      let live = true;
      void travel(trip).then(() => {
        if (live) stop = near.subscribe(listener);
      });
      return () => {
        live = false;
        stop?.();
      };
    },
  };
}
export function distant({ auth, store }: DataRuntime): DataRuntime {
  const trip = sandboxLatency();
  return trip ? { auth: farAuth(auth, trip), store: farStore(store, trip) } : { auth, store };
}
