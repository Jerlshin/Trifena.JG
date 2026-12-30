import { createDefaultPluginRegistry, syncCustomModules } from '@core/plugins/catalog';
import { STARTER_PRESETS } from '@core/plugins/registry';
import { describe, expect, it } from 'vitest';

describe('PluginRegistry zero-bloat isolation', () => {
  it('registers all 16 core Life-OS catalog manifests cleanly', () => {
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
      'rhythm',
      'body',
      'people',
      'travel',
      'home',
      'library',
      'decisions',
      'hearth',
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

    const reordered = configs.map((c) =>
      c.pluginId === 'scripture' ? { ...c, navOrder: 0 } : { ...c, navOrder: c.navOrder + 1 },
    );
    expect(registry.getEnabledManifests(reordered)[0]?.id).toBe('scripture');

    const layouts = registry.buildStarterBentoLayouts(['habits', 'money']);
    expect(layouts.desktop).toHaveLength(2);
    expect(layouts.mobile.every((w) => w.size === '2x1')).toBe(true);
  });

  it('dynamically registers and removes Trifena Forge custom micro-modules', () => {
    const registry = createDefaultPluginRegistry();
    const now = new Date().toISOString();
    syncCustomModules(registry, [
      {
        id: 'custom_espresso',
        displayName: 'Espresso Dial-In',
        shortDescription: 'Log shots',
        icon: 'utensils',
        areaId: 'growth',
        cadence: 'daily_log',
        widgetStyle: 'latest',
        primaryMetricField: 'rating',
        sharingTier: 'personal_only',
        fields: [{ key: 'rating', label: 'Taste', kind: 'scale' }],
        createdAt: now,
        updatedAt: now,
      },
    ]);
    expect(registry.getById('custom_espresso')?.displayName).toBe('Espresso Dial-In');
    syncCustomModules(registry, []);
    expect(registry.getById('custom_espresso')).toBeUndefined();
  });
});
