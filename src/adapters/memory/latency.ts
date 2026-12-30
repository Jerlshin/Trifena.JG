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
  return {
    read: (path) => ask(() => near.read(path)),
    page: (path, filter, after, size) => ask(() => near.page(path, filter, after, size)),
    trash: (path, size) => ask(() => near.trash(path, size)),
    write: (changes) => ask(() => near.write(changes)),
    remove: (paths) => ask(async () => near.remove?.(paths)),
    watch(path, filter, receive, size, after) {
      let live = true;
      let stop: (() => void) | undefined;
      void travel(trip / 2).then(() => {
        if (!live) return;
        stop = near.watch(
          path,
          filter,
          (docs: Parameters<typeof receive>[0], settled) => {
            void travel(trip / 2).then(() => {
              if (live) receive(docs, settled);
            });
          },
          size,
          after,
        );
      });
      return () => {
        live = false;
        stop?.();
      };
    },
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
