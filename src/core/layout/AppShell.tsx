import { ScopeBanner, Switcher } from '@core/connections/Scope';
import { useSpace } from '@core/connections/Spaces';
import { Tip } from '@core/guide/Tip';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import { SafeView } from '@core/recovery/Recovery';
import { useShellStore } from '@core/state/shellStore';
import { PluginIcon } from '@core/ui/Icon';
import { InspectorDrawer } from '@core/ui/Inspector';
import { loadable } from '@core/ui/loadable';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { ModuleConfig, UserPreferences, UserProfile } from '@shared/schemas/base';
import {
  Archive,
  ArrowDownToLine,
  BatteryLow,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  CloudOff,
  Feather,
  Focus,
  Grid2x2,
  Heart,
  Home,
  Layers,
  Leaf,
  Palette,
  Pin,
  PinOff,
  RefreshCw,
  Settings,
  Sparkles,
  SunMoon,
  Trash2,
  Users,
  Waves,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Brand } from '../../design-system/Brand';
import { Landscape } from '../../design-system/Landscape';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import { fields, useChrome } from './chrome';
import { Dial } from './Dial';
import {
  type Daylight,
  type Instruments,
  InstrumentsContext,
  type Verb,
  type Verbs,
} from './instruments';
import { Pages, useShelf } from './Shelf';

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
  children: (path: string) => ReactNode;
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
  const [tray, show] = useState<'horizon' | 'almanac' | 'dial' | 'shelf'>();
  const [quiet, sanctuary] = useState(false);
  const [keyboard, typing] = useState(false);
  const [parked, park] = useState('');
  const [signals, signal] = useState<Record<string, Daylight>>({});
  const registry = useRef<Verbs>([]);
  const grip = useRef<number | undefined>(undefined);
  /** The pull began on the thread, so it first brings the dock and only much later the Almanac. */
  const thread = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dock = useRef<HTMLElement>(null);
  const home = currentPath === '/' || currentPath.startsWith('/scene/');
  const finger = useMedia('(hover: none) and (pointer: coarse)');
  const [chrome, stir] = useChrome(home, finger, dock);
  const pinned = preferences.horizonPinned ?? false;
  const steady = preferences.dock === 'expanded';
  const left = !!preferences.leftHand;
  const small = useMedia('(max-width: 767px)');
  const tablet = useMedia('(max-width: 1023px)');
  const today = getTodayLocalDate(profile.timezone);
  const instruments = useMemo<Instruments>(
    () => ({
      register(items) {
        registry.current = items;
        return () => {
          if (registry.current === items) registry.current = [];
        };
      },
      light(id, value) {
        if (value.day !== today) return;
        signal((old) => {
          const last = old[id];
          return last?.day === value.day &&
            last.progress === value.progress &&
            last.grace === value.grace
            ? old
            : { ...old, [id]: value };
        });
      },
    }),
    [today],
  );
  const shelf = useShelf(page, session);
  useLayoutEffect(() => {
    if (!page || location.hash) return;
    show(undefined);
    stir({ is: 'arrive', stands: home || finger });
    if (shelf.current) shelf.restore();
    else {
      window.scrollTo(0, 0);
      document.getElementById('workspace')?.focus({ preventScroll: true });
    }
  }, [page]);
  const isOnline = useShellStore((s) => s.isOnline);
  const setIsOnline = useShellStore((s) => s.setIsOnline);
  const setCommandPaletteOpen = useShellStore((s) => s.setCommandPaletteOpen);
  const setQuickCaptureOpen = useShellStore((s) => s.setQuickCaptureOpen);
  const lowBattery = useShellStore((s) => s.lowBattery);
  const setLowBattery = useShellStore((s) => s.setLowBattery);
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

  const enabledManifests = defaultPluginRegistry.getEnabledManifests(moduleConfigs);
  const enabled = new Set(enabledManifests.map((m) => m.id));
  const activeId = currentPath.startsWith('/p/') ? currentPath.split('/')[2] : undefined;
  const kind = session.mine ? 'private' : session.space.circle ? 'circle' : 'partner';
  const progress = (id: string) =>
    enabled.has(id) && signals[id]?.day === today ? signals[id] : undefined;
  const grace = progress('habits')?.grace;
  const warmth = Math.min(
    1,
    (progress('habits')?.progress ?? 0) * 0.65 + (progress('journal')?.progress ?? 0) * 0.55,
  );
  const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const light =
    lowBattery ||
    preferences.glass === 'light' ||
    (preferences.glass !== 'full' && (saveData || navigator.hardwareConcurrency <= 4 || small));
  // The painting keeps moving on a phone, where the glass is always the lighter one.
  const still =
    lowBattery ||
    preferences.glass === 'light' ||
    !!saveData ||
    quiet ||
    !!grace ||
    preferences.artMotion === 'still' ||
    preferences.richness === 'paper';
  const flat = light || still || !!preferences.artHidden?.includes('depth');
  // What a bar does must not draw the page behind it again.
  const room = useMemo(() => children(currentPath), [children, currentPath]);
  const awake = steady || chrome.dock || chrome.near;
  // Then it opens under the pointer that came near. A press in that first moment was meant for the
  // thread, not for whichever room happens to appear there.
  const beneath = chrome.near && !chrome.dock && !steady;
  const settled = useRef(true);
  useEffect(() => {
    settled.current = !beneath;
    const timer = window.setTimeout(() => {
      settled.current = true;
    }, 240);
    return () => window.clearTimeout(timer);
  }, [beneath]);
  const tucked = !chrome.sky && !pinned && !tray;
  const scene = session.mine
    ? preferences.scenes?.find((s) => s.id === preferences.activeSceneId)
    : undefined;
  const layout = scene?.layouts[small ? 'mobile' : tablet ? 'tablet' : 'desktop'] ?? [];
  const roomIds = [
    ...new Set([
      scene?.quickCaptureDefault,
      ...layout.map((w) => w.pluginId),
      ...preferences.mobilePinnedTabs,
      ...enabled,
    ]),
  ]
    .filter((id): id is string => !!id && enabled.has(id))
    .slice(0, small ? 2 : 4);
  const openCapture = (id?: string) => {
    park('');
    setQuickCaptureOpen(true, parked || id || '');
  };
  const navigate = (to: string) => {
    show(undefined);
    onNavigate(to);
  };
  function scenes() {
    navigate('/');
    useShellStore.getState().setScenesOpen(true);
  }
  function focus() {
    show(undefined);
    sanctuary(true);
    document.getElementById('workspace')?.focus({ preventScroll: true });
  }
  function almanac() {
    show('almanac');
  }
  function enterStudio() {
    show(undefined);
    showStudio(true);
  }
  function toggleHorizon() {
    stir({ is: 'sky' });
    show(tray === 'horizon' ? undefined : 'horizon');
  }
  function verbs(): Verb[] {
    const room = registry.current.filter((v): v is Verb => !!v);
    const writable = enabledManifests.some(
      (m) =>
        m.quickCaptureAction &&
        !session.context(m.id).readOnly &&
        (m.id !== 'habits' || session.mine || session.space.circle),
    );
    if (home && session.mine)
      room.push(
        ['Scenes', scenes],
        ['Arrange', () => useShellStore.getState().setCustomizeCanvas(true)],
      );
    if (writable) room.push(['Capture', () => openCapture(activeId)]);
    room.push(['Sanctuary', focus], ['Art studio', enterStudio], ['Almanac', almanac]);
    return room;
  }
  /** Where the attention was before the dock was called, and where Escape takes it back to. */
  const before = useRef<HTMLElement>(null);
  function wake() {
    before.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    stir({ is: 'call' });
    dock.current?.querySelector<HTMLElement>('.destination')?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const approach = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.clientY < 12) sanctuary(false);
    };
    const viewport = window.visualViewport;
    // Some phones keep reporting the small viewport after the keyboard is gone. Without a field to
    // type in there is no keyboard, and the dock must not stay away because of it.
    const resize = () =>
      typing(
        !!viewport &&
          viewport.height < window.innerHeight * 0.76 &&
          viewport.scale === 1 &&
          !!document.activeElement?.matches(fields),
      );
    const left = () => window.setTimeout(resize);
    window.addEventListener('pointermove', approach, { passive: true });
    viewport?.addEventListener('resize', resize);
    document.addEventListener('focusin', resize);
    document.addEventListener('focusout', left);
    return () => {
      window.removeEventListener('pointermove', approach);
      viewport?.removeEventListener('resize', resize);
      document.removeEventListener('focusin', resize);
      document.removeEventListener('focusout', left);
    };
  }, []);
  useEffect(() => {
    if (tray !== 'horizon') return;
    const outside = (e: Event) => {
      // A tip opened from the menu belongs to it, and would be gone with it.
      if (!(e.target instanceof Element) || !e.target.closest('.horizon,[role=dialog]'))
        show(undefined);
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('focusin', outside);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('focusin', outside);
    };
  }, [tray]);
  useEffect(() => {
    let chord = '';
    let timer: number | undefined;
    const keydown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        Array.from(document.querySelectorAll('[role=dialog]')).some(
          (d) => d.getClientRects().length,
        )
      )
        return;
      const target = e.target as HTMLElement;
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (quiet) {
          sanctuary(false);
          stir({ is: 'sky' });
        } else if (tray === 'horizon') {
          show(undefined);
          trigger.current?.focus();
        }
        return;
      }
      // Option turns a letter into another sign on a Mac. The key itself is still the same.
      const alt = !e.altKey
        ? ''
        : ['s', 'h', 'a', 'l'].includes(key)
          ? key
          : e.code.replace('Key', '').toLowerCase();
      if (['s', 'h', 'a', 'l'].includes(alt)) {
        e.preventDefault();
        if (alt === 's') {
          if (quiet) sanctuary(false);
          else focus();
        } else {
          sanctuary(false);
          if (alt === 'a') almanac();
          else if (alt === 'l') wake();
          else {
            toggleHorizon();
            trigger.current?.focus();
          }
        }
        return;
      }
      const typing = target?.matches('input,textarea,select') || target?.isContentEditable;
      // In a text field the browser undoes the typing. Everywhere else this takes back the last tap.
      if ((e.metaKey || e.ctrlKey) && key === 'z' && !e.shiftKey && !e.altKey && !typing) {
        const { toasts, dismissToast } = useShellStore.getState();
        const last = toasts.findLast((t) => t.onUndo);
        if (!last) return;
        e.preventDefault();
        last.onUndo?.();
        dismissToast(last.id);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || quiet) return;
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
        if (dest && (!dest.startsWith('/p/') || enabled.has(dest.slice(3)))) {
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
        toggleHorizon();
        trigger.current?.focus();
      } else if (key === 'n') openCapture();
      else if (key === ']') almanac();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', keydown);
    return () => {
      window.removeEventListener('keydown', keydown);
      clearTimeout(timer);
    };
  }, [quiet, tray, parked, onNavigate]);
  const resting = useRef(0);
  useEffect(() => () => clearTimeout(resting.current), [moduleConfigs]);
  function approach(path: string, now = false) {
    window.clearTimeout(resting.current);
    onIntent(path);
    if (!path.startsWith('/p/')) return;
    const warm = () => session.warm(path.slice(3));
    if (now) warm();
    else resting.current = window.setTimeout(warm, 120);
  }
  function titleOf(id: string) {
    const name = enabledManifests.find((m) => m.id === id)?.displayName ?? id;
    return id === 'home'
      ? 'Upkeep'
      : id === 'journal'
        ? 'Journal'
        : id.startsWith('custom_')
          ? name
          : (name.split(/ & |, /)[0] ?? name);
  }
  function link(path: string, title: string, icon: ReactNode, selected = currentPath === path) {
    const signal = progress(path.slice(3));
    return (
      <button
        type="button"
        className="destination"
        key={path}
        aria-label={title}
        aria-current={selected ? 'page' : undefined}
        onPointerEnter={(e) => e.pointerType === 'mouse' && approach(path)}
        onPointerLeave={() => clearTimeout(resting.current)}
        onPointerDown={() => approach(path, true)}
        onFocus={() => onIntent(path)}
        onClick={() => navigate(path)}
      >
        {icon}
        <span>{title}</span>
        {signal && (signal.progress > 0 || signal.grace) && (
          <svg
            className="dew"
            role="img"
            aria-label={signal.grace ? 'Grace' : `${Math.round(signal.progress * 100)}%`}
            viewBox="0 0 32 32"
          >
            <circle
              cx="16"
              cy="16"
              r="15"
              pathLength="1"
              strokeDasharray={signal.grace ? '0.04 0.06' : `${String(signal.progress)} 1`}
              fill="none"
              stroke="currentColor"
            />
          </svg>
        )}
      </button>
    );
  }
  function moduleLink(id: string) {
    const m = enabledManifests.find((m) => m.id === id);
    return (
      m &&
      link(
        `/p/${id}`,
        titleOf(id),
        <PluginIcon name={m.icon} className="module-icon" />,
        activeId === id,
      )
    );
  }
  const river = () => link('/river', 'The River', <Waves />);
  const rituals = () => session.space.circle && link('/rituals', 'Us · Rituals', <Heart />);
  const manage = () => link('/plugins', 'Manage modules', <Grid2x2 />);
  const drafts = [
    ...shelf.shelf.map(({ path }) => ({
      path,
      title:
        path === '/'
          ? 'Home'
          : path.startsWith('/p/')
            ? titleOf(path.split('/')[2] ?? '')
            : path.slice(1),
    })),
    ...(parked && enabled.has(parked) ? [{ path: 'capture', title: 'Quick capture' }] : []),
  ];
  const resume = (path: string) => {
    show(undefined);
    if (path === 'capture') openCapture();
    else if (path === page) shelf.restore();
    else navigate(path);
  };
  const battery = (
    <Action
      tone="ghost"
      aria-label="Toggle Low-Battery Mode"
      aria-pressed={lowBattery}
      onClick={() => {
        setLowBattery(!lowBattery);
        show(undefined);
      }}
    >
      <BatteryLow size={18} />
      Low-Battery Mode
    </Action>
  );
  const sceneButton = session.mine && (
    <Action tone="ghost" onClick={scenes}>
      <Sparkles size={18} />
      Scenes
    </Action>
  );
  return (
    <InstrumentsContext.Provider value={instruments}>
      <div
        className="desk"
        data-space={kind}
        data-glass={light ? 'light' : 'full'}
        data-left={left}
        data-quiet={quiet}
        data-keyboard={keyboard}
        data-room={activeId ?? page.slice(1)}
        data-tray={tray}
        data-home={home || undefined}
        data-dock={awake ? 'open' : 'low'}
      >
        <Landscape quiet={flat} still={still} warmth={warmth} scroll={home && !quiet} />
        <a href="#workspace" className="skip">
          Skip to workspace
        </a>
        <section
          className="horizon"
          aria-label="Horizon Bar"
          data-tucked={tucked}
          onFocus={() => stir({ is: 'sky' })}
          inert={quiet}
          aria-hidden={quiet}
        >
          <div className="island">
            <button
              type="button"
              aria-label="Trifena Horizon menu"
              title="Horizon menu · Alt H"
              ref={trigger}
              aria-expanded={tray === 'horizon'}
              aria-keyshortcuts="Alt+H"
              onClick={toggleHorizon}
            >
              <Brand />
              <ChevronDown size={15} />
            </button>
            <Switcher />
          </div>
          <div className="island">
            <SyncLine />
            <Action
              tone="ghost"
              aria-label="Art studio"
              title="Atmosphere & Art Studio"
              onClick={enterStudio}
              onPointerEnter={() => void Studio.preload()}
            >
              <Palette size={20} />
            </Action>
            <Action
              tone="ghost"
              aria-label="Enter Sanctuary"
              aria-keyshortcuts="Alt+S"
              title="Sanctuary · Alt S"
              onClick={focus}
            >
              <Focus size={20} />
            </Action>
            <Action
              tone="tonal"
              className="avatar"
              onClick={() => navigate('/settings/account')}
              aria-label="Open settings and profile"
            >
              {profile.displayName.slice(0, 1).toUpperCase()}
            </Action>
          </div>
          {tray === 'horizon' && (
            <nav className="sky-menu" aria-label="World and system">
              <div className="line">
                <Tip about="shell.horizon" name="the Horizon Bar" grow>
                  <strong>Horizon</strong>
                </Tip>
                <Action
                  tone="ghost"
                  aria-label="Pin Horizon Bar"
                  aria-pressed={pinned}
                  title="Keep the Horizon Bar in view"
                  onClick={() => void session.savePreferences?.({ horizonPinned: !pinned })}
                >
                  {pinned ? <PinOff size={18} /> : <Pin size={18} />}
                </Action>
                <Action
                  tone="ghost"
                  aria-label="Close Horizon"
                  onClick={() => {
                    show(undefined);
                    trigger.current?.focus();
                  }}
                >
                  <X size={18} />
                </Action>
              </div>
              {sceneButton}
              <Action tone="ghost" onClick={enterStudio}>
                <SunMoon size={18} />
                Atmosphere &amp; Art Studio
              </Action>
              {link('/connections', 'Connections', <Users />)}
              {manage()}
              {link('/settings/backup', 'Backup & Restore', <Archive />)}
              {link('/settings/trash', 'Trash', <Trash2 />)}
              {link('/settings', 'Settings', <Settings />)}
              {battery}
              <Action
                tone="ghost"
                aria-pressed={steady}
                title="Keep the Living Dock open while you work"
                onClick={() =>
                  void session.savePreferences?.({ dock: steady ? 'adaptive' : 'expanded' })
                }
              >
                <ArrowDownToLine size={18} />
                Keep the dock open
              </Action>
              <Tip about="shell.sanctuary" name="Sanctuary">
                <Action tone="ghost" onClick={focus}>
                  <Leaf size={18} />
                  Sanctuary <kbd>Alt S</kbd>
                </Action>
              </Tip>
              <Action tone="ghost" onClick={() => show('dial')}>
                <Feather size={18} />
                Room actions <kbd>Alt V</kbd>
              </Action>
            </nav>
          )}
        </section>
        {!quiet && (
          <button
            type="button"
            className="ribbon"
            aria-label="Show Horizon Bar"
            title="Show the Horizon Bar · Alt H"
            data-out={tucked}
            inert={!tucked}
            onClick={() => {
              stir({ is: 'sky' });
              trigger.current?.focus({ preventScroll: true });
            }}
          />
        )}
        {quiet && (
          <button
            type="button"
            className="return-sky"
            aria-label="Leave Sanctuary"
            title="Leave Sanctuary · Esc"
            onClick={() => {
              sanctuary(false);
              stir({ is: 'sky' });
            }}
          >
            <Leaf size={17} />
          </button>
        )}
        <div className="workspace">
          <ScopeBanner path={currentPath} />
          {!isOnline && (
            <p role="status" className="notice">
              Offline mode — changes save locally and sync automatically when reconnected.
            </p>
          )}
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

            <Pages path={page} session={session} {...shelf}>
              {() => room}
            </Pages>
          </main>
        </div>
        <nav
          ref={dock}
          className="dock"
          aria-label="Living Dock"
          data-low={!awake}
          inert={quiet || keyboard || tray === 'dial'}
          aria-hidden={quiet || keyboard || tray === 'dial'}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            const held = document.activeElement;
            const back = before.current;
            if (back?.isConnected && !dock.current?.contains(back)) back.focus();
            if (document.activeElement === held && held instanceof HTMLElement) held.blur();
          }}
          onClickCapture={(e) => {
            const pressed = e.target instanceof Element && e.target.closest('.berth');
            if (pressed && e.detail > 0 && !settled.current) e.stopPropagation();
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            if (e.target instanceof Element)
              e.target.closest('button')?.setPointerCapture(e.pointerId);
            grip.current = e.clientY;
            thread.current = !awake;
          }}
          onPointerMove={(e) => {
            if (grip.current === undefined || !e.buttons) return;
            const up = grip.current - e.clientY;
            // One pull opens the dock out of its whisper. Pulled on, it becomes the Almanac.
            if (!awake && up > 12) stir({ is: 'call' });
            if (up > (thread.current ? 96 : 34)) {
              grip.current = undefined;
              almanac();
            }
          }}
          onPointerUp={() => {
            grip.current = undefined;
          }}
          onPointerCancel={() => {
            grip.current = undefined;
          }}
        >
          <button
            type="button"
            className="whisper"
            aria-label="Show Living Dock"
            title="Living Dock · Alt L"
            aria-keyshortcuts="Alt+L"
            inert={awake}
            onClick={wake}
          />
          <div className="berth">
            {link('/', 'Home', <Home />, home)}
            {roomIds.map(moduleLink)}
            {!small && (session.space.circle ? rituals() : river())}
            <button
              type="button"
              className="destination atlas"
              aria-label="Almanac"
              title="Almanac · Alt A"
              aria-haspopup="dialog"
              aria-keyshortcuts="Alt+A"
              onClick={almanac}
            >
              <BookOpen />
              <span>Almanac</span>
            </button>
            {drafts.length > 0 && (
              <button
                className="drafts"
                aria-label={`Draft Shelf · ${drafts.length}`}
                title="Draft Shelf"
                type="button"
                onClick={() => {
                  const only = drafts[0];
                  if (drafts.length === 1 && only) resume(only.path);
                  else show('shelf');
                }}
              >
                <Feather size={19} />
                <span>{drafts.length}</span>
              </button>
            )}
          </div>
        </nav>
        {!quiet && !keyboard && (
          <Dial
            left={left}
            low={!awake}
            verbs={verbs}
            expanded={tray === 'dial'}
            setExpanded={(open) => show(open ? 'dial' : undefined)}
            search={() => setCommandPaletteOpen(true)}
          />
        )}
        {tray === 'almanac' && (
          <Sheet almanac title="Almanac" close={() => show(undefined)}>
            <div className="directory wayfinding">
              {river()}
              {rituals()}
              {session.mine && link('/forge', 'Trifena Forge', <Layers />)}
              {sceneButton}
            </div>
            <Tip about="shell.almanac" name="the Almanac">
              <p className="eyebrow">{session.space.title}</p>
            </Tip>
            {enabledManifests.length > 0 ? (
              <div className="directory rooms">{enabledManifests.map((m) => moduleLink(m.id))}</div>
            ) : (
              <p>No rooms are open in this space.</p>
            )}
            <div className="line">
              {manage()}
              {battery}
              <Tip about="shell.lowbattery" name="Low-Battery Mode" />
            </div>
          </Sheet>
        )}
        {tray === 'shelf' && (
          <Sheet title="Draft Shelf" close={() => show(undefined)}>
            <Tip about="shell.shelf" name="the Draft Shelf">
              <p className="quiet">
                Kept in this space until you close the tab or change audience.
              </p>
            </Tip>
            {drafts.map((d) => (
              <Action key={d.path} onClick={() => resume(d.path)}>
                <Feather size={18} />
                {d.title}
              </Action>
            ))}
          </Sheet>
        )}
        {studio && (
          <Sheet wide title="Atmosphere & Art Studio" close={() => showStudio(false)}>
            <SafeView label="Atmosphere & Art Studio">
              <Studio
                waiting={<p role="status">Opening the studio…</p>}
                preferences={preferences}
                zone={profile.timezone}
                save={(patch) => void session.savePreferences?.(patch)}
              />
            </SafeView>
            <footer className="sheet-foot">
              <p className="quiet">Saved as you choose.</p>
              <Action tone="primary" onClick={() => showStudio(false)}>
                Done
              </Action>
            </footer>
          </Sheet>
        )}
        <Notifications />
        <InspectorDrawer />
        <CommandPalette
          parked={parked}
          park={park}
          moduleConfigs={moduleConfigs}
          preferences={preferences}
          onNavigate={onNavigate}
          onToggleTheme={onToggleTheme}
        />
      </div>
    </InstrumentsContext.Provider>
  );
}
