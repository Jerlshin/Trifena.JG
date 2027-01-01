import { syncDrafts } from '@core/data/drafts';
import type { AuthUser, DataStore } from '@core/data/types';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import { useShellStore } from '@core/state/shellStore';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { BackupArchive, UserPreferences, UserProfile } from '@shared/schemas/base';
import { BookOpen, FileText, type LucideIcon, Table2 } from 'lucide-react';
import { type ChangeEvent, type FormEvent, type ReactNode, useState } from 'react';
import { Action, Problem } from '../../design-system/Primitives';
import { Print } from '../../design-system/Print';
import { Sheet } from '../../design-system/Surface';
import {
  type BackupDryRunSummary,
  commitImportPersonalBackup,
  dryRunImportPersonalBackup,
  exportPersonalBackupJson,
  exportSpreadsheets,
  type ImportMode,
} from './backupService';
import { download } from './download';
import { decryptBackup, encryptBackup, isEncrypted, minimumPassphrase } from './encryption';

const modes: { id: ImportMode; label: string; detail: string }[] = [
  { id: 'skip_existing', label: 'Add what is missing', detail: 'Everything here stays as it is.' },
  {
    id: 'merge_newer',
    label: 'Keep the newer version',
    detail: 'The latest edit of each record wins.',
  },
  {
    id: 'replace',
    label: 'Prefer the file',
    detail: 'Matching records take the version in the file.',
  },
];
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
function Way({
  name,
  children,
  note,
  icon: Icon,
}: {
  name: string;
  note: string;
  icon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <div className="way">
      {Icon ? <Icon size={22} aria-hidden="true" /> : <Print motif="acorn" />}
      <div className="grow">
        <strong>{name}</strong>
        <small>{note}</small>
      </div>
      <div className="filters">{children}</div>
    </div>
  );
}
export function BackupPanel({
  store,
  user,
  profile,
  preferences,
  onSavePreferences,
  onWorkspaceRestored,
}: {
  store: DataStore;
  user: AuthUser;
  profile: UserProfile;
  preferences: UserPreferences;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<unknown>;
  onWorkspaceRestored: () => Promise<void>;
}) {
  const pushToast = useShellStore((s) => s.pushToast);
  const [busy, wait] = useState('');
  const [protecting, protect] = useState(false);
  const [phrase, typePhrase] = useState('');
  const [again, repeat] = useState('');
  const [mode, choose] = useState<ImportMode>('skip_existing');
  const [locked, unlock] = useState('');
  const [opening, open] = useState('');
  const [text, load] = useState('');
  const [preview, show] = useState<{ archive: BackupArchive; summary: BackupDryRunSummary }>();
  const [error, fail] = useState('');
  const today = getTodayLocalDate(profile.timezone);

  async function run(label: string, job: () => Promise<void>) {
    wait(label);
    try {
      await job();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Something went wrong.';
      pushToast({ message, tone: 'danger' });
    } finally {
      wait('');
    }
  }
  async function ready() {
    if (!navigator.onLine && store.backendName === 'firestore')
      throw Error('Reconnect to create a complete backup.');
    await syncDrafts(store.documents, user.uid);
  }
  const exportAll = (passphrase?: string) =>
    run(passphrase ? 'encrypted' : 'json', async () => {
      await ready();
      const archive = await exportPersonalBackupJson(store, defaultPluginRegistry, user.uid);
      const name = `trifena-backup-${today}${passphrase ? '.trifena.enc' : '.json'}`;
      const plain = JSON.stringify(archive, null, passphrase ? undefined : 2);
      download(
        name,
        passphrase ? await encryptBackup(plain, passphrase) : plain,
        'application/json',
      );
      await onSavePreferences({ lastBackupExportedAt: archive.exportedAt });
      pushToast({ message: `Backup exported (${name})`, tone: 'positive' });
      protect(false);
      typePhrase('');
      repeat('');
    });
  const exportCsv = () =>
    run('csv', async () => {
      await ready();
      const files = await exportSpreadsheets(
        store,
        defaultPluginRegistry,
        user.uid,
        profile.displayCurrency,
      );
      for (const f of files) {
        const calendar = f.filename.endsWith('.ics');
        download(f.filename, f.csvContent, `text/${calendar ? 'calendar' : 'csv'};charset=utf-8`);
      }
      pushToast({
        message: `${files.length} ${files.length === 1 ? 'file' : 'files'} exported`,
        tone: 'positive',
      });
    });
  const exportVault = () =>
    run('vault', async () => {
      await ready();
      const [archive, sovereign] = await Promise.all([
        exportPersonalBackupJson(store, defaultPluginRegistry, user.uid),
        import('./sovereignExport'),
      ]);
      const files = sovereign.buildMarkdownVaultFiles(archive);
      const zip = sovereign.buildZipArchive(files);
      sovereign.downloadBinary(`trifena-vault-${today}.zip`, zip, 'application/zip');
      pushToast({ message: `Markdown Vault exported (${files.length} files)`, tone: 'positive' });
    });
  const exportLifeBook = () =>
    run('book', async () => {
      await ready();
      const [archive, sovereign] = await Promise.all([
        exportPersonalBackupJson(store, defaultPluginRegistry, user.uid),
        import('./sovereignExport'),
      ]);
      download(
        `trifena-life-book-${today}.html`,
        sovereign.buildPrintableLifeBookHtml(archive),
        'text/html;charset=utf-8',
      );
      pushToast({
        message: 'Printable Life Book exported (open and Print → PDF)',
        tone: 'positive',
      });
    });
  async function examine(raw: string, next: ImportMode) {
    fail('');
    show(undefined);
    try {
      show(await dryRunImportPersonalBackup(store, user.uid, raw, next));
      load(raw);
    } catch (reason) {
      fail(
        reason instanceof SyntaxError || (reason instanceof Error && reason.name === 'ZodError')
          ? 'This file is not a Trifena backup, or part of it is missing.'
          : reason instanceof Error
            ? reason.message
            : 'This file could not be read.',
      );
    }
  }
  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const raw = await file.text();
    load('');
    fail('');
    show(undefined);
    if (isEncrypted(raw)) unlock(raw);
    else await examine(raw, mode);
  }
  async function decrypt(event: FormEvent) {
    event.preventDefault();
    wait('unlock');
    try {
      const plain = await decryptBackup(locked, opening);
      unlock('');
      open('');
      await examine(plain, mode);
    } catch (reason) {
      fail(reason instanceof Error ? reason.message : 'This file could not be opened.');
    } finally {
      wait('');
    }
  }
  const restore = () =>
    run('restore', async () => {
      if (!preview) return;
      const r = await commitImportPersonalBackup(store, user.uid, preview.archive, mode);
      await onWorkspaceRestored();
      show(undefined);
      load('');
      pushToast({
        message: `Restored ${r.restoredPluginRecords} records and ${r.restoredModuleConfigs} module settings.`,
        tone: 'positive',
      });
    });
  const records = preview?.summary.pluginRecords;
  return (
    <div className="stack settings-body">
      <section className="chapter">
        <h2>Take everything with you</h2>
        <p className="quiet">
          {preferences.lastBackupExportedAt
            ? `Last backup ${when(preferences.lastBackupExportedAt)}.`
            : 'You have not made a backup yet.'}
        </p>
        <div className="export-ways">
          <Way
            name="A complete backup"
            note="Every module, on or off, with links, layout and settings. This is the file you can bring back. Circle history is inside for your own reference and never gives anyone access."
          >
            <Action tone="primary" disabled={!!busy} onClick={() => void exportAll()}>
              {busy === 'json' ? 'Gathering…' : 'Export JSON Backup'}
            </Action>
            <Action disabled={!!busy} onClick={() => protect(true)}>
              Export with a passphrase
            </Action>
          </Way>
          <Way
            icon={FileText}
            name="Notes and records as documents"
            note="A folder of Markdown files with working links, ready for Obsidian or any text editor."
          >
            <Action tone="tonal" disabled={!!busy} onClick={() => void exportVault()}>
              {busy === 'vault' ? 'Packing…' : 'Obsidian Markdown Vault (.zip)'}
            </Action>
          </Way>
          <Way
            icon={BookOpen}
            name="A book to print"
            note="Your days and writing set as pages. Open it in a browser and print or save it as a PDF."
          >
            <Action tone="tonal" disabled={!!busy} onClick={() => void exportLifeBook()}>
              {busy === 'book' ? 'Typesetting…' : 'Printable Life Book (.html)'}
            </Action>
          </Way>
          <Way
            icon={Table2}
            name="Spreadsheets"
            note="A table from each module that keeps lists or numbers, and a calendar file from Time."
          >
            <Action tone="tonal" disabled={!!busy} onClick={() => void exportCsv()}>
              {busy === 'csv' ? 'Gathering…' : 'Money and habits as CSV'}
            </Action>
          </Way>
        </div>
        <label className="field period">
          Remind me to back up
          <select
            value={preferences.backupReminderDays}
            onChange={(e) => void onSavePreferences({ backupReminderDays: Number(e.target.value) })}
          >
            {[
              [0, 'Never'],
              [14, 'Every two weeks'],
              [30, 'Every month'],
              [90, 'Every three months'],
            ].map(([days, label]) => (
              <option key={days} value={days}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </section>
      <section className="chapter">
        <h2>Bring a backup in</h2>
        <fieldset className="stack">
          <legend className="quiet spaced">When a record exists in both places</legend>
          <div className="filters">
            {modes.map((m) => (
              <Action
                key={m.id}
                aria-pressed={mode === m.id}
                onClick={() => {
                  choose(m.id);
                  if (text) void examine(text, m.id);
                }}
              >
                {m.label}
              </Action>
            ))}
          </div>
          <p className="quiet">{modes.find((m) => m.id === mode)?.detail}</p>
        </fieldset>
        <label className="field">
          Backup file
          <input
            type="file"
            accept=".json,.enc,.trifena.enc,application/json"
            onChange={(e) => void pick(e)}
          />
          <small>
            Checked in full before anything is saved. Posted money entries are only ever added.
          </small>
        </label>
        {error && !locked && <Problem>{error}</Problem>}
        {preview && records && (
          <div className="leaf" role="status">
            <strong>
              {preview.summary.checksumVerified
                ? 'This file is complete and unchanged'
                : 'This file was changed after it was made, so it cannot be restored'}
            </strong>
            <dl className="facts">
              <dt>Made</dt>
              <dd>
                {when(preview.archive.exportedAt)}, version {preview.archive.appVersion}
              </dd>
              <dt>To add</dt>
              <dd>{records.toInsert} records</dd>
              <dt>To update</dt>
              <dd>{records.toUpdate} records</dd>
              <dt>Left as they are</dt>
              <dd>{records.toSkip} records</dd>
              <dt>Module settings</dt>
              <dd>
                {preview.summary.moduleConfigs.toInsert + preview.summary.moduleConfigs.toUpdate}
              </dd>
            </dl>
            {preview.summary.valid && preview.summary.warnings.length > 0 && (
              <details className="disclosure">
                <summary>
                  {preview.summary.warnings.length === 1
                    ? 'One record will be left out'
                    : `${preview.summary.warnings.length} records will be left out`}
                </summary>
                <ul>
                  {preview.summary.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </details>
            )}
            <div className="filters">
              <Action
                tone="primary"
                disabled={!!busy || !preview.summary.valid}
                onClick={() => void restore()}
              >
                {busy === 'restore' ? 'Restoring…' : 'Confirm Restore'}
              </Action>
              <Action onClick={() => show(undefined)}>Cancel</Action>
            </div>
          </div>
        )}
      </section>
      {protecting && (
        <Sheet title="Protect with a passphrase" close={() => protect(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void exportAll(phrase);
            }}
          >
            <p>
              The file can only be opened with this passphrase. Nobody can recover it for you, so
              keep it somewhere safe.
            </p>
            <label className="field">
              Passphrase
              <input
                type="password"
                autoComplete="new-password"
                minLength={minimumPassphrase}
                value={phrase}
                onChange={(e) => typePhrase(e.target.value)}
              />
            </label>
            <label className="field">
              Type it again
              <input
                type="password"
                autoComplete="new-password"
                value={again}
                onChange={(e) => repeat(e.target.value)}
              />
            </label>
            <p className="quiet" aria-live="polite">
              {phrase.length < minimumPassphrase
                ? `At least ${minimumPassphrase} characters. A few unrelated words work well.`
                : phrase === again
                  ? 'Both match.'
                  : 'The two do not match yet.'}
            </p>
            <div className="sheet-actions">
              <Action
                type="submit"
                tone="primary"
                disabled={!!busy || phrase.length < minimumPassphrase || phrase !== again}
              >
                {busy === 'encrypted' ? 'Encrypting…' : 'Export encrypted backup'}
              </Action>
            </div>
          </form>
        </Sheet>
      )}
      {locked && (
        <Sheet
          title="Open encrypted backup"
          close={() => {
            unlock('');
            fail('');
          }}
        >
          <form className="stack" onSubmit={(e) => void decrypt(e)}>
            <label className="field">
              Passphrase
              <input
                type="password"
                autoComplete="off"
                value={opening}
                onChange={(e) => open(e.target.value)}
              />
            </label>
            {error && <Problem>{error}</Problem>}
            <div className="sheet-actions">
              <Action type="submit" tone="primary" disabled={!!busy || !opening}>
                {busy === 'unlock' ? 'Opening…' : 'Open backup'}
              </Action>
            </div>
          </form>
        </Sheet>
      )}
    </div>
  );
}
