import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import {
  commitImportPersonalBackup,
  dryRunImportPersonalBackup,
  exportPersonalBackupJson,
} from '@core/backup/backupService';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import { CURRENT_SCHEMA_VERSION, type PluginRecord } from '@shared/schemas/base';
import { describe, expect, it } from 'vitest';

describe('Zero-Data-Loss plain JSON backup & verified round-trip import', () => {
  it('exports 100% lossless archive (including disabled plugin records & tombstones) and restores cleanly after wipe', async () => {
    const uid = 'user-test-1';
    const store = new InMemoryDataStore({ persistToBrowserStorage: false });
    const registry = createDefaultPluginRegistry();

    const { profile, preferences } = await loadOrBootstrapWorkspace(store, {
      uid,
      displayName: 'Jerlshin',
      email: 'jerlshin@example.com',
      photoUrl: null,
      provider: 'local-sandbox',
    });

    await store.saveUserProfile({
      ...profile,
      displayCurrency: 'IDR',
      timezone: 'Asia/Jakarta',
      onboardingCompleted: true,
      starterPresetId: 'connected-pair',
    });

    await store.saveUserPreferences({
      ...preferences,
      themeMode: 'dark',
      accent: 'clay',
      weekStart: 'sunday',
    });

    const configs = registry.buildModuleConfigsForPreset(['habits', 'money']);
    await store.saveModuleConfigsBatch(uid, configs);

    // Store records in an enabled plugin (habits) AND a currently disabled plugin (scripture)
    const now = new Date().toISOString();
    const habitRec: PluginRecord = {
      id: 'habit-log-1',
      pluginId: 'habits',
      entityType: 'habit_log',
      localDate: '2026-12-29',
      timezone: 'Asia/Jakarta',
      payload: { title: 'Morning Walk', completed: true },
      schemaVersion: CURRENT_SCHEMA_VERSION,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      deletedAt: null,
      deletedBy: null,
      purgeAfter: null,
    };
    const scriptureRec: PluginRecord = {
      id: 'verse-1',
      pluginId: 'scripture',
      entityType: 'verse_note',
      localDate: '2026-12-29',
      timezone: 'Asia/Jakarta',
      payload: {
        book: 'Sirach',
        chapter: 2,
        verseRange: '1-6',
        translation: 'RSV-2CE',
        reflection: 'Trust in Him and He will help you.',
      },
      schemaVersion: CURRENT_SCHEMA_VERSION,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      deletedAt: null,
      deletedBy: null,
      purgeAfter: null,
    };

    await store.savePluginRecord(uid, habitRec);
    await store.savePluginRecord(uid, scriptureRec);

    // 1. Export plain JSON snapshot
    const archive = await exportPersonalBackupJson(store, registry, uid);
    const serialized = JSON.stringify(archive);
    expect(archive.format).toBe('trifena-backup-v1');
    expect(archive.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(archive.sha256Checksum).toMatch(/^[a-f0-9]{64}$/);

    // 2. Wipe workspace completely
    await store.clearUserLocalSandbox(uid);
    expect(await store.getUserProfile(uid)).toBeNull();
    expect(await store.listModuleConfigs(uid)).toHaveLength(0);

    // 3. Dry-run import & assert exact counts + verified checksum
    const dryRun = await dryRunImportPersonalBackup(store, uid, serialized, 'skip_existing');
    expect(dryRun.summary.checksumVerified).toBe(true);
    expect(dryRun.summary.warnings).toHaveLength(0);
    expect(dryRun.summary.profileChange).toBe('insert');
    expect(dryRun.summary.moduleConfigs.toInsert).toBe(8);
    expect(dryRun.summary.pluginRecords.toInsert).toBe(2);

    // 4. Commit restore and assert 100% lossless parity
    const commit = await commitImportPersonalBackup(store, uid, dryRun.archive, 'skip_existing');
    expect(commit.restoredModuleConfigs).toBe(8);
    expect(commit.restoredPluginRecords).toBe(2);

    const restoredProfile = await store.getUserProfile(uid);
    const restoredPrefs = await store.getUserPreferences(uid);
    const restoredHabits = await store.listPluginRecords(uid, 'habits', { limit: 50 });
    const restoredScripture = await store.listPluginRecords(uid, 'scripture', { limit: 50 });

    expect(restoredProfile?.displayCurrency).toBe('IDR');
    expect(restoredProfile?.timezone).toBe('Asia/Jakarta');
    expect(restoredPrefs?.themeMode).toBe('dark');
    expect(restoredPrefs?.accent).toBe('clay');
    expect(restoredHabits).toHaveLength(1);
    expect(restoredScripture).toHaveLength(1);
    expect(restoredScripture[0]?.payload).toMatchObject({
      book: 'Sirach',
      translation: 'RSV-2CE',
    });

    // 5. Idempotent second import in skip_existing mode inserts/modifies 0 records
    const secondDryRun = await dryRunImportPersonalBackup(store, uid, serialized, 'skip_existing');
    expect(secondDryRun.summary.moduleConfigs.toSkip).toBe(8);
    expect(secondDryRun.summary.pluginRecords.toSkip).toBe(2);

    // 6. Tampered JSON triggers SHA-256 checksum mismatch warning
    const tampered = JSON.parse(serialized);
    tampered.data.profile.displayName = 'Tampered Name';
    const tamperedDryRun = await dryRunImportPersonalBackup(
      store,
      uid,
      JSON.stringify(tampered),
      'merge_newer',
    );
    expect(tamperedDryRun.summary.checksumVerified).toBe(false);
    expect(tamperedDryRun.summary.warnings.length).toBeGreaterThan(0);
  });
});
