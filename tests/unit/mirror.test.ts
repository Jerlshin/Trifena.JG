import { MemoryDocuments } from '@adapters/memory/documents';
import {
  base,
  type Change,
  change,
  type Documents,
  marked,
  marksOf,
  rebase,
  revise,
} from '@core/data/documents';
import { type Item, makeItem } from '@core/data/items';
import { LocalDocuments } from '@core/data/local';
import { Shelf } from '@core/data/shelf';
import { everyItem, NotHereYet } from '@core/plugins/live';
import type { BaseDocument } from '@shared/schemas/base';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Note = Item<{ title: string; soon?: string }>;
const own = 'users/me/modules/notes/items';
const circle = 'circles/us/modules/notes/items';
const realTimeout = globalThis.setTimeout;
const pause = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { status: vi.fn(), refused: vi.fn() };
const note = (n: number, title = `Note ${n}`): Note => ({
  ...(makeItem('me', { title }) as Note),
  id: `n${String(n).padStart(4, '0')}`,
});
const many = (count: number) => Array.from({ length: count }, (_, i) => note(i));
/** Counts what a real server would bill. */
class Server extends MemoryDocuments {
  reads = 0;
  down = false;
  override async sweep<T extends BaseDocument>(path: string, after?: string) {
    if (this.down) throw Error('unavailable');
    const rows = await super.sweep<T>(path, after);
    this.reads += Math.max(1, rows.length);
    return rows;
  }
  override changes<T extends BaseDocument>(
    path: string,
    since: number,
    receive: (docs: T[], settled: boolean) => void,
    _closed?: () => void,
  ) {
    return super.changes<T>(path, since, (docs, settled) => {
      this.reads += Math.max(1, docs.length);
      receive(docs, settled);
    });
  }
}
const open: LocalDocuments[] = [];
function device(server: Documents) {
  const repo = new LocalDocuments('me', Promise.resolve(server), report);
  open.push(repo);
  return repo;
}
const whole = (path: string) => ({ path, whole: true });
const seed = (server: Documents, path: string, rows: Note[]) =>
  server.write(rows.map((row) => change(path, row)));
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(async () => {
  for (const repo of open.splice(0)) await repo.close(false);
});

describe('a list that holds everything', () => {
  it('shows record 51, and every one after it', async () => {
    const server = new Server();
    await seed(server, own, many(130));
    const repo = device(server);
    repo.follow(whole(own), () => {});
    await pause();
    const { rows, whole: all, settled } = repo.rows<Note>(whole(own));
    expect(rows).toHaveLength(130);
    expect([all, settled]).toEqual([true, true]);
    expect(rows?.at(-1)?.id).toBe('n0129');
  });
  it('keeps a new record on screen whatever its identifier', async () => {
    const server = new Server();
    await seed(server, own, many(60));
    const repo = device(server);
    repo.follow(whole(own), () => {});
    await pause();
    repo.post([change(own, { ...note(0), id: 'zz' })]);
    expect(repo.rows<Note>(whole(own)).rows?.at(-1)?.id).toBe('zz');
    await pause();
    expect(repo.rows<Note>(whole(own)).rows).toHaveLength(61);
  });
  it('asks only for what is new when it is opened again', async () => {
    const server = new Server();
    // An import gives every record the same stamp.
    await seed(server, own, many(120));
    const repo = device(server);
    const visit = async () => {
      server.reads = 0;
      const stop = repo.follow(whole(own), () => {});
      await pause();
      stop();
      repo.quiet('users/me/');
      return server.reads;
    };
    expect(await visit()).toBeGreaterThanOrEqual(120);
    const later = Date.now() + 120_000;
    vi.spyOn(Date, 'now').mockImplementation(() => later);
    // Those stamps may still have been settling. This is the last time they are read.
    await visit();
    expect(await visit()).toBe(1);
    await seed(server, own, [note(500, 'From my phone')]);
    expect(await visit()).toBe(1);
    expect(repo.rows<Note>(whole(own)).rows).toHaveLength(121);
    vi.restoreAllMocks();
  });
  it('notices once a week what no listener can see', async () => {
    const server = new Server();
    await seed(server, own, many(120));
    const repo = device(server);
    const visit = async () => {
      const stop = repo.follow(whole(own), () => {});
      await pause();
      stop();
      repo.quiet('users/me/');
      return repo.rows<Note>(whole(own)).rows ?? [];
    };
    await visit();
    // Purged elsewhere, in the middle of the list.
    await server.remove([`${own}/n0060`]);
    expect(await visit()).toHaveLength(120);
    const real = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: real + 8 * 86_400_000 });
    const wait = vi.spyOn(globalThis, 'setTimeout');
    wait.mockImplementation(((run: () => void, ms?: number) => {
      const start = ms === 5_000 ? 0 : ms;
      return realTimeout(run, start);
    }) as typeof setTimeout);
    const stop = repo.follow(whole(own), () => {});
    await new Promise((resolve) => realTimeout(resolve, 60));
    expect(repo.rows<Note>(whole(own)).rows).toHaveLength(119);
    stop();
    wait.mockRestore();
    vi.useRealTimers();
  });
  it('sees a change from another device, and a deletion', async () => {
    const server = new Server();
    const first = note(1);
    await seed(server, circle, [first, note(2)]);
    const repo = device(server);
    repo.follow(whole(circle), () => {});
    await pause();
    const deleted = revise(first, { deletedAt: new Date().toISOString(), deletedBy: 'other' });
    await server.write([change(circle, deleted)]);
    await pause();
    expect(repo.rows<Note>(whole(circle)).rows?.map((r) => !!r.deletedAt)).toEqual([true, false]);
  });
  it('never calls a part of a list the whole of it', async () => {
    const server = new Server();
    await seed(server, own, many(70));
    server.down = true;
    const repo = device(server);
    repo.follow(whole(own), () => {});
    await pause();
    expect(repo.rows(whole(own)).whole).toBe(false);
    await expect(repo.all(own, 0, 30)).rejects.toThrow('Not everything');
    server.down = false;
    dispatchEvent(new Event('online'));
    await pause();
    expect(await repo.all(own, 0, 30)).toHaveLength(70);
  });
  it('puts back what the server holds after a late refusal', async () => {
    const server = new Server();
    const first = note(1);
    await seed(server, own, [first]);
    const repo = device(server);
    repo.follow(whole(own), () => {});
    await pause();
    // A queue on this device takes the change and says so, and the server refuses it afterwards.
    const write = vi.spyOn(server, 'write').mockResolvedValueOnce();
    repo.post([change(own, revise(first, { payload: { title: 'Refused later' } }))]);
    await pause();
    expect(repo.rows<Note>(whole(own)).rows?.[0]?.payload.title).toBe('Refused later');
    write.mockRestore();
    repo.doubt();
    await pause();
    expect(repo.rows<Note>(whole(own)).rows?.[0]?.payload.title).toBe('Note 1');
  });
  it('closes when access ends', async () => {
    const server = new Server();
    await seed(server, circle, [note(1)]);
    let end = () => {};
    server.changes = (_path, _since, receive, closed = () => {}) => {
      end = closed;
      receive([], true);
      return () => {};
    };
    const repo = device(server);
    repo.follow(whole(circle), () => {});
    await pause();
    expect(repo.rows(whole(circle)).rows).toHaveLength(1);
    end();
    expect(repo.rows(whole(circle)).rows).toEqual([]);
  });
  it('follows every page of someone else’s shared records', async () => {
    const server = new Server();
    const path = 'users/other/modules/notes/items';
    const rows = many(110).map((n, i) => ({ ...n, shared: i % 2 === 0 || i > 40 }));
    await seed(server, path, rows);
    const repo = device(server);
    const query = { path, filter: { shared: true }, whole: true };
    repo.follow(query, () => {});
    await pause(40);
    const count = rows.filter((r) => r.shared).length;
    expect(repo.rows(query).rows).toHaveLength(count);
    const [first] = rows;
    if (first) await server.write([change(path, revise(first, { shared: false }))]);
    await pause(40);
    expect(repo.rows(query).rows).toHaveLength(count - 1);
  });
  it('answers a single read without asking when it knows everything', async () => {
    const server = new Server();
    await seed(server, own, [note(1)]);
    const repo = device(server);
    repo.follow(whole(own), () => {});
    await pause();
    const read = vi.spyOn(server, 'read');
    expect(await repo.read(`${own}/n0001`)).toMatchObject({ id: 'n0001' });
    expect(await repo.read(`${own}/gone`)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});

describe('a short list sorted by what comes next', () => {
  const query = {
    path: own,
    filter: { deletedAt: null },
    size: 3,
    order: { by: 'payload.soon' as const },
  };
  const due = (n: number, soon?: string) => ({ ...note(n), payload: { title: `${n}`, soon } });
  it('brings the soonest first and leaves out what has no day', async () => {
    const server = new Server();
    await seed(server, own, [
      due(1, '2026-05-09'),
      due(2),
      due(3, '2026-05-01'),
      due(4, '2026-05-03'),
      due(5, '2026-05-02'),
    ]);
    const repo = device(server);
    repo.follow(query, () => {});
    await pause();
    const titles = () => repo.rows<Note>(query).rows?.map((r) => r.payload.title);
    expect(titles()).toEqual(['3', '5', '4']);
    // In the same call, long before the server answers.
    const [first] = repo.rows<Note>(query).rows ?? [];
    if (first)
      repo.post([change(own, revise(first, { payload: { title: '3', soon: '2026-05-02' } }))]);
    expect(titles()).toEqual(['3', '5', '4']);
    repo.post([change(own, due(6, '2026-04-30'))]);
    expect(titles()).toEqual(['6', '3', '5']);
  });
});

describe('marks in one document', () => {
  const doc = (marks: Record<string, unknown>) => ({ ...base('2026-05'), marks });
  const table: [string, Record<string, unknown>, Partial<Change>, Record<string, unknown>][] = [
    ['replaces a mark whole', { a: { x: 1, y: 2 } }, { mergeKey: 'a' }, { a: { x: 3 } }],
    [
      'patches only named fields',
      { a: { x: 1, y: 2 } },
      { mergeKey: 'a', patch: true },
      { a: { x: 3, y: 2 } },
    ],
    ['starts a mark by patching', {}, { mergeKey: 'a', patch: true }, { a: { x: 3 } }],
    ['leaves other marks alone', { b: 1 }, { mergeKey: 'a' }, { b: 1, a: { x: 3 } }],
  ];
  it.each(table)('%s, in every store', async (_, before, how, after) => {
    const path = 'users/me/bodyRollups';
    const posted: Change = { ...change(path, doc({ a: { x: 3 } })), ...how };
    expect(marked(doc(before), posted)).toEqual(after);
    const server = new MemoryDocuments();
    await server.write([change(path, doc(before))]);
    const repo = device(server);
    repo.follow({ path }, () => {});
    await pause();
    repo.post([posted]);
    expect(marksOf(repo.rows({ path }).rows?.[0])).toEqual(after);
    await pause();
    expect(marksOf(await server.read(`${path}/2026-05`))).toEqual(after);
  });
  it('removes a field, and a whole mark, by naming it null', () => {
    const old = doc({ a: { x: 1, y: 2 }, b: 1 });
    const of = (marks: Record<string, unknown>, how: Partial<Change>): Change => ({
      ...change('users/me/bodyRollups', doc(marks)),
      ...how,
    });
    expect(marked(old, of({ a: { y: null } }, { mergeKey: 'a', patch: true }))).toEqual({
      a: { x: 1 },
      b: 1,
    });
    expect(marked(old, of({}, { mergeKey: 'a' }))).toEqual({ b: 1 });
  });
  it('patches maps inside a mark at every depth, as Firestore does', () => {
    const old = doc({ a: { m: { kg100: 7140, pulse: 58 }, deep: { x: { y: 1, z: 2 } }, l: [1] } });
    const of = (mark: Record<string, unknown>): Change => ({
      ...change('users/me/bodyRollups', doc({ a: mark })),
      mergeKey: 'a',
      patch: true,
    });
    expect(marked(old, of({ m: { pulse: 61 }, deep: { x: { y: null } }, l: [2] }))).toEqual({
      a: { m: { kg100: 7140, pulse: 61 }, deep: { x: { z: 2 } }, l: [2] },
    });
    // An empty map takes everything under it away. tests/rules/logs.test.ts shows the same there.
    expect(marked(old, of({ m: {} }))).toMatchObject({ a: { m: {}, l: [1] } });
    expect(marked(old, of({ sym: { sore: 2, tired: null } }))).toMatchObject({
      a: { sym: { sore: 2 } },
    });
    // The mark that was there is left as it was.
    expect(marksOf(old)).toMatchObject({ a: { m: { kg100: 7140, pulse: 58 } } });
  });
  it('keeps both glasses of water poured on two devices before either heard of the other', async () => {
    const server = new MemoryDocuments();
    const path = 'users/me/bodyRollups';
    const patch = (fields: Record<string, unknown>): Change => ({
      ...change(path, doc({ '01': fields })),
      mergeKey: '01',
      patch: true,
    });
    await server.write([patch({ sleep: 430 })]);
    await server.write([patch({ water: 1 })]);
    expect(marksOf(await server.read(`${path}/2026-05`))).toEqual({
      '01': { sleep: 430, water: 1 },
    });
  });
});

describe('two people changing one list', () => {
  type List = BaseDocument & { payload: { lines: { id: string; text: string; done?: boolean }[] } };
  const line = (id: string, done = false) => ({ id, text: id, done });
  // Three versions of one record were made once, so they share the moment it was made.
  const made = base('list');
  const list = (...lines: { id: string; text: string; done?: boolean }[]): List => ({
    ...made,
    payload: { lines },
  });
  const ids = (l: List) => l.payload.lines.map((x) => `${x.id}${x.done ? '✓' : ''}`).join(' ');
  const cases: [string, List, List, List, string][] = [
    [
      'two ticks',
      list(line('a'), line('b')),
      list(line('a', true), line('b')),
      list(line('a'), line('b', true)),
      'a✓ b✓',
    ],
    [
      'a tick and a new line',
      list(line('a')),
      list(line('a', true)),
      list(line('a'), line('b')),
      'a✓ b',
    ],
    [
      'two new lines',
      list(line('a')),
      list(line('a'), line('b')),
      list(line('a'), line('c')),
      'a b c',
    ],
    [
      'a removal and a tick elsewhere',
      list(line('a'), line('b')),
      list(line('b')),
      list(line('a'), line('b', true)),
      'b✓',
    ],
    [
      'a removal of a line just ticked',
      list(line('a'), line('b')),
      list(line('b')),
      list(line('a', true), line('b')),
      'a✓ b',
    ],
    [
      'a line dragged while another is ticked',
      list(line('a'), line('b'), line('c')),
      list(line('c'), line('a'), line('b')),
      list(line('a', true), line('b'), line('c')),
      'c a✓ b',
    ],
  ];
  it.each(cases)('%s', (_, opened, mine, theirs, result) => {
    const { next, clashes } = rebase(opened, mine, theirs);
    expect(ids(next)).toBe(result);
    expect(clashes).toEqual([]);
  });
  it('keeps both entries when two people begin a list that an old record never had', () => {
    const opened = { ...made, payload: {} } as List;
    const { next, clashes } = rebase(opened, list(line('a')), list(line('b')));
    expect(ids(next)).toBe('a b');
    expect(clashes).toEqual([]);
  });
  it('still says so when both changed the same words', () => {
    const opened = list(line('a'));
    const mine = list({ id: 'a', text: 'mine' });
    const theirs = list({ id: 'a', text: 'theirs' });
    expect(rebase(opened, mine, theirs).clashes).toEqual(['text']);
  });
});
it('a dashboard never fetches a whole list for one number, and uses one that is here', async () => {
  const store = new MemoryDocuments();
  const path = 'users/me/modules/tasks/items';
  await store.write(
    Array.from({ length: 120 }, (_, i) => ({
      path: `${path}/t${String(i).padStart(3, '0')}`,
      data: {
        ...makeItem('me', { title: `T${i}`, activity: {} }),
        id: `t${String(i).padStart(3, '0')}`,
      },
    })),
  );
  const repo = new LocalDocuments('me', Promise.resolve(store), { status() {}, refused() {} });
  const ctx = {
    repo,
    spaceType: 'personal',
    spaceId: 'me',
    viewerUid: 'me',
    effectiveScope: 'full_edit',
    readOnly: false,
  } as const;
  const sweep = vi.spyOn(store, 'sweep');
  await expect(everyItem({ ...ctx, thrifty: true }, 'tasks')).rejects.toBeInstanceOf(NotHereYet);
  expect(sweep).not.toHaveBeenCalled();
  expect(await everyItem(ctx, 'tasks')).toHaveLength(120);
  const asked = sweep.mock.calls.length;
  expect(await everyItem({ ...ctx, thrifty: true }, 'tasks')).toHaveLength(120);
  expect(sweep.mock.calls.length).toBe(asked);
  await repo.close(false);
});
it('a dashboard counts once and reads a list that turns out to be short', async () => {
  const store = new MemoryDocuments();
  const at = (plugin: string) => `users/me/modules/${plugin}/items`;
  const add = (plugin: string, n: number) =>
    store.write(
      Array.from({ length: n }, (_, i) => ({
        path: `${at(plugin)}/r${i}`,
        data: { ...makeItem('me', { title: `R${i}`, activity: {} }), id: `r${i}` },
      })),
    );
  await add('habits', 3);
  await add('goals', 9);
  const repo = new LocalDocuments('me', Promise.resolve(store), { status() {}, refused() {} });
  const manifest = { dashboardQuery: () => ({ filter: {}, size: 4 }) } as never;
  const ctx = {
    repo,
    manifest,
    thrifty: true,
    spaceType: 'personal',
    spaceId: 'me',
    viewerUid: 'me',
    effectiveScope: 'full_edit',
    readOnly: false,
  } as const;
  const count = vi.spyOn(store, 'count');
  expect(await everyItem(ctx, 'habits')).toHaveLength(3);
  // Nothing at all is an answer too.
  expect(await everyItem(ctx, 'notes')).toEqual([]);
  await expect(everyItem(ctx, 'goals')).rejects.toBeInstanceOf(NotHereYet);
  await expect(everyItem(ctx, 'goals')).rejects.toBeInstanceOf(NotHereYet);
  expect(count).toHaveBeenCalledTimes(3);
  // The dashboard's own list came back full, so there is nothing to count.
  const records = { money: Array.from({ length: 4 }, (_, i) => note(i)) };
  await expect(everyItem({ ...ctx, records }, 'money')).rejects.toBeInstanceOf(NotHereYet);
  expect(count).toHaveBeenCalledTimes(3);
  // Someone else's list can only be asked for as shared, so it is never counted.
  await expect(everyItem({ ...ctx, spaceId: 'you' }, 'habits')).rejects.toBeInstanceOf(NotHereYet);
  expect(count).toHaveBeenCalledTimes(3);
  await repo.close(false);
});
describe('what a list leaves on this device', () => {
  /** Takes over what the shelf writes: only the rows that differ from what it was given before. */
  function shelved() {
    const kept = new Map<string, BaseDocument>();
    vi.spyOn(Shelf.prototype, 'keepList').mockImplementation((_, before, after) => {
      for (const row of after) if (!before.includes(row)) kept.set(row.id, row);
      for (const row of before) if (!after.some((r) => r.id === row.id)) kept.delete(row.id);
    });
    vi.spyOn(Shelf.prototype, 'dropLists').mockImplementation(() => kept.clear());
    return () => [...kept.keys()].sort();
  }
  afterEach(() => vi.restoreAllMocks());
  const some = { path: own, filter: { deletedAt: null }, size: 2 };
  const ids = many(3).map((n) => n.id);

  it('holds the records a dashboard had asked for before', async () => {
    const [server, kept] = [new Server(), shelved()];
    await seed(server, own, many(3));
    const repo = device(server);
    // Two records are on screen first. Then a total reads the whole list, and finds the same two.
    repo.follow(some, () => {});
    await pause();
    expect(await repo.all(own)).toHaveLength(3);
    expect(kept()).toEqual(ids);
  });
  it('holds them too when the room itself is opened', async () => {
    const [server, kept] = [new Server(), shelved()];
    await seed(server, own, many(3));
    const repo = device(server);
    repo.follow(some, () => {});
    await pause();
    repo.follow(whole(own), () => {});
    await pause();
    expect(kept()).toEqual(ids);
    // From then on only what changed is written.
    repo.post([change(own, { ...note(1, 'New words'), revision: 2 }, 1)]);
    const [, before, after] = vi.mocked(Shelf.prototype.keepList).mock.lastCall ?? [];
    expect(after?.filter((row) => !before?.includes(row)).map((r) => r.id)).toEqual(['n0001']);
  });
  it('holds them again after a restore, also those that did not change', async () => {
    const [server, kept] = [new Server(), shelved()];
    await seed(server, own, many(3));
    const repo = device(server);
    repo.follow(whole(own), () => {});
    await pause();
    repo.refresh();
    await pause();
    expect(kept()).toEqual(ids);
  });
});
describe('a burst of changes made here', () => {
  /** Changes 120 records, leaves, and comes back after a while as another visit would. */
  async function comeBack(after: number, byOther?: number) {
    const server = new Server();
    await seed(server, own, many(120));
    const repo = device(server);
    const visit = async () => {
      server.reads = 0;
      const stop = repo.follow(whole(own), () => {});
      await pause();
      stop();
      repo.quiet('users/me/');
      return server.reads;
    };
    const now = vi.spyOn(Date, 'now');
    let time = realNow();
    now.mockImplementation(() => time);
    await visit();
    time += 120_000;
    await visit();
    await visit();
    time += 120_000;
    // Each save goes out while nobody follows the list, so its stamp is only learnt later.
    await repo.write(many(120).map((n) => change(own, { ...n, revision: 2 }, 1)));
    await pause();
    time += byOther ?? 0;
    if (byOther)
      await server.write([5, 6].map((n) => change(own, { ...note(n, 'Theirs'), revision: 3 }, 2)));
    time += after;
    const reads = [await visit(), await visit()];
    now.mockRestore();
    return reads;
  }
  const realNow = Date.now.bind(Date);
  it('is read back once, when the server had confirmed it more than a minute before', async () => {
    const [first = 0, second] = await comeBack(180_000);
    expect(first).toBeGreaterThanOrEqual(120);
    expect(second).toBe(1);
  });
  it('is read back once also when somebody else changed something with it', async () => {
    expect((await comeBack(180_000, 2_000))[1]).toBe(1);
  });
  it('is read back again while something older could still turn up', async () => {
    expect((await comeBack(5_000))[1]).toBeGreaterThan(1);
    // Somebody else changed two records a moment before this visit. Those two are asked for again.
    expect((await comeBack(5_000, 180_000))[1]).toBe(2);
  });
  it('does not trust what it knew about the clock for longer than a day', async () => {
    expect((await comeBack(2 * 86_400_000))[1]).toBeGreaterThan(1);
  });
});
describe('how old an answer is', () => {
  const month = { path: 'users/me/habitRollups', filter: { id: '2026-12' }, size: 1 };
  it('is known once the server has answered, also when it had nothing', async () => {
    const repo = device(new Server());
    expect([repo.heard(month), repo.heard(whole(own))]).toEqual([0, 0]);
    const began = Date.now();
    repo.follow(month, () => {})();
    repo.follow(whole(own), () => {});
    await pause();
    expect(repo.heard(month)).toBeGreaterThanOrEqual(began);
    expect(repo.heard(whole(own))).toBeGreaterThanOrEqual(began);
  });
  it('stays with the rows on this device, and is unknown for rows of an earlier version', async () => {
    const kept: [string, number | undefined][] = [];
    vi.spyOn(Shelf.prototype, 'keep').mockImplementation((key, _, heard) => {
      kept.push([key, heard]);
    });
    const server = new Server();
    const first = device(server);
    first.follow(month, () => {});
    await pause();
    const [key = '', heard = 0] = kept.at(-1) ?? [];
    expect(heard).toBeGreaterThan(0);
    for (const [saved, expected] of [
      [heard, heard],
      [undefined, 0],
    ] as const) {
      vi.spyOn(Shelf.prototype, 'load').mockResolvedValueOnce([
        { key, rows: '[]', at: Date.now(), heard: saved },
      ]);
      const next = device(server);
      await next.remembered;
      expect(next.heard(month)).toBe(expected);
    }
    vi.restoreAllMocks();
  });
  it('does not grow younger while there is no connection', async () => {
    const repo = device(new Server());
    const stop = repo.follow(whole(own), () => {});
    await pause();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const last = repo.heard(whole(own));
    await new Promise((done) => setTimeout(done, 15));
    expect(repo.heard(whole(own))).toBe(last);
    stop();
    online.mockReturnValue(true);
    // Listening again, it is up to date by itself.
    await new Promise((done) => setTimeout(done, 5));
    expect(repo.heard(whole(own))).toBeGreaterThan(last);
    online.mockRestore();
  });
  it('is forgotten when the rows may be wrong', async () => {
    const repo = device(new Server());
    repo.follow(month, () => {})();
    await pause();
    repo.quiet('users/me/');
    repo.doubt();
    expect(repo.heard(month)).toBe(0);
  });
});
