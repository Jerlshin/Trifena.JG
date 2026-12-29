import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServerApp } from '../../server/app';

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

  it('serves GET /healthz with COOP same-origin-allow-popups and live Firebase + Font CSP', async () => {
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
      'https://fonts.googleapis.com',
      'https://fonts.gstatic.com',
    ]) {
      expect(csp).toContain(requiredOrigin);
    }

    const json = (await res.json()) as { status: string; service: string; phase: number };
    expect(json.status).toBe('ok');
    expect(json.service).toBe('trifena');
    expect(json.phase).toBe(1);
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
});
