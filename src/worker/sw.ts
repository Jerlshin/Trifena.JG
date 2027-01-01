import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { addRoute, cleanupOutdatedCaches, matchPrecache, precache } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { entryOf, isGone, isRoom, mend, successors } from './keep';

declare const self: ServiceWorkerGlobalScope;

/** Every file of this release. The code of modules is listed but only fetched once it is used. */
const release = self.__WB_MANIFEST as { url: string; revision: string | null }[];
const rooms = release.map(({ url }) => url).filter(isRoom);

void self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precache(release.filter(({ url }) => !isRoom(url)));

const code = new CacheFirst({
  cacheName: 'code-v2',
  plugins: [
    new ExpirationPlugin({
      maxEntries: 240,
      maxAgeSeconds: 60 * 86_400,
      purgeOnQuotaError: true,
    }),
    // Hashed names never change, so a wrong answer kept here would stay wrong.
    {
      cacheWillUpdate: async ({ response }) => (response.ok && !isGone(response) ? response : null),
    },
  ],
});
/** The modules someone uses come along before the release takes over. A slow line never blocks it. */
async function bringRooms(event: ExtendableEvent) {
  const kept = await (await caches.open('code-v2')).keys();
  const jobs = successors(
    kept.map((request) => request.url),
    rooms,
  ).map(async (url) => {
    const [, kept] = code.handleAll({ event, request: new Request(`/${url}`) });
    await kept;
  });
  await Promise.race([
    Promise.allSettled(jobs),
    new Promise((resolve) => setTimeout(resolve, 20_000)),
  ]);
}
self.addEventListener('install', (event) => event.waitUntil(bringRooms(event).catch(() => {})));

async function settleIn() {
  // An earlier worker asked for the page from both sides. That answer would now go to waste.
  await self.registration.navigationPreload?.disable().catch(() => {});
  // Only releases from before 31 December 2026 had this. Their pages cannot recover from a missing
  // part by themselves, so they move to this release now instead of failing at the next press.
  if (!(await caches.delete('enabled-code'))) return;
  await self.clients.claim();
  // Not awaited: the page is answered by this worker, which is ready only after this has ended.
  for (const client of await self.clients.matchAll({ type: 'window' }))
    void client.navigate(client.url).catch(() => {});
}
self.addEventListener('activate', (event) => event.waitUntil(settleIn()));

/** What another app shares stays on this device: the words move into the part nobody is sent. */
registerRoute(
  ({ sameOrigin, url }) => sameOrigin && url.pathname === '/capture',
  async ({ request }) => {
    const sent = new URLSearchParams();
    try {
      for (const [name, value] of await request.formData())
        if (typeof value === 'string' && value) sent.set(name, value.slice(0, 2_000));
    } catch {
      // An empty capture line is still better than an error page.
    }
    return Response.redirect(`/capture#${sent}`, 303);
  },
  'POST',
);

/**
 * The page opens from this device, together with the code it was released with, and waits for
 * nobody. The browser looks for a newer worker on every visit. Once one is here, `renewal.ts` moves
 * the page on at a moment when nobody notices, or the next visit does.
 */
registerRoute(
  ({ request, sameOrigin, url }) =>
    sameOrigin &&
    request.mode === 'navigate' &&
    // `/__/` is where Firebase keeps its sign-in pages. The kept page is not one of them.
    !/^\/(api\/|healthz$|__\/)/.test(url.pathname),
  async ({ request, url }) => {
    if (url.searchParams.has('fresh')) {
      // The way out of a page that never starts. See `index.html`.
      await Promise.all((await caches.keys()).map((name) => caches.delete(name)));
      await self.registration.unregister();
      return fetch(request);
    }
    return (await matchPrecache('/index.html')) ?? fetch(request);
  },
);

registerRoute(
  ({ sameOrigin, url }) => sameOrigin && /^\/assets\/.+\.(js|css)$/.test(url.pathname),
  async ({ event, request, url }) => {
    const kept = await matchPrecache(url.pathname);
    if (kept) return kept;
    const answer = await code.handle({ event, request });
    if (request.destination !== 'script' || !isGone(answer)) return answer;
    const page = await (await matchPrecache('/index.html'))?.text();
    return new Response(mend(entryOf(page ?? '')), {
      headers: { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' },
    });
  },
);

// Keep the selected horizons, banks and lazy welcome illustrations as they appear.
registerRoute(
  ({ sameOrigin, url }) =>
    sameOrigin &&
    /^\/art\/((natural|painting)\/)?((letter|river|coast)-[a-z-]+|bough|book|pair)\.webp$/.test(
      url.pathname,
    ),
  new CacheFirst({
    cacheName: 'prints-v1',
    plugins: [new ExpirationPlugin({ maxEntries: 20, purgeOnQuotaError: true })],
  }),
);
addRoute({ directoryIndex: '', cleanURLs: false });
