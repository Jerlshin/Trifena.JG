import { MemoryDocuments } from '@adapters/memory/documents';
import { change } from '@core/data/documents';
import {
  draftKey,
  keepDraft,
  onlyHere,
  pendingDrafts,
  recover,
  syncDrafts,
} from '@core/data/drafts';
import { makeItem } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { useShellStore } from '@core/state/shellStore';
import { versionGap, withVersion } from '@core/writing/versions';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const path = 'users/me/modules/notes/items';
type Note = { title: string; body: string; links: string[]; conflictOf?: string };
let repo: MemoryDocuments;
vi.mock('@core/connections/Spaces', () => ({
  useSpace: () => ({ repo, profile: { uid: 'me' } }),
}));
const note = (body: string) => makeItem<Note>('me', { title: 'Plan', body, links: [] });
const body = async (id: string) =>
  (await repo.read<ReturnType<typeof note>>(`${path}/${id}`))?.payload.body;

beforeEach(() => {
  repo = new MemoryDocuments();
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const quiet = () => act(() => vi.advanceTimersByTimeAsync(1500));

describe('a draft', () => {
  it('waits for a pause, then saves once and says so', async () => {
    const item = note('a');
    await repo.write([change(path, item)]);
    const write = vi.spyOn(repo, 'write');
    const { result } = renderHook(() => useDraft(item, path, { place: 'Notes' }));
    act(() => result.current.patch({ body: 'ab' }));
    act(() => result.current.patch({ body: 'abc' }));
    expect(result.current.status).toBe('Editing…');
    expect(recover<Note>(draftKey('me', path, item.id))?.payload.body).toBe('abc');
    expect(write).not.toHaveBeenCalled();
    await quiet();
    expect(write).toHaveBeenCalledOnce();
    expect(result.current.status).toBe('Saved');
    expect(result.current.settled()).toBe(true);
    expect(await body(item.id)).toBe('abc');
  });
  it('mentions a conflict copy once and goes on writing in it', async () => {
    const item = note('a');
    await repo.write([change(path, { ...item, revision: 1 })]);
    await repo.write([
      change(path, { ...item, revision: 2, payload: { ...item.payload, body: 'theirs' } }),
    ]);
    const toast = vi.spyOn(useShellStore.getState(), 'pushToast');
    const { result } = renderHook(() => useDraft(item, path, { place: 'Notes' }));
    act(() => result.current.patch({ body: 'mine' }));
    await quiet();
    expect(result.current.status).toBe('Both versions preserved');
    const copy = result.current.current();
    expect(copy.payload.conflictOf).toBe(item.id);
    act(() => result.current.patch({ body: 'mine, longer' }));
    await quiet();
    expect(result.current.status).toBe('Saved');
    expect(result.current.current().id).toBe(copy.id);
    expect(toast).toHaveBeenCalledOnce();
    expect([await body(item.id), await body(copy.id)]).toEqual(['theirs', 'mine, longer']);
  });
  it('keeps and saves the words when the device has no room', async () => {
    const item = note('a');
    await repo.write([change(path, item)]);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const { result } = renderHook(() => useDraft(item, path, { place: 'Notes' }));
    act(() => result.current.patch({ body: 'ab' }));
    expect(result.current.status).toContain('out of space');
    expect(result.current.settled()).toBe(false);
    expect(pendingDrafts('me')).toHaveLength(1);
    await quiet();
    expect(result.current.status).toBe('Saved');
    expect(result.current.settled()).toBe(true);
    expect(await body(item.id)).toBe('ab');
  });
  it('never lets an older stored copy win over the newer words on the page', async () => {
    const item = note('a');
    await repo.write([change(path, item)]);
    const at = draftKey('me', path, item.id);
    keepDraft(at, { ...item, payload: { ...item.payload, body: 'older' } });
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(keepDraft(at, { ...item, payload: { ...item.payload, body: 'newer' } })).toBe(false);
    expect(onlyHere(at)).toBe(true);
    expect(recover<Note>(at)?.payload.body).toBe('newer');
    full.mockRestore();
    await syncDrafts(repo, 'me');
    expect(await body(item.id)).toBe('newer');
    expect(recover(at)).toBeUndefined();
  });
  it('stores a link to a record made a moment after the words', async () => {
    const item = note('');
    await repo.write([change(path, item)]);
    let known: string[] = [];
    const { result, rerender } = renderHook(() =>
      useDraft(item, path, {
        place: 'Notes',
        derive: (n) => ({ ...n, links: known.filter((k) => n.body.includes(k)) }),
      }),
    );
    act(() => result.current.patch({ body: '[[New]]' }));
    known = ['New'];
    rerender();
    await quiet();
    const saved = await repo.read<typeof item>(`${path}/${item.id}`);
    expect(saved?.payload.links).toEqual(['New']);
  });
});

describe('earlier versions', () => {
  it('keeps one every ten minutes, twenty at most, and none twice', () => {
    const at = (n: number, text = `${n}`) => ({ at: n, title: 't', body: text });
    expect(withVersion([], at(0, '  '))).toBeUndefined();
    expect(withVersion([at(0)], at(versionGap - 1))).toBeUndefined();
    expect(withVersion([at(0, 'a')], at(versionGap, 'a'))).toBeUndefined();
    let kept = [at(0)];
    for (let i = 1; i <= 30; i++) kept = withVersion(kept, at(i * versionGap)) ?? kept;
    expect(kept).toHaveLength(20);
    expect(kept.at(-1)?.at).toBe(30 * versionGap);
    // A clock set back by a day goes on counting.
    expect(withVersion([at(86_400_000)], at(0, 'b'))).toHaveLength(2);
  });
});
