import type { DataStore } from '@core/data/types';
import type { PluginRegistry } from '@core/plugins/registry';
import {
  type BackupArchiveV1,
  BackupArchiveV1Schema,
  type BackupPluginPayload,
  CURRENT_SCHEMA_VERSION,
  type PluginRecord,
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

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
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

/**
 * Exports a complete plain-JSON portable snapshot for a user's personal space
 * (Phase 1 lean Zero-Data-Loss format: includes schemaVersion + SHA-256 checksum).
 */
export async function exportPersonalBackupJson(
  store: DataStore,
  registry: PluginRegistry,
  uid: string,
): Promise<BackupArchiveV1> {
  const profile = await store.getUserProfile(uid);
  const preferences = await store.getUserPreferences(uid);
  if (!profile || !preferences) {
    throw new Error('Cannot export backup before user profile and preferences are initialized.');
  }

  const moduleConfigs = await store.listModuleConfigs(uid);
  const exportedAt = new Date().toISOString();
  const plugins: Record<string, BackupPluginPayload> = {};

  for (const manifest of registry.getAll()) {
    // Export ALL plugin data (including currently disabled plugins — soft-state rule!)
    const records = await store.listPluginRecords(uid, manifest.id, {
      limit: 5000,
      includeDeleted: true,
    });
    const grouped: Record<string, PluginRecord[]> = {};
    for (const rec of records) {
      const list = grouped[rec.entityType] ?? [];
      list.push(rec);
      grouped[rec.entityType] = list;
    }
    plugins[manifest.id] = {
      pluginId: manifest.id,
      schemaVersion: manifest.schemaVersion,
      exportedAt,
      records: grouped,
    };
  }

  const data = {
    profile,
    preferences,
    moduleConfigs,
    plugins,
  };

  const sha256Checksum = await computeSha256Hex(stableStringify(data));

  return BackupArchiveV1Schema.parse({
    format: 'trifena-backup-v1',
    appVersion: '0.1.0',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt,
    scope: {
      spaceType: 'personal',
      spaceId: uid,
    },
    sha256Checksum,
    data,
  });
}

export async function parseAndVerifyBackupJson(rawJson: string): Promise<{
  archive: BackupArchiveV1;
  checksumVerified: boolean;
}> {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  const archive = BackupArchiveV1Schema.parse(parsedJson);
  const recomputed = await computeSha256Hex(stableStringify(archive.data));
  return {
    archive,
    checksumVerified: recomputed === archive.sha256Checksum,
  };
}

export async function dryRunImportPersonalBackup(
  store: DataStore,
  uid: string,
  rawJson: string,
  mode: ImportMode,
): Promise<{ archive: BackupArchiveV1; summary: BackupDryRunSummary }> {
  const { archive, checksumVerified } = await parseAndVerifyBackupJson(rawJson);
  const warnings: string[] = [];
  if (!checksumVerified) {
    warnings.push('SHA-256 checksum mismatch: file may have been edited after export.');
  }
  if (archive.schemaVersion > CURRENT_SCHEMA_VERSION) {
    warnings.push(
      `Backup schema v${archive.schemaVersion} is newer than current app schema v${CURRENT_SCHEMA_VERSION}.`,
    );
  }

  const existingProfile = await store.getUserProfile(uid);
  const existingPrefs = await store.getUserPreferences(uid);
  const existingConfigs = await store.listModuleConfigs(uid);
  const existingConfigById = new Map(existingConfigs.map((c) => [c.pluginId, c]));

  const moduleConfigs = { toInsert: 0, toUpdate: 0, toSkip: 0 };
  for (const cfg of archive.data.moduleConfigs) {
    const existing = existingConfigById.get(cfg.pluginId);
    if (!existing) {
      moduleConfigs.toInsert += 1;
    } else if (mode === 'skip_existing') {
      moduleConfigs.toSkip += 1;
    } else if (mode === 'merge_newer') {
      if (cfg.updatedAt > existing.updatedAt) {
        moduleConfigs.toUpdate += 1;
      } else {
        moduleConfigs.toSkip += 1;
      }
    } else {
      moduleConfigs.toUpdate += 1;
    }
  }

  const pluginRecords = { toInsert: 0, toUpdate: 0, toSkip: 0 };
  for (const [pluginId, pluginPayload] of Object.entries(archive.data.plugins)) {
    const existingRecords = await store.listPluginRecords(uid, pluginId, {
      limit: 5000,
      includeDeleted: true,
    });
    const existingById = new Map(existingRecords.map((r) => [r.id, r]));

    for (const records of Object.values(pluginPayload.records)) {
      for (const rec of records) {
        const existing = existingById.get(rec.id);
        if (!existing) {
          pluginRecords.toInsert += 1;
        } else if (mode === 'skip_existing') {
          pluginRecords.toSkip += 1;
        } else if (mode === 'merge_newer') {
          if (rec.updatedAt > existing.updatedAt) {
            pluginRecords.toUpdate += 1;
          } else {
            pluginRecords.toSkip += 1;
          }
        } else {
          pluginRecords.toUpdate += 1;
        }
      }
    }
  }

  const decideSingle = (
    existing: { updatedAt: string } | null,
    incoming: { updatedAt: string },
  ) => {
    if (!existing) return 'insert' as const;
    if (mode === 'skip_existing') return 'skip' as const;
    if (mode === 'merge_newer') return incoming.updatedAt > existing.updatedAt ? 'update' : 'skip';
    return 'update' as const;
  };

  return {
    archive,
    summary: {
      valid: true,
      checksumVerified,
      archiveExportedAt: archive.exportedAt,
      archiveSchemaVersion: archive.schemaVersion,
      profileChange: decideSingle(existingProfile, archive.data.profile),
      preferencesChange: decideSingle(existingPrefs, archive.data.preferences),
      moduleConfigs,
      pluginRecords,
      warnings,
    },
  };
}

export async function commitImportPersonalBackup(
  store: DataStore,
  uid: string,
  archive: BackupArchiveV1,
  mode: ImportMode,
): Promise<BackupCommitResult> {
  const existingProfile = await store.getUserProfile(uid);
  const existingPrefs = await store.getUserPreferences(uid);
  const existingConfigs = await store.listModuleConfigs(uid);
  const existingConfigById = new Map(existingConfigs.map((c) => [c.pluginId, c]));

  const shouldWrite = (existing: { updatedAt: string } | null, incoming: { updatedAt: string }) => {
    if (!existing) return true;
    if (mode === 'skip_existing') return false;
    if (mode === 'merge_newer') return incoming.updatedAt > existing.updatedAt;
    return true;
  };

  if (shouldWrite(existingProfile, archive.data.profile)) {
    await store.saveUserProfile({ ...archive.data.profile, uid });
  }
  if (shouldWrite(existingPrefs, archive.data.preferences)) {
    await store.saveUserPreferences({ ...archive.data.preferences, uid });
  }

  let restoredModuleConfigs = 0;
  const configsToWrite = archive.data.moduleConfigs.filter((cfg) =>
    shouldWrite(existingConfigById.get(cfg.pluginId) ?? null, cfg),
  );
  if (configsToWrite.length > 0) {
    await store.saveModuleConfigsBatch(uid, configsToWrite);
    restoredModuleConfigs = configsToWrite.length;
  }

  let restoredPluginRecords = 0;
  let skippedPluginRecords = 0;

  for (const [pluginId, pluginPayload] of Object.entries(archive.data.plugins)) {
    const existingRecords = await store.listPluginRecords(uid, pluginId, {
      limit: 5000,
      includeDeleted: true,
    });
    const existingById = new Map(existingRecords.map((r) => [r.id, r]));

    for (const records of Object.values(pluginPayload.records)) {
      for (const rec of records) {
        const existing = existingById.get(rec.id) ?? null;
        if (shouldWrite(existing, rec)) {
          await store.savePluginRecord(uid, rec);
          restoredPluginRecords += 1;
        } else {
          skippedPluginRecords += 1;
        }
      }
    }
  }

  return {
    restoredModuleConfigs,
    restoredPluginRecords,
    skippedPluginRecords,
  };
}
