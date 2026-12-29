import { defaultPluginRegistry } from '@core/plugins/catalog';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import type { ModuleConfig, UserPreferences, UserProfile } from '@shared/schemas/base';
import {
  CheckCircle2,
  CloudOff,
  Home,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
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
  const sidebarCollapsed = useShellStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useShellStore((s) => s.toggleSidebar);
  const syncStatus = useShellStore((s) => s.syncStatus);
  const isOnline = useShellStore((s) => s.isOnline);
  const setIsOnline = useShellStore((s) => s.setIsOnline);
  const setCommandPaletteOpen = useShellStore((s) => s.setCommandPaletteOpen);
  const setQuickCaptureOpen = useShellStore((s) => s.setQuickCaptureOpen);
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

  const enabledManifests = defaultPluginRegistry.getEnabledManifests(moduleConfigs);
  const enabledIdSet = new Set(enabledManifests.map((m) => m.id));

  // Build mobile bottom tabs (capped strictly at 4 pinned destinations + center + FAB)
  const mobilePinnedPluginIds = preferences.mobilePinnedTabs
    .filter((id) => id !== 'dashboard' && enabledIdSet.has(id))
    .slice(0, 2);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top Bar */}
      <header
        className="safe-top sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 90%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-5">
          <div className="flex items-center gap-2.5">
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

            {/* Unmistakable Active Space Pill (Phase 1: Mine · Private; Phase 2 adds Shared Circles) */}
            <div
              className="inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <span className="sr-only">Active workspace scope:</span>
              <Lock className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>Mine</span>
              <span
                className="hidden rounded-full px-1.5 py-0.5 text-[10px] font-medium sm:inline"
                style={{
                  backgroundColor: 'var(--bg-surface-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Private
              </span>
            </div>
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
              Jump or run command…
            </span>
            <kbd
              className="rounded border px-1.5 py-0.5 text-[11px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-2">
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
              active={currentPath === '/'}
              collapsed={sidebarCollapsed}
              onClick={() => onNavigate('/')}
            />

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
                    active={currentPath === `/p/${manifest.id}`}
                    collapsed={sidebarCollapsed}
                    onClick={() => onNavigate(`/p/${manifest.id}`)}
                  />
                ))}
              </div>
            )}
          </nav>

          <div className="space-y-1 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <SidebarItem
              icon={<Puzzle className="h-4 w-4" aria-hidden="true" />}
              label="Plugins"
              active={currentPath === '/plugins'}
              collapsed={sidebarCollapsed}
              onClick={() => onNavigate('/plugins')}
            />
            <SidebarItem
              icon={<Settings className="h-4 w-4" aria-hidden="true" />}
              label="Settings & Backup"
              active={currentPath === '/settings'}
              collapsed={sidebarCollapsed}
              onClick={() => onNavigate('/settings')}
            />
          </div>
        </aside>

        {/* Main Workspace Surface */}
        <main className="min-w-0 flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pb-10">{children}</main>
      </div>

      {/* Mobile PWA Bottom Thumb-Zone Navigation (Max 4 tabs + Central + FAB) */}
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
            active={currentPath === '/'}
            onClick={() => onNavigate('/')}
          />

          {mobilePinnedPluginIds[0] ? (
            <MobilePluginTab
              pluginId={mobilePinnedPluginIds[0]}
              currentPath={currentPath}
              onNavigate={onNavigate}
            />
          ) : (
            <MobileTab
              icon={<Puzzle className="h-5 w-5" aria-hidden="true" />}
              label="Plugins"
              active={currentPath === '/plugins'}
              onClick={() => onNavigate('/plugins')}
            />
          )}

          {/* Central Raised Quick-Add FAB */}
          <button
            type="button"
            onClick={() => setQuickCaptureOpen(true)}
            aria-label="Quick capture"
            className="-mt-5 flex h-12 w-12 cursor-pointer items-center justify-center rounded-full shadow-md"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </button>

          {mobilePinnedPluginIds[1] ? (
            <MobilePluginTab
              pluginId={mobilePinnedPluginIds[1]}
              currentPath={currentPath}
              onNavigate={onNavigate}
            />
          ) : (
            <MobileTab
              icon={<Puzzle className="h-5 w-5" aria-hidden="true" />}
              label="Plugins"
              active={currentPath === '/plugins'}
              onClick={() => onNavigate('/plugins')}
            />
          )}

          <MobileTab
            icon={<Settings className="h-5 w-5" aria-hidden="true" />}
            label="Settings"
            active={currentPath === '/settings'}
            onClick={() => onNavigate('/settings')}
          />
        </div>
      </nav>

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
      active={currentPath === path}
      onClick={() => onNavigate(path)}
    />
  );
}
