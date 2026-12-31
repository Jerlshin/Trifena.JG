import { MemoryDocuments } from '@adapters/memory/documents';
import { base, change } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { everyItem, NotHereYet, readOnce } from '@core/plugins/live';
import type { SpaceContext } from '@core/plugins/types';
import { atHand, hear } from '@plugins/analytics/atHand';
import type { BaseDocument } from '@shared/schemas/base';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const months = 'users/me/habitRollups';
const list = 'users/me/modules/tasks/items';
let server: MemoryDocuments;
let asked: string[];
let repo: LocalDocuments;
const device = () =>
  new LocalDocuments('me', Promise.resolve(server), { status: vi.fn(), refused: vi.fn() });
beforeEach(async () => {
  localStorage.clear();
  server = new MemoryDocuments();
  await server.write([
    change(months, { ...base('2026-12'), marks: { a: 1 } } as BaseDocument),
    ...Array.from({ length: 12 }, (_, i) =>
      change(list, { ...makeItem('me', { title: `T${i}` }), id: `t${i}` }),
    ),
  ]);
  asked = [];
  for (const name of ['watch', 'page', 'read', 'sweep', 'count'] as const) {
    const real = server[name].bind(server) as (...a: unknown[]) => unknown;
    vi.spyOn(server, name).mockImplementation(((path: string, ...rest: unknown[]) => {
      asked.push(`${name} ${path}`);
      return real(path, ...rest);
    }) as never);
  }
  repo = device();
});
afterEach(async () => {
  vi.useRealTimers();
  await repo.close(false);
});
const ctx = (of: LocalDocuments): SpaceContext => ({
  repo: of,
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  thrifty: true,
});
it('asks once for a month it never saw, and never again for one it did', async () => {
  const first = atHand(repo, { reads: 5 });
  const room = ctx(first.room('habits'));
  // Two numbers on one page need the same month. It is one read.
  const [one, two] = await Promise.all([
    readOnce(room, `${months}/2026-12`),
    readOnce(room, `${months}/2026-12`),
  ]);
  expect(one).toMatchObject({ marks: { a: 1 } });
  expect(two).toEqual(one);
  expect(await readOnce(room, `${months}/2026-11`)).toBeNull();
  expect([asked.length, first.spent()]).toEqual([2, 2]);
  // Nothing in November is an answer too.
  const later = atHand(repo, { reads: 0 });
  const again = ctx(later.room('habits'));
  expect(await readOnce(again, `${months}/2026-12`)).toMatchObject({ marks: { a: 1 } });
  expect(await readOnce(again, `${months}/2026-11`)).toBeNull();
  expect(asked).toHaveLength(2);
  expect([...(later.asked.get('habits')?.values() ?? [])].every((a) => a.heard > 0)).toBe(true);
});
it('says that something is missing instead of taking it for nothing', async () => {
  const room = ctx(atHand(repo, { reads: 0 }).room('habits'));
  await expect(readOnce(room, `${months}/2026-12`)).rejects.toBeInstanceOf(NotHereYet);
  await expect(everyItem(room, 'tasks')).rejects.toBeInstanceOf(NotHereYet);
  expect(asked).toEqual([]);
});
it('never fills a long list, and fetches a short one after one count', async () => {
  const room = ctx(atHand(repo, { reads: 5 }).room('tasks'));
  await expect(everyItem(room, 'tasks')).rejects.toBeInstanceOf(NotHereYet);
  expect(asked).toEqual([`count ${list}`]);
  await server.remove(Array.from({ length: 9 }, (_, i) => `${list}/t${i}`));
  await repo.close(false);
  repo = device();
  const fresh = ctx(atHand(repo, { reads: 5 }).room('tasks'));
  expect(await everyItem(fresh, 'tasks')).toHaveLength(3);
});
it('takes a list that is here in full without asking what is new', async () => {
  await repo.all(list);
  asked = [];
  const changes = vi.spyOn(server, 'changes');
  const hand = atHand(repo, { reads: 5 });
  expect(await everyItem(ctx(hand.room('tasks')), 'tasks')).toHaveLength(12);
  expect(asked).toEqual([]);
  expect(changes).not.toHaveBeenCalled();
  const [met] = [...(hand.asked.get('tasks')?.values() ?? [])];
  expect(Date.now() - (met?.heard ?? 0)).toBeLessThan(5_000);
});
it('shows a change made here at once, and one from elsewhere after asking', async () => {
  const month = { path: months, filter: { id: '2026-12' }, size: 1 };
  await hear(repo, month);
  const read = () =>
    readOnce<BaseDocument & { marks: object }>(
      ctx(atHand(repo, { reads: 0 }).room('habits')),
      `${months}/2026-12`,
    );
  repo.post([
    { ...change(months, { ...base('2026-12'), marks: { b: 2 } } as BaseDocument), mergeKey: 'b' },
  ]);
  expect((await read())?.marks).toEqual({ a: 1, b: 2 });
});
it('goes on being the same store for whoever checks, and passes writes through', async () => {
  const room = atHand(repo, { reads: 0 }).room('money');
  expect(room).toBeInstanceOf(LocalDocuments);
  const before = repo.noted;
  room.post([change(months, { ...base('2026-10'), marks: {} } as BaseDocument)]);
  expect(repo.noted).toBe(before + 1);
});
it('gives up on a server that does not answer', async () => {
  vi.spyOn(server, 'watch').mockImplementation(() => () => {});
  expect(await hear(repo, { path: months, filter: { id: '2026-09' }, size: 1 }, 20)).toBe(false);
});
