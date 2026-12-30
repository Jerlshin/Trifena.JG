import { ScopeBanner, Switcher, useSpace } from '@core/connections/Spaces';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import { SafeView } from '@core/recovery/Recovery';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { InspectorDrawer } from '@core/ui/Inspector';
import { loadable } from '@core/ui/loadable';
import type { ModuleConfig, UserPreferences, UserProfile } from '@shared/schemas/base';
import {
  BatteryLow,
  CheckCircle2,
  CloudOff,
  Grid2x2,
  Heart,
  Home,
  Layers,
  Menu,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Users,
  Waves,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Brand } from '../../design-system/Brand';
import { Landscape } from '../../design-system/Landscape';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';

const Studio = loadable(() => import('@core/theme/Studio'));
const CommandPalette = loadable(async () => ({
  default: (await import('@core/command/CommandPalette')).CommandPalette,
}));

interface AppShellProps {
  currentPath: string;
  profile: UserProfile;
  preferences: UserPreferences;
  moduleConfigs: ModuleConfig[];
  onNavigate: (path: string) => void;
  onToggleTheme: () => void;
  /** Someone is about to open this page, so its code can start loading. */
  onIntent: (path: string) => void;
  children: ReactNode;
}

/** Kept apart from the shell, so saving something does not draw every destination again. */
function SyncLine() {
  const syncStatus = useShellStore((s) => s.syncStatus);
  const isOnline = useShellStore((s) => s.isOnline);
  const status =
    !isOnline || syncStatus === 'offline'
      ? 'Offline'
      : syncStatus === 'error'
        ? 'Check sync'
        : syncStatus === 'syncing'
          ? 'Syncing…'
          : 'Synced';
  const Icon = status === 'Offline' ? CloudOff : status === 'Synced' ? CheckCircle2 : RefreshCw;
  return (
    <div className="sync" role="status" aria-label={status} data-sync={status}>
      <Icon size={16} aria-hidden="true" />
      <span>{status}</span>
    </div>
  );
}
function Notifications() {
  const toasts = useShellStore((s) => s.toasts);
  const dismissToast = useShellStore((s) => s.dismissToast);
  return (
    <div aria-live="polite" className="notifications">
      {toasts.map((t) => (
        <div key={t.id} className="line surface-float" role="status">
          <span className="grow">{t.message}</span>
          {t.undoLabel && t.onUndo && (
            <Action
              tone="tonal"
              onClick={() => {
                t.onUndo?.();
                dismissToast(t.id);
              }}
            >
              {t.undoLabel}
            </Action>
          )}
          <Action tone="ghost" onClick={() => dismissToast(t.id)} aria-label="Dismiss notification">
            <X size={16} />
          </Action>
        </div>
      ))}
    </div>
  );
}

/** Sections of Settings are one page. Moving between them keeps the keyboard and the scroll. */
export const pageOf = (path: string) => (path.startsWith('/settings') ? '/settings' : path);
export function AppShell({
  currentPath,
  profile,
  preferences,
  moduleConfigs,
  onNavigate,
  onToggleTheme,
  onIntent,
  children,
}: AppShellProps) {
  const session = useSpace();
  const [studio, showStudio] = useState(false);
  const page = pageOf(currentPath);
  useEffect(() => {
    if (page && !location.hash) {
      window.scrollTo(0, 0);
      document.getElementById('workspace')?.focus({ preventScroll: true });
    }
  }, [page]);
  const sidebarCollapsed = useShellStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useShellStore((s) => s.toggleSidebar);
  const isOnline = useShellStore((s) => s.isOnline);
  const setIsOnline = useShellStore((s) => s.setIsOnline);
  const setCommandPaletteOpen = useShellStore((s) => s.setCommandPaletteOpen);
  const setQuickCaptureOpen = useShellStore((s) => s.setQuickCaptureOpen);
  const lowBattery = useShellStore((s) => s.lowBattery);
  const setLowBattery = useShellStore((s) => s.setLowBattery);
  const moreDrawerOpen = useShellStore((s) => s.moreDrawerOpen);
  const setMoreDrawerOpen = useShellStore((s) => s.setMoreDrawerOpen);
  const automationBanner = useShellStore((s) => s.automationBanner);
  const setAutomationBanner = useShellStore((s) => s.setAutomationBanner);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [setIsOnline]);

  // Desktop keyboard choreography: N = Quick Capture, [ = Toggle sidebar, G+key = Go to page
  useEffect(() => {
    let chord = '';
    let timer: number | undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (target?.closest('[role=dialog]') || typing || e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (chord === 'g') {
        chord = '';
        window.clearTimeout(timer);
        const map: Record<string, string> = {
          d: '/',
          r: '/river',
          h: '/p/habits',
          t: '/p/tasks',
          n: '/p/notes',
          m: '/p/money',
          s: '/p/scripture',
          j: '/p/journal',
          g: '/p/goals',
          i: '/p/analytics',
        };
        const dest = map[key];
        if (dest) {
          e.preventDefault();
          onNavigate(dest);
        }
        return;
      }
      if (key === 'g') {
        chord = 'g';
        timer = window.setTimeout(() => {
          chord = '';
        }, 900);
        return;
      }
      if (key === '[') {
        e.preventDefault();
        toggleSidebar();
      } else if (key === 'n') {
        e.preventDefault();
        setQuickCaptureOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, [onNavigate, toggleSidebar, setQuickCaptureOpen]);

  const enabledManifests = defaultPluginRegistry.getEnabledManifests(moduleConfigs);
  const enabledIdSet = new Set(enabledManifests.map((m) => m.id));

  // Fixed Mobile Bottom Bar: deduplicated pinned plugin slots + smart fallback to enabled modules,
  // never rendering duplicate `Plugins` tabs!
  const explicitPinned = preferences.mobilePinnedTabs.filter(
    (id) => id !== 'dashboard' && enabledIdSet.has(id),
  );
  const mobileSlotIds: string[] = [...new Set(explicitPinned)];
  for (const m of enabledManifests) {
    if (mobileSlotIds.length >= 2) break;
    if (!mobileSlotIds.includes(m.id)) mobileSlotIds.push(m.id);
  }
  const slotA = mobileSlotIds[0];
  const slotB = mobileSlotIds[1];

  const kind = session.mine ? 'private' : session.space.circle ? 'circle' : 'partner';
  const home = currentPath === '/' || currentPath.startsWith('/scene/');
  const activeId = currentPath.startsWith('/p/') ? currentPath.split('/')[2] : undefined;
  const active = enabledManifests.find((m) => m.id === activeId);
  const shortcuts = enabledManifests.slice(0, 5);
  if (active && !shortcuts.includes(active)) shortcuts.splice(4, 1, active);
  const resting = useRef(0);
  /** Code on the first sign of interest. Records cost reads, so they wait until it lasts a moment. */
  function approach(path: string, now = false) {
    window.clearTimeout(resting.current);
    onIntent(path);
    if (!path.startsWith('/p/')) return;
    const warm = () => session.warm(path.slice(3));
    if (now) warm();
    else resting.current = window.setTimeout(warm, 120);
  }
  function link(
    path: string,
    title: string,
    icon: ReactNode,
    selected = currentPath === path,
    folded = false,
  ) {
    return (
      <button
        type="button"
        key={path}
        className="destination"
        title={folded ? title : undefined}
        aria-label={title}
        aria-current={selected ? 'page' : undefined}
        onPointerEnter={(e) => e.pointerType === 'mouse' && approach(path)}
        onPointerLeave={() => window.clearTimeout(resting.current)}
        onPointerDown={() => approach(path, true)}
        onFocus={() => onIntent(path)}
        onClick={() => {
          setMoreDrawerOpen(false);
          onNavigate(path);
        }}
      >
        {icon}
        <span>{title}</span>
      </button>
    );
  }
  function moduleLink(id: string, folded = false) {
    const m = enabledManifests.find((it) => it.id === id);
    if (!m) return null;
    const label =
      m.id === 'home'
        ? 'Upkeep'
        : m.id === 'journal'
          ? 'Journal'
          : m.id.startsWith('custom_')
            ? m.displayName
            : (m.displayName.split(/ & |, /)[0] ?? m.displayName);
    return link(
      `/p/${m.id}`,
      label,
      <PluginIcon name={m.icon} className="module-icon" />,
      activeId === m.id,
      folded,
    );
  }
  const river = (folded = false) => link('/river', 'The River', <Waves />, undefined, folded);
  const people = (folded = false) =>
    link('/connections', 'Connections', <Users />, undefined, folded);
  const manage = (folded = false) =>
    link('/plugins', 'Manage modules', <Grid2x2 />, undefined, folded);
  const rituals = (folded = false) =>
    session.space.circle && link('/rituals', 'Us · Rituals', <Heart />, undefined, folded);
  const capture = (
    <Action
      tone="primary"
      className="capture"
      aria-label="Quick capture"
      onClick={() => setQuickCaptureOpen(true)}
    >
      <Plus size={21} />
    </Action>
  );
  return (
    <div className="desk" data-space={kind} data-folded={sidebarCollapsed}>
      <Landscape quiet={lowBattery || preferences.richness === 'paper'} />
      <a href="#workspace" className="skip">
        Skip to workspace
      </a>
      <aside className="rail" aria-label="Primary navigation">
        <Brand />
        <nav aria-label="Workspace">
          {link('/', 'Dashboard', <Home />, home, sidebarCollapsed)}
          {river(sidebarCollapsed)}
          {rituals(sidebarCollapsed)}
          {shortcuts.length > 0 && (
            <>
              <p className="eyebrow">Shortcuts</p>
              {shortcuts.map((m) => moduleLink(m.id, sidebarCollapsed))}
            </>
          )}
          {enabledManifests.length > 5 && (
            <button
              type="button"
              className="destination"
              aria-label="All modules"
              title={sidebarCollapsed ? 'All modules' : undefined}
              onClick={() => setMoreDrawerOpen(true)}
            >
              <Layers />
              <span>All modules</span>
            </button>
          )}
        </nav>
        <nav aria-label="Organize">
          {people(sidebarCollapsed)}
          {manage(sidebarCollapsed)}
          {link(
            '/settings',
            'Settings & Backup',
            <Settings />,
            currentPath.startsWith('/settings'),
            sidebarCollapsed,
          )}
        </nav>
      </aside>
      <div className="workspace">
        <header className="toolbar safe-top">
          <div className="bar">
            <Action
              tone="ghost"
              className="wide-only"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={toggleSidebar}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </Action>
            <Switcher />
            <button
              type="button"
              className="search-trigger"
              aria-label="Search or capture ⌘ K"
              onClick={() => setCommandPaletteOpen(true)}
            >
              <Search size={17} />
              <span>Search or capture</span>
              <kbd>⌘ K</kbd>
            </button>
            <SyncLine />
            <Action
              tone="ghost"
              aria-label="Mood studio"
              title="Mood studio"
              onClick={() => showStudio(true)}
              onPointerEnter={() => void Studio.preload()}
            >
              <Palette size={20} />
            </Action>
            <Action
              tone="ghost"
              className="wide-only"
              aria-pressed={lowBattery}
              aria-label="Toggle Low-Battery Mode"
              title="Low-Battery Mode"
              onClick={() => setLowBattery(!lowBattery)}
            >
              <BatteryLow size={20} />
            </Action>
            {capture}
            <Action
              tone="tonal"
              className="avatar"
              onClick={() => onNavigate('/settings/account')}
              aria-label="Open settings and profile"
            >
              {profile.displayName.slice(0, 1).toUpperCase()}
            </Action>
            <Action
              tone="ghost"
              className="mobile-only"
              aria-label="More destinations"
              onClick={() => setMoreDrawerOpen(true)}
            >
              <Menu size={20} />
            </Action>
          </div>
          <ScopeBanner path={currentPath} />
          {!isOnline && (
            <p role="status" className="notice">
              Offline mode — changes save locally and sync automatically when reconnected.
            </p>
          )}
        </header>
        <main id="workspace" tabIndex={-1}>
          {automationBanner && (
            <section aria-label="Gentle rhythm suggestion" className="notice line">
              <div className="grow">
                <strong>{automationBanner.title}</strong>
                <p>{automationBanner.body}</p>
              </div>
              <Action
                tone="primary"
                onClick={() => {
                  automationBanner.onAction();
                  setAutomationBanner(null);
                }}
              >
                {automationBanner.ctaLabel}
              </Action>
              <Action
                tone="ghost"
                aria-label="Dismiss suggestion"
                onClick={() => setAutomationBanner(null)}
              >
                <X size={18} />
              </Action>
            </section>
          )}
          {children}
        </main>
      </div>
      <nav className="dock safe-bottom" aria-label="Mobile bottom navigation">
        {link('/', 'Home', <Home />, home)}
        {slotA ? moduleLink(slotA) : manage()}
        {capture}
        {slotB ? moduleLink(slotB) : river()}
        {link('/settings', 'Settings', <Settings />, currentPath.startsWith('/settings'))}
      </nav>
      {moreDrawerOpen && (
        <Sheet title="Explore Trifena" close={() => setMoreDrawerOpen(false)}>
          <div className="directory mobile-destinations">
            {river()}
            {rituals()}
            {people()}
            {manage()}
            {link('/forge', 'Trifena Forge', <Layers />)}
            <Action
              aria-pressed={lowBattery}
              onClick={() => {
                setLowBattery(!lowBattery);
                setMoreDrawerOpen(false);
              }}
            >
              <BatteryLow size={18} />
              {lowBattery ? 'Turn off Low-Battery Mode' : 'Turn on Low-Battery Mode'}
            </Action>
          </div>
          {enabledManifests.length > 0 && (
            <>
              <p className="eyebrow">All modules</p>
              <div className="directory">{enabledManifests.map((m) => moduleLink(m.id))}</div>
            </>
          )}
        </Sheet>
      )}
      {studio && (
        <Sheet title="Mood studio" close={() => showStudio(false)}>
          <SafeView label="Mood studio">
            <Studio
              waiting={<p role="status">Opening the studio…</p>}
              preferences={preferences}
              zone={profile.timezone}
              save={(patch) => void session.savePreferences?.(patch)}
            />
          </SafeView>
          <Action tone="primary" onClick={() => showStudio(false)}>
            Done
          </Action>
        </Sheet>
      )}
      <Notifications />
      <InspectorDrawer />
      <CommandPalette
        moduleConfigs={moduleConfigs}
        preferences={preferences}
        onNavigate={onNavigate}
        onToggleTheme={onToggleTheme}
      />
    </div>
  );
}
