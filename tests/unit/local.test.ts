import { MemoryDocuments } from '@adapters/memory/documents';
import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import { type Change, change, type Documents, revise } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/items';
import { LocalDocuments } from '@core/data/local';
import type { AuthUser } from '@core/data/types';
import { applyPatch, loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Note = Item<{ title: string; body: string }>;
const path = 'users/me/modules/notes/items';
const list = { path, filter: { deletedAt: null }, size: 50 };
const settled = () => new Promise((resolve) => setTimeout(resolve, 15));

/** A server whose answers to writes are held until the test lets them go. */
class Server extends MemoryDocuments {
  held: (() => void)[] = [];
  hold = false;
  refuse = false;
  opened = 0;
  override async write(changes: Change[]) {
    if (this.hold) await new Promise<void>((resolve) => this.held.push(resolve));
    if (this.refuse) throw Error('permission-denied');
    await super.write(changes);
  }
  override watch: Documents['watch'] = (...args) => {
    this.opened++;
    return super.watch(...args);
  };
  release() {
    this.hold = false;
    for (const go of this.held.splice(0)) go();
  }
}
const report = { status: vi.fn(), refused: vi.fn() };
const device = (source: Promise<Documents>) => new LocalDocuments('me', source, report);
const titles = (repo: LocalDocuments) => repo.rows<Note>(list).rows?.map((n) => n.payload.title);
const open: LocalDocuments[] = [];
async function ready(server: Server, ...notes: Note[]) {
  if (notes.length) await server.write(notes.map((n) => change(path, n)));
  const repo = device(Promise.resolve(server));
  open.push(repo);
  repo.follow(list, () => {});
  await settled();
  return repo;
}
const note = (title: string) => makeItem('me', { title, body: '' }) as Note;
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(async () => {
  for (const repo of open.splice(0)) await repo.close(false);
});

describe('the copy on this device', () => {
  it('shows a change in the same call, long before the server answers', async () => {
    const server = new Server();
    const first = note('Tea');
    const repo = await ready(server, first);
    server.hold = true;
    repo.post([change(path, revise(first, { payload: { title: 'Coffee', body: '' } }))]);
    expect(titles(repo)).toEqual(['Coffee']);
    expect((await server.read<Note>(`${path}/${first.id}`))?.payload.title).toBe('Tea');
    server.release();
    await settled();
    expect((await server.read<Note>(`${path}/${first.id}`))?.payload.title).toBe('Coffee');
    expect(titles(repo)).toEqual(['Coffee']);
    expect(report.refused).not.toHaveBeenCalled();
    expect(report.status).toHaveBeenLastCalledWith('synced');
  });
  it('takes a refused change back and hands it over for another try', async () => {
    const server = new Server();
    const first = note('Tea');
    const repo = await ready(server, first);
    server.refuse = true;
    const changes = [change(path, revise(first, { payload: { title: 'Coffee', body: '' } }))];
    repo.post(changes);
    expect(titles(repo)).toEqual(['Coffee']);
    await settled();
    expect(titles(repo)).toEqual(['Tea']);
    expect(report.refused).toHaveBeenCalledWith(expect.any(Error), changes);
  });
  it('does not flicker back when an older answer arrives before the change does', async () => {
    const server = new Server();
    const first = note('Tea');
    const repo = await ready(server, first);
    server.hold = true;
    repo.post([change(path, revise(first, { payload: { title: 'Coffee', body: '' } }))]);
    server.hold = false;
    // Another device adds a note, so this device hears about the list as it was, plus that note.
    await server.write([change(path, { ...note('Milk'), id: `${first.id}z` })]);
    await settled();
    expect(titles(repo)).toEqual(['Coffee', 'Milk']);
    server.release();
    await settled();
    expect(titles(repo)).toEqual(['Coffee', 'Milk']);
  });
  it('makes the edit again on top of a newer copy it had not seen', async () => {
    const server = new Server();
    const first = note('Tea');
    await server.write([change(path, first)]);
    // This device starts from what it remembers, while the record moved on elsewhere.
    const far = device(new Promise((resolve) => setTimeout(() => resolve(server), 20)));
    open.push(far);
    const theirs = revise(revise(first, {}), { payload: { title: 'Tea', body: 'Two sugars' } });
    await server.write([change(path, revise(first, {}))]);
    await server.write([change(path, theirs)]);
    const mine = change(path, revise(first, { payload: { title: 'Green tea', body: '' } }));
    vi.spyOn(far, 'find').mockReturnValueOnce(first);
    far.post([mine]);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(await server.read<Note>(`${path}/${first.id}`)).toMatchObject({
      revision: 4,
      payload: { title: 'Green tea', body: 'Two sugars' },
    });
    expect(report.refused).not.toHaveBeenCalled();
  });
  it('sends quick edits in order, so none is refused for its revision', async () => {
    const server = new Server();
    const first = note('1');
    const repo = await ready(server, first);
    let latest = first;
    for (const title of ['2', '3', '4']) {
      latest = revise(latest, { payload: { title, body: '' } });
      repo.post([change(path, latest)]);
      expect(titles(repo)).toEqual([title]);
    }
    await settled();
    expect(await server.read<Note>(`${path}/${first.id}`)).toMatchObject({
      revision: 4,
      payload: { title: '4' },
    });
    expect(report.refused).not.toHaveBeenCalled();
  });
  it('keeps a change made before the store was ready, even when the page closes', async () => {
    const early = device(new Promise(() => {}));
    const first = note('Written on the train');
    early.post([change(path, first)]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('trifena.outbox'))).toHaveLength(1);
    // The next visit finds it, shows it and delivers it.
    const server = new Server();
    const repo = await ready(server);
    await vi.waitFor(async () =>
      expect((await server.read<Note>(`${path}/${first.id}`))?.payload.title).toBe(
        'Written on the train',
      ),
    );
    expect(titles(repo)).toEqual(['Written on the train']);
    await vi.waitFor(() =>
      expect(Object.keys(localStorage).filter((k) => k.startsWith('trifena.outbox'))).toEqual([]),
    );
  });
  it('keeps every quick change until the store has it on disk', async () => {
    const waiting = () => Object.keys(localStorage).filter((k) => k.startsWith('trifena.outbox'));
    const server = new Server();
    const repo = await ready(server);
    server.hold = true;
    // The page could close on the very next line.
    repo.post([change(path, note('Ticked, then gone'))]);
    expect(waiting()).toHaveLength(1);
    await settled();
    expect(waiting()).toHaveLength(1);
    // A store with its own queue takes over as soon as that queue is on disk.
    const saved = vi.fn(async () => true);
    Object.assign(server, { saved });
    repo.post([change(path, note('Second'))]);
    await settled();
    expect(saved).toHaveBeenCalledTimes(1);
    expect(waiting()).toHaveLength(1);
    server.release();
    await settled();
    expect(waiting()).toEqual([]);
  });
  it('comes back to a page without asking again', async () => {
    const server = new Server();
    const repo = await ready(server, note('Tea'));
    expect(server.opened).toBe(1);
    repo.follow(list, () => {})();
    const back = repo.follow(list, () => {});
    expect(titles(repo)).toEqual(['Tea']);
    expect(server.opened).toBe(1);
    back();
    // A module that was switched off does stop listening, once no page shows it.
    repo.quiet('users/me/modules/tasks/');
    repo.follow({ ...list, path: 'users/me/modules/tasks/items' }, () => {})();
    await settled();
    expect(server.opened).toBe(2);
  });
  it('waits for the server where other people depend on the answer', async () => {
    const server = new Server();
    const repo = await ready(server, note('Tea'));
    server.refuse = true;
    await expect(repo.write([change(path, note('Sealed'))])).rejects.toThrow('permission-denied');
    expect(titles(repo)).toEqual(['Tea']);
  });
});

describe('a hint from what is already here', () => {
  it('names what some screen has shown, in its newest copy, and never asks the store', async () => {
    const server = new Server();
    const [tea, milk] = [note('Tea'), note('Milk')];
    await server.write([change(path, tea), change(path, milk)]);
    const repo = device(Promise.resolve(server));
    open.push(repo);
    const page = vi.spyOn(server, 'page');
    expect(repo.held(path)).toEqual([]);
    await settled();
    expect(server.opened).toBe(0);
    expect(page).not.toHaveBeenCalled();

    repo.follow({ path, filter: { id: tea.id }, size: 1 }, () => {});
    await settled();
    expect(repo.held<Note>(path).map((n) => n.payload.title)).toEqual(['Tea']);
    repo.post([change(path, revise(tea, { payload: { title: 'Green tea', body: '' } }))]);
    expect(repo.held<Note>(path).map((n) => n.payload.title)).toEqual(['Green tea']);
    repo.follow({ path, whole: true }, () => {});
    await settled();
    expect(repo.held<Note>(path)).toHaveLength(2);
  });
});
describe('opening a workspace', () => {
  const user: AuthUser = {
    uid: 'me',
    displayName: 'Me',
    email: null,
    photoUrl: null,
    provider: 'local-sandbox',
  };
  it('never fills a gap in a local copy with defaults', async () => {
    const store = new InMemoryDataStore();
    const patch = vi.spyOn(store, 'patchWorkspace');
    vi.spyOn(store, 'loadWorkspace').mockResolvedValueOnce({
      profile: null,
      preferences: null,
      moduleConfigs: [],
      confirmed: false,
    });
    await loadOrBootstrapWorkspace(store, user);
    expect(patch).not.toHaveBeenCalled();
    const real = await loadOrBootstrapWorkspace(store, user);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(real.moduleConfigs.length).toBeGreaterThan(10);
  });
  it('changes only what a patch names', async () => {
    const store = new InMemoryDataStore();
    const data = await loadOrBootstrapWorkspace(store, user);
    const patch = { at: new Date().toISOString(), configs: { habits: { enabled: true } } };
    const next = applyPatch(data, patch);
    expect(next.preferences).toBe(data.preferences);
    expect(next.moduleConfigs.filter((c) => c.enabled).map((c) => c.pluginId)).toEqual(['habits']);
    await store.patchWorkspace('me', patch);
    const again = await store.loadWorkspace('me');
    expect(again.moduleConfigs.filter((c) => c.enabled).map((c) => c.pluginId)).toEqual(['habits']);
  });
});
