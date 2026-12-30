import { fetchCode, isCodeError, recover } from '@core/recovery';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const chrome = new TypeError('Failed to fetch dynamically imported module: /assets/a.js');
const reload = vi.fn();
beforeEach(() => {
  sessionStorage.clear();
  reload.mockClear();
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
