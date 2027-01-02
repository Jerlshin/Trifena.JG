import { fetchAhead, fetchCode, isCodeError, recover } from '@core/recovery';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const chrome = new TypeError('Failed to fetch dynamically imported module: /assets/a.js');
const reload = vi.fn();
const host = vi.fn();
beforeEach(() => {
  sessionStorage.clear();
  reload.mockClear();
  host.mockReset().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', host);
  vi.stubGlobal('location', { reload, pathname: '/' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe('missing code after a release', () => {
  it('knows how every browser and bundler says it', () => {
    const chunk = Object.assign(new Error('Loading chunk 7 failed'), { name: 'ChunkLoadError' });
    for (const error of [
      chrome,
      chunk,
      new TypeError('error loading dynamically imported module: /assets/a.js'),
      new TypeError('Importing a module script failed.'),
      new Error('Unable to preload CSS for /assets/a.css'),
    ])
      expect(isCodeError(error)).toBe(true);
    expect(isCodeError(new TypeError('x is not a function'))).toBe(false);
    expect(isCodeError('Failed to fetch dynamically imported module')).toBe(false);
  });
  it('never reloads for something that was only fetched ahead', async () => {
    vi.useFakeTimers();
    const page = globalThis as { trifenaAhead?: number };
    const seen: unknown[] = [];
    const gone = () => {
      seen.push(page.trifenaAhead);
      return Promise.reject(chrome);
    };
    expect(await fetchAhead(gone)).toBeUndefined();
    expect(await fetchAhead(async () => 'here')).toBe('here');
    // Asked for once, marked for the worker until a moment later, and nothing left behind.
    expect(seen).toEqual([1]);
    expect(page.trifenaAhead).toBe(1);
    vi.advanceTimersByTime(1_000);
    expect(page.trifenaAhead).toBe(0);
    expect(reload).not.toHaveBeenCalled();
    expect(host).not.toHaveBeenCalled();
  });
  it('reloads once and then stops, so a broken release can never loop', async () => {
    expect(await recover()).toBe(true);
    expect(await recover()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('tries again later, and never while offline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    expect(await recover()).toBe(true);
    vi.setSystemTime(Date.now() + 11 * 60_000);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValueOnce(false);
    expect(await recover()).toBe(false);
    expect(await recover()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
  it('keeps what is on the device while the host does not answer', async () => {
    const drop = vi.fn();
    vi.stubGlobal('caches', { keys: drop });
    host.mockRejectedValue(new TypeError('Load failed'));
    expect(await recover()).toBe(false);
    host.mockResolvedValue({ ok: false });
    expect(await recover()).toBe(false);
    expect(drop).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    // The line was the problem, so the one reload is still there when it is needed.
    host.mockResolvedValue({ ok: true });
    drop.mockResolvedValue([]);
    expect(await recover()).toBe(true);
  });
  it('does not count what a page drops while it is leaving', async () => {
    dispatchEvent(new Event('pagehide'));
    expect(await recover()).toBe(true);
    expect(sessionStorage.length).toBe(0);
    expect(reload).not.toHaveBeenCalled();
    dispatchEvent(new Event('pageshow'));
  });
  it('gives the next release its own chance', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const page = (name: string) => {
      document.head.innerHTML = `<script type="module" src="/assets/${name}.js"></script>`;
    };
    page('index-aaaaaaaa');
    expect(await recover()).toBe(true);
    vi.setSystemTime(Date.now() + 60_000);
    expect(await recover()).toBe(false);
    page('index-bbbbbbbb');
    expect(await recover()).toBe(true);
    document.head.innerHTML = '';
  });
  it('gives a dropped connection a second chance before reloading', async () => {
    const load = vi.fn().mockRejectedValueOnce(chrome).mockResolvedValueOnce('module');
    expect(await fetchCode(load)).toBe('module');
    expect(reload).not.toHaveBeenCalled();
  });
  it('passes ordinary mistakes straight on', async () => {
    const load = vi.fn().mockRejectedValue(new TypeError('x is not a function'));
    await expect(fetchCode(load)).rejects.toThrow('x is not a function');
    expect(load).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });
});
