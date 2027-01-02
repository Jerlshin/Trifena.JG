import { mayRenew } from '@core/recovery/renewal';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ahead, entryOf, isGone, isRoom, mend, slot, successors } from '../../src/worker/keep';

describe('what a new release brings along', () => {
  const release = [
    'assets/plugin-habits-Habits-NEW11111.js',
    'assets/plugin-habits-Today-NEW22222.js',
    'assets/plugin-money-Money-SAME3333.js',
    'assets/plugin-travel-Travel-NEW44444.js',
  ];
  it('follows the parts this device uses and asks for no others', () => {
    const kept = [
      'https://trifena.test/assets/plugin-habits-Habits-OLD11111.js',
      'https://trifena.test/assets/plugin-money-Money-SAME3333.js',
      'https://trifena.test/assets/plugin-gone-Gone-OLD55555.js',
    ];
    expect(successors(kept, release)).toEqual(['assets/plugin-habits-Habits-NEW11111.js']);
    expect(successors([], release)).toEqual([]);
  });
  it('tells the code of a module from the code everyone needs', () => {
    expect(release.every(isRoom)).toBe(true);
    expect(isRoom('assets/Workspace-abcdefgh.js')).toBe(false);
  });
});
describe('a script that is not there', () => {
  const answer = (status: number, type: string) => ({
    status,
    ok: status < 400,
    headers: new Headers({ 'content-type': type }),
  });
  it('is one the host no longer has, or a page under its name', () => {
    expect(isGone(answer(404, 'text/html'))).toBe(true);
    expect(isGone(answer(200, 'text/html; charset=utf-8'))).toBe(true);
    expect(isGone(answer(200, 'application/javascript'))).toBe(false);
    expect(isGone(answer(200, 'text/css'))).toBe(false);
    // A host that is busy will have it again in a moment.
    expect(isGone(answer(503, 'text/html'))).toBe(false);
  });
});
describe('the note sent in its place', () => {
  const reload = vi.fn();
  const run = (current = '') => {
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
    return new AsyncFunction('caches', 'navigator', 'location', mend(current))(
      { keys: async () => ['a', 'b'], delete: dropped },
      { serviceWorker: { getRegistrations: async () => [] } },
      { reload },
    ) as Promise<void>;
  };
  const dropped = vi.fn(async () => true);
  afterEach(() => {
    sessionStorage.clear();
    reload.mockClear();
    dropped.mockClear();
  });
  it('lets go of old code and reloads once', async () => {
    void run();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(dropped).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem(slot)).toContain('"at"');
  });
  it('leaves the page alone while it only fetches ahead', async () => {
    vi.stubGlobal(ahead, 1);
    await expect(run('/assets/index-bbbbbbbb.js')).rejects.toThrow('module script failed');
    vi.unstubAllGlobals();
    expect(reload).not.toHaveBeenCalled();
    expect(dropped).not.toHaveBeenCalled();
    // The one reload is still there for a part that someone is waiting for.
    expect(sessionStorage.getItem(slot)).toBeNull();
  });
  it('fails like any missing script the second time', async () => {
    sessionStorage.setItem(slot, JSON.stringify({ build: '', at: Date.now() - 60_000 }));
    await expect(run()).rejects.toThrow('Importing a module script failed.');
    expect(reload).not.toHaveBeenCalled();
  });
  it('moves an older page to the release on the device, whatever happened before', async () => {
    const page = '<script type="module" crossorigin src="/assets/index-bbbbbbbb.js"></script>';
    expect(entryOf(page)).toBe('/assets/index-bbbbbbbb.js');
    expect(entryOf('<p>Nothing</p>')).toBe('');
    document.head.innerHTML = page.replace('bbbbbbbb', 'aaaaaaaa');
    const build = document.querySelector('script')?.src;
    // A moment ago this page used its one reload for something else.
    sessionStorage.setItem(slot, JSON.stringify({ build, at: Date.now() - 700 }));
    void run(entryOf(page));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    // The release it moves to is complete on this device and has to stay.
    expect(dropped).not.toHaveBeenCalled();
    // Should it come back as the same old page, it is not sent round and round.
    await expect(run(entryOf(page))).rejects.toThrow('Importing a module script failed.');
    expect(reload).toHaveBeenCalledTimes(1);
    document.head.innerHTML = '';
  });
});
describe('moving an open page to a newer release', () => {
  const now = { newer: true, touched: false, opened: 3_000, away: 0 };
  const page = (html = '') => {
    const root = document.createElement('div');
    root.innerHTML = html;
    return root;
  };
  afterEach(() => localStorage.clear());
  it('happens at once while nobody has touched it', () => {
    expect(mayRenew(now, page())).toBe(true);
    expect(mayRenew({ ...now, newer: false }, page())).toBe(false);
    expect(mayRenew({ ...now, touched: true }, page())).toBe(false);
    expect(mayRenew({ ...now, opened: 60_000 }, page())).toBe(false);
  });
  it('waits for an open sheet, a draft and unsaved words', () => {
    for (const html of [
      '<div role="dialog"></div>',
      '<nav class="dock"><button class="drafts"></button></nav>',
      '<article data-settled="false"></article>',
    ])
      expect(mayRenew(now, page(html))).toBe(false);
    expect(mayRenew(now, page('<article data-settled="true"></article>'))).toBe(true);
  });
  it('never happens behind the Google window', () => {
    expect(mayRenew({ ...now, touched: true, away: 300_000 }, page())).toBe(false);
  });
});
