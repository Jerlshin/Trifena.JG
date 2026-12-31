import { MemoryDocuments } from '@adapters/memory/documents';
import { base, change } from '@core/data/documents';
import {
  companions,
  draftKey,
  flushDraft,
  keepDraft,
  reconcilers,
  recover,
  type Text,
} from '@core/data/drafts';
import type { Item } from '@core/data/items';
import { eraseShelf, privateTables } from '@core/data/shelf';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Page = Text & { lines: { id: string; text: string }[] };
const path = 'users/me/modules/diary/items';
const key = draftKey('me', path, 'monday');
const page = (lines: string[], body = '', revision = 0): Item<Page> => ({
  ...base('monday'),
  revision,
  author: 'me',
  shared: false,
  cap: 'full_edit',
  payload: { title: 'Monday', body, lines: lines.map((id) => ({ id, text: id })) },
});
const words = (item?: Item<Page> | null) => item?.payload.lines.map((l) => l.text).join(' ');

/** Lines from both, and one text. Two different texts are for a person to decide about. */
const join = (mine: Text, theirs: Text) => {
  const [a, b] = [mine as Page, theirs as Page];
  if (a.body && b.body && a.body !== b.body) return undefined;
  const extra = a.lines.filter((l) => !b.lines.some((x) => x.id === l.id));
  return { ...b, body: b.body || a.body, lines: [...b.lines, ...extra] } as Text;
};
beforeEach(() => {
  localStorage.clear();
  reconcilers.set('diary', async () => join);
});
afterEach(() => {
  reconcilers.delete('diary');
  companions.delete('diary');
});

describe('two versions of one page', () => {
  it('become one when nothing in them disagrees', async () => {
    const store = new MemoryDocuments();
    // Two devices began the same day without a connection.
    await store.write([change(path, page(['theirs'], '', 1))]);
    keepDraft(key, page(['mine'], 'My evening'));
    const saved = await flushDraft<Page>(store, key, 'me');
    expect(saved?.id).toBe('monday');
    const kept = await store.read<Item<Page>>(`${path}/monday`);
    expect([words(kept), kept?.payload.body, kept?.revision]).toEqual([
      'theirs mine',
      'My evening',
      2,
    ]);
    expect(await store.page(path)).toHaveLength(1);
    expect(recover(key)).toBeUndefined();
  });
  it('stay two when they do, and the module hears about the second', async () => {
    const store = new MemoryDocuments();
    const told: string[] = [];
    companions.set('diary', async () => (_, item) => {
      told.push(item.payload.conflictOf ?? 'the page');
      return [];
    });
    await store.write([change(path, page([], 'Theirs', 1))]);
    keepDraft(key, page([], 'Mine'));
    const saved = await flushDraft<Page>(store, key, 'me');
    expect(saved?.payload.conflictOf).toBe('monday');
    expect((await store.read<Item<Page>>(`${path}/monday`))?.payload.body).toBe('Theirs');
    expect(told.at(-1)).toBe('monday');
  });
  it('are left alone where a module has not said how to join them', async () => {
    reconcilers.delete('diary');
    const store = new MemoryDocuments();
    await store.write([change(path, page(['theirs'], '', 1))]);
    keepDraft(key, page(['mine']));
    expect((await flushDraft<Page>(store, key, 'me'))?.payload.conflictOf).toBe('monday');
    expect(words(await store.read<Item<Page>>(`${path}/monday`))).toBe('theirs');
  });
  it('lose nothing that was typed while they were being joined', async () => {
    const store = new MemoryDocuments();
    await store.write([change(path, page(['theirs'], '', 1))]);
    keepDraft(key, page(['mine']));
    const sending = flushDraft<Page>(store, key, 'me');
    keepDraft(key, page(['mine', 'later']));
    await sending;
    // The newer words are still waiting, and they stand on the page as it is now.
    expect(words(recover<Page>(key))).toBe('theirs mine later');
    await flushDraft<Page>(store, key, 'me');
    expect(words(await store.read<Item<Page>>(`${path}/monday`))).toBe('theirs mine later');
    expect(await store.page(path)).toHaveLength(1);
  });
});
it('leaving an account deletes the lists and what a module kept for itself', async () => {
  const deleted: string[] = [];
  const deleteDatabase = (name: string) => {
    deleted.push(name);
    const request = {} as IDBOpenDBRequest;
    queueMicrotask(() => request.onsuccess?.({} as Event));
    return request;
  };
  vi.stubGlobal('indexedDB', { deleteDatabase });
  privateTables.add('trifena_rows_diary_');
  await eraseShelf('me');
  expect(deleted.sort()).toEqual(['trifena_rows_diary_me', 'trifena_rows_v1_me']);
  privateTables.delete('trifena_rows_diary_');
  vi.unstubAllGlobals();
});
