import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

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
        globIgnores: ['assets/plugin-*.js'],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/plugin-.*\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'enabled-code', expiration: { maxEntries: 120 } },
          },
        ],
        globPatterns: ['**/*.{js,css,html,svg,woff2,webp}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/healthz$/],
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
          const plugin = chunk.moduleIds
            .find((id) => id.includes('/src/plugins/') && !id.endsWith('/manifest.ts'))
            ?.split('/src/plugins/')[1]
            ?.split('/')[0];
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
