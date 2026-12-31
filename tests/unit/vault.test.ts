import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import { exportPersonalBackupJson } from '@core/backup/backupService';
import { buildMarkdownVaultFiles, buildPrintableLifeBookHtml } from '@core/backup/sovereignExport';
import { base, change } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { BaseDocument } from '@shared/schemas/base';
import { beforeAll, expect, it } from 'vitest';
import { fullLife } from '../fullLife';
import { uid } from '../life';

const now = Date.parse('2027-01-10T12:00:00Z');
const long = `${'word '.repeat(400)}the last words`;
let archive: Awaited<ReturnType<typeof exportPersonalBackupJson>>;
beforeAll(async () => {
  const store = new InMemoryDataStore({ persistToBrowserStorage: false });
  await loadOrBootstrapWorkspace(store, {
    uid,
    displayName: 'Sam',
    email: null,
    photoUrl: null,
    provider: 'local-sandbox',
  });
  const own = fullLife().filter(([path]) => path.startsWith('users/'));
  await store.documents.write(
    own.map(([path, data]) => ({ path, data: structuredClone(data) as BaseDocument })),
  );
  const note = { tags: ['a "quoted" tag'], activity: {}, folder: 'Notebook', pinned: false };
  const add = (plugin: string, payload: object) =>
    change(`users/${uid}/modules/${plugin}/items`, makeItem(uid, payload));
  await store.documents.write([
    add('notes', { ...note, title: 'Long one', body: long, links: [{ label: 'River' }] }),
    add('notes', {
      ...note,
      title: 'To next year',
      body: 'Not before its day.',
      links: [],
      capsule: { unlockAt: Date.parse('2027-06-01T00:00:00Z'), opened: false },
    }),
    add('decisions', {
      ...{ kind: 'decision', title: 'Which flat', tags: [], links: [], activity: {} },
      cases: [{ id: 'a', option: 'Stay', cost: { minorUnits: 1_440_050, currency: 'EUR' } }],
    }),
    change(`users/${uid}/modules/people/logs`, {
      ...base('2026'),
      marks: { a: { day: '2026-05-01', how: 'call', by: uid }, b: { by: uid, gone: true } },
      last: 'b',
    } as BaseDocument),
  ]);
  archive = await exportPersonalBackupJson(store, createDefaultPluginRegistry(), uid);
});

it('writes every live record of all modules, each to a file of its own', () => {
  const files = buildMarkdownVaultFiles(archive, now);
  const live = Object.values(archive.data.plugins).flatMap((p) =>
    (p.records.items ?? []).filter((r) => !r.deletedAt),
  );
  const pages = files.filter((f) => f.content.startsWith('---\nid: '));
  expect(live.length).toBeGreaterThan(1500);
  expect(pages).toHaveLength(live.length);
  expect(new Set(files.map((f) => f.path.toLowerCase())).size).toBe(files.length);
  for (const f of files) expect(f.content).not.toMatch(/undefined|\[object Object\]|NaN/);
});
it('keeps fields, lists, links, logs and exact amounts', () => {
  const files = buildMarkdownVaultFiles(archive, now);
  const file = (part: string) => files.find((f) => f.path.includes(part))?.content ?? '';
  expect(file('travel/Three weeks at home')).toContain(
    '- Kind: Flight · Title: FRA → COK · Code: K7TQ2P',
  );
  expect(file('Stay in the flat')).toContain('chosen: "Stay a year"');
  expect(file('Long one')).toContain('the last words');
  expect(file('Long one')).toContain('- [[River]]');
  expect(file('Long one')).toContain('tags: ["a \\"quoted\\" tag"]');
  const log = file('people/logs/2026');
  expect(log).toContain('- **a** Day: 2026-05-01 · How: call');
  expect(log).not.toContain('**b**');
  const ledger = files.filter((f) => f.path.startsWith('money/ledger/')).map((f) => f.content);
  expect(ledger.join('\n')).toMatch(/\| Streaming \| Subscriptions \| -12\.99 \| EUR \|/);
});
it('writes a cost inside a record as an amount', () => {
  const page = buildMarkdownVaultFiles(archive, now).find((f) =>
    f.content.includes('# Which flat'),
  );
  expect(page?.content).toContain('- Option: Stay · Cost: 14400.50 EUR');
});

it('leaves nothing out of the Life Book, and keeps a sealed letter sealed', () => {
  const html = buildPrintableLifeBookHtml(archive, now);
  expect(html).toContain('the last words');
  expect(html.match(/<h3>Task /g)).toHaveLength(400);
  const vault = buildMarkdownVaultFiles(archive, now)
    .map((f) => f.content)
    .join('\n');
  for (const text of [html, vault]) {
    expect(text).not.toContain('Not before its day.');
    expect(text).toContain('Sealed until 2027-06-01');
  }
  expect(JSON.stringify(archive)).toContain('Not before its day.');
  expect(buildPrintableLifeBookHtml(archive, Date.parse('2027-06-02T00:00:00Z'))).toContain(
    'Not before its day.',
  );
});
