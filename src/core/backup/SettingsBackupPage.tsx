import { clearByokConfig } from '@core/ai/byok';
import { AutomationsPanel } from '@core/automations/AutomationsPanel';
import { useSpace } from '@core/connections/Spaces';
import { syncDrafts } from '@core/data/drafts';
import type { AuthAdapter, AuthUser, DataStore } from '@core/data/types';
import { localIndex } from '@core/index/localIndex';
import { useRoomVerbs } from '@core/layout/instruments';
import { useShellStore } from '@core/state/shellStore';
import Studio, { Group, Options } from '@core/theme/Studio';
import { loadable } from '@core/ui/loadable';
import * as Tabs from '@radix-ui/react-tabs';
import { getUserTimezone } from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES, PRIMARY_DEFAULT_CURRENCIES } from '@shared/money/minorUnits';
import type { UserPreferences, UserProfile } from '@shared/schemas/base';
import { Archive, LogOut, Palette, ShieldCheck, Trash2, Waves } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { Meter } from '../../design-system/Figures';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Print } from '../../design-system/Print';
import { useMedia } from '../../design-system/useMedia';
import { BackupPanel } from './BackupPanel';
import { TrashPanel } from './TrashPanel';

const LazyByokPanel = loadable(() => import('@core/ai/ByokPanel'));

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
  ['appearance', 'Appearance & Locale', 'Light, ink, place', Palette],
  ['automations', 'Rhythms & Areas', 'Gentle suggestions', Waves],
  ['backup', 'Backup & Restore', 'Everything you keep', Archive],
  ['trash', 'Trash', 'Rests for 30 days', Trash2],
  ['account', 'Account & Privacy', 'You and this device', ShieldCheck],
] as const;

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
      <div className="stack setting-groups">
        <Studio preferences={preferences} zone={profile.timezone} save={save}>
          <Options
            title="Text size"
            options={[
              [95, '95%'],
              [100, '100%'],
              [108, '108%'],
            ]}
            value={preferences.fontScale ?? 100}
            set={(fontScale) => save({ fontScale })}
          />
          <Options
            title="Headings"
            options={[
              ['serif', 'Serif'],
              ['sans', 'Sans'],
            ]}
            value={(preferences.serifHeadings ?? true) ? 'serif' : 'sans'}
            set={(style) => save({ serifHeadings: style === 'serif' })}
          />
        </Studio>
        <Group title="Place and time" note="Where your day begins, and what your money is called.">
          <Options
            title="Week starts on"
            options={[
              ['monday', 'Monday'],
              ['sunday', 'Sunday'],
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
        </Group>
      </div>
      <aside className="live-sample" aria-label="Sample">
        <span className="sample-sky">
          <Print motif="lovebirds" />
        </span>
        <p className="eyebrow">How it looks</p>
        <h3>A slow start, then the light came in.</h3>
        <p>
          Changes apply everywhere straight away, on every device you sign in to. This is the text
          you will read most.
        </p>
        <Meter label="Morning walk" ratio={0.6} detail="3 of 5" />
        <div className="filters" aria-hidden="true">
          <span className="action primary">Save</span>
          <span className="action">Not now</span>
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
    <div className="stack settings-body">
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
      </section>
      <section className="chapter">
        <LazyByokPanel waiting={<Skeleton label="Opening…" />} />
      </section>
      <section className="chapter caution-card">
        <h2>This device</h2>
        <p className="quiet">
          Signing out flushes pending changes, clears cached local records on this browser, and
          wipes any local AI key.
        </p>
        <Action tone="danger" className="start" onClick={() => void leave()}>
          <LogOut size={16} aria-hidden="true" />
          Sign out &amp; clear local cache
        </Action>
      </section>
    </div>
  );
}

export function SettingsBackupPage(props: SettingsBackupPageProps) {
  const { navigate } = useSpace();
  const wide = useMedia('(min-width: 1024px)');
  const tab = sections.some(([id]) => id === props.initialTab) ? props.initialTab : 'appearance';

  useRoomVerbs(
    sections.map(([id]) => [
      id === 'automations' ? 'Rhythms' : id.slice(0, 1).toUpperCase() + id.slice(1),
      () => navigate(`/settings/${id}`),
    ]),
  );
  const index = useRef<HTMLDivElement>(null);
  const { profile, user, preferences } = props;
  const last = preferences.lastBackupExportedAt;
  // On a phone the sections scroll sideways, so the chosen one is brought into view.
  useEffect(() => {
    index.current
      ?.querySelector(`[aria-controls$="-${tab}"]`)
      ?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [tab]);
  return (
    <div className="page broad showcase">
      <Heading room="settings" title="Settings" kicker="Yours to keep" />
      <div className="page-stock">
        <Tabs.Root
          className="settings"
          orientation={wide ? 'vertical' : 'horizontal'}
          value={tab}
          onValueChange={(id) => navigate(`/settings/${id}`)}
        >
          <div className="settings-rail">
            {wide && (
              <div className="settings-self">
                <span className="settings-initial" aria-hidden="true">
                  {profile.displayName.slice(0, 1).toUpperCase()}
                </span>
                <p>
                  <strong>{profile.displayName}</strong>
                  <small>{user.email ?? 'Local Sandbox'}</small>
                </p>
              </div>
            )}
            <Tabs.List ref={index} className="section-index" aria-label="Settings sections">
              {sections.map(([id, label, note, Icon]) => (
                <Tabs.Trigger key={id} value={id}>
                  <Icon size={18} aria-hidden="true" />
                  <span>
                    {label}
                    <small aria-hidden="true">{note}</small>
                  </span>
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            {wide && (
              <p className="settings-kept">
                <Print motif="acorn" />
                {last
                  ? `Last backup on ${new Date(last).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.`
                  : 'No backup yet. It takes one tap.'}
              </p>
            )}
          </div>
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
    </div>
  );
}
