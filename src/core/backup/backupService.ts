import {
  effective,
  grantable,
  logged,
  type Member,
  modules,
  permits,
  summarized,
} from '@core/connections/model';
import { change, collect, type Documents } from '@core/data/documents';
import type { DataStore } from '@core/data/types';
import { defaultPluginRegistry, syncCustomModules } from '@core/plugins/catalog';
import { extraCollections } from '@core/plugins/live';
import type { PluginRegistry } from '@core/plugins/registry';
import type { SpaceContext } from '@core/plugins/types';
import type { BaseDocument } from '@shared/schemas/base';
import {
  type BackupArchive,
  BackupArchiveV1Schema,
  BackupArchiveV2Schema,
  BackupArchiveV3Schema,
  BackupArchiveV4Schema,
  BackupArchiveV5Schema,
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
  /** Records left out because this version could not read them. */
  warnings: string[];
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
type History = BackupArchive['data']['history'][number];
async function history(repo: Documents, uid: string) {
  const stored = await collect<History>(repo, `users/${uid}/archive`);
  const rows = new Map(stored.map((r) => [r.source, r]));
  async function retain(path: string, { syncedAt: _, ...doc }: BaseDocument) {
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
  await capture(`users/${uid}/auditLogs`);
  for (const p of grantable) {
    const path = `users/${uid}/modules/${p}`;
    if (summarized.includes(p) && p !== 'habits') await capture(`${path}/summaries`);
    for (const item of await collect(repo, `${path}/items`, { shared: true }))
      await capture(`${path}/items/${item.id}/comments`);
  }
  for (const m of memberOf.filter((m) => m.active)) {
    const root = `circles/${m.circle}`;
    const circle = await repo.read(root);
    if (circle) await retain('circles', circle);
    const can = (p: string) => permits(effective(m.role, m.scopes[p]), 'view_only');
    // What this person wrote travels with them, even from a circle that someone else owns.
    if (can('journal')) await capture(`${root}/answers`, { author: uid });
    if (can('notes')) await capture(`${root}/capsules`, { author: uid });
    if (can('decisions')) await capture(`${root}/leanings`, { author: uid });
    await capture(`${root}/jarNotes`, { author: uid });
    if (m.role !== 'owner') continue;
    await capture('memberships', { circle: m.circle });
    for (const name of [
      'summaries',
      'cheers',
      'prompts',
      'receipts',
      'jarReceipts',
      'auditLogs',
      'ledgerMonths',
    ])
      await capture(`${root}/${name}`);
    for (const p of modules.filter((p) => p !== 'journal')) {
      const path = `${root}/modules/${p}/items`;
      const items = await capture(path);
      if (logged.includes(p)) await capture(`${root}/modules/${p}/logs`);
      if (summarized.includes(p) && p !== 'habits') await capture(`${root}/modules/${p}/summaries`);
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
): Promise<BackupArchive> {
  const [profile, preferences, moduleConfigs] = await Promise.all([
    store.getUserProfile(uid),
    store.getUserPreferences(uid),
    store.listModuleConfigs(uid),
  ]);
  if (!profile || !preferences) throw Error('Open your workspace before backing up.');
  syncCustomModules(registry, preferences.customModules ?? []);
  const exportedAt = new Date().toISOString();
  const legacy: Record<string, BackupPluginPayload> = {};
  const plugins: Record<string, BackupPluginPayload> = {};
  const customPlugins: Record<string, BackupPluginPayload> = {};
  for (const m of registry.getAll()) {
    const records: BackupPluginPayload['records'] = Object.create(null);
    for (const row of await legacyRows(store, uid, m.id)) {
      records[row.entityType] ??= [];
      records[row.entityType]?.push(row);
    }
    if (m.id.startsWith('custom_')) {
      customPlugins[m.id] = await m.exportAdapter.exportJson(context(store.documents, uid));
    } else {
      legacy[m.id] = { pluginId: m.id, schemaVersion: 1, records, exportedAt };
      plugins[m.id] = await m.exportAdapter.exportJson(context(store.documents, uid));
    }
  }
  const data = BackupArchiveV5Schema.shape.data.parse({
    profile,
    preferences,
    moduleConfigs,
    plugins,
    customPlugins,
    legacy,
    history: await history(store.documents, uid),
  });
  return BackupArchiveV5Schema.parse({
    format: 'trifena-backup-v5',
    schemaVersion: 5,
    appVersion: '3.0.0',
    scope: { spaceType: 'personal', spaceId: uid },
    exportedAt,
    data,
    sha256Checksum: await computeSha256Hex(stableStringify(data)),
  });
}
/** Older archives are checked against their own checksum first, then upgraded without loss. */
export async function parseAndVerifyBackupJson(rawJson: string) {
  const raw = JSON.parse(rawJson);
  const verify = async (archive: { sha256Checksum: string; data: unknown }, legacy = false) =>
    archive.sha256Checksum === (await computeSha256Hex(stableStringify(archive.data, legacy)));
  const upgrade = async (
    older: Omit<BackupArchive, 'format' | 'schemaVersion'>,
    verified: boolean,
  ) => ({
    archive: BackupArchiveV5Schema.parse({
      ...older,
      format: 'trifena-backup-v5',
      schemaVersion: 5,
      sha256Checksum: verified
        ? await computeSha256Hex(stableStringify(older.data))
        : older.sha256Checksum,
    }),
    checksumVerified: verified,
  });
  if (raw.format === 'trifena-backup-v1') {
    const v1 = BackupArchiveV1Schema.parse(raw);
    if (v1.schemaVersion !== 1) throw Error('Unsupported v1 schema');
    const data = {
      ...v1.data,
      legacy: v1.data.plugins,
      plugins: {},
      customPlugins: {},
      history: [],
    };
    return upgrade({ ...v1, data }, await verify(v1, true));
  }
  if (raw.format === 'trifena-backup-v2') {
    const v2 = BackupArchiveV2Schema.parse(raw);
    return upgrade({ ...v2, data: { ...v2.data, customPlugins: {} } }, await verify(v2));
  }
  if (raw.format === 'trifena-backup-v3') {
    const v3 = BackupArchiveV3Schema.parse(raw);
    return upgrade({ ...v3, data: { ...v3.data, customPlugins: {} } }, await verify(v3));
  }
  if (raw.format === 'trifena-backup-v4') {
    const v4 = BackupArchiveV4Schema.parse(raw);
    return upgrade(v4, await verify(v4));
  }
  const archive = BackupArchiveV5Schema.parse(raw);
  return { archive, checksumVerified: await verify(archive) };
}
/** Record types a module may restore. Anything else in a file is refused before a write happens. */
function kinds(plugin: string) {
  return [
    'items',
    ...(logged.includes(plugin) ? ['logs'] : []),
    ...(extraCollections[plugin] ?? []),
    ...(plugin === 'money' ? ['transactions'] : []),
  ];
}
/**
 * Checks a whole archive before the first write. A file that is not what it says is refused. One
 * record that cannot be read is named and left out, and the rest is returned.
 */
function validate(archive: BackupArchive, uid: string) {
  const warnings: string[] = [];
  const { profile, preferences, moduleConfigs, plugins, customPlugins, legacy, history } =
    archive.data;
  if (
    archive.scope.spaceType !== 'personal' ||
    archive.scope.spaceId !== uid ||
    profile.uid !== uid ||
    preferences.uid !== uid
  )
    throw Error('Choose a backup for this account.');
  // Ensure Forge definitions contained in the backup are registered before validating customPlugins.
  if (preferences.customModules?.length) {
    syncCustomModules(defaultPluginRegistry, preferences.customModules);
  }
  const valid = (v: string) =>
    /^[\w.-]+$/.test(v) && !['.', '..', '__proto__', 'constructor', 'prototype'].includes(v);
  if (moduleConfigs.some((c) => !valid(c.pluginId)) || history.some((r) => !valid(r.id)))
    throw Error('Invalid identifier');
  for (const bag of [plugins, customPlugins ?? {}, legacy]) {
    const isPluginBag = bag === plugins || bag === customPlugins;
    for (const [p, payload] of Object.entries(bag)) {
      const manifest = defaultPluginRegistry.getById(p);
      if (!manifest || p !== payload.pluginId || payload.schemaVersion !== manifest.schemaVersion)
        throw Error('Unknown module version');
      const sound: BackupPluginPayload['records'] = {};
      for (const [kind, rows] of Object.entries(payload.records)) {
        if (isPluginBag && !kinds(p).includes(kind)) throw Error('Unsupported record type');
        for (const r of rows) {
          if (!valid(r.id) || r.pluginId !== p || r.entityType !== kind || r.schemaVersion !== 1)
            throw Error('Invalid record');
        }
        sound[kind] = rows.filter((r) => {
          if (!isPluginBag || kind !== 'items') return true;
          const { payload: content, author, shared, cap } = r.payload;
          const read = manifest.payloadSchema?.safeParse(content).success ?? true;
          const levels = ['view_only', 'comment', 'contribute', 'full_edit'];
          if (
            read &&
            typeof author === 'string' &&
            typeof shared === 'boolean' &&
            levels.includes(String(cap))
          )
            return true;
          const { title } = (content ?? {}) as { title?: unknown };
          warnings.push(`${manifest.displayName}: “${title ?? r.id}” could not be read.`);
          return false;
        });
      }
      bag[p] = { ...payload, records: sound };
    }
  }
  return warnings;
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
  archive: BackupArchive,
  mode: ImportMode,
  apply: boolean,
  verified: boolean,
) {
  // The lists below are changed, so the archive handed in stays as it was read.
  const { data } = archive;
  const checked = {
    ...archive,
    data: {
      ...data,
      plugins: { ...data.plugins },
      customPlugins: { ...data.customPlugins },
      legacy: { ...data.legacy },
    },
  };
  const unread = validate(checked, uid);
  const { profile, preferences, moduleConfigs, plugins, customPlugins, legacy, history } =
    checked.data;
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
    archiveSchemaVersion: archive.schemaVersion,
    profileChange: decide(a, profile, mode),
    preferencesChange: decide(b, preferences, mode),
    moduleConfigs: counts(),
    pluginRecords: counts(),
    warnings: verified ? unread : ['Checksum mismatch. Restore is blocked.'],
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
  const allPluginBags = { ...plugins, ...customPlugins };
  const c = context(store.documents, uid);
  const adapterOf = (p: string) => {
    const adapter = defaultPluginRegistry.getById(p)?.importAdapter;
    if (!adapter) throw Error('Unknown module');
    return adapter;
  };
  // Every module looks at its part before anything is written, so a problem never leaves half a restore.
  const planned = new Map<
    string,
    Awaited<ReturnType<ReturnType<typeof adapterOf>['dryRunImport']>>
  >();
  for (const [p, payload] of Object.entries(allPluginBags)) {
    const plan = await adapterOf(p).dryRunImport(c, payload, mode);
    planned.set(p, plan);
    if (verified) summary.warnings.push(...plan.warnings);
  }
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
  for (const [p, payload] of Object.entries(allPluginBags)) {
    if (apply) {
      const r = await adapterOf(p).commitImport(c, payload, mode);
      stats.toInsert += r.imported;
      stats.toSkip += r.skipped;
    } else {
      const plan = planned.get(p);
      stats.toInsert += plan?.toInsert ?? 0;
      stats.toUpdate += plan?.toUpdate ?? 0;
      stats.toSkip += plan?.toSkip ?? 0;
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
  archive: BackupArchive,
  mode: ImportMode,
): Promise<BackupCommitResult> {
  const verified = await parseAndVerifyBackupJson(JSON.stringify(archive));
  if (!verified.checksumVerified) throw Error('Checksum mismatch. Nothing was restored.');
  const summary = await restore(store, uid, verified.archive, mode, true, true);
  return {
    restoredModuleConfigs: summary.moduleConfigs.toInsert + summary.moduleConfigs.toUpdate,
    restoredPluginRecords: summary.pluginRecords.toInsert + summary.pluginRecords.toUpdate,
    skippedPluginRecords: summary.pluginRecords.toSkip,
    warnings: summary.warnings,
  };
}

/** Plain spreadsheets from every module that offers one. */
export async function exportSpreadsheets(
  store: DataStore,
  registry: PluginRegistry,
  uid: string,
  currency: string,
) {
  const files = await Promise.all(
    registry
      .getAll()
      .map(
        (p) => p.exportAdapter.exportCsv?.({ ...context(store.documents, uid), currency }) ?? [],
      ),
  );
  return files.flat();
}
