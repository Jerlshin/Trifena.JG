/** What the worker decides, apart from the worker itself, so that it can be tested. */

/** The name of a part without the hash that changes with its contents. */
const stem = (url: string) => url.replace(/^.*\//, '').replace(/-[\w-]{8}\.(js|css)$/, '.$1');

/** Code of one module. It is never fetched ahead of time, because the module may be switched off. */
export const isRoom = (url: string) => /(?:^|\/)assets\/plugin-/.test(url);

/**
 * The parts of a new release that stand where parts this device already uses stood. They are fetched
 * before the release takes over, so the first visit after an update is as quick as any other. Parts
 * of modules nobody opened here are not among them.
 */
export function successors(kept: readonly string[], release: readonly string[]) {
  const used = new Set(kept.map(stem));
  const here = new Set(kept.map((url) => url.replace(/^.*\//, '')));
  return release.filter((url) => used.has(stem(url)) && !here.has(url.replace(/^.*\//, '')));
}

/** A script that is not one: gone from the host, or the page itself under the name of a script. */
export function isGone({ status, ok, headers }: Pick<Response, 'status' | 'ok' | 'headers'>) {
  return status === 404 || (ok && !/javascript|css/.test(headers.get('content-type') ?? ''));
}

/** Where a page notes its one automatic reload. */
export const slot = 'trifena.recovered';
/** Counts, on the page, the parts that are fetched before anyone has asked for them. */
export const ahead = 'trifenaAhead';

/** The first script of a page. Its hashed name says which release the page is from. */
export const entryOf = (html: string) =>
  /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(html)?.[1] ?? '';

/**
 * Sent in place of a script that no longer exists. Some pages cannot help themselves: releases from
 * before they learned to, and a page whose very first script is missing.
 *
 * A page older than `current`, the release this worker keeps, reloads into that one. Nothing has to
 * be dropped, and it happens once for each release, whatever went wrong before. Any other page lets go
 * of the code on the device and asks the host, once in ten minutes. After that it fails like any other
 * script, and the page says so in plain words.
 *
 * While a page fetches parts ahead of time it is left alone. Nobody is waiting for those.
 */
export const mend = (
  current: string,
) => `if (globalThis.${ahead}) throw new TypeError('Importing a module script failed.');
const slot = ${JSON.stringify(slot)};
const current = ${JSON.stringify(current)};
const build = document.querySelector('script[type="module"][src]')?.src ?? '';
const older = !!current && !build.endsWith(current);
let again = true;
try {
  const last = JSON.parse(sessionStorage.getItem(slot) ?? 'null');
  again = older
    ? last?.to === current
    : !!last && Date.now() - last.at < (last.build === build ? 600000 : 10000);
  const to = older ? current : last?.to;
  if (!again) sessionStorage.setItem(slot, JSON.stringify({ build, at: Date.now(), to }));
} catch {}
if (!again) {
  const drop = async () => {
    for (const name of await caches.keys()) await caches.delete(name);
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  };
  const pause = new Promise((resolve) => setTimeout(resolve, 1500));
  if (!older) await Promise.race([drop().catch(() => {}), pause]);
  location.reload();
  await new Promise(() => {});
}
throw new TypeError('Importing a module script failed.');
`;
