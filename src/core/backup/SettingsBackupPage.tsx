import { syncDrafts } from '@core/data/drafts';
import type { AuthAdapter, AuthUser, DataStore } from '@core/data/types';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import { useShellStore } from '@core/state/shellStore';
import * as Tabs from '@radix-ui/react-tabs';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES, PRIMARY_DEFAULT_CURRENCIES } from '@shared/money/minorUnits';
import type { BackupArchiveV2, UserPreferences, UserProfile } from '@shared/schemas/base';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  LogOut,
  Palette,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { type ChangeEvent, useState } from 'react';
import {
  type BackupDryRunSummary,
  commitImportPersonalBackup,
  dryRunImportPersonalBackup,
  exportPersonalBackupJson,
  type ImportMode,
} from './backupService';

interface SettingsBackupPageProps {
  auth: AuthAdapter;
  store: DataStore;
  user: AuthUser;
  profile: UserProfile;
  preferences: UserPreferences;
  onSaveProfile: (patch: Partial<UserProfile>) => Promise<unknown>;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<unknown>;
  onWorkspaceRestored: () => Promise<void>;
}

const ACCENTS: Array<{ id: UserPreferences['accent']; label: string; swatch: string }> = [
  { id: 'sage', label: 'Forest Sage', swatch: '#2f6f4e' },
  { id: 'clay', label: 'Warm Clay', swatch: '#a64d33' },
  { id: 'slate', label: 'Dusk Slate', swatch: '#3d5786' },
  { id: 'plum', label: 'Muted Plum', swatch: '#6e4567' },
];

export function SettingsBackupPage({
  auth,
  store,
  user,
  profile,
  preferences,
  onSaveProfile,
  onSavePreferences,
  onWorkspaceRestored,
}: SettingsBackupPageProps) {
  const pushToast = useShellStore((s) => s.pushToast);
  const [importMode, setImportMode] = useState<ImportMode>('skip_existing');
  const [dryRun, setDryRun] = useState<{
    archive: BackupArchiveV2;
    summary: BackupDryRunSummary;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleExportJson = async () => {
    setBusy(true);
    try {
      if (!navigator.onLine && store.backendName === 'firestore')
        throw Error('Reconnect to create a complete backup.');
      await syncDrafts(store.documents, user.uid);
      const archive = await exportPersonalBackupJson(store, defaultPluginRegistry, user.uid);
      const jsonText = JSON.stringify(archive, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const today = getTodayLocalDate(profile.timezone);
      link.href = url;
      link.download = `trifena-backup-${today}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      await onSavePreferences({ lastBackupExportedAt: archive.exportedAt });
      pushToast({ message: `Backup exported (trifena-backup-${today}.json)`, tone: 'positive' });
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Export failed.',
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setDryRun(null);
    try {
      const text = await file.text();
      const preview = await dryRunImportPersonalBackup(store, user.uid, text, importMode);
      setDryRun(preview);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to parse backup JSON.');
    }
  };

  const handleConfirmImport = async () => {
    if (!dryRun) return;
    setBusy(true);
    try {
      const result = await commitImportPersonalBackup(store, user.uid, dryRun.archive, importMode);
      await onWorkspaceRestored();
      setDryRun(null);
      pushToast({
        message: `Restored ${result.restoredModuleConfigs} module configs and ${result.restoredPluginRecords} records.`,
        tone: 'positive',
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p
          className="text-xs font-medium uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          Core Shell Preferences &amp; Portability
        </p>
        <h1 className="mt-1 text-2xl font-medium sm:text-3xl">Settings &amp; Backups</h1>
      </header>

      <Tabs.Root defaultValue="appearance" className="space-y-5">
        <Tabs.List
          className="inline-flex flex-wrap gap-1 rounded-[var(--radius-md)] border p-1"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <Tabs.Trigger
            value="appearance"
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-3.5 text-xs font-semibold data-[state=active]:bg-[var(--accent-soft)] data-[state=active]:text-[var(--accent)]"
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            Appearance &amp; Locale
          </Tabs.Trigger>
          <Tabs.Trigger
            value="backup"
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-3.5 text-xs font-semibold data-[state=active]:bg-[var(--accent-soft)] data-[state=active]:text-[var(--accent)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            JSON Backup &amp; Restore
          </Tabs.Trigger>
          <Tabs.Trigger
            value="account"
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-3.5 text-xs font-semibold data-[state=active]:bg-[var(--accent-soft)] data-[state=active]:text-[var(--accent)]"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Account &amp; Privacy
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="appearance" className="surface-card space-y-6 p-6">
          <div>
            <h2 className="font-sans text-base font-semibold">Theme Mode (“Linen &amp; Ink”)</h2>
            <div className="mt-3 grid max-w-md grid-cols-3 gap-2">
              {(['light', 'dark', 'system'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void onSavePreferences({ themeMode: mode })}
                  className="min-h-11 cursor-pointer rounded-[var(--radius-md)] border text-xs font-semibold capitalize"
                  style={{
                    backgroundColor:
                      preferences.themeMode === mode ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                    borderColor:
                      preferences.themeMode === mode ? 'var(--accent)' : 'var(--border-subtle)',
                    color: preferences.themeMode === mode ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="font-sans text-base font-semibold">Subtle Accent Palette</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {ACCENTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void onSavePreferences({ accent: item.id })}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-3.5 text-xs font-medium"
                  style={{
                    backgroundColor:
                      preferences.accent === item.id ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                    borderColor:
                      preferences.accent === item.id ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: item.swatch }}
                    aria-hidden="true"
                  />
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-currency"
                className="block text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Display Currency
              </label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRIMARY_DEFAULT_CURRENCIES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => void onSaveProfile({ displayCurrency: code })}
                    className="min-h-9 cursor-pointer rounded-full border px-3 text-xs font-semibold tabular-nums"
                    style={{
                      backgroundColor:
                        profile.displayCurrency === code
                          ? 'var(--accent)'
                          : 'var(--bg-surface-subtle)',
                      borderColor:
                        profile.displayCurrency === code ? 'var(--accent)' : 'var(--border-subtle)',
                      color:
                        profile.displayCurrency === code
                          ? 'var(--text-on-accent)'
                          : 'var(--text-primary)',
                    }}
                  >
                    {code}
                  </button>
                ))}
              </div>
              <select
                id="settings-currency"
                value={profile.displayCurrency}
                onChange={(e) => void onSaveProfile({ displayCurrency: e.target.value })}
                className="mt-2 min-h-11 w-full rounded-[var(--radius-md)] border px-3 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                {Object.values(ISO_4217_CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name} ({c.exponent} decimals)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span
                className="block text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Week Start &amp; Local Timezone
              </span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(['monday', 'sunday'] as const).map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => void onSavePreferences({ weekStart: day })}
                    className="min-h-11 cursor-pointer rounded-[var(--radius-md)] border text-xs font-semibold capitalize"
                    style={{
                      backgroundColor:
                        preferences.weekStart === day ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                      borderColor:
                        preferences.weekStart === day ? 'var(--accent)' : 'var(--border-subtle)',
                      color:
                        preferences.weekStart === day ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    {day}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                Active IANA timezone: <strong>{profile.timezone}</strong>
              </p>
            </div>
          </div>
        </Tabs.Content>

        <Tabs.Content value="backup" className="surface-card space-y-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-sans text-base font-semibold">
                Portable JSON Snapshot (Schema v{profile.schemaVersion})
              </h2>
              <p
                className="max-w-lg text-xs leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                Exports your complete profile, theme preferences, Bento layouts, all enabled &amp;
                disabled modules, links and history. Circle records and permissions are preserved as
                private snapshots. Restoring never grants access. Passphrase-encrypted{' '}
                <code>.trifena.enc</code> archives arrive in Phase 5.
              </p>
              {preferences.lastBackupExportedAt && (
                <p className="text-xs tabular-nums" style={{ color: 'var(--status-positive)' }}>
                  Last snapshot saved: {new Date(preferences.lastBackupExportedAt).toLocaleString()}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportJson()}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] px-4 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export JSON Backup
            </button>
          </div>

          <hr style={{ borderColor: 'var(--border-subtle)' }} />

          <div className="space-y-4">
            <div>
              <h3 className="font-sans text-sm font-semibold">Verified Round-Trip JSON Import</h3>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                Choose conflict behavior, inspect the dry-run diff preview, then confirm restore.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['skip_existing', 'merge_newer', 'replace'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setImportMode(mode);
                    setDryRun(null);
                  }}
                  className="min-h-10 cursor-pointer rounded-[var(--radius-md)] border px-3 text-xs font-medium"
                  style={{
                    backgroundColor:
                      importMode === mode ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                    borderColor: importMode === mode ? 'var(--accent)' : 'var(--border-subtle)',
                    color: importMode === mode ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {mode === 'skip_existing'
                    ? 'Skip existing'
                    : mode === 'merge_newer'
                      ? 'Merge newer'
                      : 'Replace matching IDs'}
                </button>
              ))}
            </div>

            <label
              className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed p-5 text-center transition-colors"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <Upload className="h-5 w-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span className="mt-2 text-xs font-semibold">
                Select a trifena-backup-*.json file
              </span>
              <span className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Runs schema validation + SHA-256 verification before touching any records
              </span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
            </label>

            {importError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-[var(--radius-md)] border p-3 text-xs"
                style={{
                  backgroundColor: 'var(--status-danger-bg)',
                  borderColor: 'var(--status-danger)',
                  color: 'var(--status-danger)',
                }}
              >
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {importError}
              </div>
            )}

            {dryRun && (
              <div
                className="space-y-3 rounded-[var(--radius-md)] border p-4 text-xs"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg-surface-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2
                      className="h-4 w-4"
                      style={{
                        color: dryRun.summary.checksumVerified
                          ? 'var(--status-positive)'
                          : 'var(--status-warning)',
                      }}
                      aria-hidden="true"
                    />
                    Dry-Run Preview (Schema v{dryRun.summary.archiveSchemaVersion})
                  </span>
                  <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {dryRun.summary.checksumVerified ? 'SHA-256 Verified' : 'Checksum Warning'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-3">
                  <div>
                    Module configs: +{dryRun.summary.moduleConfigs.toInsert} / ↻
                    {dryRun.summary.moduleConfigs.toUpdate} / ⏭{dryRun.summary.moduleConfigs.toSkip}
                  </div>
                  <div>
                    Plugin records: +{dryRun.summary.pluginRecords.toInsert} / ↻
                    {dryRun.summary.pluginRecords.toUpdate} / ⏭{dryRun.summary.pluginRecords.toSkip}
                  </div>
                  <div>Profile: {dryRun.summary.profileChange}</div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDryRun(null)}
                    className="min-h-10 cursor-pointer rounded-[var(--radius-md)] border px-3 font-medium"
                    style={{ borderColor: 'var(--border-strong)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy || !dryRun.summary.valid}
                    onClick={() => void handleConfirmImport()}
                    className="min-h-10 cursor-pointer rounded-[var(--radius-md)] px-4 font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                  >
                    Confirm Restore
                  </button>
                </div>
              </div>
            )}
          </div>
        </Tabs.Content>

        <Tabs.Content value="account" className="surface-card space-y-5 p-6">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Signed-in Identity
              </dt>
              <dd className="mt-0.5 font-medium">{user.displayName}</dd>
            </div>
            <div>
              <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Email
              </dt>
              <dd className="mt-0.5 font-medium">{user.email ?? 'Local Sandbox'}</dd>
            </div>
            <div>
              <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Storage Backend
              </dt>
              <dd className="mt-0.5 font-medium capitalize">{store.backendName}</dd>
            </div>
            <div>
              <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Default Privacy Scope
              </dt>
              <dd className="mt-0.5 font-medium">Strictly Private (Deny-by-default)</dd>
            </div>
          </dl>

          <div className="pt-2">
            <button
              type="button"
              onClick={() =>
                void syncDrafts(store.documents, user.uid)
                  .then(() => auth.signOut())
                  .catch(() =>
                    pushToast({
                      message: 'Reconnect and save pending drafts before signing out.',
                      tone: 'warning',
                    }),
                  )
              }
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-4 text-xs font-semibold"
              style={{
                borderColor: 'var(--status-danger)',
                color: 'var(--status-danger)',
                backgroundColor: 'var(--status-danger-bg)',
              }}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out &amp; clear local cache
            </button>
          </div>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
