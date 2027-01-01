import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import type { RouteHandlerCallback } from 'workbox-core';

/**
 * The newest page wins when it arrives within a moment. Otherwise the kept one opens, together with
 * the code it was released with, and the newer release takes over on the next visit.
 * This runs inside the service worker as text, so it can use nothing from outside itself.
 */
const openPage: RouteHandlerCallback = async ({ event, request }) => {
  const visit = event as typeof event & { preloadResponse?: Promise<Response | undefined> };
  const fresh = (async () => (await visit.preloadResponse) || fetch(request))();
  visit.waitUntil(fresh.catch(() => {}));
  const kept = await caches.match('/index.html', { ignoreSearch: true });
  if (!kept) return fresh;
  const moment = new Promise<undefined>((resolve) => setTimeout(resolve, 250));
  const answer = await Promise.race([fresh.catch(() => undefined), moment]);
  return answer?.ok ? answer : kept;
};

/** What another app shares stays on this device: the words move into the part nobody is sent. */
const receiveShare: RouteHandlerCallback = async ({ request }) => {
  const sent = new URLSearchParams();
  try {
    for (const [name, value] of await request.formData())
      if (typeof value === 'string' && value) sent.set(name, value.slice(0, 2_000));
  } catch {
    // An empty capture line is still better than an error page.
  }
  return Response.redirect(`/capture#${sent}`, 303);
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.svg', 'icons/icon-512.svg'],
      manifest: {
        name: 'Trifena — Personal & Relational Life-OS',
        short_name: 'Trifena',
        description:
          'Calm, modular, plug-and-play personal & relational life-OS. Private by default, connected by consent.',
        theme_color: '#f8f7ef',
        background_color: '#f8f7ef',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        // Both open the capture line. Nothing is saved until the person confirms it.
        shortcuts: [
          { name: 'Capture a thought', short_name: 'Capture', url: '/capture' },
          { name: 'Today', url: '/' },
          { name: 'The River', url: '/river' },
        ],
        share_target: {
          action: '/capture',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { title: 'title', text: 'text', url: 'url' },
        },
        icons: [
          {
            src: '/icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigationPreload: true,
        globPatterns: ['**/*.{js,css,html,svg,woff2,webp}'],
        // A module someone has switched off never reaches their device, not even ahead of time.
        globIgnores: [
          'assets/plugin-*.js',
          'art/{,natural/,painting/}{letter,river,coast}-*.webp',
          'art/{,natural/,painting/}{bough,book,pair}.webp',
        ],
        // Both would answer a visit from the kept page without asking for a newer one first.
        navigateFallback: null,
        directoryIndex: null,
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname === '/capture',
            handler: receiveShare,
            method: 'POST',
          },
          // Keep the selected horizons, banks and lazy welcome illustrations as they appear.
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin &&
              /^\/art\/((natural|painting)\/)?((letter|river|coast)-[a-z-]+|bough|book|pair)\.webp$/.test(
                url.pathname,
              ),
            handler: 'CacheFirst',
            options: { cacheName: 'prints-v1', expiration: { maxEntries: 20 } },
          },
          {
            urlPattern: ({ request, sameOrigin, url }) =>
              sameOrigin &&
              request.mode === 'navigate' &&
              // `/__/` is where Firebase keeps its sign-in pages. The kept page is not one of them.
              !/^\/(api\/|healthz$|__\/)/.test(url.pathname),
            handler: openPage,
          },
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && /^\/assets\/.+\.(js|css)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'code-v2',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 86_400 },
              plugins: [
                {
                  // Hashed names never change, so a wrong answer kept here would stay wrong.
                  cacheWillUpdate: async ({ response }) =>
                    response.status === 200 &&
                    /javascript|css/.test(response.headers.get('content-type') ?? '')
                      ? response
                      : null,
                },
              ],
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
      '@core': path.resolve(__dirname, 'src/core'),
      '@adapters': path.resolve(__dirname, 'src/adapters'),
      '@plugins': path.resolve(__dirname, 'src/plugins'),
    },
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        chunkFileNames(chunk) {
          const own = chunk.moduleIds.filter((id) => id.includes('/src/plugins/'));
          // The manifests and the small files they need are part of the workspace. Named after a
          // module, it would be left out of what is kept for a start without a connection.
          const plugin = own.some((id) => id.endsWith('/manifest.ts'))
            ? undefined
            : own[0]?.split('/src/plugins/')[1]?.split('/')[0];
          return plugin ? `assets/plugin-${plugin}-[name]-[hash].js` : 'assets/[name]-[hash].js';
        },
        manualChunks(id) {
          if (id.includes('commonjsHelpers') || id.includes('node_modules/tslib')) return 'common';

          if (
            id.includes('node_modules/@firebase/firestore') ||
            id.includes('node_modules/firebase/firestore')
          ) {
            return 'firebase-firestore';
          }
          if (id.includes('node_modules/@firebase') || id.includes('node_modules/firebase')) {
            return 'firebase-core-auth';
          }
          if (id.includes('node_modules/@radix-ui') || id.includes('node_modules/cmdk')) {
            return 'ui-primitives';
          }
          if (id.includes('node_modules/@tanstack')) return 'tanstack';
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/healthz': 'http://127.0.0.1:8080',
    },
  },
});
