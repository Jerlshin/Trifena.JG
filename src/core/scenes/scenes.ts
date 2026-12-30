import type { PluginRegistry } from '@core/plugins/registry';
import type { SceneDefinition, UserPreferences, ViewportLayouts } from '@shared/schemas/base';

export interface ScenePresetTemplate {
  id: string;
  name: string;
  description: string;
  preferredPlugins: string[];
  density?: SceneDefinition['density'];
  lowBattery?: boolean;
}

export const BUILTIN_SCENE_TEMPLATES: readonly ScenePresetTemplate[] = [
  {
    id: 'morning',
    name: 'Morning Sanctuary',
    description: 'Daily verse, morning habits, top focus tasks, and a 10-second check-in.',
    preferredPlugins: ['scripture', 'habits', 'tasks', 'journal', 'rhythm'],
    density: 'spacious',
  },
  {
    id: 'focus',
    name: 'Deep Work',
    description: 'Top tasks, pinned scratchpad, active goals, and calm compact density.',
    preferredPlugins: ['tasks', 'notes', 'goals', 'rhythm'],
    density: 'compact',
  },
  {
    id: 'travel',
    name: 'Travel Mode',
    description: 'Active trip hub, packing list, multi-currency wallet & splits.',
    preferredPlugins: ['travel', 'money', 'rhythm', 'notes'],
    density: 'balanced',
  },
  {
    id: 'evening',
    name: 'Evening Wind-Down',
    description: 'Evening habits, mood check-in, reading queue, and quiet reflection.',
    preferredPlugins: ['journal', 'habits', 'library', 'scripture', 'body'],
    density: 'spacious',
  },
  {
    id: 'sunday',
    name: 'Sunday Review',
    description: 'Weekly digest, cashflow & bills, goals momentum, and weekly reflection.',
    preferredPlugins: ['analytics', 'journal', 'money', 'goals', 'decisions'],
    density: 'balanced',
  },
  {
    id: 'couple',
    name: 'Couple Night',
    description: 'Shared questions, shared goals, hearth wishlists, and together habits.',
    preferredPlugins: ['journal', 'habits', 'goals', 'hearth', 'money'],
    density: 'spacious',
  },
];

export function buildSceneFromTemplate(
  template: ScenePresetTemplate,
  registry: PluginRegistry,
  enabledPluginIds: readonly string[],
): SceneDefinition {
  const enabled = new Set(enabledPluginIds);
  const picked = template.preferredPlugins.filter((id) => enabled.has(id));
  const fallback = picked.length > 0 ? picked : enabledPluginIds.slice(0, 4);
  return {
    id: template.id,
    name: template.name,
    description: template.description,
    density: template.density,
    lowBattery: template.lowBattery,
    quickCaptureDefault: fallback[0],
    layouts: registry.buildStarterBentoLayouts(fallback),
  };
}

export function resolveActiveLayouts(
  preferences: UserPreferences,
  activeSceneId: string,
): { scene: SceneDefinition | null; layouts: ViewportLayouts } {
  if (!activeSceneId || activeSceneId === 'default') {
    return { scene: null, layouts: preferences.bentoLayouts };
  }
  const found = (preferences.scenes ?? []).find((s) => s.id === activeSceneId) ?? null;
  return { scene: found, layouts: found ? found.layouts : preferences.bentoLayouts };
}
