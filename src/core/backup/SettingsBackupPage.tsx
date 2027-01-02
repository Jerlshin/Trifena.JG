import { clearByokConfig } from '@core/ai/byok';
import { AutomationsPanel } from '@core/automations/AutomationsPanel';
import { useSpace } from '@core/connections/Spaces';
import { syncDrafts } from '@core/data/drafts';
import type { AuthAdapter, AuthUser, DataStore } from '@core/data/types';
import { Tip } from '@core/guide/Tip';
import { localIndex } from '@core/index/localIndex';
import { useRoomVerbs } from '@core/layout/instruments';
import { useShellStore } from '@core/state/shellStore';
import Studio from '@core/theme/Studio';
import { loadable } from '@core/ui/loadable';
import * as Tabs from '@radix-ui/react-tabs';
import { getUserTimezone } from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES, PRIMARY_DEFAULT_CURRENCIES } from '@shared/money/minorUnits';
import type { UserPreferences, UserProfile } from '@shared/schemas/base';
import {
  Archive,
  Blocks,
  ChevronRight,
  Globe,
  Layers,
  LayoutGrid,
  LogOut,
  Palette,
  ShieldCheck,
  Sparkles,
  Trash2,
  Waves,
} from 'lucide-react';
import { useEffect, useRef } from 'react';

import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Print } from '../../design-system/Print';
import { Choice, Group, Options } from '../../design-system/Setting';
import { SwitchRow } from '../../design-system/Switch';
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
  ['appearance', 'Appearance', 'Art, light and feel', Palette],
  ['automations', 'Rhythms & Areas', 'Gentle suggestions', Waves],
  ['backup', 'Backup & Restore', 'Everything you keep', Archive],
  ['trash', 'Trash', 'Rests for 30 days', Trash2],
  ['account', 'Account & Privacy', 'You and this device', ShieldCheck],
] as const;

function PersonalDashboard({
  preferences,
  save,
}: {
  preferences: UserPreferences;
  save: (patch: Partial<UserPreferences>) => void;
}) {
  const { mine, navigate, registry, configs } = useSpace();
  const low = useShellStore((s) => s.lowBattery);
  const setLow = useShellStore((s) => s.setLowBattery);
  const pins = preferences.mobilePinnedTabs.filter((id) => id !== 'dashboard');
  const available = registry.getEnabledManifests(configs);
  const active = preferences.scenes?.find((s) => s.id === preferences.activeSceneId);
  function editHome(scenes: boolean) {
    navigate('/');
    const shell = useShellStore.getState();
    shell.setScenesOpen(scenes);
    shell.setCustomizeCanvas(!scenes);
  }
  return (
    <>
      {mine && (
        <Choice
          title="Dock pins"
          note={
            active
              ? 'Scenes put their own modules first. Your pins follow.'
              : 'Choose up to two modules beside Home.'
          }
        >
          <div className="pin-choices">
            {Array.from({ length: Math.min(2, pins.length + 1) }, (_, index) => (
              <select
                key={index}
                className="input"
                aria-label={`Dock pin ${index + 1}`}
                value={pins[index] ?? ''}
                onChange={(event) => {
                  const next = [...pins];
                  next[index] = event.target.value;
                  save({ mobilePinnedTabs: ['dashboard', ...next.filter(Boolean)] });
                }}
              >
                <option value="">Unpinned</option>
                {pins[index] && !available.some((m) => m.id === pins[index]) && (
                  <option value={pins[index]}>Unavailable</option>
                )}
                {available.map(({ id, displayName }) => (
                  <option key={id} value={id} disabled={pins[index] !== id && pins.includes(id)}>
                    {displayName}
                  </option>
                ))}
              </select>
            ))}
          </div>
        </Choice>
      )}
      <SwitchRow
        label="Low-Battery Mode"
        title="Low-Battery Mode"
        tip={<Tip about="shell.lowbattery" name="Low-Battery Mode" />}
        note="Pause the scenery and simplify today’s list for this session."
        checked={low}
        set={setLow}
      />
      {mine && (
        <div className="personal-links">
          {(
            [
              ['Arrange widgets', 'Size, order and what stays', LayoutGrid, () => editHome(false)],
              [
                'Scenes',
                active ? `${active.name} is on` : 'A layout for a time of day',
                Sparkles,
                () => editHome(true),
              ],
              ['Manage modules', 'Turn rooms on or off', Blocks, () => navigate('/plugins')],
              ['Trifena Forge', 'Build a tracker of your own', Layers, () => navigate('/forge')],
            ] as const
          ).map(([label, says, Icon, run]) => (
            <button key={label} type="button" aria-label={label} onClick={run}>
              <Icon size={18} aria-hidden="true" />
              <span>
                <strong>{label}</strong>
                <small>{says}</small>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </>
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
    <Studio
      preferences={preferences}
      zone={profile.timezone}
      save={save}
      more={[
        {
          id: 'dashboard',
          title: 'Dashboard',
          note: 'What stays in reach. The layout itself opens on your dashboard.',
          Icon: LayoutGrid,
          content: <PersonalDashboard preferences={preferences} save={save} />,
        },
        {
          id: 'region',
          title: 'Region',
          note: 'Your calendar and the currency you think in.',
          Icon: Globe,
          content: (
            <>
              <Options
                title="Week starts on"
                options={[
                  ['monday', 'Monday'],
                  ['sunday', 'Sunday'],
                ]}
                value={preferences.weekStart}
                set={(weekStart) => save({ weekStart })}
                note={
                  <>
                    Your day follows <strong>{profile.timezone}</strong>.
                  </>
                }
              >
                {here !== profile.timezone && (
                  <Action className="start" onClick={() => void onSaveProfile({ timezone: here })}>
                    Follow this device instead ({here})
                  </Action>
                )}
              </Options>
              <Choice title="Currency" note="New amounts start with it.">
                <select
                  className="input"
                  aria-label="Currency"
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
              </Choice>
            </>
          ),
        },
      ]}
    />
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
    <div className="settings-body">
      <Group
        title={user.displayName}
        note="Someone who invited you to a circle may ask for your account ID, to be sure it is you."
      >
        <dl className="particulars">
          {[
            ['Email', user.email ?? 'Local Sandbox'],
            ['Account ID', user.uid],
            ['Timezone', profile.timezone],
            [
              'Stored in',
              store.backendName === 'firestore' ? 'Your synced account' : 'This browser only',
            ],
            ['Who can see it', 'Only you, until you share something'],
          ].map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </Group>
      <LazyByokPanel waiting={<Skeleton label="Opening…" />} />
      <Group
        tone="caution"
        title="This device"
        tip={<Tip about="settings.device" name="this device" />}
        note="Signing out flushes pending changes, clears cached local records on this browser, and wipes any local AI key."
        aside={
          <Action tone="danger" onClick={() => void leave()}>
            <LogOut size={16} aria-hidden="true" />
            Sign out &amp; clear local cache
          </Action>
        }
      />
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
      <Heading room="settings" title="Settings" kicker="Make it yours" />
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
