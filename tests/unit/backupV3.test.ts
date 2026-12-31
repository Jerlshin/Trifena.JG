import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import {
  commitImportPersonalBackup,
  computeSha256Hex,
  dryRunImportPersonalBackup,
  exportPersonalBackupJson,
  exportSpreadsheets,
  parseAndVerifyBackupJson,
} from '@core/backup/backupService';
import {
  decryptBackup,
  encryptBackup,
  isEncrypted,
  WrongPassphrase,
} from '@core/backup/encryption';
import { backupDue, remindLater } from '@core/backup/reminder';
import { base, change } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import { blankDay, moodIndex } from '@plugins/journal/engine';
import { type Entry, posting } from '@plugins/money/engine';
import { label, parsePassage } from '@plugins/scripture/engine';
import { sameCurrency } from '@shared/money/fx';
import { describe, expect, it } from 'vitest';

const uid = 'u1';
const user = {
  uid,
  displayName: 'Ana',
  email: null,
  photoUrl: null,
  provider: 'local-sandbox' as const,
};
const root = `users/${uid}`;
const day = '2026-12-30';
async function filled() {
  const store = new InMemoryDataStore({ persistToBrowserStorage: false });
  await loadOrBootstrapWorkspace(store, user);
  const repo = store.documents;
  const put = (plugin: string, id: string, payload: object, extra: object = {}) =>
    repo.write([
      change(`${root}/modules/${plugin}/items`, { ...makeItem(uid, payload), id, ...extra }),
    ]);
  const common = { tags: [], links: [], activity: { [day]: 1 } };
  await put('habits', 'walk', {
    title: 'Walk',
    mode: 'Binary',
    goal: 1,
    unit: '',
    steps: [],
    start: '2026-12-01',
    anchor: 'Morning',
    area: '',
    cue: '',
    schedule: 'Daily',
    days: [0, 1, 2, 3, 4, 5, 6],
    interval: 1,
    state: 'Active',
    summary: false,
  });
  const mark = {
    root,
    score: 1,
    value: 1,
    steps: [],
    skip: false,
    note: '',
    recorded: true,
    timezone: 'UTC',
  };
  await repo.write([
    change(`${root}/habitLogs`, {
      ...base(`walk_${day}`),
      habitId: 'walk',
      localDate: day,
      ...mark,
    } as never),
    change(`${root}/habitRollups`, {
      ...base('2026-12'),
      marks: { [`walk_${day}`]: mark },
    } as never),
  ]);
  await put('tasks', 'task', {
    ...common,
    title: 'Call',
    due: day,
    priority: 'high',
    rank: 1,
    stage: 'Done',
    repeat: 'Monthly',
    anchor: 30,
    assignee: '',
    subtasks: [],
  });
  const unlockAt = Date.UTC(2030, 0, 1);
  await put('notes', 'letter', {
    ...common,
    title: 'Letter',
    body: '',
    folder: 'Notebook',
    pinned: false,
    capsule: { unlockDate: '2030-01-01', unlockAt, timezone: 'UTC', opened: false },
  });
  await repo.write([
    change(`${root}/capsules`, {
      ...base(`letter_${unlockAt}`),
      author: uid,
      unlockAt,
      body: 'Hello, future',
      links: [],
    } as never),
  ]);
  await put('money', 'cash', {
    kind: 'wallet',
    title: 'Cash',
    type: 'Cash',
    currency: 'EUR',
    archived: false,
  });
  const entry: Entry = {
    kind: 'expense',
    day,
    tz: 'UTC',
    at: `${day}T10:00:00.000Z`,
    by: uid,
    title: 'Market',
    category: 'Groceries',
    wallet: 'cash',
    amount: -1250,
    currency: 'EUR',
    home: 'EUR',
    homeAmount: -1250,
    fx: sameCurrency(day),
  };
  await repo.write(posting(root, 'market', entry));
  const passage = parsePassage('Sir 2:1-6');
  if (!passage) throw Error('Unreadable');
  await put(
    'scripture',
    'verse',
    {
      ...common,
      ...passage,
      kind: 'verse',
      title: label(passage),
      translation: 'RSV-2CE',
      text: 'My own words',
      body: 'Held',
      codes: ['CCC 227'],
    },
    { deletedAt: `${day}T11:00:00.000Z`, deletedBy: uid },
  );
  await put('goals', 'goal', {
    ...common,
    title: 'Save',
    body: '',
    start: day,
    due: null,
    target: 100_000,
    unit: 'EUR',
    currency: 'EUR',
    metric: { plugin: 'money', id: 'wallet:cash', label: 'Cash balance' },
    progress: { value: 0, asOf: '' },
    milestones: [],
    state: 'Active',
  });
  const page = blankDay(uid, day);
  const item = { ...page, revision: 1, payload: { ...page.payload, mood: 4, energy: 3 } };
  const path = `${root}/modules/journal/items`;
  await repo.write([change(path, item), ...moodIndex(path, item)]);
  await put('analytics', 'numbers', {
    kind: 'numbers',
    title: 'Last seven days',
    day,
    asOf: `${day}T10:00:00.000Z`,
    final: true,
    numbers: [],
    lines: [],
  });
  return store;
}
const registry = createDefaultPluginRegistry();
describe('backup v5', () => {
  it('carries all sixteen built-in modules through an empty account without losing a field', async () => {
    const store = await filled();
    const archive = await exportPersonalBackupJson(store, registry, uid);
    const text = JSON.stringify(archive);
    expect(Object.keys(archive.data.plugins).sort()).toEqual([
      'analytics',
      'body',
      'decisions',
      'goals',
      'habits',
      'hearth',
      'home',
      'journal',
      'library',
      'money',
      'notes',
      'people',
      'rhythm',
      'scripture',
      'tasks',
      'travel',
    ]);
    expect(text).toContain('Hello, future');
    const empty = new InMemoryDataStore({ persistToBrowserStorage: false });
    const { archive: read, summary } = await dryRunImportPersonalBackup(
      empty,
      uid,
      text,
      'skip_existing',
    );
    expect(summary).toMatchObject({
      checksumVerified: true,
      pluginRecords: { toUpdate: 0, toSkip: 0 },
    });
    await commitImportPersonalBackup(empty, uid, read, 'skip_existing');
    const again = await exportPersonalBackupJson(empty, registry, uid);
    const records = (a: typeof archive) =>
      Object.fromEntries(Object.entries(a.data.plugins).map(([id, p]) => [id, p.records]));
    expect(records(again)).toEqual(records(archive));
    // The balance is rebuilt by posting the entries again, not copied.
    expect(await empty.documents.read(`${root}/ledgerBalances/current`)).toMatchObject({
      marks: { cash: -1250 },
    });
    // A second restore changes nothing, in the mode that prefers the file too.
    const repeat = await dryRunImportPersonalBackup(empty, uid, text, 'skip_existing');
    expect(repeat.summary.pluginRecords).toMatchObject({ toInsert: 0, toUpdate: 0 });
    await commitImportPersonalBackup(empty, uid, read, 'replace');
    expect(await empty.documents.read(`${root}/ledgerBalances/current`)).toMatchObject({
      marks: { cash: -1250 },
    });
  });
  it('still opens version 2 and version 3 archives cleanly, and notices one that was edited', async () => {
    const { archive } = await parseAndVerifyBackupJson(
      JSON.stringify(await exportPersonalBackupJson(await filled(), registry, uid)),
    );
    const { habits, tasks, notes } = archive.data.plugins;
    const { customPlugins: _drop, ...v3Data } = archive.data;
    const data = { ...v3Data, plugins: { habits, tasks, notes } };
    const sorted = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(sorted)
        : value && typeof value === 'object'
          ? Object.fromEntries(
              Object.entries(value)
                .sort(([a], [b]) => (a < b ? -1 : 1))
                .map(([k, v]) => [k, sorted(v)]),
            )
          : value;
    const olderV2 = {
      ...archive,
      format: 'trifena-backup-v2',
      schemaVersion: 2,
      appVersion: '0.2.0',
      data,
      sha256Checksum: await computeSha256Hex(JSON.stringify(sorted(data))),
    };
    const openedV2 = await parseAndVerifyBackupJson(JSON.stringify(olderV2));
    expect(openedV2).toMatchObject({
      checksumVerified: true,
      archive: { format: 'trifena-backup-v5' },
    });
    const olderV3 = {
      ...archive,
      format: 'trifena-backup-v3',
      schemaVersion: 3,
      appVersion: '1.0.0',
      data,
      sha256Checksum: await computeSha256Hex(JSON.stringify(sorted(data))),
    };
    const openedV3 = await parseAndVerifyBackupJson(JSON.stringify(olderV3));
    expect(openedV3).toMatchObject({
      checksumVerified: true,
      archive: { format: 'trifena-backup-v5' },
    });
    const edited = structuredClone(olderV2);
    edited.data.profile.displayName = 'Someone else';
    expect((await parseAndVerifyBackupJson(JSON.stringify(edited))).checksumVerified).toBe(false);
  });
  it('still opens a version 4 archive', async () => {
    const { archive } = await parseAndVerifyBackupJson(
      JSON.stringify(await exportPersonalBackupJson(await filled(), registry, uid)),
    );
    const v4 = { ...archive, format: 'trifena-backup-v4', schemaVersion: 4 };
    expect(await parseAndVerifyBackupJson(JSON.stringify(v4))).toMatchObject({
      checksumVerified: true,
      archive: { format: 'trifena-backup-v5', data: archive.data },
    });
  });
  it('carries logs, and brings back missing days of a month that exists already', async () => {
    const store = await filled();
    const logs = `${root}/modules/people/logs`;
    const month = `${root}/habitRollups`;
    const year = { ...base('2026'), last: 'a', marks: { a: { by: uid, day: '2026-02-01' } } };
    await store.documents.write([
      change(logs, year),
      change(month, { ...base('2025-03'), marks: { h_2025_03_01: 1, h_2025_03_02: 1 } } as never),
    ]);
    const archive = await exportPersonalBackupJson(store, registry, uid);
    const fresh = new InMemoryDataStore({ persistToBrowserStorage: false });
    // Someone started again and ticked something before they found their backup.
    await fresh.documents.write([
      change(month, { ...base('2025-03'), marks: { h_2025_03_02: 5 } } as never),
      change(logs, { ...year, marks: { b: { by: uid, day: '2026-03-01' } }, last: 'b' } as never),
    ]);
    await commitImportPersonalBackup(fresh, uid, archive, 'skip_existing');
    expect(await fresh.documents.read(`${month}/2025-03`)).toMatchObject({
      marks: { h_2025_03_01: 1, h_2025_03_02: 5 },
    });
    const { marks } = (await fresh.documents.read(`${logs}/2026`)) as unknown as {
      marks: Record<string, unknown>;
    };
    expect(Object.keys(marks).sort()).toEqual(['a', 'b']);
  });
  it('restores entries with a note and tags, names what it cannot read and restores the rest', async () => {
    const store = await filled();
    const archive = await exportPersonalBackupJson(store, registry, uid);
    const { money, notes } = archive.data.plugins;
    const [first] = money?.records.transactions ?? [];
    const [note] = notes?.records.items ?? [];
    if (!first || !note || !money || !notes) throw Error('Missing records');
    const entry = { ...(first.payload.entry as object), note: 'Window seat', tags: ['lisbon'] };
    first.payload = { ...first.payload, entry };
    money.records.transactions?.push({
      ...first,
      id: 'odd',
      payload: { ...first.payload, entry: { ...entry, title: 'Half a coin', amount: 0.5 } },
    });
    const read = notes.records.items?.length ?? 0;
    notes.records.items?.push({
      ...note,
      id: 'broken',
      payload: { ...note.payload, payload: { title: 'Torn page' } },
    });
    // The checksum belongs to the changed file here, as if a newer app had written it.
    const sorted = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(sorted)
        : value && typeof value === 'object'
          ? Object.fromEntries(
              Object.entries(value)
                .sort(([a], [b]) => (a < b ? -1 : 1))
                .map(([k, v]) => [k, sorted(v)]),
            )
          : value;
    archive.sha256Checksum = await computeSha256Hex(JSON.stringify(sorted(archive.data)));
    const fresh = new InMemoryDataStore({ persistToBrowserStorage: false });
    const { warnings } = await commitImportPersonalBackup(fresh, uid, archive, 'skip_existing');
    expect(warnings).toHaveLength(2);
    expect(warnings.join()).toContain('Torn page');
    expect(warnings.join()).toContain('Half a coin');
    const again = await exportPersonalBackupJson(fresh, registry, uid);
    expect(again.data.plugins.notes?.records.items).toHaveLength(read);
    expect(JSON.stringify(again.data.plugins.money)).toContain('Window seat');
  });
  it('refuses record types and accounts that do not belong', async () => {
    const store = await filled();
    const archive = await exportPersonalBackupJson(store, registry, uid);
    const money = archive.data.plugins.money;
    if (!money) throw Error('Missing module');
    const odd = structuredClone(archive);
    if (odd.data.plugins.money)
      odd.data.plugins.money.records = { fxRates: money.records.items ?? [] };
    await expect(
      dryRunImportPersonalBackup(store, uid, JSON.stringify(odd), 'replace'),
    ).rejects.toThrow('Unsupported record type');
    await expect(
      dryRunImportPersonalBackup(store, 'someone', JSON.stringify(archive), 'replace'),
    ).rejects.toThrow('this account');
  });
  it('writes spreadsheets for money, habits, tasks and goals', async () => {
    const files = await exportSpreadsheets(await filled(), registry, uid, 'EUR');
    expect(files.map((f) => f.filename).sort()).toEqual([
      'trifena-goals-history.csv',
      'trifena-goals.csv',
      'trifena-habits.csv',
      'trifena-money.csv',
      'trifena-tasks.csv',
    ]);
    expect(files.find((f) => f.filename.includes('habits'))?.csvContent).toContain(
      `${day},Walk,Binary,1`,
    );
  });
});
describe('passphrase protection', () => {
  const text = JSON.stringify({ hello: 'Trust · 信 · €', long: 'x'.repeat(100_000) });
  it('opens with the right passphrase and nothing else', async () => {
    const sealed = await encryptBackup(text, 'four quiet river stones', 100_000);
    expect(isEncrypted(sealed)).toBe(true);
    expect(sealed).not.toContain('Trust');
    expect(await decryptBackup(sealed, 'four quiet river stones')).toBe(text);
    await expect(decryptBackup(sealed, 'four quiet river stone')).rejects.toThrow(WrongPassphrase);
    const second = await encryptBackup(text, 'four quiet river stones', 100_000);
    expect(second).not.toBe(sealed);
  });
  it('notices changes to the contents and to its own settings', async () => {
    const sealed = JSON.parse(await encryptBackup(text, 'four quiet river stones', 100_000));
    const flipped = `${sealed.data.startsWith('A') ? 'B' : 'A'}${sealed.data.slice(1)}`;
    for (const change of [
      { ...sealed, data: flipped },
      { ...sealed, kdf: { ...sealed.kdf, iterations: 100_001 } },
    ])
      await expect(
        decryptBackup(JSON.stringify(change), 'four quiet river stones'),
      ).rejects.toThrow(WrongPassphrase);
    await expect(encryptBackup(text, 'short')).rejects.toThrow('at least');
  });
});
it('reminds about backups quietly, and waits a week when asked', async () => {
  const { profile, preferences } = await loadOrBootstrapWorkspace(
    new InMemoryDataStore({ persistToBrowserStorage: false }),
    user,
  );
  const now = Date.parse(profile.createdAt);
  const later = (days: number) => now + days * 86_400_000;
  expect(backupDue(preferences, profile, later(29))).toBeNull();
  expect(backupDue(preferences, profile, later(31))).toBe(31);
  expect(backupDue({ ...preferences, backupReminderDays: 0 }, profile, later(300))).toBeNull();
  remindLater(later(31));
  expect(backupDue(preferences, profile, later(37))).toBeNull();
  expect(backupDue(preferences, profile, later(39))).toBe(39);
  localStorage.removeItem('trifena.backup.later');
});

it('takes one’s own leanings home from a circle, and nobody else’s', async () => {
  const store = await filled();
  const repo = store.documents;
  const member = {
    circle: 'home',
    uid,
    label: 'Ana',
    name: 'Home',
    role: 'editor',
    active: true,
    requestId: 'join',
  };
  const leaning = (author: string) => ({
    ...base(`move_${author}`),
    author,
    decision: 'move',
    choice: 'Stay',
    why: `Reason of ${author}`,
    opensAt: Date.UTC(2030, 0, 1),
  });
  const backup = async (decisions: string) => {
    await repo.write([
      change('memberships', { ...base(`home_${uid}`), ...member, scopes: { decisions } } as never),
    ]);
    return JSON.stringify(await exportPersonalBackupJson(store, registry, uid));
  };
  await repo.write([
    change('circles/home/leanings', leaning(uid) as never),
    change('circles/home/leanings', leaning('u2') as never),
  ]);
  const text = await backup('contribute');
  expect(text).toContain(`Reason of ${uid}`);
  expect(text).not.toContain('Reason of u2');
  // Asking for what the rules refuse would stop the whole backup.
  expect(await backup('private')).not.toContain('Reason of');
});
