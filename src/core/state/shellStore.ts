import type { HandoffDraft, SearchableItem } from '@core/plugins/types';
import { create } from 'zustand';

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'error';

export interface ActiveSpace {
  spaceType: 'personal' | 'circle';
  spaceId: string;
  label: string;
  readOnly: boolean;
}

export interface ShellToast {
  id: string;
  message: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
  undoLabel?: string;
  onUndo?: () => void;
  /** Stays until it is answered or dismissed. For what would be lost otherwise. */
  stay?: boolean;
}

export interface InspectorState {
  title: string;
  subtitle?: string;
  body: string;
}

export interface AutomationBanner {
  id: string;
  title: string;
  body: string;
  ctaLabel: string;
  onAction: () => void;
}

interface ShellStoreState {
  activeSpace: ActiveSpace;
  syncStatus: SyncStatus;
  pendingWrites: number;
  isOnline: boolean;
  commandPaletteOpen: boolean;
  quickCaptureOpen: boolean;
  quickCaptureTarget: string;
  /** What another module handed over, or a line of text that came in through an address. */
  captureDraft?: HandoffDraft;
  captureText?: string;
  customizeCanvas: boolean;
  lowBattery: boolean;
  scenesOpen: boolean;
  inspector: InspectorState | null;
  inspectorItem: SearchableItem | null;
  automationBanner: AutomationBanner | null;
  /** Suggestions that wait until the one on screen is answered. */
  automationQueue: AutomationBanner[];
  toasts: ShellToast[];

  setActiveSpace: (space: ActiveSpace) => void;
  setSyncStatus: (status: SyncStatus) => void;
  setIsOnline: (online: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setQuickCaptureOpen: (open: boolean, target?: string, draft?: HandoffDraft) => void;
  /** Opens the capture line with words in it. Saving them still takes a tap. */
  captureWords: (text: string) => void;
  heardWords: () => void;
  setCustomizeCanvas: (customizing: boolean) => void;
  setLowBattery: (low: boolean) => void;
  setScenesOpen: (open: boolean) => void;
  setInspector: (inspector: InspectorState | null) => void;
  setInspectorItem: (item: SearchableItem | null) => void;
  setAutomationBanner: (banner: AutomationBanner | null) => void;
  pushToast: (toast: Omit<ShellToast, 'id'>) => string;
  dismissToast: (id: string) => void;
}

export const useShellStore = create<ShellStoreState>((set) => ({
  activeSpace: {
    spaceType: 'personal',
    spaceId: 'personal',
    label: 'Mine',
    readOnly: false,
  },
  syncStatus: 'synced',
  pendingWrites: 0,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  commandPaletteOpen: false,
  quickCaptureOpen: false,
  quickCaptureTarget: '',
  customizeCanvas: false,
  lowBattery: false,
  scenesOpen: false,
  inspector: null,
  inspectorItem: null,
  automationBanner: null,
  automationQueue: [],
  toasts: [],

  setActiveSpace: (activeSpace) => set({ activeSpace }),
  setSyncStatus: (syncStatus) => set({ syncStatus }),
  setIsOnline: (isOnline) =>
    set((state) => ({
      isOnline,
      syncStatus: isOnline
        ? state.syncStatus === 'offline'
          ? 'synced'
          : state.syncStatus
        : 'offline',
    })),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setQuickCaptureOpen: (quickCaptureOpen, target, captureDraft) =>
    set((state) => ({
      quickCaptureOpen,
      quickCaptureTarget: target !== undefined ? target : state.quickCaptureTarget,
      captureDraft,
    })),
  captureWords: (captureText) => set({ quickCaptureOpen: true, captureText }),
  heardWords: () => set({ captureText: undefined }),
  setCustomizeCanvas: (customizeCanvas) => set({ customizeCanvas }),
  setLowBattery: (lowBattery) => set({ lowBattery }),
  setScenesOpen: (scenesOpen) => set({ scenesOpen }),
  setInspector: (inspector) => set({ inspector }),
  setInspectorItem: (inspectorItem) => set({ inspectorItem }),
  setAutomationBanner: (banner) =>
    set(({ automationBanner: shown, automationQueue: queue }) => {
      if (!banner) return { automationBanner: queue[0] ?? null, automationQueue: queue.slice(1) };
      if (!shown || shown.id === banner.id) return { automationBanner: banner };
      const others = queue.filter((b) => b.id !== banner.id);
      return { automationQueue: [...others, banner].slice(-3) };
    }),

  pushToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      // Three at most, and what needs an answer never makes room for what does not.
      toasts: [
        ...state.toasts.filter((t, i, all) => t.stay || i >= all.length - 2),
        { ...toast, id },
      ],
    }));
    if (toast.stay) return id;
    window.setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id),
      }));
    }, 6000);
    return id;
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
