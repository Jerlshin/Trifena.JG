import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { cut, forget, named } from './vite.parts';

export default defineConfig({
  plugins: [
    { name: 'parts', buildStart: forget },
    react(),
    tailwindcss(),
    VitePWA({
      // Our own worker, in `src/worker/sw.ts`. The app registers it once its first page is there.
      strategies: 'injectManifest',
      srcDir: 'src/worker',
      filename: 'sw.ts',
      injectRegister: false,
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
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,woff2,webp}'],
        // A device asks for the prints it shows and no others.
        globIgnores: [
          'art/{,natural/,painting/}{letter,river,coast}-*.webp',
          'art/{,natural/,painting/}{bough,book,pair}.webp',
        ],
        // A hashed name already says which version it is.
        dontCacheBustURLsMatching: /^assets\//,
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
        chunkFileNames: named,
        manualChunks: cut,
        onlyExplicitManualChunks: true,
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
