import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CACHE_RULES, CSP_HEADER, createServerApp } from '../../server/app';

describe('Cloud Run Hono server (security headers, COOP/CSP & runtime config)', () => {
  let tmpDir = '';

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trifena-client-'));
    await fs.writeFile(
      path.join(tmpDir, 'index.html'),
      '<!doctype html><html><body>Trifena</body></html>',
    );
  });

  afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('says a missing script is missing instead of sending the page in its place', async () => {
    const app = createServerApp({ clientDistDir: tmpDir, env: {} });
    const gone = await app.request('/assets/plugin-money-Money-abcd1234.js');
    expect(gone.status).toBe(404);
    expect(gone.headers.get('cache-control')).toBe('no-store');
    const page = await app.request('/p/money');
    expect(page.status).toBe(200);
    expect(page.headers.get('cache-control')).toContain('no-cache');
  });

  it('serves GET /healthz with COOP same-origin-allow-popups and live Firebase CSP', async () => {
    const app = createServerApp({ clientDistDir: tmpDir, env: {} });
    const res = await app.request('/healthz');
    expect(res.status).toBe(200);
    expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');

    const csp = res.headers.get('content-security-policy') ?? '';
    for (const requiredOrigin of [
      'https://accounts.google.com',
      'https://apis.google.com',
      'https://*.firebaseapp.com',
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
      'https://firestore.googleapis.com',
      'https://lh3.googleusercontent.com',
      'https://api.frankfurter.dev',
      'https://cdn.jsdelivr.net',
    ]) {
      expect(csp).toContain(requiredOrigin);
    }
    // Type is self-hosted and nothing measures people, so neither may be reachable.
    expect(csp).not.toMatch(/fonts\.(googleapis|gstatic)|analytics|googletagmanager|'unsafe-eval'/);
    expect(csp).toContain("script-src 'self' https");

    const json = (await res.json()) as { status: string; service: string; version: string };
    expect(json.status).toBe('ok');
    expect(json.service).toBe('trifena');
    expect(json.version).toBe('2.0.0');
    const config = JSON.parse(await fs.readFile('firebase.json', 'utf8'));
    const headers = config.hosting.headers[0].headers;
    expect(headers).toContainEqual({ key: 'Content-Security-Policy', value: csp });
    expect(headers).toContainEqual({
      key: 'Cross-Origin-Opener-Policy',
      value: 'same-origin-allow-popups',
    });
  });

  it('serves GET /api/config cleanly from runtime FIREBASE_* env vars, VITE fallback, or local-sandbox', async () => {
    // 1. Placeholder / unset env -> local-sandbox
    const sandboxApp = createServerApp({
      clientDistDir: tmpDir,
      env: {
        FIREBASE_API_KEY: 'your-firebase-web-api-key',
        FIREBASE_PROJECT_ID: 'your-project-id',
      },
    });
    const sandboxRes = await sandboxApp.request('/api/config');
    expect(sandboxRes.status).toBe(200);
    expect(sandboxRes.headers.get('cache-control')).toBe('no-store');
    expect(await sandboxRes.json()).toEqual({ mode: 'local-sandbox', firebase: null });

    // 2. Runtime FIREBASE_* env vars (Cloud Run injection) + verify secret vars are never exposed
    const liveApp = createServerApp({
      clientDistDir: tmpDir,
      env: {
        FIREBASE_API_KEY: 'AIzaSyLiveKeyExample12345',
        FIREBASE_AUTH_DOMAIN: 'trifena-live.firebaseapp.com',
        FIREBASE_PROJECT_ID: 'trifena-live',
        FIREBASE_APP_ID: '1:123456789:web:abcdef123456',
        INTERNAL_SECRET_KEY: 'must-never-leak',
      },
    });
    const liveRes = await liveApp.request('/api/config');
    expect(liveRes.status).toBe(200);
    const liveText = await liveRes.text();
    expect(liveText).not.toContain('must-never-leak');
    const liveBody = JSON.parse(liveText) as {
      mode: string;
      firebase: { projectId: string; authDomain: string };
    };
    expect(liveBody.mode).toBe('firebase');
    expect(liveBody.firebase.projectId).toBe('trifena-live');
    expect(liveBody.firebase.authDomain).toBe('trifena-live.firebaseapp.com');

    // 3. Fallback to VITE_FIREBASE_* when FIREBASE_* not set
    const viteFallbackApp = createServerApp({
      clientDistDir: tmpDir,
      env: {
        VITE_FIREBASE_API_KEY: 'AIzaSyViteFallback999',
        VITE_FIREBASE_AUTH_DOMAIN: 'trifena-vite.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'trifena-vite',
        VITE_FIREBASE_APP_ID: '1:999:web:vite999',
      },
    });
    const viteRes = await viteFallbackApp.request('/api/config');
    const viteBody = (await viteRes.json()) as { mode: string; firebase: { projectId: string } };
    expect(viteBody.mode).toBe('firebase');
    expect(viteBody.firebase.projectId).toBe('trifena-vite');
  });

  it('falls back cleanly to index.html for SPA routes and returns 404 JSON on unknown /api/*', async () => {
    const app = createServerApp({ clientDistDir: tmpDir, env: {} });

    const spaRes = await app.request('/plugins');
    expect(spaRes.status).toBe(200);
    expect(await spaRes.text()).toContain('Trifena');

    const apiRes = await app.request('/api/unknown');
    expect(apiRes.status).toBe(404);
    const body = (await apiRes.json()) as { error: string };
    expect(body.error).toBe('not_found');
  });

  it('injects local-sandbox meta tag and disables /api/config Firebase mode when TRIFENA_FORCE_LOCAL_SANDBOX=true', async () => {
    const htmlDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trifena-sandbox-'));
    try {
      await fs.writeFile(
        path.join(htmlDir, 'index.html'),
        '<!doctype html><html><head><title>Trifena</title></head><body>App</body></html>',
      );

      const sandboxApp = createServerApp({
        clientDistDir: htmlDir,
        env: {
          TRIFENA_FORCE_LOCAL_SANDBOX: 'true',
          FIREBASE_API_KEY: 'AIzaSyLiveKeyExample12345',
          FIREBASE_AUTH_DOMAIN: 'trifena-live.firebaseapp.com',
          FIREBASE_PROJECT_ID: 'trifena-live',
          FIREBASE_APP_ID: '1:123456789:web:abcdef123456',
        },
      });

      const configRes = await sandboxApp.request('/api/config');
      expect(await configRes.json()).toEqual({ mode: 'local-sandbox', firebase: null });

      const htmlRes = await sandboxApp.request('/');
      expect(htmlRes.status).toBe(200);
      expect(await htmlRes.text()).toContain(
        '<meta name="trifena-force-local-sandbox" content="true" />',
      );

      const normalApp = createServerApp({ clientDistDir: htmlDir, env: {} });
      const normalHtml = await (await normalApp.request('/')).text();
      expect(normalHtml).not.toContain('trifena-force-local-sandbox');
    } finally {
      await fs.rm(htmlDir, { recursive: true, force: true });
    }
  });

  it('keeps root firebase.json hosting headers and SPA rewrites aligned with server/app.ts', async () => {
    const raw = await fs.readFile(path.resolve(process.cwd(), 'firebase.json'), 'utf-8');
    const config = JSON.parse(raw) as {
      firestore: {
        rules: string;
        indexes: string;
      };
      hosting: {
        public: string;
        ignore: string[];
        rewrites: Array<{ source: string; destination: string }>;
        headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      };
    };

    expect(config.firestore.rules).toBe('firebase/firestore.rules');
    expect(config.firestore.indexes).toBe('firebase/firestore.indexes.json');
    expect(config.hosting.public).toBe('dist/client');
    expect(config.hosting.ignore).toEqual(['firebase.json', '**/.*', '**/node_modules/**']);
    expect(config.hosting.rewrites).toEqual([
      { source: '!/assets/**', destination: '/index.html' },
    ]);

    const headersBySource = new Map(
      config.hosting.headers.map((entry) => [
        entry.source,
        Object.fromEntries(entry.headers.map((h) => [h.key, h.value])),
      ]),
    );

    const globalHeaders = headersBySource.get('**');
    expect(globalHeaders?.['Cross-Origin-Opener-Policy']).toBe('same-origin-allow-popups');
    expect(globalHeaders?.['X-Frame-Options']).toBe('DENY');
    expect(globalHeaders?.['X-Content-Type-Options']).toBe('nosniff');
    expect(globalHeaders?.['Referrer-Policy']).toBe('no-referrer');
    expect(globalHeaders?.['Permissions-Policy']).toBe('camera=(), microphone=(), geolocation=()');
    expect(globalHeaders?.['Content-Security-Policy']).toBe(CSP_HEADER);
    expect(globalHeaders?.['Content-Security-Policy']).not.toContain('google-analytics');
    expect(globalHeaders?.['Content-Security-Policy']).not.toContain('googletagmanager');

    for (const [folder, rule] of CACHE_RULES)
      expect(headersBySource.get(`/${folder}/**`)?.['Cache-Control'], folder).toBe(rule);
    expect(CACHE_RULES[0]).toEqual(['assets', 'public, max-age=31536000, immutable']);
    expect(headersBySource.get('/sw.js')?.['Cache-Control']).toContain('no-cache');
    expect(headersBySource.get('/manifest.webmanifest')?.['Cache-Control']).toContain('no-cache');
    expect(headersBySource.get('/index.html')?.['Cache-Control']).toContain('no-cache');
  });
});
