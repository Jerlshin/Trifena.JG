import type { SearchableItem } from '@core/plugins/types';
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
  sidebarCollapsed: boolean;
  commandPaletteOpen: boolean;
  quickCaptureOpen: boolean;
  quickCaptureTarget: string;
  customizeCanvas: boolean;
  lowBattery: boolean;
  moreDrawerOpen: boolean;
  inspector: InspectorState | null;
  inspectorItem: SearchableItem | null;
  automationBanner: AutomationBanner | null;
  toasts: ShellToast[];

  setActiveSpace: (space: ActiveSpace) => void;
  setSyncStatus: (status: SyncStatus) => void;
  setIsOnline: (online: boolean) => void;
  toggleSidebar: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setQuickCaptureOpen: (open: boolean, target?: string) => void;
  setCustomizeCanvas: (customizing: boolean) => void;
  setLowBattery: (low: boolean) => void;
  setMoreDrawerOpen: (open: boolean) => void;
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
  sidebarCollapsed: false,
  commandPaletteOpen: false,
  quickCaptureOpen: false,
  quickCaptureTarget: '',
  customizeCanvas: false,
  lowBattery: false,
  moreDrawerOpen: false,
  inspector: null,
  inspectorItem: null,
  automationBanner: null,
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
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setQuickCaptureOpen: (quickCaptureOpen, target) =>
    set((state) => ({
      quickCaptureOpen,
      quickCaptureTarget: target !== undefined ? target : state.quickCaptureTarget,
    })),
  setCustomizeCanvas: (customizeCanvas) => set({ customizeCanvas }),
  setLowBattery: (lowBattery) => set({ lowBattery }),
  setMoreDrawerOpen: (moreDrawerOpen) => set({ moreDrawerOpen }),
  setInspector: (inspector) => set({ inspector }),
  setInspectorItem: (inspectorItem) => set({ inspectorItem }),
  setAutomationBanner: (automationBanner) => set({ automationBanner }),

  pushToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-2), { ...toast, id }],
    }));
    window.setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id),
      }));
    }, 5000);
    return id;
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
