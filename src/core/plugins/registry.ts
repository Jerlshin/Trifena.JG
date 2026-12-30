import {
  type BentoWidgetPlacement,
  CURRENT_SCHEMA_VERSION,
  type ModuleConfig,
  type ViewportLayouts,
} from '@shared/schemas/base';
import type { DashboardWidgetDefinition, TrifenaPluginManifest } from './types';

export interface StarterPreset {
  id: string;
  name: string;
  tagline: string;
  pluginIds: string[];
}

export const STARTER_PRESETS: readonly StarterPreset[] = [
  {
    id: 'daily',
    name: 'Daily rhythm',
    tagline: 'Routines, tasks and a notebook for everything in between.',
    pluginIds: ['habits', 'tasks', 'notes'],
  },
  {
    id: 'calm-minimalist',
    name: 'Calm Minimalist',
    tagline: 'Daily habits, clean notes, and quiet mood check-ins.',
    pluginIds: ['habits', 'notes', 'journal'],
  },
  {
    id: 'intentional-daily',
    name: 'Intentional Daily OS',
    tagline: 'Habits, tasks, notes, scripture reflections, and insights.',
    pluginIds: ['habits', 'tasks', 'notes', 'scripture', 'analytics'],
  },
  {
    id: 'finance-goals',
    name: 'Finance & Goals',
    tagline: 'Multi-currency money & splits, goals, tasks, and analytics.',
    pluginIds: ['money', 'goals', 'tasks', 'analytics'],
  },
  {
    id: 'connected-pair',
    name: 'Connected Pair Starter',
    tagline: 'Built for two: shared money splits, habits pulse, tasks, scripture, and notes.',
    pluginIds: ['habits', 'money', 'tasks', 'scripture', 'notes'],
  },
  {
    id: 'build-from-scratch',
    name: 'Build From Scratch',
    tagline: 'Start with a quiet canvas and pick only the modules you want.',
    pluginIds: [],
  },
];

export class PluginRegistry {
  private readonly manifests = new Map<string, TrifenaPluginManifest>();

  register(manifest: TrifenaPluginManifest): void {
    if (this.manifests.has(manifest.id)) {
      throw new Error(`Duplicate plugin id registered: "${manifest.id}"`);
    }
    this.manifests.set(manifest.id, manifest);
  }

  upsert(manifest: TrifenaPluginManifest): void {
    this.manifests.set(manifest.id, manifest);
  }

  unregister(id: string): void {
    this.manifests.delete(id);
  }

  getAll(): TrifenaPluginManifest[] {
    return Array.from(this.manifests.values());
  }

  getById(id: string): TrifenaPluginManifest | undefined {
    return this.manifests.get(id);
  }

  getEnabledManifests(configs: readonly ModuleConfig[]): TrifenaPluginManifest[] {
    const configById = new Map(configs.map((c) => [c.pluginId, c]));
    return this.getAll()
      .filter((manifest) => configById.get(manifest.id)?.enabled === true)
      .sort((a, b) => {
        const orderA = configById.get(a.id)?.navOrder ?? 999;
        const orderB = configById.get(b.id)?.navOrder ?? 999;
        return orderA - orderB;
      });
  }

  /**
   * Returns only widgets belonging to currently enabled plugins (AGENTS.md §2.1:
   * disabled plugins MUST render 0 UI elements).
   */
  getAvailableWidgets(
    configs: readonly ModuleConfig[],
  ): Array<{ plugin: TrifenaPluginManifest; widget: DashboardWidgetDefinition }> {
    const enabled = this.getEnabledManifests(configs);
    const items: Array<{ plugin: TrifenaPluginManifest; widget: DashboardWidgetDefinition }> = [];
    for (const plugin of enabled) {
      for (const widget of plugin.dashboardWidgets) {
        items.push({ plugin, widget });
      }
    }
    return items;
  }

  buildModuleConfigsForPreset(
    enabledPluginIds: readonly string[],
    nowIso?: string,
  ): ModuleConfig[] {
    const enabledSet = new Set(enabledPluginIds);
    const timestamp = nowIso ?? new Date().toISOString();
    return this.getAll().map((manifest, idx) => ({
      id: manifest.id,
      pluginId: manifest.id,
      enabled: enabledSet.has(manifest.id),
      navOrder: idx,
      settings: { ...manifest.defaultSettings },
      schemaVersion: CURRENT_SCHEMA_VERSION,
      createdAt: timestamp,
      updatedAt: timestamp,
      revision: 1,
      deletedAt: null,
      deletedBy: null,
      purgeAfter: null,
    }));
  }

  /** Puts a module's main widget on the dashboard the first time it is turned on. */
  placeWidget(layouts: ViewportLayouts, pluginId: string): ViewportLayouts | null {
    const all = [...layouts.desktop, ...layouts.tablet, ...layouts.mobile];
    if (all.some((p) => p.pluginId === pluginId)) return null;
    const fresh = this.buildStarterBentoLayouts([pluginId]);
    const append = (old: BentoWidgetPlacement[], added: BentoWidgetPlacement[]) => [
      ...old,
      ...added.map((p) => ({ ...p, order: old.length })),
    ];
    return {
      desktop: append(layouts.desktop, fresh.desktop),
      tablet: append(layouts.tablet, fresh.tablet),
      mobile: append(layouts.mobile, fresh.mobile),
    };
  }

  buildStarterBentoLayouts(enabledPluginIds: readonly string[]): ViewportLayouts {
    const placements: BentoWidgetPlacement[] = [];
    let order = 0;

    for (const pluginId of enabledPluginIds) {
      const manifest = this.manifests.get(pluginId);
      const primaryWidget = manifest?.dashboardWidgets[0];
      if (!manifest || !primaryWidget) continue;
      placements.push({
        instanceId: `${manifest.id}:${primaryWidget.widgetId}:starter`,
        pluginId: manifest.id,
        widgetId: primaryWidget.widgetId,
        size: primaryWidget.defaultSize,
        order,
      });
      order += 1;
    }

    return {
      desktop: placements.map((p) => ({ ...p })),
      tablet: placements.map((p) => ({
        ...p,
        size: p.size === '4x1' ? '2x1' : p.size === '4x2' ? '2x2' : p.size,
      })),
      mobile: placements.map((p) => ({
        ...p,
        size: '2x1',
      })),
    };
  }
}
