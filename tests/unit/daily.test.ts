import { MemoryDocuments } from '@adapters/memory/documents';
import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import {
  commitImportPersonalBackup,
  computeSha256Hex,
  dryRunImportPersonalBackup,
  exportPersonalBackupJson,
} from '@core/backup/backupService';
import { createCircle } from '@core/connections/model';
import { base, change, collect, type Documents } from '@core/data/documents';
import { saveRevision } from '@core/data/drafts';
import { makeItem } from '@core/data/items';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { references, related } from '@core/links/graph';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import { note } from '@plugins/notes/engine';
import { nextDue, parse, transition } from '@plugins/tasks/engine';
import { expect, it } from 'vitest';

const today = '2026-12-31';
const doc = {
  title: 'Walk',
  pluginId: 'habits',
  routePath: '/p/habits',
  id: 'h',
  entityType: 'items',
  tags: [],
  updatedAt: '',
};
it('parses dates, tags, priority, recurrence and clamps month ends', () => {
  const t = parse('Buy tea tomorrow !high #home', today);
  expect(t).toMatchObject({
    title: 'Buy tea',
    priority: 'high',
    due: '2027-01-01',
    tags: ['home'],
  });
  expect(nextDue('2028-01-31', 'Monthly')).toBe('2028-02-29');
  expect(nextDue('2027-01-31', 'Monthly')).toBe('2027-02-28');
  expect(nextDue(today, 'Daily')).toBe('2027-01-01');
  expect(transition({ ...t, repeat: 'Weekly' }, 'Done', today)).toMatchObject({
    due: '2027-01-08',
    stage: 'Inbox',
  });
});
it('resolves links and backlinks only within the enabled space index', () => {
  const links = references('[[Walk]] and [[Unknown]] and [[Walk]]', [doc]);
  expect(links).toEqual([{ targetPlugin: 'habits', targetId: 'h', label: 'Walk' }]);
  const n = { ...doc, id: 'n', pluginId: 'notes', title: 'Plan', links };
  expect(related(doc, [n])).toEqual([n]);
  expect(related(n, [])).toEqual([]);
});
it('retains two edits to a single base revision', async () => {
  const repo = new MemoryDocuments();
  const n = makeItem('A', note('Plan', 'first', today, []));
  await repo.write([change('notes', n)]);
  await saveRevision(repo, 'notes', 'A', { ...n, payload: { ...n.payload, body: 'second' } });
  const copy = await saveRevision(repo, 'notes', 'B', {
    ...n,
    payload: { ...n.payload, body: 'third' },
  });
  expect(copy.payload.conflictOf).toBe(n.id);
  expect((await repo.read<typeof n>(`notes/${n.id}`))?.payload.body).toBe('second');
  expect(copy.payload.body).toBe('third');
});
const uid = 'A';
async function fixture() {
  const store = new InMemoryDataStore();
  await loadOrBootstrapWorkspace(store, {
    uid,
    displayName: 'Alex',
    email: null,
    photoUrl: null,
    provider: 'local-sandbox',
  });
  return store;
}
it('round trips paginated records, rollups, links and historical circles without replaying permissions', async () => {
  const store = await fixture(),
    repo = store.documents;
  const rows = Array.from({ length: 52 }, (_, i) =>
    makeItem(uid, note(`Item ${i}`, '[[Walk]]', today, [doc])),
  );
  const path = 'users/A/modules/notes/items';
  const mark = { ...base('2026-12'), marks: { h: { score: 1 } } };
  await repo.write([...rows.map((n) => change(path, n)), change('users/A/habitRollups', mark)]);
  await createCircle(repo, uid, 'Alex', 'Friends');
  const archive = await exportPersonalBackupJson(store, defaultPluginRegistry, uid);
  const fresh = new InMemoryDataStore();
  const { summary } = await dryRunImportPersonalBackup(
    fresh,
    uid,
    JSON.stringify(archive),
    'skip_existing',
  );
  expect(summary.pluginRecords.toInsert).toBe(55);
  expect(await fresh.getUserProfile(uid)).toBeNull();
  await commitImportPersonalBackup(fresh, uid, archive, 'skip_existing');
  const unstamped = async (from: Documents) =>
    (await collect(from, path)).map(({ syncedAt: _, ...doc }) => doc);
  expect(await unstamped(fresh.documents)).toEqual(await unstamped(repo));
  expect(await fresh.documents.read('users/A/habitRollups/2026-12')).toEqual(mark);
  expect(await collect(fresh.documents, 'memberships')).toHaveLength(0);
  const restored = await exportPersonalBackupJson(fresh, defaultPluginRegistry, uid);
  expect(restored.data.history).toEqual(archive.data.history);
  expect(
    (await commitImportPersonalBackup(fresh, uid, archive, 'skip_existing')).restoredPluginRecords,
  ).toBe(0);
  archive.data.profile.displayName = 'Changed';
  await expect(commitImportPersonalBackup(fresh, uid, archive, 'replace')).rejects.toThrow(
    /Checksum/,
  );
});
it('verifies original v1 checksum before adding v2 sections', async () => {
  const s = await fixture();
  const old = { ...base(), pluginId: 'notes', entityType: 'note', payload: { text: 'Original' } };
  await s.savePluginRecord(uid, old);
  const archive = await exportPersonalBackupJson(s, defaultPluginRegistry, uid);
  const { profile, preferences, moduleConfigs, legacy: plugins } = archive.data;
  const data = { profile, preferences, moduleConfigs, plugins };
  const json = JSON.stringify(data, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
  const v1 = {
    ...archive,
    format: 'trifena-backup-v1',
    schemaVersion: 1,
    data,
    sha256Checksum: await computeSha256Hex(json),
  };
  const fresh = new InMemoryDataStore();
  const preview = await dryRunImportPersonalBackup(fresh, uid, JSON.stringify(v1), 'skip_existing');
  expect(preview.summary.valid).toBe(true);
  await commitImportPersonalBackup(fresh, uid, preview.archive, 'skip_existing');
  expect(await fresh.listPluginRecords(uid, 'notes', { limit: 50 })).toEqual([old]);
});

it('restores complete v2 domain records including tombstones with the original metadata', async () => {
  const { logBatch, clear } = await import('@plugins/habits/engine');
  const store = await fixture(),
    repo = store.documents;
  const h = makeItem<import('@plugins/habits/engine').Habit>(uid, {
    title: 'Listen',
    start: today,
    mode: 'Binary' as const,
    unit: '',
    area: 'Home',
    steps: [],
    anchor: 'Morning',
    goal: 1,
    days: [0, 1, 2, 3, 4, 5, 6],
    cue: 'Coffee',
    interval: 1,
    schedule: 'Daily' as const,
    summary: true,
    state: 'Active' as const,
  });
  const t = {
    ...makeItem(uid, parse('Take notes !high #home today', today)),
    deletedAt: new Date().toISOString(),
    deletedBy: uid,
    purgeAfter: '2027-01-30T00:00:00.000Z',
  };
  const n = makeItem(uid, note('Listen', '[[Walk]]', today, [doc]));
  const { batch } = logBatch(
    uid,
    'Pacific/Auckland',
    'users/A',
    h,
    today,
    { ...clear, note: 'A personal thought', recorded: true, value: 1 },
    undefined,
    [h],
  );
  await repo.write([
    ...batch,
    change('users/A/modules/habits/items', h),
    change('users/A/modules/tasks/items', t),
    change('users/A/modules/notes/items', n),
  ]);
  const owner = await createCircle(repo, uid, 'A', 'Meetups');
  const grant = {
    ...base('A_B'),
    owner: 'A',
    viewer: 'B',
    circle: owner.circle,
    scopes: { habits: 'summary_only', notes: 'private', tasks: 'comment' },
  };
  await repo.write([
    change('grants', grant),
    change(`circles/${owner.circle}/modules/notes/items`, n),
  ]);
  const archive = await exportPersonalBackupJson(store, defaultPluginRegistry, uid);
  const fresh = new InMemoryDataStore();
  const preview = await dryRunImportPersonalBackup(
    fresh,
    uid,
    JSON.stringify(archive),
    'skip_existing',
  );
  await commitImportPersonalBackup(fresh, uid, preview.archive, 'skip_existing');
  const again = await exportPersonalBackupJson(fresh, defaultPluginRegistry, uid);
  for (const id of ['notes', 'tasks', 'habits'])
    expect(again.data.plugins[id]?.records).toEqual(archive.data.plugins[id]?.records);
  expect(again.data.history).toEqual(archive.data.history);
  expect(await fresh.documents.read('grants/A_B')).toBeNull();
  // The server stamps what it takes. Everything else comes back as it was.
  expect(await fresh.documents.read(`users/A/modules/tasks/items/${t.id}`)).toEqual({
    ...t,
    syncedAt: expect.any(Number),
  });
  expect(again.data.profile).toEqual(archive.data.profile);
  expect(again.data.preferences).toEqual(archive.data.preferences);
  expect(again.data.moduleConfigs).toEqual(archive.data.moduleConfigs);
});
