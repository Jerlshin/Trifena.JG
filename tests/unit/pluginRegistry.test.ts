import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import { STARTER_PRESETS } from '@core/plugins/registry';
import { describe, expect, it } from 'vitest';

describe('PluginRegistry zero-bloat isolation', () => {
  it('registers all 8 core catalog manifests cleanly', () => {
    const registry = createDefaultPluginRegistry();
    expect(registry.getAll().map((m) => m.id)).toEqual([
      'habits',
      'tasks',
      'notes',
      'money',
      'scripture',
      'analytics',
      'goals',
      'journal',
    ]);
  });

  it('exposes zero enabled manifests and zero widgets when all plugins are disabled', () => {
    const registry = createDefaultPluginRegistry();
    const configs = registry.buildModuleConfigsForPreset([]);
    expect(registry.getEnabledManifests(configs)).toHaveLength(0);
    expect(registry.getAvailableWidgets(configs)).toHaveLength(0);
  });

  it('exposes strictly enabled plugins sorted by navOrder and builds starter Bento layouts', () => {
    const registry = createDefaultPluginRegistry();
    const connectedPreset = STARTER_PRESETS.find((p) => p.id === 'connected-pair');
    expect(connectedPreset).toBeDefined();

    const configs = registry.buildModuleConfigsForPreset(connectedPreset?.pluginIds ?? []);
    const enabled = registry.getEnabledManifests(configs);
    expect(enabled.map((m) => m.id)).toEqual(['habits', 'tasks', 'notes', 'money', 'scripture']);

    // Reorder scripture ahead of habits
    const reordered = configs.map((c) =>
      c.pluginId === 'scripture' ? { ...c, navOrder: 0 } : { ...c, navOrder: c.navOrder + 1 },
    );
    expect(registry.getEnabledManifests(reordered)[0]?.id).toBe('scripture');

    const layouts = registry.buildStarterBentoLayouts(['habits', 'money']);
    expect(layouts.desktop).toHaveLength(2);
    expect(layouts.mobile.every((w) => w.size === '2x1')).toBe(true);
  });
});
