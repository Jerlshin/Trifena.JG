import { clearByokConfig } from '@core/ai/byok';
import { AutomationsPanel } from '@core/automations/AutomationsPanel';
import { syncDrafts } from '@core/data/drafts';
import type { AuthAdapter, AuthUser, DataStore } from '@core/data/types';
import { localIndex } from '@core/index/localIndex';
import { useShellStore } from '@core/state/shellStore';
import * as Tabs from '@radix-ui/react-tabs';
import { getUserTimezone } from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES, PRIMARY_DEFAULT_CURRENCIES } from '@shared/money/minorUnits';
import type { UserPreferences, UserProfile } from '@shared/schemas/base';
import { Download, LogOut, Palette, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { BackupPanel } from './BackupPanel';
import { TrashPanel } from './TrashPanel';

const LazyByokPanel = lazy(() => import('@core/ai/ByokPanel'));

interface SettingsBackupPageProps {
  auth: AuthAdapter;
  store: DataStore;
  user: AuthUser;
  profile: UserProfile;
  preferences: UserPreferences;
  initialTab?: string;
  onSaveProfile: (patch: Partial<UserProfile>) => Promise<unknown>;
  onSavePreferences: (patch: Partial<UserPreferences>) => Promise<unknown>;
  onWorkspaceRestored: () => Promise<void>;
}

const ACCENTS: Array<{ id: UserPreferences['accent']; label: string; swatch: string }> = [
  { id: 'sage', label: 'Forest Sage', swatch: 'var(--swatch-sage)' },
  { id: 'clay', label: 'Warm Clay', swatch: 'var(--swatch-clay)' },
  { id: 'slate', label: 'Dusk Slate', swatch: 'var(--swatch-slate)' },
  { id: 'plum', label: 'Muted Plum', swatch: 'var(--swatch-plum)' },
  { id: 'ochre', label: 'Warm Ochre', swatch: 'var(--swatch-ochre)' },
  { id: 'pine', label: 'Deep Pine', swatch: 'var(--swatch-pine)' },
];

export function SettingsBackupPage({
  auth,
  store,
  user,
  profile,
  preferences,
  initialTab = 'appearance',
  onSaveProfile,
  onSavePreferences,
  onWorkspaceRestored,
}: SettingsBackupPageProps) {
  const pushToast = useShellStore((s) => s.pushToast);
  const here = getUserTimezone();
  const validTabs = ['appearance', 'automations', 'backup', 'trash', 'account'];
  const defaultTab = validTabs.includes(initialTab) ? initialTab : 'appearance';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p
          className="text-xs font-medium uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          Yours to keep
        </p>
        <h1 className="mt-1 text-2xl font-medium sm:text-3xl">Settings</h1>
      </header>

      <Tabs.Root defaultValue={defaultTab} className="space-y-5">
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
            value="automations"
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-3.5 text-xs font-semibold data-[state=active]:bg-[var(--accent-soft)] data-[state=active]:text-[var(--accent)]"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Rhythms &amp; Areas
          </Tabs.Trigger>
          <Tabs.Trigger
            value="backup"
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-3.5 text-xs font-semibold data-[state=active]:bg-[var(--accent-soft)] data-[state=active]:text-[var(--accent)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Backup &amp; Restore
          </Tabs.Trigger>
          <Tabs.Trigger
            value="trash"
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-3.5 text-xs font-semibold data-[state=active]:bg-[var(--accent-soft)] data-[state=active]:text-[var(--accent)]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Trash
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
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <h2 className="font-sans text-base font-semibold">Theme</h2>
              <div className="mt-3 grid grid-cols-3 gap-2">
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
                      color:
                        preferences.themeMode === mode ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h2 className="font-sans text-base font-semibold">Surface Style</h2>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(
                  [
                    ['linen', 'Linen & Ink'],
                    ['studio', 'Studio Glass'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void onSavePreferences({ surfaceStyle: id })}
                    className="min-h-11 cursor-pointer rounded-[var(--radius-md)] border text-xs font-semibold"
                    style={{
                      backgroundColor:
                        (preferences.surfaceStyle ?? 'linen') === id
                          ? 'var(--accent-soft)'
                          : 'var(--bg-canvas)',
                      borderColor:
                        (preferences.surfaceStyle ?? 'linen') === id
                          ? 'var(--accent)'
                          : 'var(--border-subtle)',
                      color:
                        (preferences.surfaceStyle ?? 'linen') === id
                          ? 'var(--accent)'
                          : 'var(--text-primary)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <h2 className="font-sans text-base font-semibold">Accent</h2>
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

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <h2 className="font-sans text-base font-semibold">Layout Density</h2>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {(['spacious', 'balanced', 'compact'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => void onSavePreferences({ density: d })}
                    className="min-h-11 cursor-pointer rounded-[var(--radius-md)] border text-xs font-semibold capitalize"
                    style={{
                      backgroundColor:
                        (preferences.density ?? 'balanced') === d
                          ? 'var(--accent-soft)'
                          : 'var(--bg-canvas)',
                      borderColor:
                        (preferences.density ?? 'balanced') === d
                          ? 'var(--accent)'
                          : 'var(--border-subtle)',
                      color:
                        (preferences.density ?? 'balanced') === d
                          ? 'var(--accent)'
                          : 'var(--text-primary)',
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h2 className="font-sans text-base font-semibold">Reading Comfort</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {([95, 100, 108] as const).map((scale) => (
                  <button
                    key={scale}
                    type="button"
                    onClick={() => void onSavePreferences({ fontScale: scale })}
                    className="min-h-11 cursor-pointer rounded-[var(--radius-md)] border px-3 text-xs font-semibold tabular-nums"
                    style={{
                      backgroundColor:
                        (preferences.fontScale ?? 100) === scale
                          ? 'var(--accent-soft)'
                          : 'var(--bg-canvas)',
                      borderColor:
                        (preferences.fontScale ?? 100) === scale
                          ? 'var(--accent)'
                          : 'var(--border-subtle)',
                      color:
                        (preferences.fontScale ?? 100) === scale
                          ? 'var(--accent)'
                          : 'var(--text-primary)',
                    }}
                  >
                    {scale}%
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    void onSavePreferences({ serifHeadings: !(preferences.serifHeadings ?? true) })
                  }
                  className="min-h-11 cursor-pointer rounded-[var(--radius-md)] border px-3 text-xs font-semibold"
                  style={{
                    backgroundColor:
                      (preferences.serifHeadings ?? true)
                        ? 'var(--accent-soft)'
                        : 'var(--bg-canvas)',
                    borderColor:
                      (preferences.serifHeadings ?? true)
                        ? 'var(--accent)'
                        : 'var(--border-subtle)',
                    color:
                      (preferences.serifHeadings ?? true) ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {(preferences.serifHeadings ?? true) ? 'Serif headings' : 'Sans headings'}
                </button>
              </div>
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
                    {c.code} · {c.name}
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
                Your day follows <strong>{profile.timezone}</strong>
              </p>
              {here !== profile.timezone && (
                <button
                  type="button"
                  className="action mt-2"
                  onClick={() => void onSaveProfile({ timezone: here })}
                >
                  Follow this device instead ({here})
                </button>
              )}
            </div>
          </div>
        </Tabs.Content>

        <Tabs.Content value="automations" className="surface-card p-6">
          <AutomationsPanel preferences={preferences} onSavePreferences={onSavePreferences} />
        </Tabs.Content>

        <Tabs.Content value="backup" className="surface-card p-6">
          <BackupPanel
            store={store}
            user={user}
            profile={profile}
            preferences={preferences}
            onSavePreferences={onSavePreferences}
            onWorkspaceRestored={onWorkspaceRestored}
          />
        </Tabs.Content>

        <Tabs.Content value="trash" className="surface-card p-6">
          <TrashPanel />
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
              <dd className="mt-0.5 font-medium">Private until you share</dd>
            </div>
          </dl>

          <Suspense fallback={null}>
            <LazyByokPanel />
          </Suspense>

          <div className="pt-2">
            <button
              type="button"
              onClick={() =>
                void syncDrafts(store.documents, user.uid, true)
                  .then(() => {
                    clearByokConfig();
                    return localIndex.clear(user.uid);
                  })
                  .then(() => auth.signOut())
                  .catch((reason) =>
                    pushToast({
                      message:
                        reason instanceof Error
                          ? reason.message
                          : 'Reconnect and save pending drafts before signing out.',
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
