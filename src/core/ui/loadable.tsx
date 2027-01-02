import { fetchAhead, fetchCode } from '@core/recovery';
import { type ComponentType, type ReactNode, useEffect, useReducer } from 'react';

type Loader<P> = () => Promise<{ default: ComponentType<P> }>;
export type Loadable<P> = ComponentType<P & { waiting?: ReactNode }> & {
  preload: () => Promise<void>;
  /** Fetched before anyone asks. Says whether the code is here, and leaves the page alone if not. */
  ahead: () => Promise<boolean>;
};
/**
 * A view whose code loads on demand. It draws at once when the code is already here, and a failed
 * load can be tried again. It shows `waiting` itself instead of suspending, because React keeps a
 * suspended placeholder on screen for 300 ms even when the code arrives after ten.
 */
export function loadable<P extends object>(load: Loader<P>): Loadable<P> {
  let View: ComponentType<P> | undefined;
  let job: Promise<void> | undefined;
  let failure: { error: unknown } | undefined;
  const preload = () => {
    job ??= fetchCode(load).then(
      (module) => {
        View = module.default;
      },
      (error) => {
        failure = { error };
        // Long enough for the boundary to show it, short enough that a later visit asks again.
        setTimeout(() => {
          failure = undefined;
          job = undefined;
        }, 400);
      },
    );
    return job;
  };
  function Loaded({ waiting = null, ...props }: P & { waiting?: ReactNode }) {
    const [, redraw] = useReducer((n: number) => n + 1, 0);
    useEffect(() => {
      if (View) return;
      let here = true;
      void preload().then(() => here && redraw());
      return () => {
        here = false;
      };
    }, []);
    if (View) return <View {...(props as unknown as P)} />;
    if (failure) throw failure.error;
    // Asked for while drawing, so the request does not wait for the page to be painted first.
    void preload();
    return waiting;
  }
  Loaded.preload = preload;
  Loaded.ahead = async () => {
    View ??= (await fetchAhead(load))?.default;
    return !!View;
  };
  return Loaded;
}
