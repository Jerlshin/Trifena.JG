import { ScopeBanner, Switcher, useSpace } from '@core/connections/Spaces';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { InspectorDrawer } from '@core/ui/Inspector';
import { Sheet } from '@core/ui/Surface';
import type { ModuleConfig, UserPreferences, UserProfile } from '@shared/schemas/base';
import {
  BatteryLow,
  CheckCircle2,
  CloudOff,
  Compass,
  Heart,
  Home,
  Layers,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { lazy, type ReactNode, Suspense, useEffect } from 'react';

const LazyCommandPalette = lazy(async () => {
  const mod = await import('@core/command/CommandPalette');
  return { default: mod.CommandPalette };
});

interface AppShellProps {
  currentPath: string;
  profile: UserProfile;
  preferences: UserPreferences;
  moduleConfigs: ModuleConfig[];
  onNavigate: (path: string) => void;
  onToggleTheme: () => void;
  children: ReactNode;
}

export function AppShell({
  currentPath,
  profile,
  preferences,
  moduleConfigs,
  onNavigate,
  onToggleTheme,
  children,
}: AppShellProps) {
  const session = useSpace();
  const sidebarCollapsed = useShellStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useShellStore((s) => s.toggleSidebar);
  const syncStatus = useShellStore((s) => s.syncStatus);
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
  const toasts = useShellStore((s) => s.toasts);
  const dismissToast = useShellStore((s) => s.dismissToast);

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
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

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
  const mobileSlotIds: string[] = [...explicitPinned];
  for (const m of enabledManifests) {
    if (mobileSlotIds.length >= 2) break;
    if (!mobileSlotIds.includes(m.id)) mobileSlotIds.push(m.id);
  }
  const slotA = mobileSlotIds[0];
  const slotB = mobileSlotIds[1];

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top Bar with unmistakable 2px indigo rim when in a shared Circle */}
      <header
        className={`safe-top sticky top-0 z-30 border-b backdrop-blur-md ${!session.mine ? 'circle-rim' : ''}`}
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 90%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex h-14 items-center justify-between gap-2 px-4 lg:px-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden h-10 w-10 cursor-pointer items-center justify-center rounded-[var(--radius-md)] md:inline-flex"
              style={{ color: 'var(--text-secondary)' }}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <Switcher />
          </div>

          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="hidden min-h-9 w-full max-w-sm cursor-pointer items-center justify-between rounded-[var(--radius-md)] border px-3 text-xs md:flex"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <span className="inline-flex items-center gap-2">
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Jump, search or capture…
            </span>
            <kbd
              className="rounded border px-1.5 py-0.5 text-[11px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              className="action ghost mobile-only"
              aria-label="Search"
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
            >
              <Search size={17} aria-hidden="true" />
            </button>
            <button
              className="action ghost mobile-only"
              aria-label="More destinations"
              type="button"
              onClick={() => setMoreDrawerOpen(true)}
            >
              <Menu size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`action ${lowBattery ? 'tonal' : 'ghost'} wide-only`}
              aria-pressed={lowBattery}
              aria-label="Toggle Low-Battery Mode"
              title="Low-Battery Mode softens habits and hides non-essential noise"
              onClick={() => setLowBattery(!lowBattery)}
            >
              <BatteryLow size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="action primary wide-only"
              aria-label="Quick capture"
              onClick={() => setQuickCaptureOpen(true)}
            >
              <Plus size={18} aria-hidden="true" />
            </button>
            {/* Calm Sync & Offline Status Pill */}
            <div
              role="status"
              aria-live="polite"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium"
              style={{
                backgroundColor:
                  !isOnline || syncStatus === 'offline'
                    ? 'var(--status-warning-bg)'
                    : 'var(--bg-surface-subtle)',
                color:
                  !isOnline || syncStatus === 'offline'
                    ? 'var(--status-warning)'
                    : 'var(--text-secondary)',
              }}
            >
              {!isOnline || syncStatus === 'offline' ? (
                <>
                  <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Offline</span>
                </>
              ) : syncStatus === 'error' ? (
                <span>Check sync</span>
              ) : syncStatus === 'syncing' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Syncing…</span>
                </>
              ) : (
                <>
                  <CheckCircle2
                    className="h-3.5 w-3.5"
                    style={{ color: 'var(--status-positive)' }}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">Synced</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/settings')}
              aria-label="Open settings and profile"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {profile.displayName.slice(0, 1).toUpperCase()}
            </button>
          </div>
        </div>

        <ScopeBanner path={currentPath} />
        {!isOnline && (
          <div
            role="status"
            className="border-t px-4 py-1.5 text-center text-xs font-medium"
            style={{
              backgroundColor: 'var(--status-warning-bg)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--status-warning)',
            }}
          >
            Offline mode — changes save locally and sync automatically when reconnected.
          </div>
        )}
      </header>

      <div className="flex flex-1">
        {/* Desktop Sidebar / Tablet Icon Rail */}
        <aside
          aria-label="Primary navigation"
          className={`hidden shrink-0 flex-col justify-between border-r p-3 transition-[width] md:flex ${
            sidebarCollapsed ? 'w-[72px]' : 'w-60'
          }`}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <nav className="space-y-1">
            <SidebarItem
              icon={<Home className="h-4 w-4" aria-hidden="true" />}
              label="Dashboard"
              active={currentPath === '/' || currentPath.startsWith('/scene/')}
              collapsed={sidebarCollapsed}
              onClick={() => onNavigate('/')}
            />
            <SidebarItem
              icon={<Compass className="h-4 w-4" aria-hidden="true" />}
              label="The River"
              active={currentPath === '/river'}
              collapsed={sidebarCollapsed}
              onClick={() => onNavigate('/river')}
            />
            {!session.mine && (
              <SidebarItem
                icon={<Heart className="h-4 w-4" aria-hidden="true" />}
                label="Us · Rituals"
                active={currentPath === '/rituals'}
                collapsed={sidebarCollapsed}
                onClick={() => onNavigate('/rituals')}
              />
            )}

            {enabledManifests.length > 0 && (
              <div className="pt-3">
                {!sidebarCollapsed && (
                  <p
                    className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Modules
                  </p>
                )}
                {enabledManifests.map((manifest) => (
                  <SidebarItem
                    key={manifest.id}
                    icon={<PluginIcon name={manifest.icon} className="h-4 w-4" />}
                    label={manifest.displayName}
                    active={
                      currentPath === `/p/${manifest.id}` ||
                      currentPath.startsWith(`/p/${manifest.id}/`)
                    }
                    collapsed={sidebarCollapsed}
                    onClick={() => onNavigate(`/p/${manifest.id}`)}
                  />
                ))}
              </div>
            )}
          </nav>

          <div className="space-y-1 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <SidebarItem
              icon={<Users size={17} aria-hidden="true" />}
              label="Connections"
              active={currentPath === '/connections'}
              collapsed={sidebarCollapsed}
              onClick={() => onNavigate('/connections')}
            />
            <SidebarItem
              icon={<Puzzle className="h-4 w-4" aria-hidden="true" />}
              label="Plugins"
              active={currentPath === '/plugins' || currentPath === '/forge'}
              collapsed={sidebarCollapsed}
              onClick={() => onNavigate('/plugins')}
            />
            <SidebarItem
              icon={<Settings className="h-4 w-4" aria-hidden="true" />}
              label="Settings & Backup"
              active={currentPath === '/settings' || currentPath.startsWith('/settings/')}
              collapsed={sidebarCollapsed}
              onClick={() => onNavigate('/settings')}
            />
          </div>
        </aside>

        {/* Main Workspace Surface */}
        <main className="min-w-0 flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pb-10">
          {automationBanner && (
            <section
              aria-label="Gentle rhythm suggestion"
              className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-xs"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
                color: 'var(--text-primary)',
              }}
            >
              <div className="min-w-0 grow">
                <strong>{automationBanner.title}</strong>
                <span className="block quiet">{automationBanner.body}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="action primary"
                  onClick={() => {
                    automationBanner.onAction();
                    setAutomationBanner(null);
                  }}
                >
                  {automationBanner.ctaLabel}
                </button>
                <button
                  type="button"
                  className="action ghost"
                  aria-label="Dismiss suggestion"
                  onClick={() => setAutomationBanner(null)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </section>
          )}
          {children}
        </main>
      </div>

      {/* Fixed Mobile PWA Bottom Thumb-Zone Navigation (Zero duplicate Plugins buttons!) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="safe-bottom fixed right-0 bottom-0 left-0 z-30 border-t md:hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="mx-auto flex h-16 max-w-md items-center justify-around px-2">
          <MobileTab
            icon={<Home className="h-5 w-5" aria-hidden="true" />}
            label="Home"
            active={currentPath === '/' || currentPath.startsWith('/scene/')}
            onClick={() => onNavigate('/')}
          />

          {slotA ? (
            <MobilePluginTab pluginId={slotA} currentPath={currentPath} onNavigate={onNavigate} />
          ) : (
            <MobileTab
              icon={<Puzzle className="h-5 w-5" aria-hidden="true" />}
              label="Plugins"
              active={currentPath === '/plugins'}
              onClick={() => onNavigate('/plugins')}
            />
          )}

          {/* Central Raised Quick-Add Omnibox FAB */}
          <button
            type="button"
            onClick={() => setQuickCaptureOpen(true)}
            aria-label="Quick capture"
            className="-mt-5 flex h-12 w-12 cursor-pointer items-center justify-center rounded-full shadow-md"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </button>

          {slotB ? (
            <MobilePluginTab pluginId={slotB} currentPath={currentPath} onNavigate={onNavigate} />
          ) : (
            <MobileTab
              icon={<Compass className="h-5 w-5" aria-hidden="true" />}
              label="River"
              active={currentPath === '/river'}
              onClick={() => onNavigate('/river')}
            />
          )}

          <MobileTab
            icon={<Settings className="h-5 w-5" aria-hidden="true" />}
            label="Settings"
            active={currentPath === '/settings' || currentPath.startsWith('/settings/')}
            onClick={() => onNavigate('/settings')}
          />
        </div>
      </nav>

      {/* Mobile More Destinations Drawer */}
      {moreDrawerOpen && (
        <Sheet title="Explore Trifena" close={() => setMoreDrawerOpen(false)}>
          <div className="stack tight">
            <button
              type="button"
              className="action"
              onClick={() => {
                setMoreDrawerOpen(false);
                onNavigate('/river');
              }}
            >
              <Compass size={16} aria-hidden="true" /> The River (Life Timeline)
            </button>
            <button
              type="button"
              className="action"
              onClick={() => {
                setMoreDrawerOpen(false);
                onNavigate('/connections');
              }}
            >
              <Users size={16} aria-hidden="true" /> Connections &amp; Circles
            </button>
            <button
              type="button"
              className="action"
              onClick={() => {
                setMoreDrawerOpen(false);
                onNavigate('/plugins');
              }}
            >
              <Puzzle size={16} aria-hidden="true" /> Plugins &amp; Modules
            </button>
            <button
              type="button"
              className="action"
              onClick={() => {
                setMoreDrawerOpen(false);
                onNavigate('/forge');
              }}
            >
              <Layers size={16} aria-hidden="true" /> Trifena Forge (Custom)
            </button>
            <button
              type="button"
              className="action"
              onClick={() => {
                setMoreDrawerOpen(false);
                onNavigate('/rituals');
              }}
            >
              <Heart size={16} aria-hidden="true" /> Us · Shared Rituals
            </button>
            <button
              type="button"
              className={`action ${lowBattery ? 'tonal' : ''}`}
              aria-pressed={lowBattery}
              onClick={() => {
                setLowBattery(!lowBattery);
                setMoreDrawerOpen(false);
              }}
            >
              <BatteryLow size={16} aria-hidden="true" />
              {lowBattery ? 'Low-Battery Mode: On' : 'Turn on Low-Battery Mode'}
            </button>
          </div>
          {enabledManifests.length > 0 && (
            <>
              <hr />
              <span className="eyebrow">Your enabled modules</span>
              <div className="chips">
                {enabledManifests.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="action"
                    onClick={() => {
                      setMoreDrawerOpen(false);
                      onNavigate(`/p/${m.id}`);
                    }}
                  >
                    <PluginIcon name={m.icon} className="h-4 w-4" />
                    {m.displayName}
                  </button>
                ))}
              </div>
            </>
          )}
        </Sheet>
      )}

      {/* Undo Toast Stack */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-20 left-4 z-40 flex flex-col items-center gap-2 md:bottom-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className="surface-float pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 px-4 py-3 text-xs font-medium"
          >
            <span>{toast.message}</span>
            <div className="flex items-center gap-2">
              {toast.undoLabel && toast.onUndo && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onUndo?.();
                    dismissToast(toast.id);
                  }}
                  className="cursor-pointer rounded px-2 py-1 font-semibold"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {toast.undoLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <InspectorDrawer />

      <Suspense fallback={null}>
        <LazyCommandPalette
          moduleConfigs={moduleConfigs}
          preferences={preferences}
          onNavigate={onNavigate}
          onToggleTheme={onToggleTheme}
        />
      </Suspense>
    </div>
  );
}

function SidebarItem({
  icon,
  label,
  active,
  collapsed,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  collapsed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? label : undefined}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-xs font-semibold ${
        collapsed ? 'justify-center px-0' : ''
      }`}
      style={{
        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
        color: active ? 'var(--accent)' : 'var(--text-primary)',
      }}
    >
      {icon}
      {!collapsed && <span className="truncate">{label}</span>}
    </button>
  );
}

function MobileTab({
  icon,
  label,
  active,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className="flex min-h-11 min-w-14 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-medium"
      style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function MobilePluginTab({
  pluginId,
  currentPath,
  onNavigate,
}: {
  pluginId: string;
  currentPath: string;
  onNavigate: (path: string) => void;
}) {
  const manifest = defaultPluginRegistry.getById(pluginId);
  if (!manifest) return null;
  const path = `/p/${manifest.id}`;
  return (
    <MobileTab
      icon={<PluginIcon name={manifest.icon} className="h-5 w-5" />}
      label={manifest.routes[0]?.navLabel ?? manifest.displayName}
      active={currentPath === path || currentPath.startsWith(`${path}/`)}
      onClick={() => onNavigate(path)}
    />
  );
}
