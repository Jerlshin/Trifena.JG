// @vitest-environment jsdom
import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import { arrivalAt, awaitReturn, returned } from '@core/data/arrival';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { beforeEach, describe, expect, it } from 'vitest';
import { signInStop } from '../../src/adapters/firestore/firestoreDataStore';

const user = {
  uid: 'ada',
  displayName: 'Ada',
  email: 'ada@example.test',
  photoUrl: null,
  provider: 'google' as const,
};

describe('where signing in ends', () => {
  beforeEach(() => sessionStorage.clear());

  it('leads Home from every page', () => {
    for (const pathname of ['/', '/p/money', '/settings/trash', '/no-such-page'])
      expect(arrivalAt({ pathname, hash: '' })).toBe('/');
    expect(arrivalAt({ pathname: '/', hash: '#ownership' })).toBe('/');
  });
  it('keeps an invitation and words that were shared', () => {
    expect(arrivalAt({ pathname: '/', hash: '#invite=ABCD' })).toBeUndefined();
    expect(arrivalAt({ pathname: '/capture', hash: '' })).toBeUndefined();
  });
  it('recognises the way back from Google once', () => {
    expect(returned()).toBe(false);
    awaitReturn();
    expect(returned()).toBe(true);
    expect(returned()).toBe(false);
  });
  it('names why the window ended without an account', () => {
    expect(signInStop({ code: 'auth/popup-closed-by-user' })).toBe('closed');
    expect(signInStop({ code: 'auth/popup-blocked' })).toBe('blocked');
    expect(signInStop({ code: 'auth/network-request-failed' })).toBe('offline');
    expect(signInStop(new Error('anything else'))).toBe('failed');
  });
});

describe('the introduction', () => {
  it('meets someone new, and never someone whose modules are on', async () => {
    const store = new InMemoryDataStore();
    const first = await loadOrBootstrapWorkspace(store, user);
    expect(first.profile.onboardingCompleted).toBe(false);

    // The last step reached the modules, and the note that it was finished was lost on the way.
    const [config] = first.moduleConfigs;
    if (!config) throw Error('No modules');
    const load = store.loadWorkspace.bind(store);
    store.loadWorkspace = async (uid) => ({
      ...(await load(uid)),
      profile: first.profile,
      moduleConfigs: [{ ...config, enabled: true }],
    });
    const again = await loadOrBootstrapWorkspace(store, user);
    expect(again.profile.onboardingCompleted).toBe(true);
  });
});
