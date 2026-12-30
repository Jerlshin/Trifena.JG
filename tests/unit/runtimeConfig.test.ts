import {
  fetchServerRuntimeFirebaseConfig,
  isLocalSandboxForced,
  resolvePublicFirebaseConfig,
} from '@core/data/runtime';
import type { PublicFirebaseConfig } from '@shared/schemas/runtimeConfig';
import { afterEach, describe, expect, it, vi } from 'vitest';

const SAMPLE_FIREBASE_CONFIG: PublicFirebaseConfig = {
  apiKey: 'AIzaSyExampleKeyForUnitTestOnly',
  authDomain: 'example-project.firebaseapp.com',
  projectId: 'example-project',
  appId: '1:1234567890:web:abcdef123456',
  useEmulators: false,
};

describe('Runtime Firebase config resolution & static Hosting SPA guard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as { __TRIFENA_FORCE_LOCAL_SANDBOX__?: boolean })
      .__TRIFENA_FORCE_LOCAL_SANDBOX__;
    document.querySelector('meta[name="trifena-force-local-sandbox"]')?.remove();
  });

  it('uses build-time VITE_FIREBASE_* config directly without fetching /api/config', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const resolved = await resolvePublicFirebaseConfig({
      buildConfig: SAMPLE_FIREBASE_CONFIG,
      forceLocalSandbox: false,
    });

    expect(resolved).toEqual(SAMPLE_FIREBASE_CONFIG);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('honors explicit Local Sandbox overrides via meta tag or global flag even when build config exists', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const meta = document.createElement('meta');
    meta.setAttribute('name', 'trifena-force-local-sandbox');
    meta.setAttribute('content', 'true');
    document.head.appendChild(meta);

    expect(isLocalSandboxForced()).toBe(true);
    const viaMeta = await resolvePublicFirebaseConfig({
      buildConfig: SAMPLE_FIREBASE_CONFIG,
    });
    expect(viaMeta).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    meta.remove();
    expect(isLocalSandboxForced()).toBe(false);

    (globalThis as { __TRIFENA_FORCE_LOCAL_SANDBOX__?: boolean }).__TRIFENA_FORCE_LOCAL_SANDBOX__ =
      true;
    expect(isLocalSandboxForced()).toBe(true);
    const viaGlobal = await resolvePublicFirebaseConfig({
      buildConfig: SAMPLE_FIREBASE_CONFIG,
    });
    expect(viaGlobal).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns null without calling res.json() when static Hosting SPA rewrite serves text/html for /api/config', async () => {
    const jsonSpy = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      json: jsonSpy,
    } as unknown as Response);

    const resolved = await resolvePublicFirebaseConfig({
      buildConfig: null,
      forceLocalSandbox: false,
    });

    expect(resolved).toBeNull();
    expect(jsonSpy).not.toHaveBeenCalled();
  });

  it('parses runtime /api/config JSON when build-time config is absent', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          mode: 'firebase',
          firebase: SAMPLE_FIREBASE_CONFIG,
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json; charset=UTF-8' },
        },
      ),
    );

    const resolved = await fetchServerRuntimeFirebaseConfig();
    expect(resolved).toEqual(SAMPLE_FIREBASE_CONFIG);
  });
});
