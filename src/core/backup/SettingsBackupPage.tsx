import { clearByokConfig } from '@core/ai/byok';
import { AutomationsPanel } from '@core/automations/AutomationsPanel';
import { useSpace } from '@core/connections/Spaces';
import { syncDrafts } from '@core/data/drafts';
import type { AuthAdapter, AuthUser, DataStore } from '@core/data/types';
import { localIndex } from '@core/index/localIndex';
import { useShellStore } from '@core/state/shellStore';
import * as Tabs from '@radix-ui/react-tabs';
import { getUserTimezone } from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES, PRIMARY_DEFAULT_CURRENCIES } from '@shared/money/minorUnits';
import type { UserPreferences, UserProfile } from '@shared/schemas/base';
import { Check, LogOut } from 'lucide-react';
import { lazy, type ReactNode, Suspense, useEffect, useRef } from 'react';
import { token } from '../../design-system/contract';
import { Meter } from '../../design-system/Figures';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { useMedia } from '../../design-system/useMedia';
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
const sections = [
  ['appearance', 'Appearance & Locale'],
  ['automations', 'Rhythms & Areas'],
  ['backup', 'Backup & Restore'],
  ['trash', 'Trash'],
  ['account', 'Account & Privacy'],
] as const;
const accents = [
  ['sage', 'Forest Sage'],
  ['clay', 'Warm Clay'],
  ['slate', 'Dusk Slate'],
  ['plum', 'Muted Plum'],
  ['ochre', 'Warm Ochre'],
  ['pine', 'Deep Pine'],
] as const;

function Choice<T extends string | number>({
  title,
  note,
  options,
  value,
  set,
  children,
}: {
  title: string;
  note?: ReactNode;
  options: readonly (readonly [T, string])[];
  value: T;
  set: (next: T) => void;
  children?: ReactNode;
}) {
  return (
    <fieldset className="choice">
      <legend>{title}</legend>
      <div className="stack">
        <div className="filters">
          {options.map(([id, label]) => (
            <Action key={id} aria-pressed={value === id} onClick={() => set(id)}>
              {label}
            </Action>
          ))}
        </div>
        {children}
        {note && <p className="quiet">{note}</p>}
      </div>
    </fieldset>
  );
}

function Appearance({
  profile,
  preferences,
  onSaveProfile,
  onSavePreferences,
}: Pick<
  SettingsBackupPageProps,
  'profile' | 'preferences' | 'onSaveProfile' | 'onSavePreferences'
>) {
  const here = getUserTimezone();
  const save = (patch: Partial<UserPreferences>) => void onSavePreferences(patch);
  const common: readonly string[] = PRIMARY_DEFAULT_CURRENCIES;
  return (
    <div className="spread">
      <div>
        <Choice
          title="Theme"
          options={[
            ['light', 'light'],
            ['dark', 'dark'],
            ['system', 'system'],
          ]}
          value={preferences.themeMode}
          set={(themeMode) => save({ themeMode })}
        />
        <Choice
          title="Surface"
          options={[
            ['linen', 'Linen & Ink'],
            ['studio', 'Studio Glass'],
          ]}
          value={preferences.surfaceStyle ?? 'linen'}
          set={(surfaceStyle) => save({ surfaceStyle })}
        />
        <fieldset className="choice">
          <legend>Accent</legend>
          <div className="filters">
            {accents.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="swatch"
                aria-label={label}
                title={label}
                aria-pressed={preferences.accent === id}
                style={{ backgroundColor: token(`swatch-${id}`) }}
                onClick={() => save({ accent: id })}
              >
                {preferences.accent === id && <Check size={17} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </fieldset>
        <Choice
          title="Spacing"
          options={[
            ['spacious', 'spacious'],
            ['balanced', 'balanced'],
            ['compact', 'compact'],
          ]}
          value={preferences.density ?? 'balanced'}
          set={(density) => save({ density })}
        />
        <Choice
          title="Text size"
          options={[
            [95, '95%'],
            [100, '100%'],
            [108, '108%'],
          ]}
          value={preferences.fontScale ?? 100}
          set={(fontScale) => save({ fontScale })}
        />
        <Choice
          title="Headings"
          options={[
            ['serif', 'Serif'],
            ['sans', 'Sans'],
          ]}
          value={(preferences.serifHeadings ?? true) ? 'serif' : 'sans'}
          set={(style) => save({ serifHeadings: style === 'serif' })}
        />
        <Choice
          title="Week starts on"
          options={[
            ['monday', 'monday'],
            ['sunday', 'sunday'],
          ]}
          value={preferences.weekStart}
          set={(weekStart) => save({ weekStart })}
        />
        <div className="choice">
          <label htmlFor="settings-currency">Currency</label>
          <select
            id="settings-currency"
            className="input"
            value={profile.displayCurrency}
            onChange={(e) => void onSaveProfile({ displayCurrency: e.target.value })}
          >
            {[true, false].map((usual) => (
              <optgroup key={String(usual)} label={usual ? 'Often used' : 'All others'}>
                {Object.values(ISO_4217_CURRENCIES)
                  .filter((c) => common.includes(c.code) === usual)
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="choice">
          <span>Timezone</span>
          <div className="stack">
            <p>
              Your day follows <strong>{profile.timezone}</strong>
            </p>
            {here !== profile.timezone && (
              <Action className="start" onClick={() => void onSaveProfile({ timezone: here })}>
                Follow this device instead ({here})
              </Action>
            )}
          </div>
        </div>
      </div>
      <aside className="leaf plain live-sample" aria-label="Sample">
        <p className="eyebrow">How it looks</p>
        <h3>A slow start, then the light came in.</h3>
        <p>
          Changes apply everywhere straight away, on every device you sign in to. This is the text
          you will read most.
        </p>
        <Meter label="Morning walk" ratio={0.6} detail="3 of 5" />
        <div className="filters">
          <Action tone="primary">Save</Action>
          <Action>Not now</Action>
        </div>
      </aside>
    </div>
  );
}

function Account({
  auth,
  store,
  user,
  profile,
}: Pick<SettingsBackupPageProps, 'auth' | 'store' | 'user' | 'profile'>) {
  const pushToast = useShellStore((s) => s.pushToast);
  async function leave() {
    try {
      await syncDrafts(store.documents, user.uid, true);
      clearByokConfig();
      await localIndex.clear(user.uid);
      await auth.signOut();
    } catch (reason) {
      pushToast({
        message:
          reason instanceof Error
            ? reason.message
            : 'Reconnect and save pending drafts before signing out.',
        tone: 'warning',
      });
    }
  }
  return (
    <div className="stack">
      <section className="chapter">
        <h2>{user.displayName}</h2>
        <dl className="facts">
          <dt>Email</dt>
          <dd>{user.email ?? 'Local Sandbox'}</dd>
          <dt>Account ID</dt>
          <dd>{user.uid}</dd>
          <dt>Timezone</dt>
          <dd>{profile.timezone}</dd>
          <dt>Stored in</dt>
          <dd>{store.backendName === 'firestore' ? 'Your synced account' : 'This browser only'}</dd>
          <dt>Who can see it</dt>
          <dd>Only you, until you share something</dd>
        </dl>
        <p className="quiet">
          Someone who invited you to a circle may ask for your account ID, to be sure it is you.
        </p>
        <Action tone="danger" className="start" onClick={() => void leave()}>
          <LogOut size={16} aria-hidden="true" />
          Sign out &amp; clear local cache
        </Action>
      </section>
      <section className="chapter">
        <Suspense fallback={<Skeleton label="Opening…" />}>
          <LazyByokPanel />
        </Suspense>
      </section>
    </div>
  );
}

export function SettingsBackupPage(props: SettingsBackupPageProps) {
  const { navigate } = useSpace();
  const wide = useMedia('(min-width: 1024px)');
  const tab = sections.some(([id]) => id === props.initialTab) ? props.initialTab : 'appearance';
  const index = useRef<HTMLDivElement>(null);
  // On a phone the sections scroll sideways, so the chosen one is brought into view.
  useEffect(() => {
    index.current
      ?.querySelector(`[aria-controls$="-${tab}"]`)
      ?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [tab]);
  return (
    <div className="page broad">
      <Heading title="Settings" kicker="Yours to keep" />
      <Tabs.Root
        className="settings"
        orientation={wide ? 'vertical' : 'horizontal'}
        value={tab}
        onValueChange={(id) => navigate(`/settings/${id}`)}
      >
        <Tabs.List ref={index} className="section-index" aria-label="Settings sections">
          {sections.map(([id, label]) => (
            <Tabs.Trigger key={id} value={id}>
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="appearance">
          <Appearance {...props} />
        </Tabs.Content>
        <Tabs.Content value="automations">
          <AutomationsPanel
            preferences={props.preferences}
            onSavePreferences={props.onSavePreferences}
          />
        </Tabs.Content>
        <Tabs.Content value="backup">
          <BackupPanel {...props} />
        </Tabs.Content>
        <Tabs.Content value="trash">
          <TrashPanel />
        </Tabs.Content>
        <Tabs.Content value="account">
          <Account {...props} />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
