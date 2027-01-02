import { forgetBoot } from '@core/data/boot';
import { ahead, slot } from '../../worker/keep';

/**
 * Code is loaded in parts. After a release an open tab can ask for a part that no longer exists, and
 * a weak connection can drop one halfway. Both are recoverable, and neither is the person's fault.
 */
const missing =
  /dynamically imported module|importing a module script failed|unable to preload css|ChunkLoadError|loading (css )?chunk|valid JavaScript MIME type|module script/i;
export function isCodeError(error: unknown) {
  return error instanceof Error && missing.test(`${error.name} ${error.message}`);
}
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Lets go of downloaded code only. Records, drafts and unsent changes are kept elsewhere. */
export async function dropCode() {
  const jobs: Promise<unknown>[] = [];
  if ('caches' in globalThis)
    jobs.push(caches.keys().then((names) => Promise.all(names.map((name) => caches.delete(name)))));
  if ('serviceWorker' in navigator)
    jobs.push(
      navigator.serviceWorker
        .getRegistrations()
        .then((all) => Promise.all(all.map((registration) => registration.unregister()))),
    );
  // Storage that hangs must not keep someone on an error page.
  await Promise.race([Promise.allSettled(jobs), pause(1_500)]);
}
/** A page on its way out drops what it was loading. That is no reason to recover from anything. */
let leaving = false;
addEventListener('pagehide', () => {
  leaving = true;
});
addEventListener('pageshow', () => {
  leaving = false;
});
/** The first script of the page. Its hashed name says which release this is. */
const entry = () =>
  document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '';
/**
 * Whether the host answers right now. Nothing on this device may be dropped before that is known: a
 * page that reloads over a dead line has no code left to start from. The worker never answers for
 * this address itself.
 */
async function reachable() {
  if (!navigator.onLine) return false;
  try {
    const limit = AbortSignal.timeout(5_000);
    return (await fetch('/sw.js', { method: 'HEAD', cache: 'no-store', signal: limit })).ok;
  } catch {
    return false;
  }
}
/**
 * One automatic reload onto fresh code. A release that is itself broken would otherwise reload
 * forever, so the same release gets one chance in ten minutes.
 */
export async function recover() {
  if (leaving) return true;
  if (!(await reachable())) return false;
  const build = entry();
  try {
    const last = JSON.parse(sessionStorage.getItem(slot) ?? 'null') as {
      build: string;
      at: number;
      /** The release the worker moved this tab to. */
      to?: string;
    } | null;
    const since = last ? Date.now() - last.at : Number.POSITIVE_INFINITY;
    if (last && since < (last.build === build ? 600_000 : 10_000)) return false;
    sessionStorage.setItem(slot, JSON.stringify({ build, at: Date.now(), to: last?.to }));
  } catch {
    // Without this note there is nothing to stop a loop.
    return false;
  }
  await dropCode();
  location.reload();
  return true;
}
const handled = new WeakSet<Error>();
const pauses = [350, 1_200];
/** Loads code, tries a dropped connection again, and moves to the current release if a part is gone. */
export async function fetchCode<T>(load: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++)
    try {
      return await load();
    } catch (error) {
      if (!isCodeError(error)) throw error;
      handled.add(error as Error);
      // A phone between two cells is back within a second or two.
      if (attempt < pauses.length && navigator.onLine) {
        await pause(pauses[attempt] ?? 0);
        continue;
      }
      // The page is on its way out. Showing an error for its last moment would only alarm.
      if (await recover()) return new Promise<never>(() => {});
      throw error;
    }
}
/**
 * Loads code nobody has asked for yet. If it is missing, nothing happens: a page in use is never
 * reloaded for something its reader is not waiting for. Whoever opens it later gets `fetchCode`.
 */
export async function fetchAhead<T>(load: () => Promise<T>): Promise<T | undefined> {
  // The worker answers for a missing part as well, and looks here before it reloads anything.
  const page = globalThis as { [ahead]?: number };
  const mark = (by: number) => {
    page[ahead] = (page[ahead] ?? 0) + by;
  };
  mark(1);
  try {
    const code = await load();
    mark(-1);
    return code;
  } catch (error) {
    if (error instanceof Error) handled.add(error);
    // One missing part ends the import. WebKit still runs the answers to the others after that.
    setTimeout(mark, 1_000, -1);
    return undefined;
  }
}
/** Catches parts loaded without `fetchCode`, such as those a library asks for itself. */
export function watchForMissingCode() {
  const check = (error: unknown) =>
    setTimeout(() => {
      if (isCodeError(error) && !handled.has(error as Error)) void recover();
    });
  addEventListener('vite:preloadError', (event) => check(event.payload));
  addEventListener('unhandledrejection', (event) => check(event.reason));
}

function erase(name: string) {
  return new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
/**
 * Forgets what was kept to start faster and loads everything again. Drafts, unsent changes and the
 * queue of the store itself are never touched here.
 */
export async function clearAndReload() {
  forgetBoot();
  const copies = (async () => {
    const all = (await indexedDB.databases?.()) ?? [];
    const ours = all.flatMap(({ name }) => (name?.match(/^trifena_(rows|index)_/) ? [name] : []));
    await Promise.all(ours.map(erase));
  })().catch(() => {});
  await Promise.race([Promise.all([copies, dropCode()]), pause(2_000)]);
  location.reload();
}
export async function reloadFresh() {
  if (navigator.onLine) await dropCode();
  location.reload();
}
