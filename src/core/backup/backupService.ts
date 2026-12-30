import type { Member } from '@core/connections/model';
import { change, collect, type Documents } from '@core/data/documents';
import type { DataStore } from '@core/data/types';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { PluginRegistry } from '@core/plugins/registry';
import type { SpaceContext } from '@core/plugins/types';
import type { BaseDocument } from '@shared/schemas/base';
import {
  BackupArchiveV1Schema,
  type BackupArchiveV2,
  BackupArchiveV2Schema,
  type BackupPluginPayload,
} from '@shared/schemas/base';

export type ImportMode = 'skip_existing' | 'merge_newer' | 'replace';

export interface BackupDryRunSummary {
  valid: boolean;
  checksumVerified: boolean;
  archiveExportedAt: string;
  archiveSchemaVersion: number;
  profileChange: 'insert' | 'update' | 'skip';
  preferencesChange: 'insert' | 'update' | 'skip';
  moduleConfigs: { toInsert: number; toUpdate: number; toSkip: number };
  pluginRecords: { toInsert: number; toUpdate: number; toSkip: number };
  warnings: string[];
}

export interface BackupCommitResult {
  restoredModuleConfigs: number;
  restoredPluginRecords: number;
  skippedPluginRecords: number;
}

function stableStringify(value: unknown, legacy = false): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item, legacy)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    legacy ? a.localeCompare(b) : a < b ? -1 : a > b ? 1 : 0,
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v, legacy)}`).join(',')}}`;
}

export async function computeSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof globalThis.crypto?.subtle === 'undefined') {
    throw new Error('Web Crypto API (crypto.subtle) is required for backup checksum verification.');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function context(repo: Documents, uid: string): SpaceContext {
  return {
    repo,
    spaceType: 'personal',
    spaceId: uid,
    viewerUid: uid,
    effectiveScope: 'full_edit',
    readOnly: false,
  };
}
type History = BackupArchiveV2['data']['history'][number];
async function history(repo: Documents, uid: string) {
  const stored = await collect<History>(repo, `users/${uid}/archive`);
  const rows = new Map(stored.map((r) => [r.source, r]));
  async function retain(path: string, doc: BaseDocument) {
    const source = `${path}/${doc.id}`;
    const id = await computeSha256Hex(source);
    rows.set(source, { ...doc, id, source, document: { ...doc } });
  }
  async function capture(path: string, filter: Record<string, string> = {}) {
    const items = await collect(repo, path, filter);
    for (const i of items) await retain(path, i);
    return items;
  }
  const memberOf = (await capture('memberships', { uid })) as Member[];
  await capture('grants', { owner: uid });
  await capture('grants', { viewer: uid });
  await capture(`users/${uid}/summaries`);
  await capture(`users/${uid}/cheers`);
  for (const p of ['tasks', 'notes']) {
    const path = `users/${uid}/modules/${p}`;
    await capture(`${path}/summaries`);
    for (const item of await collect(repo, `${path}/items`, { shared: true }))
      await capture(`${path}/items/${item.id}/comments`);
  }
  for (const m of memberOf.filter((m) => m.active)) {
    const root = `circles/${m.circle}`;
    const circle = await repo.read(root);
    if (circle) await retain('circles', circle);
    if (m.role !== 'owner') continue;
    await capture('memberships', { circle: m.circle });
    await capture(`${root}/summaries`);
    await capture(`${root}/cheers`);
    for (const p of defaultPluginRegistry.getAll().filter((p) => p.deliveryPhase === 2)) {
      const path = `${root}/modules/${p.id}/items`;
      const items = await capture(path);
      if (p.id !== 'habits') await capture(`${root}/modules/${p.id}/summaries`);
      for (const i of items) await capture(`${path}/${i.id}/comments`);
    }
  }
  return [...rows.values()].sort((a, b) => a.id.localeCompare(b.id));
}
async function legacyRows(store: DataStore, uid: string, pluginId: string) {
  return store.listPluginRecords(uid, pluginId, {
    limit: Number.MAX_SAFE_INTEGER,
    includeDeleted: true,
  });
}
export async function exportPersonalBackupJson(
  store: DataStore,
  registry: PluginRegistry,
  uid: string,
): Promise<BackupArchiveV2> {
  const [profile, preferences, moduleConfigs] = await Promise.all([
    store.getUserProfile(uid),
    store.getUserPreferences(uid),
    store.listModuleConfigs(uid),
  ]);
  if (!profile || !preferences) throw Error('Open your workspace before backing up.');
  const exportedAt = new Date().toISOString();
  const legacy: Record<string, BackupPluginPayload> = {};
  const plugins: Record<string, BackupPluginPayload> = {};
  for (const m of registry.getAll()) {
    const records: BackupPluginPayload['records'] = Object.create(null);
    for (const row of await legacyRows(store, uid, m.id)) {
      records[row.entityType] ??= [];
      records[row.entityType]?.push(row);
    }
    legacy[m.id] = { pluginId: m.id, schemaVersion: 1, records, exportedAt };
    if (m.deliveryPhase === 2)
      plugins[m.id] = await m.exportAdapter.exportJson(context(store.documents, uid));
  }
  const data = BackupArchiveV2Schema.shape.data.parse({
    profile,
    preferences,
    moduleConfigs,
    plugins,
    legacy,
    history: await history(store.documents, uid),
  });
  return BackupArchiveV2Schema.parse({
    format: 'trifena-backup-v2',
    schemaVersion: 2,
    appVersion: '0.2.0',
    scope: { spaceType: 'personal', spaceId: uid },
    exportedAt,
    data,
    sha256Checksum: await computeSha256Hex(stableStringify(data)),
  });
}
export async function parseAndVerifyBackupJson(rawJson: string) {
  const raw = JSON.parse(rawJson);
  if (raw.format === 'trifena-backup-v1') {
    const v1 = BackupArchiveV1Schema.parse(raw);
    if (v1.schemaVersion !== 1) throw Error('Unsupported v1 schema');
    const verified = v1.sha256Checksum === (await computeSha256Hex(stableStringify(v1.data, true)));
    const data = { ...v1.data, legacy: v1.data.plugins, plugins: {}, history: [] };
    const archive = BackupArchiveV2Schema.parse({
      ...v1,
      format: 'trifena-backup-v2',
      schemaVersion: 2,
      data,
      sha256Checksum: verified ? await computeSha256Hex(stableStringify(data)) : v1.sha256Checksum,
    });
    return { archive, checksumVerified: verified };
  }
  const archive = BackupArchiveV2Schema.parse(raw);
  return {
    archive,
    checksumVerified:
      archive.sha256Checksum === (await computeSha256Hex(stableStringify(archive.data))),
  };
}
function validate(archive: BackupArchiveV2, uid: string) {
  const { profile, preferences, moduleConfigs, plugins, legacy, history } = archive.data;
  if (
    archive.scope.spaceType !== 'personal' ||
    archive.scope.spaceId !== uid ||
    profile.uid !== uid ||
    preferences.uid !== uid
  )
    throw Error('Choose a backup for this account.');
  const valid = (v: string) =>
    /^[\w.-]+$/.test(v) && !['.', '..', '__proto__', 'constructor', 'prototype'].includes(v);
  if (moduleConfigs.some((c) => !valid(c.pluginId)) || history.some((r) => !valid(r.id)))
    throw Error('Invalid identifier');
  for (const bag of [plugins, legacy]) {
    for (const [p, payload] of Object.entries(bag)) {
      const manifest = defaultPluginRegistry.getById(p);
      if (!manifest || p !== payload.pluginId || payload.schemaVersion !== manifest.schemaVersion)
        throw Error('Unknown module version');
      if (bag === plugins && manifest.deliveryPhase !== 2) throw Error('Unsupported plugin');
      for (const [kind, rows] of Object.entries(payload.records)) {
        if (
          bag === plugins &&
          kind !== 'items' &&
          !(p === 'habits' && ['habitLogs', 'habitRollups'].includes(kind))
        )
          throw Error('Unsupported record type');
        for (const r of rows) {
          if (!valid(r.id) || r.pluginId !== p || r.entityType !== kind || r.schemaVersion !== 1)
            throw Error('Invalid record');
          if (bag === plugins && kind === 'items') {
            if (
              !manifest.payloadSchema?.safeParse(r.payload.payload).success ||
              typeof r.payload.author !== 'string' ||
              typeof r.payload.shared !== 'boolean' ||
              !['view_only', 'comment', 'contribute', 'full_edit'].includes(String(r.payload.cap))
            )
              throw Error('Invalid item');
          }
        }
      }
    }
  }
}
function decide(
  old: { updatedAt: string } | null | undefined,
  row: { updatedAt: string },
  mode: ImportMode,
) {
  if (!old) return 'insert';
  if (mode === 'skip_existing' || (mode === 'merge_newer' && old.updatedAt >= row.updatedAt))
    return 'skip';
  return 'update';
}
async function restore(
  store: DataStore,
  uid: string,
  archive: BackupArchiveV2,
  mode: ImportMode,
  apply: boolean,
  verified: boolean,
) {
  validate(archive, uid);
  const { profile, preferences, moduleConfigs, plugins, legacy, history } = archive.data;
  const [a, b, configs] = await Promise.all([
    store.getUserProfile(uid),
    store.getUserPreferences(uid),
    store.listModuleConfigs(uid),
  ]);
  const counts = () => ({ toInsert: 0, toUpdate: 0, toSkip: 0 });
  const summary: BackupDryRunSummary = {
    valid: verified,
    checksumVerified: verified,
    archiveExportedAt: archive.exportedAt,
    archiveSchemaVersion: 2,
    profileChange: decide(a, profile, mode),
    preferencesChange: decide(b, preferences, mode),
    moduleConfigs: counts(),
    pluginRecords: counts(),
    warnings: verified ? [] : ['Checksum mismatch. Restore is blocked.'],
  };
  const changes = moduleConfigs.filter((c) => {
    const action = decide(
      configs.find((v) => v.pluginId === c.pluginId),
      c,
      mode,
    );
    summary.moduleConfigs[
      action === 'skip' ? 'toSkip' : action === 'insert' ? 'toInsert' : 'toUpdate'
    ]++;
    return action !== 'skip';
  });
  if (apply) {
    if (summary.profileChange !== 'skip') await store.saveUserProfile(profile);
    if (summary.preferencesChange !== 'skip') await store.saveUserPreferences(preferences);
    if (changes.length) await store.saveModuleConfigsBatch(uid, changes);
  }
  const stats = summary.pluginRecords;
  for (const [id, payload] of Object.entries(legacy)) {
    const existing = new Map((await legacyRows(store, uid, id)).map((r) => [r.id, r]));
    for (const r of Object.values(payload.records).flat()) {
      const action = decide(existing.get(r.id), r, mode);
      if (action === 'skip') {
        stats.toSkip++;
        continue;
      }
      if (action === 'insert') stats.toInsert++;
      else stats.toUpdate++;
      if (apply) await store.savePluginRecord(uid, r);
    }
  }
  for (const [p, payload] of Object.entries(plugins)) {
    const adapter = defaultPluginRegistry.getById(p)?.importAdapter;
    if (!adapter) throw Error('Unknown module');
    const c = context(store.documents, uid);
    if (apply) {
      const r = await adapter.commitImport(c, payload, mode);
      stats.toInsert += r.imported;
      stats.toSkip += r.skipped;
    } else {
      const r = await adapter.dryRunImport(c, payload, mode);
      stats.toInsert += r.toInsert;
      stats.toUpdate += r.toUpdate;
      stats.toSkip += r.toSkip;
    }
  }
  const path = `users/${uid}/archive`;
  const existing = new Map((await collect(store.documents, path)).map((r) => [r.id, r]));
  for (const h of history) {
    const action = decide(existing.get(h.id), h, mode);
    if (action === 'skip') {
      stats.toSkip++;
      continue;
    }
    if (action === 'insert') stats.toInsert++;
    else stats.toUpdate++;
    if (apply) await store.documents.write([change(path, h)]);
  }
  return summary;
}
export async function dryRunImportPersonalBackup(
  store: DataStore,
  uid: string,
  rawJson: string,
  mode: ImportMode,
) {
  const { archive, checksumVerified } = await parseAndVerifyBackupJson(rawJson);
  return { archive, summary: await restore(store, uid, archive, mode, false, checksumVerified) };
}
export async function commitImportPersonalBackup(
  store: DataStore,
  uid: string,
  archive: BackupArchiveV2,
  mode: ImportMode,
): Promise<BackupCommitResult> {
  const verified = await parseAndVerifyBackupJson(JSON.stringify(archive));
  if (!verified.checksumVerified) throw Error('Checksum mismatch. Nothing was restored.');
  const summary = await restore(store, uid, verified.archive, mode, true, true);
  return {
    restoredModuleConfigs: summary.moduleConfigs.toInsert + summary.moduleConfigs.toUpdate,
    restoredPluginRecords: summary.pluginRecords.toInsert + summary.pluginRecords.toUpdate,
    skippedPluginRecords: summary.pluginRecords.toSkip,
  };
}
